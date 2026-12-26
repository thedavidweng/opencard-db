import {
  activeIndexFields, exactIssuerCandidates, legacyFilterPositions,
  legacySearchPositions, legacySearchTexts, buildCompactSearchIndex, positionsFromIds, planList, planSearch,
  type CardFilters, type CompactSearchDocs, type ExactIndexes, type Page,
} from "./query-planner.ts";
import type { Card, Meta } from "./types.ts";
export interface CatalogStore { getJson<T>(key: string): Promise<T | null>; getText?(key: string): Promise<string | null> }
type ShardMeta = { name: string; count: number; bytes: number; sha256: string };
type Manifest = { version: number; schema_version: string; card_count: number; ids: string[]; shard_size: number; shards: ShardMeta[]; checksums: Record<string, string> };
type ShardState = { promise: Promise<Card[] | null> | null; shard: Card[] | null };
type ShardedBase = {
  kind: "sharded"; manifest: Manifest; positions: Map<string, number>; shards: ShardState[]; searchIndex: Promise<CompactSearchDocs | null> | null;
  indexes: Map<string, Promise<Record<string, number[]> | null>>; issuers: Map<string, Promise<number[] | null>>;
};
type LegacyBase = { kind: "legacy"; cards: Card[]; byId: Map<string, Card>; searchTexts: string[] };
type Base = ShardedBase | LegacyBase;
type Entry = { expires: number; base: Promise<Base | null> | null; legacy: Promise<LegacyBase | null> | null; meta: Promise<Meta | null> | null; legacyIndexes: Map<string, Promise<Record<string, string[]> | null>> };
export type CardsPage = { loaded: boolean; total: number; cards: Card[] };
export type CardResult = { loaded: boolean; card: Card | null };
const MANIFEST_KEY = "catalog/v1/manifest";
const LEGACY_INDEX_KEYS: Record<string, string> = { country: "index:country", issuer_id: "index:issuer", network: "index:network", network_tier: "index:network_tier" };
const encoder = new TextEncoder();
let catalogCache = new WeakMap<object, Entry>();

export function clearCatalogCache(): void {
  catalogCache = new WeakMap();
}

function entryFor(cacheKey: object, ttlSeconds: number): Entry {
  const now = Date.now();
  let hit = catalogCache.get(cacheKey);
  if (!hit || hit.expires <= now) {
    hit = { expires: now + ttlSeconds * 1000, base: null, legacy: null, meta: null, legacyIndexes: new Map() };
    catalogCache.set(cacheKey, hit);
  }
  return hit;
}

function memoize<T>(
  current: Promise<T> | null,
  set: (promise: Promise<T> | null) => void,
  load: () => Promise<T>): Promise<T> {
  if (current) return current;
  const pending = load();
  set(pending);
  pending.catch(() => set(null));
  return pending;
}

