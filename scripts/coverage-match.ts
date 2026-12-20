const STOPWORDS = new Set(["the", "card", "credit", "from", "by", "a", "an", "of", "cards"]);

export function normName(s: string): string {
  return (s || "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[®™©]/g, "")
    .replace(/[^a-z0-9一-鿿 ]+/g, " ")
    .split(/\s+/)
    .filter((t) => t && !STOPWORDS.has(t))
    .join(" ");
}

const ISSUER_ALIAS: Record<string, string> = {
  "american express": "amex",
  "bank of america": "bank-of-america",
  "capital one": "capital-one",
  "us bank": "us-bank",
  "u.s. bank": "us-bank",
  "wells fargo": "wells-fargo",
  "first national bank of omaha": "fnbo",
  "goldman sachs": "goldman-sachs",
  "jpmorgan chase": "chase",
  citibank: "citi",
};

export function normIssuer(s: string): string {
  const n = (s || "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/[^a-z. ]+/g, "")
    .trim();
  return ISSUER_ALIAS[n] ?? n.replace(/\./g, "").replace(/ +/g, "-");
}

export type LocalCard = { id: string; nameTokens: Set<string>; issuerId: string };
export type CoverageResult = { covered: boolean; nearest: string | null; score: number };

type IndexedLocalCard = {
  id: string;
  issuerId: string;
  unionTokens: Set<string>;
  unionSize: number;
};

export type CoverageMatchIndex = {
  entries: IndexedLocalCard[];
  postings: Map<string, number[]>;
  issuerCandidates: Map<string, Set<number>>;
  overlapCounts: Uint16Array;
  candidateStamps: Uint32Array;
  candidateStamp: number;
};

export function createCoverageMatchIndex(locals: LocalCard[]): CoverageMatchIndex {
  const entries = locals.map((card) => {
    const unionTokens = new Set([...card.nameTokens, ...card.id.split("-")]);
    return {
      id: card.id,
      issuerId: card.issuerId,
      unionTokens,
      unionSize: unionTokens.size,
    };
  });
  const postings = new Map<string, number[]>();
  entries.forEach((entry, index) => {
    for (const token of entry.unionTokens) {
      const list = postings.get(token);
      if (list) list.push(index);
      else postings.set(token, [index]);
    }
  });
  return {
    entries,
    postings,
    issuerCandidates: new Map(),
    overlapCounts: new Uint16Array(entries.length),
    candidateStamps: new Uint32Array(entries.length),
    candidateStamp: 0,
  };
}

function issuerMatches(issuer: string, entry: IndexedLocalCard): boolean {
  return Boolean(issuer) &&
    (issuer === entry.issuerId || issuer.includes(entry.issuerId) || entry.issuerId.includes(issuer) || entry.id.includes(issuer));
}

function issuerCandidatesFor(index: CoverageMatchIndex, issuer: string): Set<number> {
  const cached = index.issuerCandidates.get(issuer);
  if (cached) return cached;
  const candidates = new Set<number>();
  if (issuer) {
    index.entries.forEach((entry, entryIndex) => {
      if (issuerMatches(issuer, entry)) candidates.add(entryIndex);
    });
  }
  index.issuerCandidates.set(issuer, candidates);
  return candidates;
}

function candidateIndexes(index: CoverageMatchIndex, tokens: Set<string>, issuer: string): number[] {
  if (index.candidateStamp === 0xffffffff) {
    index.candidateStamps.fill(0);
    index.candidateStamp = 0;
  }
  index.candidateStamp += 1;
  const stamp = index.candidateStamp;
  const candidates: number[] = [];
  const add = (entryIndex: number, overlap: boolean): void => {
    if (index.candidateStamps[entryIndex] !== stamp) {
      index.candidateStamps[entryIndex] = stamp;
      index.overlapCounts[entryIndex] = 0;
      candidates.push(entryIndex);
    }
    if (overlap) index.overlapCounts[entryIndex] += 1;
  };
  for (const token of tokens) {
    for (const entryIndex of index.postings.get(token) ?? []) add(entryIndex, true);
  }
  for (const entryIndex of issuerCandidatesFor(index, issuer)) add(entryIndex, false);
  return candidates.sort((a, b) => a - b);
}

export function matchCoverage(name: string, issuer: string, index: CoverageMatchIndex): CoverageResult {
  const tokens = new Set(normName(name).split(" ").filter(Boolean));
  const normalizedIssuer = normIssuer(issuer);
  let best = 0;
  let nearest: string | null = null;
  if (tokens.size === 0) return { covered: false, nearest, score: 0 };
  const issuerCandidates = issuerCandidatesFor(index, normalizedIssuer);
  for (const entryIndex of candidateIndexes(index, tokens, normalizedIssuer)) {
    const entry = index.entries[entryIndex];
    const intersection = index.overlapCounts[entryIndex];
    const union = tokens.size + entry.unionSize - intersection;
    const jaccard = union ? intersection / union : 0;
    const contains = intersection === tokens.size;
    const issuerOk = issuerCandidates.has(entryIndex);
    const score = contains && issuerOk ? 1 : jaccard + (issuerOk ? 0.2 : 0);
    if (score > best) {
      best = score;
      nearest = entry.id;
    }
  }
  return { covered: best >= 0.62, nearest, score: Math.round(best * 100) / 100 };
}

const indexCache = new WeakMap<LocalCard[], CoverageMatchIndex>();

export function coverageIndexFor(locals: LocalCard[]): CoverageMatchIndex {
  const cached = indexCache.get(locals);
  if (cached) return cached;
  const index = createCoverageMatchIndex(locals);
  indexCache.set(locals, index);
  return index;
}

export function isCovered(name: string, issuer: string, locals: LocalCard[]): CoverageResult {
  return matchCoverage(name, issuer, coverageIndexFor(locals));
}
