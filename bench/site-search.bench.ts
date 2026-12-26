import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

type QueryCase = { label: string; query: string };
type QueryResult = {
  label: string;
  query: string;
  matches: number;
  checksum: number;
  samplesUs: number[];
  medianUs: number;
  meanUs: number;
  minUs: number;
  maxUs: number;
};
type BenchResult = {
  cardCount: number;
  buildRounds: number;
  rounds: number;
  iterations: number;
  buildMs: { samplesMs: number[]; medianMs: number; meanMs: number };
  queries: QueryResult[];
};
type SearchEngineFactory = {
  createIndex(cards: unknown[]): { search(query: string): unknown[] };
};

const QUERIES: QueryCase[] = [
  { label: "name-prefix", query: "sapphire" },
  { label: "multi-token", query: "world elite" },
  { label: "alias-wemc", query: "wemc" },
  { label: "alias-vi", query: "vi" },
  { label: "alias-plat", query: "plat" },
  { label: "cjk", query: "招商银行" },
  { label: "mixed-multi-token", query: "discontinued amex" },
  { label: "substring-name", query: "apphire" },
  { label: "substring-issuer", query: "hase" },
  { label: "common-word", query: "card" },
  { label: "no-match", query: "zzzzzz" },
];

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith("--")) continue;
    out[argv[i].slice(2)] = argv[i + 1] ?? "";
    i += 1;
  }
  return out;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function moduleSpecifier(input: string | undefined): string {
  if (!input) return new URL("../site/search-engine.js", import.meta.url).href;
  if (/^[a-z][a-z0-9+.-]*:/i.test(input)) return input;
  return pathToFileURL(resolve(input)).href;
}

async function loadEngine(path: string | undefined): Promise<SearchEngineFactory> {
  const imported = (await import(moduleSpecifier(path))) as Record<string, unknown>;
  const candidates = [
    imported.OpenCardSearch,
    imported.default,
    (globalThis as { OpenCardSearch?: SearchEngineFactory }).OpenCardSearch,
  ];
  const engine = candidates.find(
    (candidate): candidate is SearchEngineFactory =>
      !!candidate && typeof (candidate as SearchEngineFactory).createIndex === "function",
  );
  if (!engine) throw new Error("search engine module does not export createIndex");
  return engine;
}

function measureQuery(
  engine: { search(query: string): unknown[] },
  item: QueryCase,
  rounds: number,
  iterations: number,
): QueryResult {
  let checksum = 0;
  for (let i = 0; i < Math.max(10, iterations / 10); i += 1) {
    checksum += engine.search(item.query).length;
  }
  const samplesUs: number[] = [];
  for (let round = 0; round < rounds; round += 1) {
    const started = performance.now();
    for (let iteration = 0; iteration < iterations; iteration += 1) {
      checksum += engine.search(item.query).length;
    }
    samplesUs.push(((performance.now() - started) / iterations) * 1000);
  }
  const matches = engine.search(item.query).length;
  return {
    label: item.label,
    query: item.query,
    matches,
    checksum,
    samplesUs,
    medianUs: median(samplesUs),
    meanUs: mean(samplesUs),
    minUs: Math.min(...samplesUs),
    maxUs: Math.max(...samplesUs),
  };
}

function summarizeBuild(samplesMs: number[]): BenchResult["buildMs"] {
  return { samplesMs, medianMs: median(samplesMs), meanMs: mean(samplesMs) };
}

function compareLine(result: QueryResult, before?: QueryResult): string {
  if (!before) return "";
  return ` speedup=${(before.medianUs / result.medianUs).toFixed(2)}x (before ${before.medianUs.toFixed(2)}µs)`;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const rounds = Number(args.rounds ?? 7);
  const iterations = Number(args.iterations ?? 200);
  const buildRounds = Number(args["build-rounds"] ?? 9);
  const engineFactory = await loadEngine(args.engine);
  const cards = JSON.parse(
    await readFile(new URL("../exports/cards-all.json", import.meta.url), "utf8"),
  ) as unknown[];

  const buildSamples: number[] = [];
  let engine = engineFactory.createIndex(cards);
  for (let round = 0; round < buildRounds; round += 1) {
    const started = performance.now();
    engine = engineFactory.createIndex(cards);
    buildSamples.push(performance.now() - started);
  }

  const result: BenchResult = {
    cardCount: cards.length,
    buildRounds,
    rounds,
    iterations,
    buildMs: summarizeBuild(buildSamples),
    queries: QUERIES.map((item) => measureQuery(engine, item, rounds, iterations)),
  };

  let before: BenchResult | null = null;
  if (args.compare) {
    before = JSON.parse(await readFile(args.compare, "utf8")) as BenchResult;
  }
  const baselineBuild = before?.buildMs.medianMs;
  console.log(
    `cards=${result.cardCount} build median=${result.buildMs.medianMs.toFixed(2)}ms mean=${result.buildMs.meanMs.toFixed(2)}ms` +
      (baselineBuild == null ? "" : ` baseline=${baselineBuild.toFixed(2)}ms ratio=${(result.buildMs.medianMs / baselineBuild).toFixed(2)}x`),
  );
  for (const row of result.queries) {
    const base = before?.queries.find((item) => item.label === row.label);
    console.log(
      `${row.label}: median=${row.medianUs.toFixed(2)}µs mean=${row.meanUs.toFixed(2)}µs min=${row.minUs.toFixed(2)}µs max=${row.maxUs.toFixed(2)}µs matches=${row.matches}${compareLine(row, base)}`,
    );
  }
  if (args.out) await writeFile(args.out, `${JSON.stringify(result, null, 2)}\n`);
}

await main();
