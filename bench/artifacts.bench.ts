#!/usr/bin/env node
// Benchmark for catalog artifact layouts and KV upload strategies (see --help usage in the ticket / PR description).
import { writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { buildReadModel } from "../scripts/read-model.ts";

type BenchCard = {
  id: string;
  country: string;
  issuer_id: string;
  network: string;
  network_tier: string;
  status: string;
  name: string;
  issuer: string;
  annual_fee: number;
  rewards: Record<string, number>;
  image: { url: string | null; local_path: string | null };
};

function makeCards(n: number): BenchCard[] {
  const countries = ["us", "ca", "cn"];
  const networks = ["visa", "mastercard", "amex", "unionpay"];
  const tiers = ["infinite", "world_elite", "platinum", "signature"];
  const cards: BenchCard[] = [];
  for (let i = 0; i < n; i++) {
    const country = countries[i % 3];
    const id = `${country}-bench-issuer-${i % 97}-card-${i}`;
    cards.push({
      id,
      country,
      issuer_id: `bench-issuer-${i % 97}`,
      network: networks[i % 4],
      network_tier: tiers[i % 4],
      status: i % 11 === 0 ? "discontinued" : "active",
      name: `Benchmark Card Number ${i} Premium Rewards`,
      issuer: `Benchmark Issuer ${i % 97} Bank`,
      annual_fee: (i % 12) * 50,
      rewards: { dining: (i % 5) + 1, travel: (i % 4) + 1, groceries: 1 },
      image: {
        url: null,
        local_path: i % 2 === 0 ? `images/${id}.webp` : null,
      },
    });
  }
  return cards;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function parallel<T>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      await fn(items[next++]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, worker),
  );
}

function duplicatedBytes(cards: BenchCard[]): number {
  const all = JSON.stringify(cards, null, 2);
  const byId: Record<string, BenchCard> = {};
  for (const c of cards) byId[c.id] = c;
  const byIdJson = JSON.stringify(byId, null, 2);
  return Buffer.byteLength(all) + Buffer.byteLength(byIdJson);
}

function uniqueBytes(cards: BenchCard[], pretty: boolean): number {
  let total = 0;
  const shardSize = 10;
  for (let i = 0; i < cards.length; i += shardSize) {
    const shard = cards.slice(i, i + shardSize);
    total += Buffer.byteLength(
      pretty ? JSON.stringify(shard, null, 2) : JSON.stringify(shard),
    );
  }
  return total;
}

function keyCount(cards: BenchCard[], mode: string): number {
  if (mode === "current-layout") return 7;
  const shards = Math.ceil(cards.length / 10);
  return 7 + shards + 4;
}

async function simulateUpload(
  cards: BenchCard[],
  mode: string,
  latencyMs: number,
): Promise<{ wallMs: number; requests: number }> {
  const keys = keyCount(cards, mode);
  const start = performance.now();
  let requests = 0;
  if (mode === "current-layout") {
    for (let i = 0; i < keys; i++) {
      await sleep(latencyMs);
      requests += 1;
    }
  } else {
    const batchSize = 10000;
    const dataKeys = keys - 1;
    const batches = Math.ceil(dataKeys / batchSize);
    await parallel(
      Array.from({ length: batches }, (_, i) => i),
      4,
      async () => {
        await sleep(latencyMs);
        requests += 1;
      },
    );
    await sleep(latencyMs);
    requests += 1;
  }
  return { wallMs: performance.now() - start, requests };
}

// Sequential per-key upload time is modeled analytically: keys x latency,
// since actually sleeping per key would take minutes at large card counts.
function simulateSequential(cards: BenchCard[], mode: string, latencyMs: number): number {
  return keyCount(cards, mode) * latencyMs;
}

