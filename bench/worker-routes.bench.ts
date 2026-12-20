import { readFile, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import {
  clearCatalogCache,
  handleRequest,
  type RouterDeps,
} from "../worker/src/router.ts";
import { searchText } from "../worker/src/search.ts";
import type { Card } from "../worker/src/types.ts";

type Args = {
  sizes: number[];
  iterations: number;
  routes: string[];
  out: string;
  compare?: string;
};

type Stats = {
  coldMs: number;
  coldBytes: number;
  warmMeanMs: number;
  warmP95Ms: number;
  warmBytes: number;
  operations: number;
};

type BenchResults = {
  seed: number;
  iterations: number;
  generatedAt: string;
  results: Record<string, Record<string, Stats>>;
};

const COUNTRIES = ["us", "ca", "cn"];
const NETWORKS = ["visa", "mastercard", "amex"];
const TIERS = ["none", "signature", "infinite", "world_elite", "platinum"];
const STATUSES = ["active", "discontinued"];
const ROUTE_ORDER = ["point", "list", "filtered-list", "search", "mixed"];

function parseArgs(argv: string[]): Args {
  const args: Args = {
    sizes: [568],
    iterations: 100,
    routes: [...ROUTE_ORDER],
    out: "/tmp/worker-routes-after.json",
  };
  for (let i = 0; i < argv.length; i++) {
    const value = argv[++i];
    if (argv[i - 1] === "--sizes") args.sizes = value.split(",").map(Number);
    if (argv[i - 1] === "--iterations") args.iterations = Number(value);
    if (argv[i - 1] === "--routes") args.routes = value.split(",");
    if (argv[i - 1] === "--out") args.out = value;
    if (argv[i - 1] === "--compare") args.compare = value;
  }
  return args;
}

function makeCards(size: number): Card[] {
  const cards: Card[] = [];
  for (let i = 0; i < size; i++) {
    const country = COUNTRIES[i % COUNTRIES.length];
    const network = NETWORKS[i % NETWORKS.length];
    const tier = TIERS[i % TIERS.length];
    const issuerId = `issuer-${i % 97}`;
    const id = `${country}-bench-${String(i).padStart(7, "0")}`;
    cards.push({
      id,
      name: `Bench Rewards ${i % 211} ${network} ${tier}`,
      country,
      issuer: `Issuer ${i % 97}`,
      issuer_id: issuerId,
      network,
      network_tier: tier,
      status: STATUSES[i % STATUSES.length],
      annual_fee: (i % 12) * 25,
      fx_fee: (i % 4) * 0.5,
      official_url: `https://issuer-${i % 97}.example/${id}`,
      image: { url: `https://img.example/${id}.webp`, attribution: "Bench" },
      rewards: [
        { category: "travel", rate: (i % 5) + 1, unit: "points" },
        { category: "dining", rate: (i % 3) + 1, unit: "points" },
      ],
      benefits: ["bench benefit", `rotating perk ${i % 29}`],
      last_verified: "2026-01-01",
      sources: [{ url: `https://issuer-${i % 97}.example/source`, type: "official" }],
    });
  }
  return cards;
}

function exactIndexes(cards: Card[]) {
  const fields = ["country", "issuer_id", "network", "network_tier", "status", "issuer"];
  const out: Record<string, Record<string, number[]>> = {};
  for (const field of fields) out[field] = {};
  cards.forEach((card, position) => {
    for (const field of fields) {
      const raw = String(card[field] ?? "");
      const value = field === "issuer" ? raw.toLowerCase() : raw;
      (out[field][value] ??= []).push(position);
    }
  });
  return out;
}

function searchDocs(cards: Card[]) {
  const docs = cards.map((card) => searchText(card));
  const postingsByWord = new Map<string, number[]>();
  docs.forEach((doc, position) => {
    for (const word of new Set(doc.split(" ").filter(Boolean))) {
      const postings = postingsByWord.get(word) ?? [];
      postings.push(position);
      postingsByWord.set(word, postings);
    }
  });
  const words = [...postingsByWord.keys()].sort();
  return {
    version: 1,
    docs,
    words,
    postings: words.map((word) => postingsByWord.get(word)!),
  };
}

function catalogArtifacts(cards: Card[]) {
  const shardSize = 10;
  const shards = [];
  const kv = new Map<string, string>();
  for (let index = 0; index < Math.ceil(cards.length / shardSize); index++) {
    const slice = cards.slice(index * shardSize, (index + 1) * shardSize);
    const key = `catalog/v1/shards/${String(index).padStart(6, "0")}`;
    kv.set(
      key,
      JSON.stringify({
        version: 1,
        index,
        cards: slice.map((card) => JSON.stringify(card)),
      }),
    );
    shards.push({ key, count: slice.length });
  }
  const indexes = exactIndexes(cards);
  for (const [field, values] of Object.entries(indexes)) {
    kv.set(
      `catalog/v1/indexes/${field}`,
      JSON.stringify({ version: 1, field, values }),
    );
  }
  kv.set(
    "catalog/v1/manifest",
    JSON.stringify({
      version: 1,
      card_count: cards.length,
      shard_size: shardSize,
      ids: cards.map((card) => card.id),
      shards,
      index_keys: Object.keys(indexes).map((field) => `catalog/v1/indexes/${field}`),
      search_docs_key: "catalog/v1/search-docs",
    }),
  );
  kv.set("catalog/v1/search-docs", JSON.stringify(searchDocs(cards)));
  return kv;
}

function buildKv(cards: Card[]): Map<string, string> {
  const kv = catalogArtifacts(cards);
  kv.set("meta", JSON.stringify({
    schema_version: "1.0.0",
    card_count: cards.length,
    countries: COUNTRIES,
    generated_at: "2026-01-01T00:00:00.000Z",
  }));
  kv.set("cards:all", JSON.stringify(cards));
  kv.set("cards:by-id", JSON.stringify(Object.fromEntries(cards.map((c) => [c.id, c]))));
  for (const field of ["country", "issuer", "network", "network_tier"]) {
    const legacy: Record<string, string[]> = {};
    cards.forEach((card) => {
      const key = field === "issuer" ? card.issuer_id : String(card[field]);
      (legacy[key] ??= []).push(card.id);
    });
    kv.set(`index:${field}`, JSON.stringify(legacy));
  }
  return kv;
}

function queryFor(route: string, cards: Card[], iteration: number): string {
  const card = cards[(iteration * 37) % cards.length];
  if (route === "point") return `/v1/cards/${card.id}`;
  if (route === "list") return `/v1/cards?limit=50&offset=${(iteration * 50) % cards.length}`;
  if (route === "filtered-list") {
    return `/v1/cards?country=${card.country}&issuer=${encodeURIComponent(card.issuer)}&network=${card.network}&limit=50`;
  }
  if (route === "search") return `/v1/search?q=bench%20${card.network}&limit=20`;
  return "";
}

async function runRoute(
  route: string,
  cards: Card[],
  iteration: number,
  deps: RouterDeps,
): Promise<void> {
  const paths = route === "mixed"
    ? ["point", "list", "filtered-list", "search"]
    : [route];
  for (const item of paths) {
    const path = queryFor(item, cards, iteration);
    const res = await handleRequest(
      new Request(`https://bench.example${path}`, {
        headers: { "User-Agent": "OpenCardBench/1.0" },
      }),
      deps,
    );
    if (res.status !== 200) throw new Error(`${item} returned ${res.status}`);
    await res.arrayBuffer();
  }
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

async function measure(
  route: string,
  cards: Card[],
  kv: Map<string, string>,
  iterations: number,
): Promise<Stats> {
  let bytes = 0;
  const cacheKey = {};
  const deps: RouterDeps = {
    cacheKey,
    store: {
      async getJson<T>(key: string): Promise<T | null> {
        const raw = kv.get(key);
        if (!raw) return null;
        bytes += raw.length;
        return JSON.parse(raw) as T;
      },
    },
    config: {
      mode: "selfhost",
      requireClientId: false,
      rateLimitEnabled: false,
      perMinute: 30,
      perDay: 500,
      cacheMaxAge: 300,
    },
  };
  clearCatalogCache();
  bytes = 0;
  const coldStart = performance.now();
  await runRoute(route, cards, 0, deps);
  const coldMs = performance.now() - coldStart;
  const coldBytes = bytes;
  const warmTimes: number[] = [];
  let warmBytes = 0;
  for (let i = 0; i < iterations; i++) {
    bytes = 0;
    const started = performance.now();
    await runRoute(route, cards, i + 1, deps);
    warmTimes.push(performance.now() - started);
    warmBytes += bytes;
  }
  clearCatalogCache();
  return {
    coldMs,
    coldBytes,
    warmMeanMs: warmTimes.reduce((a, b) => a + b, 0) / warmTimes.length,
    warmP95Ms: percentile(warmTimes, 0.95),
    warmBytes,
    operations: iterations,
  };
}

function compareResults(before: BenchResults, after: BenchResults): string {
  const lines = ["size\troute\tcold bytes\tcold ms\twarm mean ms\twarm p95 ms"];
  for (const [size, routes] of Object.entries(after.results)) {
    for (const [route, stats] of Object.entries(routes)) {
      const old = before.results[size]?.[route];
      if (!old) continue;
      const ratio = (next: number, prev: number) => `${(prev / Math.max(next, 0.000001)).toFixed(2)}x`;
      lines.push([
        size,
        route,
        `${old.coldBytes}→${stats.coldBytes} (${ratio(stats.coldBytes, old.coldBytes)})`,
        `${old.coldMs.toFixed(2)}→${stats.coldMs.toFixed(2)} (${ratio(stats.coldMs, old.coldMs)})`,
        `${old.warmMeanMs.toFixed(3)}→${stats.warmMeanMs.toFixed(3)} (${ratio(stats.warmMeanMs, old.warmMeanMs)})`,
        `${old.warmP95Ms.toFixed(3)}→${stats.warmP95Ms.toFixed(3)} (${ratio(stats.warmP95Ms, old.warmP95Ms)})`,
      ].join("\t"));
    }
  }
  return lines.join("\n");
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const seed = Number(process.env.OPENCARD_BENCH_SEED ?? "1");
  const output: BenchResults = {
    seed,
    iterations: args.iterations,
    generatedAt: new Date().toISOString(),
    results: {},
  };
  for (const size of args.sizes) {
    const cards = makeCards(size);
    const kv = buildKv(cards);
    output.results[String(size)] = {};
    for (const route of args.routes) {
      output.results[String(size)][route] = await measure(route, cards, kv, args.iterations);
      console.error(`done size=${size} route=${route}`);
    }
  }
  await writeFile(args.out, JSON.stringify(output, null, 2));
  if (args.compare) {
    const before = JSON.parse(await readFile(args.compare, "utf8")) as BenchResults;
    console.log(compareResults(before, output));
  } else {
    console.log(`wrote ${args.out}`);
  }
}

await main();
