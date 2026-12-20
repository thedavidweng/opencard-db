#!/usr/bin/env node
// Upload dist/indexes artifacts to production KV: bulk API with cf CLI fallback; manifest publishes last as the commit point.
import { readFile, writeFile } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { repoRoot } from "./lib.ts";
import {
  cloudflareBulkAdapter,
  uploadBulk,
  uploadKeysFallback,
  type KeyAdapter,
} from "./kv-bulk.ts";
import type { KvPair } from "./read-model.ts";

const LEGACY_PAIRS: [string, string][] = [
  ["meta", "meta.json"],
  ["cards:all", "cards-all.json"],
  ["cards:by-id", "cards-by-id.json"],
  ["index:country", "index-country.json"],
  ["index:issuer", "index-issuer.json"],
  ["index:network", "index-network.json"],
  ["index:network_tier", "index-network-tier.json"],
];

type ProductionIds = { accountId: string; kvId: string };

function productionIds(): ProductionIds {
  const workerDir = path.join(repoRoot(), "worker");
  const result = spawnSync(
    "bun",
    [
      "-e",
      [
        'import config from "./cloudflare.config.ts";',
        'const resolved = await config({ mode: "production", isPreview: false });',
        "const kv = resolved.worker?.env?.OPENCARD_KV;",
        'if (!kv || kv.type !== "kv" || typeof kv.id !== "string" || kv.id.length === 0) {',
        '  throw new Error("production mode has no OPENCARD_KV id in cloudflare.config.ts");',
        "}",
        "if (typeof resolved.accountId !== \"string\" || resolved.accountId.length === 0) {",
        '  throw new Error("production mode has no accountId in cloudflare.config.ts");',
        "}",
        "console.log(JSON.stringify({ accountId: resolved.accountId, kvId: kv.id }));",
      ].join("\n"),
    ],
    { cwd: workerDir, encoding: "utf8" },
  );
  if (result.status !== 0) {
    process.stderr.write(result.stderr ?? "");
    process.exit(result.status ?? 1);
  }
  return JSON.parse(result.stdout) as ProductionIds;
}

async function readPairs(indexDir: string): Promise<KvPair[]> {
  const pairs: KvPair[] = [];
  for (const [key, file] of LEGACY_PAIRS) {
    pairs.push({ key, value: await readFile(path.join(indexDir, file), "utf8") });
  }
  const catalogDir = path.join(indexDir, "catalog", "v1");
  const shardDir = path.join(catalogDir, "shard");
  const { readdir } = await import("node:fs/promises");
  for (const name of (await readdir(shardDir)).sort()) {
    const key = `catalog/v1/shard/${name.replace(/\.json$/, "")}`;
    pairs.push({ key, value: await readFile(path.join(shardDir, name), "utf8") });
  }
  for (const rel of ["search-docs", "index/status", "index/issuer-display"]) {
    pairs.push({
      key: `catalog/v1/${rel}`,
      value: await readFile(path.join(catalogDir, `${rel}.json`), "utf8"),
    });
  }
  pairs.push({
    key: "catalog/v1/manifest",
    value: await readFile(path.join(catalogDir, "manifest.json"), "utf8"),
  });
  return pairs;
}

function cfKeyAdapter(ns: string, env: NodeJS.ProcessEnv, tmpDir: string): KeyAdapter {
  const workerDir = path.join(repoRoot(), "worker");
  const cf = path.join(workerDir, "node_modules", ".bin", "cf");
  return {
    async putKey(key: string, value: string): Promise<void> {
      const tmp = path.join(
        tmpDir,
        `.kv-tmp-${key.replace(/[^a-zA-Z0-9]/g, "_")}`,
      );
      await writeFile(tmp, value, "utf8");
      const code = await new Promise<number>((resolve, reject) => {
        const child = spawn(
          cf,
          ["kv", "keys", "put", key, "--file", tmp, "--namespace-id", ns],
          { stdio: ["ignore", "inherit", "inherit"], env, cwd: workerDir },
        );
        child.on("error", reject);
        child.on("close", (c) => resolve(c ?? 1));
      });
      if (code !== 0) {
        throw new Error(`cf kv keys put failed for ${key}`);
      }
    },
  };
}

async function main(): Promise<void> {
  const production = productionIds();
  const ns = process.env.KV_NAMESPACE_ID || production.kvId;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || production.accountId;
  const env = { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId };
  const indexDir = path.join(repoRoot(), "dist", "indexes");
  const pairs = await readPairs(indexDir);
  console.log(`Uploading ${pairs.length} keys (manifest last)...`);

  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (token) {
    await uploadBulk(cloudflareBulkAdapter(accountId, ns, token), pairs);
    console.log("ok: uploaded KV keys via bulk API");
  } else {
    await uploadKeysFallback(cfKeyAdapter(ns, env, indexDir), pairs);
    console.log("ok: uploaded KV keys via cf CLI fallback");
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