async function readJson<T>(store: CatalogStore, key: string): Promise<T | null> {
  try {
    return await store.getJson<T>(key);
  } catch {
    return null;
  }
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function verified(bytes: Uint8Array<ArrayBuffer>, expected: string, expectedBytes?: number): Promise<boolean> {
  return (expectedBytes === undefined || bytes.length === expectedBytes) && (await sha256(bytes)) === expected;
}

async function readChecked<T>(store: CatalogStore, key: string, expected: string | undefined, expectedBytes?: number): Promise<T | null> {
  if (!expected) return null;
  if (store.getText) {
    let text: string | null;
    try { text = await store.getText(key); } catch { return null; }
    if (text === null || !(await verified(encoder.encode(text), expected, expectedBytes))) return null;
    try {
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }
  const value = await readJson<T>(store, key);
  if (value === null) return null;
  const bytes = encoder.encode(JSON.stringify(value));
  return (await verified(bytes, expected, expectedBytes)) ? value : null;
}

function validManifest(value: unknown): value is Manifest {
  const m = value as Manifest;
  if (!m || m.version !== 1 || m.schema_version !== "1.0.0") return false;
  if (!Number.isInteger(m.card_count) || m.card_count < 0 || m.shard_size !== 10) return false;
  if (!Array.isArray(m.ids) || m.ids.length !== m.card_count) return false;
  if (m.ids.some((id, i) => typeof id !== "string" || (i > 0 && m.ids[i - 1] >= id)))
    return false;
  if (!Array.isArray(m.shards) || !m.checksums) return false;
  if (m.shards.length !== Math.ceil(m.card_count / m.shard_size)) return false;
  return m.shards.every((shard, index) => {
    const count = Math.min(m.shard_size, m.card_count - index * m.shard_size);
    return shard?.name === String(index).padStart(6, "0") && shard.count === count &&
      Number.isInteger(shard.bytes) && typeof shard.sha256 === "string";
  });
}

async function loadLegacy(store: CatalogStore, entry: Entry): Promise<LegacyBase | null> {
  return memoize(entry.legacy, (p) => void (entry.legacy = p), async () => {
    const cards = await readJson<Card[]>(store, "cards:all");
    if (!Array.isArray(cards)) return null;
    const byId = new Map<string, Card>();
    for (const card of cards) byId.set(card.id, card);
    return { kind: "legacy", cards, byId, searchTexts: legacySearchTexts(cards) };
  });
}

async function loadBase(store: CatalogStore, entry: Entry): Promise<Base | null> {
  return memoize(entry.base, (p) => void (entry.base = p), async () => {
    const manifest = await readJson<Manifest>(store, MANIFEST_KEY);
    if (!validManifest(manifest)) return null;
    const positions = new Map<string, number>();
    manifest.ids.forEach((id, position) => positions.set(id, position));
    if (positions.size !== manifest.ids.length) return null;
    return {
      kind: "sharded", manifest, positions, indexes: new Map(), issuers: new Map(), searchIndex: null,
      shards: manifest.shards.map(() => ({ promise: null, shard: null })),
    };
  });
}

async function loadShard(store: CatalogStore, base: ShardedBase, index: number): Promise<Card[] | null> {
  const state = base.shards[index];
  if (state.shard) return state.shard;
  return memoize(state.promise, (p) => void (state.promise = p), async () => {
    const meta = base.manifest.shards[index];
    const shard = await readChecked<Card[]>(store, `catalog/v1/shard/${meta.name}`, meta.sha256, meta.bytes);
    if (!Array.isArray(shard) || shard.length !== meta.count) return null;
    const start = index * base.manifest.shard_size;
    for (let offset = 0; offset < shard.length; offset++) {
      if (shard[offset]?.id !== base.manifest.ids[start + offset]) return null;
    }
    state.shard = shard;
    return shard;
  });
}

async function hydratePositions(store: CatalogStore, base: ShardedBase, positions: number[]): Promise<Card[] | null> {
  const size = base.manifest.shard_size;
  const shardIndexes = [...new Set(positions.map((p) => Math.floor(p / size)))];
  const shards = await Promise.all(shardIndexes.map((index) => loadShard(store, base, index)));
  if (shards.some((shard) => !shard)) return null;
  return positions.map((p) => base.shards[Math.floor(p / size)].shard![p % size]);
}

async function rawIndexValues(store: CatalogStore, base: ShardedBase, field: string): Promise<Record<string, number[]> | null> {
  const raw = field === "status"
    ? await readChecked<Record<string, string[]>>(
      store, "catalog/v1/index/status", base.manifest.checksums["index/status"])
    : await readJson<Record<string, string[]>>(store, LEGACY_INDEX_KEYS[field]);
  return positionsFromIds(raw, base.positions);
}

async function loadIndexValues(store: CatalogStore, base: ShardedBase, field: string): Promise<Record<string, number[]> | null> {
  return memoize(base.indexes.get(field) ?? null, (p) => {
    if (p) base.indexes.set(field, p); else base.indexes.delete(field);
  }, () => rawIndexValues(store, base, field));
}

async function plannerIndexes(store: CatalogStore, base: ShardedBase, filters: CardFilters): Promise<ExactIndexes | null> {
  const entries = await Promise.all(
    activeIndexFields(filters).map(async (field) =>
      [field, await loadIndexValues(store, base, field)] as const
    ));
  const out: ExactIndexes = {};
  for (const [field, values] of entries) {
    if (!values) return null;
    out[field] = values;
  }
  return out;
}

async function loadSearchIndex(store: CatalogStore, base: ShardedBase): Promise<CompactSearchDocs | null> {
  return memoize(base.searchIndex, (p) => void (base.searchIndex = p), async () => {
    const raw = await readChecked<Array<{ id: string; text: string }>>(
      store, "catalog/v1/search-docs", base.manifest.checksums["search-docs"]);
    return raw ? buildCompactSearchIndex(raw, base.manifest.ids) : null;
  });
}

function legacyPage(legacy: LegacyBase, positions: number[], page: Page): CardsPage {
  return {
    loaded: true, total: positions.length,
    cards: positions.slice(page.offset, page.offset + page.limit).map((p) => legacy.cards[p]),
  };
}

function entryContext(store: CatalogStore, cacheKey: object, ttl: number) {
  return { store, entry: entryFor(cacheKey, ttl) };
}

export async function readMeta(store: CatalogStore, cacheKey: object, ttl: number): Promise<Meta | null> {
  const { entry } = entryContext(store, cacheKey, ttl);
  return memoize(entry.meta, (p) => void (entry.meta = p), () => readJson<Meta>(store, "meta"));
}

export async function readCardById(store: CatalogStore, cacheKey: object, ttl: number, id: string): Promise<CardResult> {
  const { entry } = entryContext(store, cacheKey, ttl);
  const base = await loadBase(store, entry);
  if (base?.kind === "sharded") {
    const position = base.positions.get(id);
    if (position === undefined) return { loaded: true, card: null };
    const cards = await hydratePositions(store, base, [position]);
    if (cards) return { loaded: true, card: cards[0] };
  }
  const legacy = await loadLegacy(store, entry);
  return { loaded: !!legacy, card: legacy?.byId.get(id) ?? null };
}

async function loadDisplayIssuerPositions(store: CatalogStore, base: ShardedBase, issuer: string): Promise<number[] | null> {
  const key = issuer.toLowerCase();
  return memoize(base.issuers.get(key) ?? null, (p) => {
    if (p) base.issuers.set(key, p); else base.issuers.delete(key);
  }, async () => {
    const search = await loadSearchIndex(store, base);
    if (!search) return null;
    const candidates = exactIssuerCandidates(search, issuer);
    if (!candidates) return null;
    const cards = await hydratePositions(store, base, candidates);
    if (!cards) return null;
    return candidates.filter((_, index) => cards[index].issuer.toLowerCase() === key);
  });
}

async function plannerIndexesWithIssuer(store: CatalogStore, base: ShardedBase, filters: CardFilters): Promise<ExactIndexes | null> {
  if (!filters.issuer) return plannerIndexes(store, base, filters);
  const issuerPositions = await loadDisplayIssuerPositions(store, base, filters.issuer);
  if (!issuerPositions) return null;
  const indexes = await plannerIndexes(store, base, { ...filters, issuer: null });
  if (!indexes) return null;
  indexes.issuer = { [filters.issuer.toLowerCase()]: issuerPositions };
  return indexes;
}


export async function readCardPage(store: CatalogStore, cacheKey: object, ttl: number, filters: CardFilters, page: Page): Promise<CardsPage> {
  const { entry } = entryContext(store, cacheKey, ttl);
  const base = await loadBase(store, entry);
  if (base?.kind === "sharded") {
    const indexes = await plannerIndexesWithIssuer(store, base, filters);
    if (indexes) {
      const plan = planList(base.manifest.card_count, filters, indexes, page);
      const cards = await hydratePositions(store, base, plan.positions);
      if (cards) return { loaded: true, total: plan.total, cards };
    }
  }
  const legacy = await loadLegacy(store, entry);
  if (!legacy) return { loaded: false, total: 0, cards: [] };
  return legacyPage(legacy, legacyFilterPositions(legacy.cards, filters), page);
}

export async function readSearchPage(store: CatalogStore, cacheKey: object, ttl: number, q: string, filters: CardFilters, page: Page): Promise<CardsPage> {
  const { entry } = entryContext(store, cacheKey, ttl);
  const base = await loadBase(store, entry);
  if (base?.kind === "sharded") {
    const [indexes, search] = await Promise.all([
      plannerIndexesWithIssuer(store, base, filters),
      loadSearchIndex(store, base),
    ]);
    if (indexes && search) {
      const plan = planSearch(base.manifest.card_count, q, filters, indexes, search, page);
      const cards = await hydratePositions(store, base, plan.positions);
      if (cards) return { loaded: true, total: plan.total, cards };
    }
  }
  const legacy = await loadLegacy(store, entry);
  if (!legacy) return { loaded: false, total: 0, cards: [] };
  const positions = legacySearchPositions(legacy.cards, legacy.searchTexts, q, filters);
  return legacyPage(legacy, positions, page);
}

async function readLegacyIndex(store: CatalogStore, entry: Entry, key: string): Promise<Record<string, string[]> | null> {
  return memoize(entry.legacyIndexes.get(key) ?? null, (p) => {
    if (p) entry.legacyIndexes.set(key, p); else entry.legacyIndexes.delete(key);
  }, () => readJson<Record<string, string[]>>(store, key));
}

export async function readPublicIndex(store: CatalogStore, cacheKey: object, ttl: number, name: string): Promise<Record<string, string[]> | null> {
  const { entry } = entryContext(store, cacheKey, ttl);
  const base = await loadBase(store, entry);
  if (base?.kind === "sharded") {
    const field = name === "issuer" ? "issuer_id" : name;
    const values = await loadIndexValues(store, base, field);
    if (values) {
      return Object.fromEntries(Object.entries(values).map(([value, positions]) => [
        value, positions.map((position) => base.manifest.ids[position]),
      ]));
    }
  }
  return readLegacyIndex(store, entry, LEGACY_INDEX_KEYS[name === "issuer" ? "issuer_id" : name]);
}
