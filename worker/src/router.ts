/**
 * Pure request router shared by the Cloudflare Worker adapter
 * (`worker/src/index.ts`) and the Node contract-test adapter
 * (`scripts/export-handler.ts`). Everything platform-specific (KV, Cache API,
 * rate limiting) enters through the minimal CatalogStore / RateLimiter
 * interfaces below.
 */
import {
  DEFAULT_CARD_IMAGE_PATH,
  defaultCardImageUrl,
  withDefaultCardImage,
  withDefaultCardImages,
} from "./card-image.ts";
import { hasClientIdentification } from "./client-id.ts";
import {
  DEFAULT_CARD_CONTENT_TYPE,
  DEFAULT_CARD_WEBP_BASE64,
} from "./default-card-asset.ts";
import {
  compileSearchQuery,
  matchCompiledSearch,
  searchText,
} from "./search.ts";
import type { Card, Meta } from "./types.ts";

/** Decoded once at module load instead of per request. */
const DEFAULT_CARD_BYTES = Uint8Array.from(
  atob(DEFAULT_CARD_WEBP_BASE64),
  (c) => c.charCodeAt(0),
);

export interface CatalogStore {
  getJson<T>(key: string): Promise<T | null>;
}

export type RateLimitOutcome = {
  ok: boolean;
  retryAfter?: number;
  remainingMinute: number;
  remainingDay: number;
};

export interface RateLimiter {
  check(
    request: Request,
    perMinute: number,
    perDay: number,
  ): Promise<RateLimitOutcome>;
}

export interface ResponseCache {
  match(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
}

export interface RouterConfig {
  mode: string;
  requireClientId: boolean;
  rateLimitEnabled: boolean;
  perMinute: number;
  perDay: number;
  cacheMaxAge: number;
}

export interface RouterDeps {
  store: CatalogStore;
  /** Stable token the isolate catalog cache is keyed on (e.g. the KV instance). */
  cacheKey?: object;
  rateLimiter?: RateLimiter;
  responseCache?: ResponseCache;
  waitUntil?: (p: Promise<unknown>) => void;
  config: RouterConfig;
}

export function json(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

export function errorBody(
  error: string,
  message: string,
  extra: Record<string, unknown> = {},
) {
  return { error, message, ...extra };
}

export function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  if (headers.has("ETag")) {
    headers.set("Access-Control-Expose-Headers", "ETag");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function preflightResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "X-Client-Name",
      "Access-Control-Max-Age": "86400",
    },
  });
}

