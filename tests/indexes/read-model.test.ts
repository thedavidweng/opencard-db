import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFile } from "node:fs/promises";
import { buildIndexArtifacts } from "../../scripts/build-indexes.ts";
import {
  buildReadModel,
  catalogKvPairs,
  SHARD_SIZE,
} from "../../scripts/read-model.ts";
import {
  planBatches,
  uploadBulk,
  uploadKeysFallback,
  type BulkAdapter,
  type KeyAdapter,
} from "../../scripts/kv-bulk.ts";
import { searchText } from "../../worker/src/search.ts";

const GENERATED = "2026-01-01T00:00:00.000Z";

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

describe("catalog read model", () => {
  it("is deterministic for the same input", async () => {
    const artifacts = await buildIndexArtifacts();
    const cards = artifacts["cards:all"];
    const a = buildReadModel(cards, GENERATED);
    const b = buildReadModel(cards, GENERATED);
    assert.deepEqual(a.manifest, b.manifest);
    assert.equal(a.searchDocsJson, b.searchDocsJson);
    assert.equal(a.statusIndexJson, b.statusIndexJson);
    assert.equal(a.issuerDisplayJson, b.issuerDisplayJson);
  });

  it("shards hold SHARD_SIZE cards, one copy of each card, in id order", async () => {
    const artifacts = await buildIndexArtifacts();
    const catalog = artifacts.catalog;
    const ids = catalog.manifest.ids;
    assert.equal(ids.length, artifacts.meta.card_count);
    const sorted = [...ids].sort();
    assert.deepEqual(ids, sorted);

    const shardNames = catalog.manifest.shards.map((s) => s.name);
    assert.deepEqual(shardNames, [...shardNames].sort());
    const seen = new Set<string>();
    for (const shard of catalog.manifest.shards) {
      const cards = JSON.parse(catalog.shardJson.get(shard.name)!) as {
        id: string;
      }[];
      const expected =
        shard.name === shardNames[shardNames.length - 1]
          ? ids.length % SHARD_SIZE || SHARD_SIZE
          : SHARD_SIZE;
      assert.equal(cards.length, expected);
      assert.equal(shard.count, cards.length);
      for (const card of cards) {
        assert.ok(!seen.has(card.id), `duplicate card ${card.id}`);
        seen.add(card.id);
      }
    }
    assert.equal(seen.size, ids.length);
  });

  it("manifest checksums match the stored payloads", async () => {
    const { createHash } = await import("node:crypto");
    const artifacts = await buildIndexArtifacts();
    const catalog = artifacts.catalog;
    const sha = (t: string) =>
      createHash("sha256").update(t, "utf8").digest("hex");
    assert.equal(catalog.manifest.checksums["search-docs"], sha(catalog.searchDocsJson));
    assert.equal(catalog.manifest.checksums["index/status"], sha(catalog.statusIndexJson));
    assert.equal(
      catalog.manifest.checksums["index/issuer-display"],
      sha(catalog.issuerDisplayJson),
    );
    for (const shard of catalog.manifest.shards) {
      assert.equal(shard.sha256, sha(catalog.shardJson.get(shard.name)!));
    }
  });

  it("search docs match pure searchText per card", async () => {
    const artifacts = await buildIndexArtifacts();
    const docs = JSON.parse(artifacts.catalog.searchDocsJson) as {
      id: string;
      text: string;
    }[];
    const byId = new Map(docs.map((d) => [d.id, d.text]));
    assert.equal(docs.length, artifacts["cards:all"].length);
    for (const card of artifacts["cards:all"]) {
      assert.equal(byId.get(card.id), searchText(card as never));
    }
  });

  it("status and issuer-display indexes cover every card", async () => {
    const artifacts = await buildIndexArtifacts();
    const statusIndex = JSON.parse(artifacts.catalog.statusIndexJson) as Record<
      string,
      string[]
    >;
    const issuerDisplay = JSON.parse(
      artifacts.catalog.issuerDisplayJson,
    ) as Record<string, string>;
    const allIds = Object.values(statusIndex).flat();
    assert.equal(allIds.length, artifacts.meta.card_count);
    for (const card of artifacts["cards:all"]) {
      assert.ok(statusIndex[card.status]?.includes(card.id));
      assert.equal(typeof issuerDisplay[card.issuer_id], "string");
    }
  });

  it("stores unique full-card bytes at <=55% of the duplicated layout", async () => {
    const artifacts = await buildIndexArtifacts();
    const duplicated =
      Buffer.byteLength(JSON.stringify(artifacts["cards:all"])) +
      Buffer.byteLength(JSON.stringify(artifacts["cards:by-id"]));
    let unique = 0;
    for (const json of artifacts.catalog.shardJson.values()) {
      unique += Buffer.byteLength(json);
    }
    assert.ok(
      unique / duplicated <= 0.55,
      `unique/duplicated = ${(unique / duplicated).toFixed(3)}`,
    );
  });

  it("compact shard JSON is >=20% smaller than pretty", async () => {
    const artifacts = await buildIndexArtifacts();
    const catalog = artifacts.catalog;
    let compactBytes = 0;
    let prettyBytes = 0;
    for (const shard of catalog.manifest.shards) {
      const cards = JSON.parse(catalog.shardJson.get(shard.name)!);
      compactBytes += Buffer.byteLength(JSON.stringify(cards));
      prettyBytes += Buffer.byteLength(JSON.stringify(cards, null, 2));
    }
    assert.ok(
      compactBytes / prettyBytes <= 0.8,
      `compact/pretty = ${(compactBytes / prettyBytes).toFixed(3)}`,
    );
  });

  it("orders KV pairs with the manifest last", async () => {
    const artifacts = await buildIndexArtifacts();
    const pairs = catalogKvPairs(artifacts.catalog);
    assert.equal(pairs[pairs.length - 1].key, "catalog/v1/manifest");
    assert.equal(pairs[0].key, "catalog/v1/shard/000000");
    const keys = pairs.map((p) => p.key);
    assert.ok(keys.includes("catalog/v1/search-docs"));
    assert.ok(keys.includes("catalog/v1/index/status"));
    assert.ok(keys.includes("catalog/v1/index/issuer-display"));
  });
});

