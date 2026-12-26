import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { before, describe, it } from "node:test";

type Card = Record<string, any>;
type Entry = {
  card: Card;
  f: { name: string; issuer: string; other: string };
  words: string;
};
type SearchEngine = {
  createIndex(cards: Card[]): {
    entries: Entry[];
    cardsById: Map<string, Card>;
    sortedWords: string[];
    wordPostings: Uint32Array[];
    trigramPostings: Map<string, Uint32Array>;
    candidateStamps: Uint32Array;
    search(query: string): Card[];
  };
  norm(value: unknown): string;
  aliases(card: Card): string[];
  money(amount: number, currency?: string): string;
  fee(card: Card): string;
};

const imported = (await import("../../site/search-engine.js")) as Record<string, any>;
const Search = (imported.OpenCardSearch ?? imported.default ?? (globalThis as any).OpenCardSearch) as SearchEngine & Record<string, any>;

const NETWORKS: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", discover: "Discover", unionpay: "UnionPay", other: "Other network" };
const TIERS: Record<string, string> = { classic: "Classic", standard: "Standard", traditional: "Traditional", signature: "Signature", infinite: "Infinite", platinum: "Platinum", world: "World", world_elite: "World Elite", world_legend: "World Legend", diamond: "Diamond", infinite_privilege: "Infinite Privilege", gold: "Gold" };
const ALIASES: Record<string, Record<string, string[]>> = {
  mastercard: { world_elite: ["wemc", "wem"], world: ["wmc"], world_legend: ["wlmc"] },
  visa: { infinite: ["vi"], infinite_privilege: ["vip"], signature: ["vs"] },
  amex: { "*": ["amex"] },
};
const TIER_ALIASES: Record<string, string[]> = { platinum: ["plat"] };
const COUNTRIES: Record<string, string> = { us: "United States", ca: "Canada", cn: "China" };
const STATUS: Record<string, string> = { active: "Active", discontinued: "Discontinued", invite_only: "Invite only", unknown: "Status unknown" };
const NON_ASCII = /[^\x00-\x7f]/;