function defaultCardAssetResponse(): Response {
  return new Response(DEFAULT_CARD_BYTES, {
    status: 200,
    headers: {
      "Content-Type": DEFAULT_CARD_CONTENT_TYPE,
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}

export type CardFilters = {
  country: string | null;
  issuer: string | null;
  issuerId: string | null;
  network: string | null;
  networkTier: string | null;
  status: string | null;
};

/** Hoisted filter parsing: parse the URL once per request, not once per card. */
export function parseFilters(url: URL): CardFilters {
  return {
    country: url.searchParams.get("country"),
    issuer: url.searchParams.get("issuer"),
    issuerId: url.searchParams.get("issuer_id"),
    network: url.searchParams.get("network"),
    networkTier: url.searchParams.get("network_tier"),
    status: url.searchParams.get("status"),
  };
}

export function matchesFilters(card: Card, filters: CardFilters): boolean {
  if (filters.country && card.country !== filters.country) return false;
  if (
    filters.issuer &&
    card.issuer.toLowerCase() !== filters.issuer.toLowerCase()
  )
    return false;
  if (filters.issuerId && card.issuer_id !== filters.issuerId) return false;
  if (filters.network && card.network !== filters.network) return false;
  if (filters.networkTier && card.network_tier !== filters.networkTier)
    return false;
  if (filters.status && card.status !== filters.status) return false;
  return true;
}

export function parsePagination(url: URL): { limit: number; offset: number } {
  let limit = Number(url.searchParams.get("limit") ?? "50");
  let offset = Number(url.searchParams.get("offset") ?? "0");
  if (!Number.isFinite(limit) || limit < 1) limit = 50;
  if (limit > 100) limit = 100;
  if (!Number.isFinite(offset) || offset < 0) offset = 0;
  return { limit, offset };
}

type CachedCatalog = {
  expires: number;
  /** In-flight or settled cards:all load; concurrent requests await the same one. */
  cardsLoad: Promise<void> | null;
  cards: Card[] | null;
  byId: Map<string, Card> | null;
  searchTexts: string[] | null;
  metaLoad: Promise<void> | null;
  meta: Meta | null;
  indexes: Map<string, Promise<Record<string, string[]> | null>>;
};

/**
 * Isolate-level TTL cache of the catalog, keyed per store instance so separate
 * KV namespaces never share entries. cards:all is read and JSON.parsed at most
 * once per TTL window per isolate; byId and per-card searchText strings are
 * derived once alongside it.
 */
let catalogCache = new WeakMap<object, CachedCatalog>();

/** Test isolation helper: drop every cached catalog entry. */
export function clearCatalogCache(): void {
  catalogCache = new WeakMap();
}

function catalogEntry(
  cacheKey: object,
  ttlSeconds: number,
): CachedCatalog {
  const now = Date.now();
  let hit = catalogCache.get(cacheKey);
  if (!hit || hit.expires <= now) {
    hit = {
      expires: now + ttlSeconds * 1000,
      cardsLoad: null,
      cards: null,
      byId: null,
      searchTexts: null,
      metaLoad: null,
      meta: null,
      indexes: new Map(),
    };
    catalogCache.set(cacheKey, hit);
  }
  return hit;
}

/**
 * Share one in-flight load per catalog entry. A rejected load is dropped so the
 * next request retries instead of serving the failure until the TTL expires.
 */
function memoize<T>(
  current: Promise<T> | null,
  set: (p: Promise<T> | null) => void,
  load: () => Promise<T>,
): Promise<T> {
  if (current) return current;
  const pending = load();
  set(pending);
  pending.catch(() => set(null));
  return pending;
}

function ensureCards(
  store: CatalogStore,
  catalog: CachedCatalog,
): Promise<void> {
  return memoize(
    catalog.cardsLoad,
    (p) => {
      catalog.cardsLoad = p;
    },
    async () => {
      const cards = await store.getJson<Card[]>("cards:all");
      if (!cards) return;
      const byId = new Map<string, Card>();
      const searchTexts = new Array<string>(cards.length);
      for (let i = 0; i < cards.length; i++) {
        byId.set(cards[i].id, cards[i]);
        searchTexts[i] = searchText(cards[i]);
      }
      catalog.cards = cards;
      catalog.byId = byId;
      catalog.searchTexts = searchTexts;
    },
  );
}

function ensureMeta(
  store: CatalogStore,
  catalog: CachedCatalog,
): Promise<void> {
  return memoize(
    catalog.metaLoad,
    (p) => {
      catalog.metaLoad = p;
    },
    async () => {
      catalog.meta = await store.getJson<Meta>("meta");
    },
  );
}

function loadIndex(
  store: CatalogStore,
  catalog: CachedCatalog,
  key: string,
): Promise<Record<string, string[]> | null> {
  return memoize(
    catalog.indexes.get(key) ?? null,
    (p) => {
      if (p) catalog.indexes.set(key, p);
      else catalog.indexes.delete(key);
    },
    () => store.getJson<Record<string, string[]>>(key),
  );
}

/**
 * Full request pipeline: CORS preflight, method rejection, health and asset
 * shortcuts, per-colo response cache, client-id gate, rate limiting and the
 * catalog routes. CORS is applied to every egress response.
 */
export async function handleRequest(
  request: Request,
  deps: RouterDeps,
): Promise<Response> {
  if (request.method === "OPTIONS") {
    return preflightResponse();
  }
  return withCors(await routeRequest(request, deps));
}

async function routeRequest(
  request: Request,
  deps: RouterDeps,
): Promise<Response> {
  const { config, store } = deps;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (request.method !== "GET") {
    return json(errorBody("bad_request", "Only GET is supported"), 405, {
      "Cache-Control": "no-store",
    });
  }

  if (path === "/v1/health" || path === "/health") {
    return json({ ok: true, mode: config.mode, service: "opencard-db" });
  }

  if (path === DEFAULT_CARD_IMAGE_PATH) {
    return defaultCardAssetResponse();
  }

  if (!path.startsWith("/v1")) {
    return json(
      errorBody("not_found", "Not found. API is under /v1/."),
      404,
      { "Cache-Control": "no-store" },
    );
  }

  if (deps.responseCache) {
    const cached = await deps.responseCache.match(request.url);
    if (cached) return cached;
  }

  const response = await buildCatalogResponse(request, deps, url, path);
  if (response.status === 200 && deps.responseCache) {
    const put = deps.responseCache.put(request.url, response.clone());
    if (deps.waitUntil) {
      deps.waitUntil(put);
    } else {
      await put;
    }
  }
  return response;
}

async function buildCatalogResponse(
  request: Request,
  deps: RouterDeps,
  url: URL,
  path: string,
): Promise<Response> {
  const { config, store } = deps;

  if (config.requireClientId && !hasClientIdentification(request)) {
    return json(
      errorBody(
        "client_identification_required",
        "Provide a meaningful User-Agent or X-Client-Name identifying your application. Production traffic must self-host.",
        {
          docs: "https://github.com/thedavidweng/opencard-db/blob/main/docs/api.md",
        },
      ),
      400,
      { "Cache-Control": "no-store" },
    );
  }

  let rateHeaders: Record<string, string> = {};
  if (config.rateLimitEnabled && deps.rateLimiter) {
    const rl = await deps.rateLimiter.check(
      request,
      config.perMinute,
      config.perDay,
    );
    rateHeaders = {
      "X-RateLimit-Limit-Minute": String(config.perMinute),
      "X-RateLimit-Limit-Day": String(config.perDay),
      "X-RateLimit-Remaining-Minute": String(rl.remainingMinute),
      "X-RateLimit-Remaining-Day": String(rl.remainingDay),
    };
    if (!rl.ok) {
      return json(
        errorBody(
          "rate_limit_exceeded",
          "Rate limit exceeded on the free public instance. Self-host for production use.",
          { retry_after: rl.retryAfter ?? 60 },
        ),
        429,
        {
          ...rateHeaders,
          "Retry-After": String(rl.retryAfter ?? 60),
          "Cache-Control": "no-store",
        },
      );
    }
  }

  const cacheHeaders = {
    ...rateHeaders,
    "Cache-Control": `public, max-age=${config.cacheMaxAge}, stale-while-revalidate=3600`,
  };
  const notLoaded = (what: string) =>
    json(errorBody("not_found", `${what} not loaded. Deploy indexes to KV.`), 404, {
      "Cache-Control": "no-store",
      ...rateHeaders,
    });

  const origin = url.origin;
  const ttl = Math.min(config.cacheMaxAge, 60);
  const catalog = catalogEntry(deps.cacheKey ?? store, ttl);

  if (path === "/v1/meta") {
    await ensureMeta(store, catalog);
    if (!catalog.meta) return notLoaded("Meta");
    return json(
      { ...catalog.meta, default_card_image: defaultCardImageUrl(origin) },
      200,
      cacheHeaders,
    );
  }

  if (path === "/v1/cards") {
    await ensureCards(store, catalog);
    if (!catalog.cards) return notLoaded("Catalog");
    const filters = parseFilters(url);
    const filtered = catalog.cards.filter((c) => matchesFilters(c, filters));
    const { limit, offset } = parsePagination(url);
    const data = withDefaultCardImages(
      filtered.slice(offset, offset + limit),
      origin,
    );
    return json(
      { total: filtered.length, limit, offset, data },
      200,
      cacheHeaders,
    );
  }

  const cardMatch = path.match(/^\/v1\/cards\/([^/]+)$/);
  if (cardMatch) {
    await ensureCards(store, catalog);
    const id = decodeURIComponent(cardMatch[1]);
    const card = catalog.byId?.get(id);
    if (!card) {
      return json(errorBody("not_found", `Card not found: ${id}`), 404, {
        "Cache-Control": "no-store",
        ...rateHeaders,
      });
    }
    return json(withDefaultCardImage(card, origin), 200, cacheHeaders);
  }

  if (path === "/v1/search") {
    await ensureCards(store, catalog);
    if (!catalog.cards || !catalog.searchTexts) return notLoaded("Catalog");
    const q = url.searchParams.get("q")?.trim() ?? "";
    const filters = parseFilters(url);
    const compiled = q ? compileSearchQuery(q) : null;
    const filtered: Card[] = [];
    if (!q || compiled) {
      for (let i = 0; i < catalog.cards.length; i++) {
        const card = catalog.cards[i];
        if (!matchesFilters(card, filters)) continue;
        if (compiled && !matchCompiledSearch(catalog.searchTexts[i], compiled))
          continue;
        filtered.push(card);
      }
    }
    const { limit, offset } = parsePagination(url);
    const data = withDefaultCardImages(
      filtered.slice(offset, offset + limit),
      origin,
    );
    return json(
      { total: filtered.length, limit, offset, data, q: q || null },
      200,
      cacheHeaders,
    );
  }

  const indexMatch = path.match(/^\/v1\/indexes\/([^/]+)$/);
  if (indexMatch) {
    const name = indexMatch[1];
    const keyMap: Record<string, string> = {
      country: "index:country",
      issuer: "index:issuer",
      network: "index:network",
      network_tier: "index:network_tier",
    };
    const key = Object.prototype.hasOwnProperty.call(keyMap, name)
      ? keyMap[name]
      : undefined;
    if (!key) {
      return json(
        errorBody(
          "bad_request",
          "Unknown index. Use country|issuer|network|network_tier.",
        ),
        400,
        { "Cache-Control": "no-store", ...rateHeaders },
      );
    }
    const index = await loadIndex(store, catalog, key);
    if (!index) {
      return json(errorBody("not_found", "Index not loaded."), 404, {
        "Cache-Control": "no-store",
        ...rateHeaders,
      });
    }
    return json(index, 200, cacheHeaders);
  }

  return json(errorBody("not_found", "Not found"), 404, {
    "Cache-Control": "no-store",
    ...rateHeaders,
  });
}

export { hasClientIdentification };
