import assert from "node:assert/strict";
import { describe, it, before } from "node:test";
import { buildIndexArtifacts } from "../../scripts/build-indexes.ts";
import {
  handleTestRequest,
  resetTestRateLimits,
  type MemoryKv,
} from "../../scripts/export-handler.ts";
import { clearCatalogCache, handleRequest } from "../../worker/src/router.ts";
import {
  compileSearchQuery,
  matchCompiledSearch,
  searchMatch,
  searchText,
} from "../../worker/src/search.ts";

async function buildKv(): Promise<MemoryKv> {
  const a = await buildIndexArtifacts();
  const kv: MemoryKv = new Map();
  kv.set("meta", JSON.stringify(a.meta));
  kv.set("cards:all", JSON.stringify(a["cards:all"]));
  kv.set("cards:by-id", JSON.stringify(a["cards:by-id"]));
  kv.set("index:country", JSON.stringify(a["index:country"]));
  kv.set("index:issuer", JSON.stringify(a["index:issuer"]));
  kv.set("index:network", JSON.stringify(a["index:network"]));
  kv.set("index:network_tier", JSON.stringify(a["index:network_tier"]));
  return kv;
}

describe("API contract /v1", () => {
  let kv: MemoryKv;

  before(async () => {
    kv = await buildKv();
  });

  it("health is ok without client id", async () => {
    const res = await handleTestRequest(
      new Request("https://example.test/v1/health"),
      { kv, MODE: "official", REQUIRE_CLIENT_ID: "true" },
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
  });

  it("answers CORS preflight with 204 and allowed methods", async () => {
    const res = await handleTestRequest(
      new Request("https://example.test/v1/cards", { method: "OPTIONS" }),
      { kv, MODE: "official", REQUIRE_CLIENT_ID: "true" },
    );
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
    assert.equal(
      res.headers.get("Access-Control-Allow-Methods"),
      "GET, HEAD, OPTIONS",
    );
    assert.equal(
      res.headers.get("Access-Control-Allow-Headers"),
      "X-Client-Name",
    );
    assert.equal(res.headers.get("Access-Control-Max-Age"), "86400");
  });

  it("sets Access-Control-Allow-Origin on GET responses", async () => {
    const res = await handleTestRequest(
      new Request("https://example.test/v1/cards?limit=1", {
        headers: { "User-Agent": "OpenCardTest/1.0" },
      }),
      { kv, MODE: "selfhost" },
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
  });

  it("official mode requires client identification", async () => {
    const res = await handleTestRequest(
      new Request("https://example.test/v1/cards"),
      { kv, MODE: "official", REQUIRE_CLIENT_ID: "true" },
    );
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, "client_identification_required");
  });

  it("lists cards with filter and pagination", async () => {
    const res = await handleTestRequest(
      new Request("https://example.test/v1/cards?country=us&limit=2", {
        headers: { "User-Agent": "OpenCardTest/1.0" },
      }),
      { kv, MODE: "selfhost" },
    );
    assert.equal(res.status, 200);
    assert.match(res.headers.get("Cache-Control") ?? "", /max-age=/);
    const body = await res.json();
    assert.ok(body.total >= 1);
    assert.equal(body.limit, 2);
    assert.ok(body.data.every((c: { country: string }) => c.country === "us"));
  });

  it("gets card by id and 404s missing", async () => {
    const ok = await handleTestRequest(
      new Request(
        "https://example.test/v1/cards/us-chase-sapphire-preferred",
        { headers: { "X-Client-Name": "tests" } },
      ),
      { kv },
    );
    assert.equal(ok.status, 200);
    const card = await ok.json();
    assert.equal(card.id, "us-chase-sapphire-preferred");
    assert.equal(card.network_tier, "signature");

    const missing = await handleTestRequest(
      new Request("https://example.test/v1/cards/no-such-card", {
        headers: { "X-Client-Name": "tests" },
      }),
      { kv },
    );
    assert.equal(missing.status, 404);
  });

  it("falls back to default card image when image.url is null", async () => {
    // Synthetic card on a local kv copy: no dependency on any real card
    // lacking art (cards gain images over time).
    const kv2: MemoryKv = new Map(kv);
    const byId = JSON.parse(kv2.get("cards:by-id")!);
    const donor = byId[Object.keys(byId)[0]];
    byId["zz-test-no-image"] = { ...donor, id: "zz-test-no-image", image: null };
    kv2.set("cards:by-id", JSON.stringify(byId));
    const all = JSON.parse(kv2.get("cards:all")!);
    all.push({ ...donor, id: "zz-test-no-image", image: null });
    kv2.set("cards:all", JSON.stringify(all));
    const res = await handleTestRequest(
      new Request("https://example.test/v1/cards/zz-test-no-image", {
        headers: { "X-Client-Name": "tests" },
      }),
      { kv: kv2 },
    );
    assert.equal(res.status, 200);
    const card = await res.json();
    assert.equal(
      card.image.url,
      "https://example.test/v1/assets/default-card.webp",
    );
    assert.equal(card.image.local_path, "images/default-card.webp");
  });

  it("keeps real issuer image URLs", async () => {
    const res = await handleTestRequest(
      new Request(
        "https://example.test/v1/cards/us-chase-sapphire-reserve",
        { headers: { "X-Client-Name": "tests" } },
      ),
      { kv },
    );
    assert.equal(res.status, 200);
    const card = await res.json();
    assert.match(card.image.url, /^https:\/\/creditcards\.chase\.com\//);
  });

  it("serves default card asset without client id", async () => {
    const res = await handleTestRequest(
      new Request("https://example.test/v1/assets/default-card.webp"),
      { kv, MODE: "official", REQUIRE_CLIENT_ID: "true" },
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Content-Type"), "image/webp");
    const buf = new Uint8Array(await res.arrayBuffer());
    assert.ok(buf.byteLength > 100);
    // RIFF....WEBP
    assert.equal(String.fromCharCode(...buf.slice(0, 4)), "RIFF");
  });

  it("lists cards with default image fallback applied", async () => {
    const res = await handleTestRequest(
      new Request("https://example.test/v1/cards?country=cn&limit=10", {
        headers: { "User-Agent": "OpenCardTest/1.0" },
      }),
      { kv },
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.data.length >= 1);
    for (const card of body.data) {
      assert.ok(typeof card.image?.url === "string" && card.image.url.length > 0);
    }
  });

  it("meta includes default_card_image URL", async () => {
    const res = await handleTestRequest(
      new Request("https://example.test/v1/meta", {
        headers: { "User-Agent": "OpenCardTest/1.0" },
      }),
      { kv },
    );
    assert.equal(res.status, 200);
    const meta = await res.json();
    assert.equal(
      meta.default_card_image,
      "https://example.test/v1/assets/default-card.webp",
    );
  });


  it("search by q", async () => {
    const res = await handleTestRequest(
      new Request("https://example.test/v1/search?q=cobalt", {
        headers: { "User-Agent": "OpenCardTest/1.0" },
      }),
      { kv },
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.total >= 1);
    assert.ok(
      body.data.some((c: { id: string }) => c.id.includes("cobalt")),
    );
  });

  async function searchIds(q: string, extra = ""): Promise<string[]> {
    const res = await handleTestRequest(
      new Request(
        `https://example.test/v1/search?q=${encodeURIComponent(q)}&limit=100${extra}`,
        { headers: { "User-Agent": "OpenCardTest/1.0" } },
      ),
      { kv },
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    return body.data.map((c: { id: string }) => c.id);
  }

  for (const q of ["rogers wemc", "rogers elite", "Rogers World Elite", "ROGERS® red"]) {
    it(`token search finds the Rogers card for "${q}"`, async () => {
      assert.ok(
        (await searchIds(q)).includes("ca-rogers-red-world-elite-mastercard"),
      );
    });
  }

  it("aliases only match cards on that network and tier", async () => {
    const ids = await searchIds("wemc", "&country=ca");
    assert.ok(ids.length > 0);
    const byId = JSON.parse(kv.get("cards:by-id") ?? "{}");
    for (const id of ids) {
      assert.equal(byId[id].network, "mastercard");
      assert.equal(byId[id].network_tier, "world_elite");
    }
  });

  it("matches Chinese names by substring", async () => {
    assert.ok((await searchIds("招商银行")).includes("cn-cmb-classic-platinum"));
    assert.ok((await searchIds("经典白金")).includes("cn-cmb-classic-platinum"));
    assert.ok(
      (await searchIds("china merchants")).includes("cn-cmb-classic-platinum"),
    );
  });

  it("returns nothing for a nonsense query", async () => {
    assert.deepEqual(await searchIds("zzqx wemc"), []);
    assert.deepEqual(await searchIds("®"), []);
  });

  it("returns 429 when rate limited", async () => {
    resetTestRateLimits();
    const env = {
      kv,
      MODE: "official",
      REQUIRE_CLIENT_ID: "true",
      RATE_LIMIT_ENABLED: "true",
      RATE_LIMIT_PER_MINUTE: "2",
      RATE_LIMIT_PER_DAY: "100",
    };
    const headers = {
      "User-Agent": "OpenCardTest/1.0",
      "CF-Connecting-IP": "203.0.113.9",
    };
    assert.equal(
      (
        await handleTestRequest(
          new Request("https://example.test/v1/meta", { headers }),
          env,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await handleTestRequest(
          new Request("https://example.test/v1/meta", { headers }),
          env,
        )
      ).status,
      200,
    );
    const limited = await handleTestRequest(
      new Request("https://example.test/v1/meta", { headers }),
      env,
    );
    assert.equal(limited.status, 429);
    assert.ok(limited.headers.get("Retry-After"));
    const body = await limited.json();
    assert.equal(body.error, "rate_limit_exceeded");
  });
  it("serves all four indexes and rejects unknown ones", async () => {
    const headers = { "User-Agent": "OpenCardTest/1.0" };
    for (const name of ["country", "issuer", "network", "network_tier"]) {
      const res = await handleTestRequest(
        new Request(`https://example.test/v1/indexes/${name}`, { headers }),
        { kv, MODE: "selfhost" },
      );
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(typeof body, "object");
      assert.ok(Object.keys(body).length > 0);
      const expected = JSON.parse(kv.get(`index:${name}`) ?? "{}");
      assert.deepEqual(body, expected);
    }
    const bad = await handleTestRequest(
      new Request("https://example.test/v1/indexes/bogus", { headers }),
      { kv, MODE: "selfhost" },
    );
    assert.equal(bad.status, 400);
    const body = await bad.json();
    assert.equal(body.error, "bad_request");
  });

  it("returns 405 for POST requests", async () => {
    const res = await handleTestRequest(
      new Request("https://example.test/v1/cards", {
        method: "POST",
        headers: { "User-Agent": "OpenCardTest/1.0" },
      }),
      { kv, MODE: "selfhost" },
    );
    assert.equal(res.status, 405);
    assert.equal(
      res.headers.get("Access-Control-Allow-Origin"),
      "*",
    );
    const body = await res.json();
    assert.equal(body.error, "bad_request");
  });

  it("reuses the isolate catalog cache across requests and invalidates on clear", async () => {
    class CountingKv extends Map<string, string> {
      reads = 0;
      get(key: string): string | undefined {
        if (key === "cards:all") this.reads += 1;
        return super.get(key);
      }
    }
    const counting = new CountingKv(kv);
    const headers = { "User-Agent": "OpenCardTest/1.0" };
    clearCatalogCache();
    const env = { kv: counting as MemoryKv, MODE: "selfhost" };
    for (let i = 0; i < 3; i++) {
      const res = await handleTestRequest(
        new Request("https://example.test/v1/cards?limit=1", { headers }),
        env,
      );
      assert.equal(res.status, 200);
    }
    assert.equal(counting.reads, 1);

    clearCatalogCache();
    await handleTestRequest(
      new Request("https://example.test/v1/cards?limit=1", { headers }),
      env,
    );
    assert.equal(counting.reads, 2);
    clearCatalogCache();
  });

  it("concurrent cold-cache requests wait for the shared catalog load", async () => {
    clearCatalogCache();
    let reads = 0;
    const deps = {
      cacheKey: {},
      store: {
        getJson: async <T,>(key: string): Promise<T | null> => {
          if (key === "cards:all") reads += 1;
          await new Promise((resolve) => setTimeout(resolve, 20));
          const raw = kv.get(key);
          return raw ? (JSON.parse(raw) as T) : null;
        },
      },
      rateLimiter: { check: async () => ({ ok: true }) },
      config: {
        mode: "selfhost",
        requireClientId: false,
        rateLimitEnabled: false,
        perMinute: 30,
        perDay: 500,
        cacheMaxAge: 300,
      },
    } as unknown as Parameters<typeof handleRequest>[1];
    const headers = { "User-Agent": "OpenCardTest/1.0" };
    const urls = [
      "https://example.test/v1/cards?limit=1",
      "https://example.test/v1/cards?limit=2",
      "https://example.test/v1/meta",
      "https://example.test/v1/meta?x=1",
    ];
    const responses = await Promise.all(
      urls.map((u) => handleRequest(new Request(u, { headers }), deps)),
    );
    assert.deepEqual(
      responses.map((r) => r.status),
      [200, 200, 200, 200],
    );
    assert.equal(reads, 1);
    clearCatalogCache();
  });

  it("rejects inherited property names as unknown indexes", async () => {
    const res = await handleTestRequest(
      new Request("https://example.test/v1/indexes/toString", {
        headers: { "User-Agent": "OpenCardTest/1.0" },
      }),
      { kv, MODE: "selfhost" },
    );
    assert.equal(res.status, 400);
  });

  it("compiled search matches searchMatch behavior", async () => {
    const cards = JSON.parse(kv.get("cards:all") ?? "[]");
    const queries = [
      "amex platinum",
      "rogers wemc",
      "ROGERS® red",
      "招商银行",
      "zzqx wemc",
      "vi infinite",
      "",
    ];
    for (const q of queries) {
      const compiled = compileSearchQuery(q);
      for (const card of cards.slice(0, 60)) {
        const expected = searchMatch(card, q);
        const actual =
          compiled === null
            ? false
            : matchCompiledSearch(searchText(card), compiled);
        assert.equal(actual, expected, `parity for q=${q} card=${card.id}`);
      }
    }
  });

});