function deriveLegacy(cards: BenchCard[]): void {
  const byId: Record<string, BenchCard> = {};
  const byCountry: Record<string, string[]> = {};
  for (const c of cards) {
    byId[c.id] = c;
    if (!byCountry[c.country]) byCountry[c.country] = [];
    byCountry[c.country].push(c.id);
  }
  JSON.stringify(cards, null, 2);
  JSON.stringify(byId, null, 2);
  JSON.stringify(byCountry, null, 2);
}

async function measureDerivation(cards: BenchCard[], mode: string): Promise<number> {
  const start = performance.now();
  deriveLegacy(cards);
  if (mode === "read-model") {
    buildReadModel(cards as never, "bench");
  }
  return performance.now() - start;
}

type Row = {
  cards: number;
  duplicatedBytes: number;
  uniqueBytes: number;
  compactBytes: number;
  prettyBytes: number;
  uploadWallMs: number;
  uploadRequests: number;
  sequentialWallMs: number;
  deriveMs: number;
};

async function measureRow(n: number, mode: string, latency: number): Promise<Row> {
  const cards = makeCards(n);
  const isReadModel = mode === "read-model";
  const upload = await simulateUpload(cards, mode, latency);
  return {
    cards: n,
    duplicatedBytes: duplicatedBytes(cards),
    uniqueBytes: uniqueBytes(cards, !isReadModel),
    compactBytes: uniqueBytes(cards, false),
    prettyBytes: uniqueBytes(cards, true),
    uploadWallMs: upload.wallMs,
    uploadRequests: upload.requests,
    sequentialWallMs: simulateSequential(cards, mode, latency),
    deriveMs: await measureDerivation(cards, mode),
  };
}

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      out[argv[i].slice(2)] = argv[i + 1] ?? "";
      i += 1;
    }
  }
  return out;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const sizes = (args.cards ?? "568").split(",").map((s) => parseInt(s, 10));
  const mode = args.mode ?? "current-layout";
  const latency = parseFloat(args["mock-kv-latency-ms"] ?? "0");

  const rows: Row[] = [];
  for (const n of sizes) {
    rows.push(await measureRow(n, mode, latency));
  }

  const result = { mode, latencyMs: latency, rows };
  if (args.out) {
    await writeFile(args.out, JSON.stringify(result, null, 2) + "\n", "utf8");
    console.log(`wrote ${args.out}`);
  }

  console.log(`mode=${mode} latency=${latency}ms`);
  for (const row of rows) {
    const uniqueRatio = row.uniqueBytes / row.duplicatedBytes;
    const compactRatio = row.compactBytes / row.prettyBytes;
    console.log(
      [
        `cards=${row.cards}`,
        `unique/dup=${(uniqueRatio * 100).toFixed(1)}%`,
        `compact/pretty=${(compactRatio * 100).toFixed(1)}%`,
        `upload=${row.uploadWallMs.toFixed(0)}ms (${row.uploadRequests} reqs)`,
        `derive=${row.deriveMs.toFixed(1)}ms`,
      ].join(" "),
    );
  }

  if (args.compare) {
    const before = JSON.parse(readFileSync(args.compare, "utf8")) as typeof result;
    console.log("\ncomparison vs before:");
    for (const row of rows) {
      const base = before.rows.find((r) => r.cards === row.cards);
      if (!base) continue;
      const speedup = base.uploadWallMs / row.uploadWallMs;
      const mechSpeedup = row.sequentialWallMs / row.uploadWallMs;
      const deriveRatio = row.deriveMs / base.deriveMs;
      console.log(
        `cards=${row.cards} layout speedup=${speedup.toFixed(1)}x ` +
          `(before ${base.uploadWallMs.toFixed(0)}ms → after ${row.uploadWallMs.toFixed(0)}ms) ` +
          `mechanism speedup=${mechSpeedup.toFixed(1)}x (sequential same-key-set ${row.sequentialWallMs.toFixed(0)}ms) ` +
          `derive ratio=${deriveRatio.toFixed(2)}x`,
      );
    }
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
