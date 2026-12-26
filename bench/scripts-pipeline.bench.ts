#!/usr/bin/env node
// End-to-end benchmark for the data pipeline's two entry points: export building
// and validation. Writes no persistent repository changes: exports/ is snapshotted
// in memory and restored after the buildExports samples finish.
import { spawn } from "node:child_process";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildExports } from "../scripts/build-exports.ts";
import { repoRoot } from "../scripts/lib.ts";

type Stats = {
  samplesMs: number[];
  meanMs: number;
  medianMs: number;
  minMs: number;
  maxMs: number;
};

type BenchResult = {
  iterations: number;
  warmupIterations: number;
  benchmarks: {
    buildExports: Stats;
    validate: Stats;
  };
};

function stats(samplesMs: number[]): Stats {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const medianMs =
    sorted.length % 2 === 0
      ? (sorted[middle - 1] + sorted[middle]) / 2
      : sorted[middle];
  return {
    samplesMs,
    meanMs: samplesMs.reduce((sum, ms) => sum + ms, 0) / samplesMs.length,
    medianMs,
    minMs: sorted[0],
    maxMs: sorted[sorted.length - 1],
  };
}

async function snapshotDirectory(dir: string): Promise<Map<string, Buffer>> {
  const snapshot = new Map<string, Buffer>();
  for (const name of await readdir(dir)) {
    const file = path.join(dir, name);
    snapshot.set(name, await readFile(file));
  }
  return snapshot;
}

async function restoreDirectory(
  dir: string,
  snapshot: Map<string, Buffer>,
): Promise<void> {
  await Promise.all(
    [...snapshot.entries()].map(([name, contents]) =>
      writeFile(path.join(dir, name), contents),
    ),
  );
}

async function measureBuildExports(
  iterations: number,
  warmupIterations: number,
): Promise<Stats> {
  const outDir = path.join(repoRoot(), "exports");
  const snapshot = await snapshotDirectory(outDir);
  const samplesMs: number[] = [];
  try {
    for (let i = 0; i < iterations + warmupIterations; i++) {
      const start = performance.now();
      await buildExports();
      const elapsed = performance.now() - start;
      if (i >= warmupIterations) samplesMs.push(elapsed);
    }
  } finally {
    await restoreDirectory(outDir, snapshot);
  }
  return stats(samplesMs);
}

function runValidateOnce(): Promise<number> {
  const start = performance.now();
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["scripts/validate.ts"], {
      cwd: repoRoot(),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      const elapsed = performance.now() - start;
      if (code === 0) {
        resolve(elapsed);
        return;
      }
      reject(
        new Error(
          `validate exited with code ${code ?? signal}\n${stdout}${stderr}`,
        ),
      );
    });
  });
}

async function measureValidate(
  iterations: number,
  warmupIterations: number,
): Promise<Stats> {
  const samplesMs: number[] = [];
  for (let i = 0; i < iterations + warmupIterations; i++) {
    const elapsed = await runValidateOnce();
    if (i >= warmupIterations) samplesMs.push(elapsed);
  }
  return stats(samplesMs);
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

function formatMs(ms: number): string {
  return `${ms.toFixed(1)}ms`;
}

function printStats(name: string, result: Stats): void {
  console.log(
    `${name}: median=${formatMs(result.medianMs)} mean=${formatMs(result.meanMs)} ` +
      `min=${formatMs(result.minMs)} max=${formatMs(result.maxMs)} ` +
      `samples=[${result.samplesMs.map((ms) => ms.toFixed(1)).join(", ")}]`,
  );
}

function compareStat(name: string, before: Stats, after: Stats): void {
  const speedup = before.medianMs / after.medianMs;
  const reduction = (1 - after.medianMs / before.medianMs) * 100;
  console.log(
    `${name}: ${formatMs(before.medianMs)} → ${formatMs(after.medianMs)} ` +
      `(${speedup.toFixed(2)}x speedup, ${reduction.toFixed(1)}% median reduction)`,
  );
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const iterations = Math.max(1, parseInt(args.iterations ?? "5", 10) || 5);
  const warmupIterations = Math.max(
    0,
    parseInt(args.warmup ?? "1", 10) || 0,
  );

  const result: BenchResult = {
    iterations,
    warmupIterations,
    benchmarks: {
      buildExports: await measureBuildExports(iterations, warmupIterations),
      validate: await measureValidate(iterations, warmupIterations),
    },
  };

  printStats("buildExports", result.benchmarks.buildExports);
  printStats("validate", result.benchmarks.validate);

  if (args.out) {
    await writeFile(args.out, JSON.stringify(result, null, 2) + "\n", "utf8");
    console.log(`wrote ${args.out}`);
  }

  if (args.compare) {
    const before = JSON.parse(readFileSync(args.compare, "utf8")) as BenchResult;
    console.log("\ncomparison vs before:");
    compareStat(
      "buildExports",
      before.benchmarks.buildExports,
      result.benchmarks.buildExports,
    );
    compareStat(
      "validate",
      before.benchmarks.validate,
      result.benchmarks.validate,
    );
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