function legacyNorm(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[®™©]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function legacyAliases(card: Card): string[] {
  const byNetwork = ALIASES[card.network] ?? {};
  return [...(byNetwork["*"] ?? []), ...(byNetwork[card.network_tier] ?? []), ...(TIER_ALIASES[card.network_tier] ?? [])];
}

function legacyIndex(card: Card): Entry {
  const tier = card.network_tier && card.network_tier !== "none" ? TIERS[card.network_tier] || card.network_tier : "";
  const fields = {
    name: legacyNorm(card.name),
    issuer: legacyNorm([card.issuer, card.issuer_id].join(" ")),
    other: legacyNorm([
      NETWORKS[card.network] || card.network, card.network, tier,
      card.country, COUNTRIES[card.country], card.country === "us" ? "usa" : "",
      card.id, STATUS[card.status], card.segment, card.type,
      card.rewards?.currency_label,
      legacyAliases(card).join(" "),
      card.localized_names ? Object.values(card.localized_names).join(" ") : "",
    ].join(" ")),
  };
  return { card, f: fields, words: ` ${fields.name} ${fields.issuer} ${fields.other} ` };
}

function hasWordPrefix(text: string, token: string): boolean {
  return ` ${text}`.includes(` ${token}`);
}

function legacyScore(entry: Entry, tokens: string[], phrase: string): number {
  let total = 0;
  for (const token of tokens) {
    if (hasWordPrefix(entry.f.name, token)) total += 10;
    else if (hasWordPrefix(entry.f.issuer, token)) total += 6;
    else if (hasWordPrefix(entry.f.other, token)) total += 3;
    else if ((token.length >= 3 || NON_ASCII.test(token)) && entry.words.includes(token)) total += NON_ASCII.test(token) ? 8 : 1;
    else return 0;
  }
  if (entry.f.name.startsWith(phrase)) total += 12;
  else if (hasWordPrefix(entry.f.name, phrase)) total += 6;
  if (entry.card.status === "active") total += 2;
  return total;
}

function legacySearch(entries: Entry[], query: string): Card[] {
  const phrase = legacyNorm(query);
  if (!phrase) return [];
  const tokens = phrase.split(" ");
  return entries
    .map((entry) => ({ score: legacyScore(entry, tokens, phrase), entry }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.card.name.localeCompare(b.entry.card.name))
    .map((hit) => hit.entry.card);
}

function ids(cards: Card[]): string[] {
  return cards.map((card) => card.id);
}

function digest(values: string[]): string {
  return createHash("sha256").update(values.join("\n")).digest("hex");
}

let cards: Card[];
let engine: ReturnType<SearchEngine["createIndex"]>;
let legacyEntries: Entry[];

before(async () => {
  cards = JSON.parse(await readFile(new URL("../../exports/cards-all.json", import.meta.url), "utf8")) as Card[];
  engine = Search.createIndex(cards);
  legacyEntries = cards.map(legacyIndex);
});

describe("site search engine", () => {
  it("loads as a browser global and as a Bun module", () => {
    assert.equal((globalThis as any).OpenCardSearch, Search);
    assert.equal(imported.default, Search);
    assert.equal(imported.OpenCardSearch, Search);
    assert.equal(typeof Search.createIndex, "function");
  });

  it("indexes every catalog card and precomputes id lookup", () => {
    assert.equal(cards.length, 568);
    assert.equal(engine.entries.length, cards.length);
    assert.ok(engine.cardsById instanceof Map);
    assert.equal(engine.cardsById.size, cards.length);
    for (const card of cards) assert.equal(engine.cardsById.get(card.id), card);
  });

  it("builds sorted prefix postings, trigram fallback postings, and candidate stamps", () => {
    assert.ok(engine.sortedWords.length > 0);
    for (let i = 1; i < engine.sortedWords.length; i += 1) assert.ok(engine.sortedWords[i - 1] < engine.sortedWords[i]);
    assert.equal(engine.wordPostings.length, engine.sortedWords.length);
    assert.ok(engine.trigramPostings.size > 0);
    assert.ok(engine.candidateStamps instanceof Uint32Array);
    assert.equal(engine.candidateStamps.length, cards.length);
    for (const entry of engine.entries as any[]) {
      assert.equal(entry.padded.name, ` ${entry.f.name}`);
      assert.equal(entry.padded.issuer, ` ${entry.f.issuer}`);
      assert.equal(entry.padded.other, ` ${entry.f.other}`);
    }
  });

  it("normalizes text and expands network and tier aliases", () => {
    assert.equal(Search.norm(" Café® Platinum  招商\u3000银行 "), "cafe platinum 招商 银行");
    assert.deepEqual(Search.aliases({ network: "mastercard", network_tier: "world_elite" }), ["wemc", "wem"]);
    assert.deepEqual(Search.aliases({ network: "visa", network_tier: "infinite" }), ["vi"]);
    assert.deepEqual(Search.aliases({ network: "visa", network_tier: "platinum" }), ["plat"]);
    assert.deepEqual(Search.aliases({ network: "amex", network_tier: "none" }), ["amex"]);
  });

  it("locks exact representative ranking fingerprints", () => {
    const cases = [
      ["sapphire", 3, "2613875492473a996e046b8da7a6429ed2bf6398f2bbe57e43c7fa342eec49cd"],
      ["world elite", 66, "0e9509c9e8639e5a94af9a6a212b9865bf12b075f9faf7b61a99129f5cb8c254"],
      ["wemc", 64, "c192289a984d77c8dc18a1138712acf672050595eb8967c0deb880d8bd53d429"],
      ["vi", 271, "a11fb8729dfd047975e59521cc48a8dd6fdb200f1596c0f078099c1030c4d38b"],
      ["plat", 45, "0a1b361fc87ec69c2f772b1ee9b3bcfa34806b7c72b3e493bdcba2cee4c1c7e4"],
      ["招商银行", 2, "ebfdd2780d7241f9aca5535f66291ef2a667648ef43fd5e08bcfc1d7a9409d22"],
      ["discontinued amex", 10, "500176c775975e844a8c0dc220bda771b342aa278bb43d535918b84dcd23f648"],
      ["apphire", 3, "840df6be46282370be4152e2dca4a4270b9b27f5b84853b7cddf5178107cb332"],
      ["hase", 49, "d8a07ba2b077d4e816e3db3883282b9c5e3ddb27429c924066a6e4667eb007c4"],
      ["amex platinum", 12, "917af0dd40be5f7efbba7ba38ae7fbe5cebf9f36d5708f16de23cb1a41907473"],
    ] as const;
    for (const [query, count, hash] of cases) {
      const result = ids(engine.search(query));
      assert.equal(result.length, count, query);
      assert.equal(digest(result), hash, query);
    }
    assert.deepEqual(ids(engine.search("sapphire")), ["us-chase-sapphire-reserve-business", "us-chase-sapphire-preferred", "us-chase-sapphire-reserve"]);
    assert.deepEqual(ids(engine.search("招商银行")), ["cn-cmb-jcb-all-currency", "cn-cmb-classic-platinum"]);
    assert.deepEqual(engine.search(""), []);
    assert.deepEqual(engine.search("zzzzzz"), []);
  });

  it("matches the legacy full scan exactly across catalog-derived queries", () => {
    const queries = new Set<string>(["", "zzzzzz", "招商银行", "招商 bank", "discontinued amex", "world elite", "wemc", "vi", "plat"]);
    for (const card of cards) {
      queries.add(card.name);
      queries.add(card.issuer);
      queries.add(card.id);
      for (const localized of Object.values(card.localized_names ?? {})) queries.add(String(localized));
    }
    const words = new Set<string>();
    for (const entry of legacyEntries) for (const word of entry.words.split(/\s+/)) if (word) words.add(word);
    for (const word of words) {
      for (let length = 1; length <= Math.min(4, word.length); length += 1) queries.add(word.slice(0, length));
      if (word.length >= 3) {
        queries.add(word.slice(-3));
        if (word.length > 4) queries.add(word.slice(1, 5));
      }
    }
    for (const query of queries) {
      assert.deepEqual(ids(engine.search(query)), ids(legacySearch(legacyEntries, query)), `query ${JSON.stringify(query)}`);
    }
  });

  it("caches currency formatters by currency and decimals", () => {
    const OriginalNumberFormat = Intl.NumberFormat;
    let constructed = 0;
    class CountingNumberFormat extends OriginalNumberFormat {
      constructor(locales?: Intl.LocalesArgument, options?: Intl.NumberFormatOptions) {
        super(locales, options);
        constructed += 1;
      }
    }
    Intl.NumberFormat = CountingNumberFormat;
    try {
      Search.money(1, "EUR");
      Search.money(2, "EUR");
      assert.equal(constructed, 1);
      Search.money(1.5, "EUR");
      assert.equal(constructed, 2);
      Search.money(1, "CAD");
      assert.equal(constructed, 3);
    } finally {
      Intl.NumberFormat = OriginalNumberFormat;
    }
  });

  it("formats row fees through the shared money helper", () => {
    assert.equal(Search.money(95, "USD"), "$95");
    assert.equal(Search.fee({ annual_fee: { amount: 95, currency: "USD", first_year: 0 } }), "$95 annual fee, $0 in the first year");
    assert.equal(Search.fee({ annual_fee: { amount: 0, currency: "CAD", first_year: 0 } }), "CA$0 annual fee");
    assert.equal(Search.fee({ annual_fee: null }), "Annual fee not listed");
  });
});

describe("site integration", () => {
  it("loads the engine before main under the self-only CSP", async () => {
    const html = await readFile(new URL("../../site/index.html", import.meta.url), "utf8");
    assert.match(html, /Content-Security-Policy[^>]*script-src 'self'/);
    const engineAt = html.indexOf('<script src="search-engine.js" defer></script>');
    const mainAt = html.indexOf('<script src="main.js" defer></script>');
    assert.ok(engineAt >= 0, "search-engine script missing");
    assert.ok(mainAt > engineAt, "search-engine must execute before main.js");
  });

  it("keeps main.js within the extraction line budget", async () => {
    const source = await readFile(new URL("../../site/main.js", import.meta.url), "utf8");
    assert.ok(source.split("\n").length <= 620, `main.js has ${source.split("\n").length} lines`);
  });
});
