#!/usr/bin/env node
// End-to-end benchmark for the data pipeline's two entry points: export building
// and validation. Export builds run in a temporary workspace so interrupting the
// benchmark cannot damage the checkout's committed exports/ directory.
import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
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

async function createBuildWorkspace(): Promise<string> {
  const root = repoRoot();
  const workspace = await mkdtemp(path.join(os.tmpdir(), "opencard-bench-"));
  await mkdir(path.join(workspace, "worker"), { recursive: true });
  await Promise.all([
    ...["scripts", "data", "exports"].map((name) =>
      cp(path.join(root, name), path.join(workspace, name), {
        recursive: true,
      }),
    ),
    cp(path.join(root, "worker", "src"), path.join(workspace, "worker", "src"), {
      recursive: true,
    }),
  ]);
  return workspace;
}

async function measureBuildExports(
  iterations: number,
  warmupIterations: number,
): Promise<Stats> {
  const workspace = await createBuildWorkspace();
  const samplesMs: number[] = [];
  try {
    const moduleUrl = pathToFileURL(
      path.join(workspace, "scripts", "build-exports.ts"),
    ).href;
    const { buildExports } = (await import(
      moduleUrl
    )) as typeof import("../scripts/build-exports.ts");
    for (let i = 0; i < iterations + warmupIterations; i++) {
      const start = performance.now();
      await buildExports();
      const elapsed = performance.now() - start;
      if (i >= warmupIterations) samplesMs.push(elapsed);
    }
  } finally {
    await rm(workspace, { recursive: true, force: true });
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
