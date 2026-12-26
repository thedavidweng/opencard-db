import { compileSearchQuery, matchCompiledSearch, searchText } from "./search.ts";
import type { Card } from "./types.ts";

export type Page = { limit: number; offset: number };

export type CardFilters = {
  country: string | null;
  issuer: string | null;
  issuerId: string | null;
  network: string | null;
  networkTier: string | null;
  status: string | null;
};

export type ExactIndexes = Record<string, Record<string, number[]>>;

export type CompactSearchDocs = {
  docs: string[];
  words: string[];
  postings: number[][];
};

export type Selection = {
  positions: number[];
  total: number;
};

const FILTER_FIELDS: Array<[keyof CardFilters, string]> = [
  ["country", "country"],
  ["issuer", "issuer"],
  ["issuerId", "issuer_id"],
  ["network", "network"],
  ["networkTier", "network_tier"],
  ["status", "status"],
];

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

export function parsePagination(url: URL): Page {
  let limit = Number(url.searchParams.get("limit") ?? "50");
  let offset = Number(url.searchParams.get("offset") ?? "0");
  if (!Number.isFinite(limit) || limit < 1) limit = 50;
  if (limit > 100) limit = 100;
  if (!Number.isFinite(offset) || offset < 0) offset = 0;
  return { limit, offset };
}

export function matchesFilters(card: Card, filters: CardFilters): boolean {
  if (filters.country && card.country !== filters.country) return false;
  if (filters.issuer && card.issuer.toLowerCase() !== filters.issuer.toLowerCase())
    return false;
  if (filters.issuerId && card.issuer_id !== filters.issuerId) return false;
  if (filters.network && card.network !== filters.network) return false;
  if (filters.networkTier && card.network_tier !== filters.networkTier) return false;
  if (filters.status && card.status !== filters.status) return false;
  return true;
}

function filterValue(field: string, value: string): string {
  return field === "issuer" ? value.toLowerCase() : value;
}

export function activeIndexFields(filters: CardFilters): string[] {
  const fields: string[] = [];
  for (const [filterKey, field] of FILTER_FIELDS) {
    if (filters[filterKey]) fields.push(field);
  }
  return fields;
}

function exactFilterSets(filters: CardFilters, indexes: ExactIndexes): number[][] {
  const sets: number[][] = [];
  for (const [filterKey, field] of FILTER_FIELDS) {
    const value = filters[filterKey];
    if (!value) continue;
    const index = indexes[field];
    const key = filterValue(field, value);
    sets.push(index && Object.prototype.hasOwnProperty.call(index, key) ? index[key] : []);
  }
  return sets;
}

function lowerBoundFrom(values: number[], target: number, start: number): number {
  let low = start, high = values.length, span = 1;
  if (low >= high || values[low] >= target) return low;
  while (low + span < high && values[low + span] < target) {
    low += span;
    span *= 2;
  }
  high = Math.min(high, low + span);
  for (low++; low < high;) {
    const middle = (low + high) >>> 1;
    if (values[middle] < target) low = middle + 1;
    else high = middle;
  }
  return low;
}

function intersectSorted(left: number[], right: number[]): number[] {
  const needles = left.length <= right.length ? left : right;
  const haystack = left.length <= right.length ? right : left;
  const out: number[] = [];
  for (let offset = 0, previous = Number.NaN, index = 0; index < needles.length; index++) {
    const value = needles[index];
    if (value === previous) continue;
    previous = value;
    offset = lowerBoundFrom(haystack, value, offset);
    if (offset >= haystack.length) break;
    if (haystack[offset] !== value) continue;
    out.push(value);
    offset++;
  }
  return out;
}

export function intersectPositions(sets: number[][]): number[] {
  if (sets.length === 0) return [];
  let shortest = 0;
  for (let index = 1; index < sets.length; index++) {
    if (sets[index].length < sets[shortest].length) shortest = index;
  }
  let out = sets[shortest];
  for (let index = 0; index < sets.length && out.length > 0; index++) {
    if (index !== shortest) out = intersectSorted(out, sets[index]);
  }
  return out;
}

function candidatePositions(filters: CardFilters, indexes: ExactIndexes): number[] | null {
  const sets = exactFilterSets(filters, indexes);
  if (sets.length === 0) return null;
  return intersectPositions(sets);
}

function paginate(candidates: number[] | null, totalCount: number, page: Page): Selection {
  const total = candidates?.length ?? totalCount;
  const start = Math.trunc(page.offset);
  const end = Math.min(total, Math.trunc(page.offset + page.limit));
  const positions: number[] = [];
  for (let position = start; position < end; position++) {
    positions.push(candidates ? candidates[position] : position);
  }
  return { positions, total };
}

export function exactCandidatePositions(filters: CardFilters, indexes: ExactIndexes): number[] | null {
  return candidatePositions(filters, indexes);
}

function exactWordPositions(search: CompactSearchDocs, token: string): number[] {
  const index = lowerBound(search.words, token);
  return search.words[index] === token ? search.postings[index] : [];
}