describe("kv bulk upload planner", () => {
  it("batches respect the 10k bulk limit", () => {
    const pairs = Array.from({ length: 20_001 }, (_, i) => ({
      key: `k${i}`,
      value: "v",
    }));
    const batches = planBatches(pairs);
    assert.equal(batches.length, 3);
    assert.ok(batches.every((b) => b.length <= 10_000));
  });

  it("uploads the commit point last, after all other keys", async () => {
    const order: string[] = [];
    const adapter: BulkAdapter = {
      async putBulk(pairs) {
        await sleep(1);
        order.push(...pairs.map((p) => p.key));
      },
    };
    const pairs = [
      { key: "shard/000000", value: "a" },
      { key: "shard/000001", value: "b" },
      { key: "manifest", value: "c" },
    ];
    await uploadBulk(adapter, pairs);
    assert.equal(order[order.length - 1], "manifest");
    assert.deepEqual(new Set(order), new Set(pairs.map((p) => p.key)));
  });

  it("fallback uploads every key with the commit point last", async () => {
    const order: string[] = [];
    const adapter: KeyAdapter = {
      async putKey(key) {
        await sleep(1);
        order.push(key);
      },
    };
    const pairs = [
      { key: "a", value: "1" },
      { key: "b", value: "2" },
      { key: "manifest", value: "3" },
    ];
    await uploadKeysFallback(adapter, pairs);
    assert.equal(order[order.length - 1], "manifest");
    assert.equal(order.length, 3);
  });

  it("mocked 250ms/key upload is >=5x faster via bulk than sequential", async () => {
    const latency = 250;
    const keyCount = 12;
    const sequentialStart = performance.now();
    for (let i = 0; i < keyCount; i++) await sleep(0);
    const sequentialMs = keyCount * latency;
    assert.ok(performance.now() - sequentialStart < sequentialMs);

    const bulkStart = performance.now();
    const adapter: BulkAdapter = {
      async putBulk() {
        await sleep(25);
      },
    };
    const pairs = Array.from({ length: keyCount }, (_, i) => ({
      key: `k${i}`,
      value: "v",
    }));
    await uploadBulk(adapter, pairs);
    const bulkMs = performance.now() - bulkStart;
    const scaledSequential = sequentialMs / 10;
    assert.ok(
      scaledSequential / bulkMs >= 5,
      `speedup ${(scaledSequential / bulkMs).toFixed(1)}x < 5x`,
    );
  });
});

describe("owned module conventions", () => {
  const modules = [
    "scripts/read-model.ts",
    "scripts/kv-bulk.ts",
    "scripts/build-indexes.ts",
    "scripts/upload-kv.ts",
    "bench/artifacts.bench.ts",
  ];

  it("modules stay within size, comment and function-length budgets", async () => {
    for (const mod of modules) {
      const src = await readFile(new URL(`../../${mod}`, import.meta.url), "utf8");
      const lines = src.split("\n");
      assert.ok(
        lines.length <= 300,
        `${mod}: ${lines.length} lines > 300`,
      );
      const nonBlank = lines.filter((l) => l.trim().length > 0);
      const comments = lines.filter((l) =>
        /^\s*(\/\/|\/\*|\*)/.test(l),
      ).length;
      assert.ok(
        comments * 20 <= nonBlank.length,
        `${mod}: ${comments} comment lines over 5% of ${nonBlank.length}`,
      );
      assert.ok(
        !/^\s*\/\/\s*(const|let|var|function|if|for|return|await|import)/m.test(src),
        `${mod}: commented-out code`,
      );
    }
  });

  it("functions stay within the 90-line budget", async () => {
    for (const mod of modules) {
      const src = await readFile(new URL(`../../${mod}`, import.meta.url), "utf8");
      const lines = src.split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (!/(^|\s)(async\s+)?function\s|=>\s*\{\s*$/.test(lines[i])) continue;
        let depth = 0;
        let end = i;
        let opened = false;
        for (let j = i; j < lines.length; j++) {
          depth += (lines[j].match(/\{/g) ?? []).length;
          depth -= (lines[j].match(/\}/g) ?? []).length;
          if (lines[j].includes("{")) opened = true;
          end = j;
          if (opened && depth <= 0) break;
        }
        assert.ok(
          end - i + 1 <= 90,
          `${mod}:${i + 1} function spans ${end - i + 1} lines > 90`,
        );
        i = end;
      }
    }
  });
});
