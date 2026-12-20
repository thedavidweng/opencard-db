import { writeFile } from "node:fs/promises";
import { isCovered, normName } from "../scripts/coverage-check.ts";
import type { LocalCard } from "../scripts/coverage-check.ts";

type UpstreamCard = { name: string; issuer: string };
type ScenarioResult = {
  upstream: number;
  locals: number;
  iterations: number;
  samplesMs: number[];
  medianMs: number;
  meanMs: number;
  covered: number;
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, values: T[]): T {
  return values[Math.floor(rand() * values.length)];
}

function makeLocalCards(count: number, seed: number): LocalCard[] {
  const rand = mulberry32(seed);
  const issuers = ["amex", "chase", "citi", "capital-one", "bank-of-america", "us-bank", "wells-fargo"];
  const brands = ["sapphire", "gold", "platinum", "venture", "premier", "hyatt", "united", "delta", "cash", "rewards"];
  const suffixes = ["preferred", "reserve", "rewards", "business", "signature", "elite", "select", "plus"];
  const cards: LocalCard[] = [];
  for (let i = 0; i < count; i += 1) {
    const issuer = issuers[i % issuers.length];
    const brand = pick(rand, brands);
    const suffix = pick(rand, suffixes);
    const family = Math.floor(i / (issuers.length * 4));
    const name = `${brand} ${suffix}${family ? ` ${family}` : ""}`;
    const id = `us-${issuer}-${brand}-${suffix}${family ? `-${family}` : ""}`;
    cards.push({ id, nameTokens: new Set(normName(name).split(" ").filter(Boolean)), issuerId: issuer });
  }
  return cards;
}

function makeUpstreamCards(count: number, locals: LocalCard[], seed: number): UpstreamCard[] {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const aliases: Record<string, string> = {
    amex: "AMERICAN_EXPRESS",
    chase: "JPMorgan Chase",
    citi: "Citibank",
    "capital-one": "Capital One",
    "bank-of-america": "BANK_OF_AMERICA",
    "us-bank": "U.S. Bank",
    "wells-fargo": "Wells Fargo",
  };
  const missing = ["aurora rewards", "metro travel plus", "northstar premium", "harbor cash select"];
  const cards: UpstreamCard[] = [];
  for (let i = 0; i < count; i += 1) {
    if (rand() < 0.72) {
      const local = locals[Math.floor(rand() * locals.length)];
      const tokens = [...local.nameTokens];
      const keep = Math.max(1, Math.ceil(tokens.length * (0.5 + rand() * 0.5)));
      cards.push({ name: tokens.slice(0, keep).join(" "), issuer: aliases[local.issuerId] ?? local.issuerId });
    } else {
      cards.push({ name: `${pick(rand, missing)} ${i}`, issuer: pick(rand, Object.values(aliases)) });
    }
  }
  return cards;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

function parseArgs(argv: string[]): { upstream: number; locals: number[]; iterations: number; out?: string; compare?: string } {
  const args = { upstream: 1000, locals: [568], iterations: 5 } as ReturnType<typeof parseArgs>;
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i + 1];
    if (argv[i] === "--upstream") args.upstream = Number(value);
    if (argv[i] === "--locals") args.locals = value.split(",").map(Number);
    if (argv[i] === "--iterations") args.iterations = Number(value);
    if (argv[i] === "--out") args.out = value;
    if (argv[i] === "--compare") args.compare = value;
    if (argv[i].startsWith("--")) i += 1;
  }
  return args;
}

async function runScenario(upstreamCount: number, localCount: number, iterations: number, seed: number): Promise<ScenarioResult> {
  const locals = makeLocalCards(localCount, seed + localCount);
  const upstream = makeUpstreamCards(upstreamCount, locals, seed);
  const samplesMs: number[] = [];
  let covered = 0;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const started = performance.now();
    covered = 0;
    for (const card of upstream) {
      if (isCovered(card.name, card.issuer, locals).covered) covered += 1;
    }
    samplesMs.push(performance.now() - started);
  }
  return {
    upstream: upstreamCount,
    locals: localCount,
    iterations,
    samplesMs,
    medianMs: median(samplesMs),
    meanMs: samplesMs.reduce((sum, value) => sum + value, 0) / samplesMs.length,
    covered,
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const seed = Number(process.env.OPENCARD_BENCH_SEED ?? 42);
  const results: ScenarioResult[] = [];
  for (const localCount of args.locals) {
    results.push(await runScenario(args.upstream, localCount, args.iterations, seed));
  }
  let before: { seed?: number; results?: ScenarioResult[] } = {};
  if (args.compare) {
    before = JSON.parse(await Bun.file(args.compare).text()) as typeof before;
    if (before.seed !== undefined && before.seed !== seed) {
      throw new Error(`cannot compare seed ${before.seed} baseline with seed ${seed} results`);
    }
  }
  const rows = results.map((result) => {
    const baseline = before.results?.find((item) => item.locals === result.locals && item.upstream === result.upstream);
    const speedup = baseline ? baseline.medianMs / result.medianMs : null;
    return { ...result, baselineMedianMs: baseline?.medianMs ?? null, speedup };
  });
  for (const row of rows) {
    const comparison = row.speedup == null ? "" : ` speedup=${row.speedup.toFixed(2)}x`;
    console.log(`${row.upstream}x${row.locals}: median=${row.medianMs.toFixed(1)}ms mean=${row.meanMs.toFixed(1)}ms covered=${row.covered}${comparison}`);
  }
  const output = { seed, results: rows };
  if (args.out) await writeFile(args.out, `${JSON.stringify(output, null, 2)}\n`);
}

await main();