export function exactIssuerCandidates(search: CompactSearchDocs, issuer: string): number[] | null {
  const compiled = compileSearchQuery(issuer);
  if (!compiled) return null;
  const positions = intersectPositions(compiled.tokens.map((token) => exactWordPositions(search, token)));
  const phrase = ` ${compiled.tokens.join(" ")} `;
  return positions.filter((position) => ` ${search.docs[position]} `.includes(phrase));
}

export function planList(totalCount: number, filters: CardFilters, indexes: ExactIndexes, page: Page): Selection {
  return paginate(candidatePositions(filters, indexes), totalCount, page);
}

function lowerBound(words: string[], target: string): number {
  let low = 0;
  let high = words.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (words[middle] < target) low = middle + 1;
    else high = middle;
  }
  return low;
}

function asciiPrefixPositions(search: CompactSearchDocs, token: string): number[] {
  const first = lowerBound(search.words, token);
  const end = lowerBound(search.words, `${token}\uffff`);
  if (end === first) return [];
  if (end - first === 1) return search.postings[first] ?? [];
  const matches = new Set<number>();
  for (let wordIndex = first; wordIndex < end; wordIndex++) {
    for (const position of search.postings[wordIndex] ?? []) matches.add(position);
  }
  return [...matches].sort((a, b) => a - b);
}

function substringPositions(search: CompactSearchDocs, token: string): number[] {
  const matches: number[] = [];
  for (let position = 0; position < search.docs.length; position++) {
    if (search.docs[position].includes(token)) matches.push(position);
  }
  return matches;
}

function searchCandidates(q: string, search: CompactSearchDocs): number[] | null {
  const compiled = compileSearchQuery(q);
  if (!compiled) return q.trim() ? [] : null;
  const sets = compiled.tokens.map((token) =>
    /[^\x00-\x7f]/.test(token)
      ? substringPositions(search, token)
      : asciiPrefixPositions(search, token));
  return intersectPositions(sets);
}

export function planSearch(totalCount: number, q: string, filters: CardFilters, indexes: ExactIndexes, search: CompactSearchDocs, page: Page): Selection {
  const textMatches = searchCandidates(q, search);
  const exactMatches = candidatePositions(filters, indexes);
  let combined: number[] | null;
  if (textMatches === null) combined = exactMatches;
  else if (exactMatches === null) combined = textMatches;
  else combined = intersectPositions([textMatches, exactMatches]);
  return paginate(combined, totalCount, page);
}

export function positionsFromIds(values: unknown, positions: Map<string, number>): Record<string, number[]> | null {
  if (!values || typeof values !== "object" || Array.isArray(values)) return null;
  const out: Record<string, number[]> = {};
  for (const [key, ids] of Object.entries(values as Record<string, unknown>)) {
    if (!Array.isArray(ids)) return null;
    const mapped: number[] = [];
    for (const id of ids) {
      if (typeof id !== "string") return null;
      const position = positions.get(id);
      if (position === undefined) return null;
      mapped.push(position);
    }
    out[key] = mapped.sort((a, b) => a - b);
    for (let i = 1; i < out[key].length; i++) {
      if (out[key][i - 1] === out[key][i]) return null;
    }
  }
  return out;
}

export function buildCompactSearchIndex(
  raw: Array<{ id: string; text: string }>,
  ids: string[]): CompactSearchDocs | null {
  if (!Array.isArray(raw) || raw.length !== ids.length) return null;
  const postingsByWord = new Map<string, number[]>();
  const docs: string[] = [];
  for (let position = 0; position < raw.length; position++) {
    const doc = raw[position];
    if (doc?.id !== ids[position] || typeof doc.text !== "string") return null;
    docs.push(doc.text);
    for (const word of doc.text.split(" ")) {
      if (!word) continue;
      const postings = postingsByWord.get(word);
      if (!postings) postingsByWord.set(word, [position]);
      else if (postings[postings.length - 1] !== position) postings.push(position);
    }
  }
  const words = [...postingsByWord.keys()].sort();
  return { docs, words, postings: words.map((word) => postingsByWord.get(word)!) };
}

export function legacyFilterPositions(cards: Card[], filters: CardFilters): number[] {
  const positions: number[] = [];
  for (let i = 0; i < cards.length; i++) {
    if (matchesFilters(cards[i], filters)) positions.push(i);
  }
  return positions;
}

export function legacySearchPositions(
  cards: Card[],
  searchTexts: string[],
  q: string,
  filters: CardFilters): number[] {
  const compiled = q ? compileSearchQuery(q) : null;
  const positions: number[] = [];
  if (q && !compiled) return positions;
  for (let i = 0; i < cards.length; i++) {
    if (!matchesFilters(cards[i], filters)) continue;
    if (compiled && !matchCompiledSearch(searchTexts[i], compiled)) continue;
    positions.push(i);
  }
  return positions;
}

export function legacySearchTexts(cards: Card[]): string[] {
  return cards.map((card) => searchText(card));
}
