import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { before, describe, it } from "node:test";
import { buildIndexArtifacts } from "../../scripts/build-indexes.ts";
import {
  clearCatalogCache,
  handleRequest,
  type ResponseCache,
  type RouterDeps,
} from "../../worker/src/router.ts";
import { searchText } from "../../worker/src/search.ts";
import type { Card } from "../../worker/src/types.ts";

type Kv = Map<string, string>;
type Fixture = { cards: Card[]; sharded: Kv; legacy: Kv };
const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

function addReadModel(kv: Kv, cards: Card[]): void {
  const shards = [];
  for (let index = 0; index < Math.ceil(cards.length / 10); index++) {
    const name = String(index).padStart(6, "0");
    const json = JSON.stringify(cards.slice(index * 10, (index + 1) * 10));
    kv.set(`catalog/v1/shard/${name}`, json);
    shards.push({ name, count: JSON.parse(json).length, bytes: Buffer.byteLength(json), sha256: sha(json) });
  }
  const docs = JSON.stringify(cards.map((card) => ({ id: card.id, text: searchText(card) })));
  const status: Record<string, string[]> = {};
  const display: Record<string, string> = {};
  for (const card of cards) {
    (status[card.status] ??= []).push(card.id);
    display[card.issuer_id] ??= card.issuer;
  }
  const statusJson = JSON.stringify(status);
  const displayJson = JSON.stringify(display);
  kv.set("catalog/v1/search-docs", docs);
  kv.set("catalog/v1/index/status", statusJson);
  kv.set("catalog/v1/index/issuer-display", displayJson);
  kv.set("catalog/v1/manifest", JSON.stringify({
    version: 1,
    schema_version: "1.0.0",
    generated_at: "2026-01-01T00:00:00.000Z",
    card_count: cards.length,
    ids: cards.map((card) => card.id),
    shard_size: 10,
    shards,
    checksums: {
      "search-docs": sha(docs),
      "index/status": sha(statusJson),
      "index/issuer-display": sha(displayJson),
    },
  }));
}

async function buildFixture(): Promise<Fixture> {
  const artifacts = await buildIndexArtifacts();
  const cards = artifacts["cards:all"];
  const kv: Kv = new Map();
  kv.set("meta", JSON.stringify(artifacts.meta));
  kv.set("cards:all", JSON.stringify(cards));
  kv.set("cards:by-id", JSON.stringify(artifacts["cards:by-id"]));
  for (const name of ["country", "issuer", "network", "network_tier"]) {
    kv.set(`index:${name}`, JSON.stringify(artifacts[`index:${name}` as keyof typeof artifacts]));
  }
  addReadModel(kv, cards);
  const legacy = new Map(kv);
  for (const key of [...legacy.keys()]) if (key.startsWith("catalog/v1/")) legacy.delete(key);
  return { cards, sharded: kv, legacy };
}

function depsFor(kv: Kv, reads: string[] = [], extra: Partial<RouterDeps> = {}): RouterDeps {
  const getText = async (key: string): Promise<string | null> => {
    reads.push(key);
    return kv.get(key) ?? null;
  };
  return {
    cacheKey: {},
    store: {
      getText,
      async getJson<T>(key: string): Promise<T | null> {
        const raw = await getText(key);
        return raw === null ? null : JSON.parse(raw) as T;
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
    ...extra,
  };
}

async function bodyFor(deps: RouterDeps, path: string): Promise<string> {
  clearCatalogCache();
  const res = await handleRequest(new Request(`https://example.test${path}`, {
    headers: { "User-Agent": "OpenCardTest/1.0" },
  }), deps);
  assert.equal(res.status, 200, path);
  return res.text();
}

class MemoryCache implements ResponseCache {
  values = new Map<string, Response>();
  matchCalls = 0;
  hits = 0;
  puts = 0;
  async match(key: string): Promise<Response | undefined> {
    this.matchCalls += 1;
    const hit = this.values.get(key);
    if (hit) this.hits += 1;
    return hit?.clone();
  }
  async put(key: string, response: Response): Promise<void> {
    this.puts += 1;
    this.values.set(key, response);
  }
}

describe("catalog read model", () => {
  let fixture: Fixture;
  before(async () => {
    fixture = await buildFixture();
  });

  it("matches legacy responses byte-for-byte across route shapes", async () => {
    const card = fixture.cards[17].id;
    const paths = [
      `/v1/cards/${card}`,
      "/v1/cards?limit=17&offset=3",
      "/v1/cards?limit=1.5&offset=0.5",
      `/v1/cards?country=us&network=visa&limit=20`,
      `/v1/search?q=${encodeURIComponent("rogers wemc")}&limit=20`,
      `/v1/search?q=${encodeURIComponent("招商银行")}&limit=20`,
      "/v1/indexes/country",
    ];
    for (const path of paths) {
      const shardedReads: string[] = [];
      const sharded = await bodyFor(depsFor(fixture.sharded, shardedReads), path);
      const legacy = await bodyFor(depsFor(fixture.legacy), path);
      assert.equal(sharded, legacy, path);
      assert.ok(!shardedReads.includes("cards:all"), `${path} used legacy cards:all`);
    }
  });

  it("point reads use the manifest and exactly one shard", async () => {
    const reads: string[] = [];
    const id = fixture.cards[0].id;
    await bodyFor(depsFor(fixture.sharded, reads), `/v1/cards/${id}`);
    assert.ok(reads.includes("catalog/v1/manifest"));
    assert.equal(reads.filter((key) => key.startsWith("catalog/v1/shard/")).length, 1);
    assert.ok(!reads.includes("cards:all"));
  });

  it("paginates before hydration and uses exact indexes", async () => {
    const reads: string[] = [];
    const path = "/v1/cards?country=us&limit=50";
    const body = JSON.parse(await bodyFor(depsFor(fixture.sharded, reads), path));
    assert.ok(body.data.length <= 50);
    assert.ok(body.data.every((card: Card) => card.country === "us"));
    assert.ok(reads.includes("index:country"));
    assert.ok(reads.filter((key) => key.startsWith("catalog/v1/shard/")).length <= 6);
  });

  it("preserves exact display issuer matching when issuer names vary within an issuer id", async () => {
    for (const issuer of ["TD", "TD Bank"]) {
      const path = `/v1/cards?issuer=${encodeURIComponent(issuer)}&limit=100`;
      const sharded = JSON.parse(await bodyFor(depsFor(fixture.sharded), path));
      const legacy = JSON.parse(await bodyFor(depsFor(fixture.legacy), path));
      assert.deepEqual(sharded, legacy);
      assert.ok(sharded.data.every((card: Card) => card.issuer === issuer));
    }
  });

  it("treats object prototype member filter values as absent", async () => {
    const body = JSON.parse(await bodyFor(depsFor(fixture.sharded), "/v1/cards?country=constructor"));
    assert.equal(body.total, 0);
    assert.deepEqual(body.data, []);
  });

  it("falls back to public index keys without reading the legacy catalog", async () => {
    const broken = new Map(fixture.sharded);
    broken.delete("catalog/v1/manifest");
    const reads: string[] = [];
    const actual = await bodyFor(depsFor(broken, reads), "/v1/indexes/country");
    const expected = await bodyFor(depsFor(fixture.legacy), "/v1/indexes/country");
    assert.equal(actual, expected);
    assert.ok(reads.includes("index:country"));
    assert.ok(!reads.includes("cards:all"));
  });

  it("coalesces concurrent cold shard loads", async () => {
    const reads: string[] = [];
    const deps = depsFor(fixture.sharded, reads);
    clearCatalogCache();
    const id = fixture.cards[0].id;
    const responses = await Promise.all(Array.from({ length: 5 }, () =>
      handleRequest(new Request(`https://example.test/v1/cards/${id}`, {
        headers: { "User-Agent": "OpenCardTest/1.0" },
      }), deps)
    ));
    assert.deepEqual(responses.map((res) => res.status), [200, 200, 200, 200, 200]);
    assert.equal(reads.filter((key) => key === "catalog/v1/manifest").length, 1);
    assert.equal(reads.filter((key) => key.startsWith("catalog/v1/shard/")).length, 1);
  });

  it("falls back byte-for-byte when the read model is absent, incompatible or corrupt", async () => {
    const id = fixture.cards[0].id;
    const cases: Array<[string, string, (kv: Kv) => void]> = [
      ["absent", `/v1/cards/${id}`, (kv) => kv.delete("catalog/v1/manifest")],
      ["incompatible", `/v1/cards/${id}`, (kv) => {
        const manifest = JSON.parse(kv.get("catalog/v1/manifest")!);
        manifest.version = 2;
        kv.set("catalog/v1/manifest", JSON.stringify(manifest));
      }],
      ["missing shard", `/v1/cards/${id}`, (kv) => kv.delete("catalog/v1/shard/000000")],
      ["tampered search", "/v1/search?q=cobalt", (kv) => {
        kv.set("catalog/v1/search-docs", "[]");
      }],
    ];
    for (const [name, path, mutate] of cases) {
      const broken = new Map(fixture.sharded);
      mutate(broken);
      const actual = await bodyFor(depsFor(broken), path);
      const expected = await bodyFor(depsFor(fixture.legacy), path);
      assert.equal(actual, expected, name);
    }
  });

  it("keeps getJson-only catalog stores backward compatible", async () => {
    const deps = depsFor(fixture.sharded);
    deps.store = {
      async getJson<T>(key: string): Promise<T | null> {
        const raw = fixture.sharded.get(key);
        return raw ? (JSON.parse(raw) as T) : null;
      },
    };
    const path = `/v1/search?q=${encodeURIComponent("rogers wemc")}&status=active&limit=20`;
    const actual = await bodyFor(deps, path);
    const expected = await bodyFor(depsFor(fixture.legacy), path);
    assert.equal(actual, expected);
  });

  it("adds CORS to cached responses that lack it", async () => {
    const cache = new MemoryCache();
    const url = "https://example.test/v1/meta";
    cache.values.set(url, new Response("cached", { status: 200, headers: { ETag: "cached" } }));
    const res = await handleRequest(new Request(url, {
      headers: { "User-Agent": "OpenCardTest/1.0" },
    }), depsFor(fixture.sharded, [], { responseCache: cache }));
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
    assert.equal(res.headers.get("Access-Control-Expose-Headers"), "ETag");
  });

  it("does not serve cached responses before the client-id gate", async () => {
    const cache = new MemoryCache();
    const url = "https://example.test/v1/meta";
    cache.values.set(url, new Response("cached", { status: 200 }));
    const deps = depsFor(fixture.sharded, [], { responseCache: cache });
    deps.config.requireClientId = true;
    const res = await handleRequest(new Request(url), deps);
    assert.equal(res.status, 400);
    assert.equal(cache.matchCalls, 0);
  });

  it("does not serve cached responses before the rate-limit gate", async () => {
    const cache = new MemoryCache();
    const url = "https://example.test/v1/meta";
    cache.values.set(url, new Response("cached", { status: 200 }));
    const deps = depsFor(fixture.sharded, [], {
      responseCache: cache,
      rateLimiter: { check: async () => ({ ok: false, retryAfter: 30, remainingMinute: 0, remainingDay: 0 }) },
    });
    deps.config.rateLimitEnabled = true;
    const res = await handleRequest(new Request(url, { headers: { "User-Agent": "test" } }), deps);
    assert.equal(res.status, 429);
    assert.equal(cache.matchCalls, 0);
  });

  it("serves response cache entries only after both gates pass", async () => {
    const cache = new MemoryCache();
    let checks = 0;
    const deps = depsFor(fixture.sharded, [], {
      responseCache: cache,
      rateLimiter: { check: async () => {
        checks += 1;
        return { ok: true, remainingMinute: 11 - checks, remainingDay: 101 - checks };
      } },
    });
    deps.config.rateLimitEnabled = true;
    const url = "https://example.test/v1/meta";
    const request = () => new Request(url, { headers: { "User-Agent": "test" } });
    const first = await handleRequest(request(), deps);
    const second = await handleRequest(request(), deps);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(first.headers.get("X-RateLimit-Remaining-Minute"), "10");
    assert.equal(second.headers.get("X-RateLimit-Remaining-Minute"), "9");
    assert.equal(checks, 2);
    assert.equal(cache.hits, 1);
    assert.equal(cache.puts, 1);
  });
});

describe("owned module conventions", () => {
  const modules = [
    "worker/src/router.ts",
    "worker/src/search.ts",
    "worker/src/types.ts",
    "worker/src/card-image.ts",
    "worker/src/catalog-read-model.ts",
    "worker/src/query-planner.ts",
    "bench/worker-routes.bench.ts",
  ];

  it("stays within module, comment and function-length budgets", async () => {
    for (const mod of modules) {
      const src = await readFile(new URL(`../../${mod}`, import.meta.url), "utf8");
      const lines = src.split("\n");
      assert.ok(lines.length <= 300, `${mod}: ${lines.length} lines > 300`);
      const nonBlank = lines.filter((line) => line.trim().length > 0);
      const comments = lines.filter((line) => /^\s*(\/\/|\/\*|\*)/.test(line)).length;
      assert.ok(comments * 20 <= nonBlank.length, `${mod}: comment budget exceeded`);
      assert.ok(!/^\s*\/\/\s*(const|let|var|function|if|for|return|await|import)/m.test(src), `${mod}: commented-out code`);
      for (let start = 0; start < lines.length; start++) {
        if (!/^\s*(?:export\s+)?(?:async\s+)?function\s+\w+/.test(lines[start])) continue;
        let end = start;
        while (end < lines.length && lines[end] !== "}") end++;
        assert.ok(end - start + 1 <= 90, `${mod}: function lines ${end - start + 1} > 90`);
      }
    }
  });
});
