import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { createCoverageMatchIndex, isCovered, matchCoverage, normName } from "../../scripts/coverage-match.ts";
import type { CoverageResult, LocalCard } from "../../scripts/coverage-match.ts";

function referenceCovered(name: string, issuer: string, locals: LocalCard[]): CoverageResult {
  const nn = new Set(normName(name).split(" ").filter(Boolean));
  const ii = issuer
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/[^a-z. ]+/g, "")
    .trim();
  const aliases: Record<string, string> = {
    "american express": "amex",
    "bank of america": "bank-of-america",
    "capital one": "capital-one",
    "us bank": "us-bank",
    "u.s. bank": "us-bank",
    "wells fargo": "wells-fargo",
    "first national bank of omaha": "fnbo",
    "goldman sachs": "goldman-sachs",
    "jpmorgan chase": "chase",
    citibank: "citi",
  };
  const normalizedIssuer = aliases[ii] ?? ii.replace(/\./g, "").replace(/ +/g, "-");
  let best = 0;
  let nearest: string | null = null;
  for (const local of locals) {
    const on = new Set([...local.nameTokens, ...local.id.split("-")]);
    if (nn.size === 0 || on.size === 0) continue;
    const issuerOk = Boolean(normalizedIssuer) &&
      (normalizedIssuer === local.issuerId || normalizedIssuer.includes(local.issuerId) ||
        local.issuerId.includes(normalizedIssuer) || local.id.includes(normalizedIssuer));
    const inter = [...nn].filter((token) => on.has(token)).length;
    const union = new Set([...nn, ...on]).size;
    const jaccard = union ? inter / union : 0;
    const contains = [...nn].every((token) => on.has(token));
    const score = contains && issuerOk ? 1 : jaccard + (issuerOk ? 0.2 : 0);
    if (score > best) {
      best = score;
      nearest = local.id;
    }
  }
  return { covered: best >= 0.62, nearest, score: Math.round(best * 100) / 100 };
}

function local(id: string, name: string, issuerId: string): LocalCard {
  return { id, nameTokens: new Set(normName(name).split(" ").filter(Boolean)), issuerId };
}

const fixtureLocals: LocalCard[] = [
  local("us-amex-gold", "American Express® Gold Card", "amex"),
  local("us-amex-lowes-business", "Lowe's Business Rewards Card from American Express", "amex"),
  local("us-chase-world-of-hyatt", "World of Hyatt Credit Card", "chase"),
  local("us-citi-custom-cash", "Citi Custom Cash℠ Card", "citi"),
  local("us-capital-one-venture-x", "Venture X Rewards", "capital-one"),
  local("cn-icbc-mudan- platinum", "工商银行 牡丹 白金 信用卡", "icbc"),
  local("us-empty-name", "", "empty-issuer"),
  local("us-punctuation-plus", "A+ B/C — Rewards!", "odd bank"),
  local("us-fnbo-everest", "Everest Rewards", "fnbo"),
  local("us-duplicate-first", "duplicate alpha rewards", "tiebank"),
  local("us-duplicate-second", "duplicate alpha rewards", "tiebank"),
];

const nameCases = [
  "", "gold", "Gold Card", "American Express Gold", "Lowes", "Lowe's Business Rewards",
  "World of Hyatt", "world hyatt business", "Citi Custom Cash", "Venture X", "venture rewards",
  "工商银行 牡丹 白金", "牡丹", "a+ b/c rewards", "everest", "duplicate alpha", "duplicate alpha rewards",
  "zzzz zero overlap", "the card of credit", "®™©", "McArthur's® Platinum+",
];
const issuerCases = [
  "", "AMERICAN_EXPRESS", "American Express", "amex", "JPMorgan Chase", "chase", "Citibank",
  "Capital One", "U.S. Bank", "us bank", "First National Bank of Omaha", "Goldman Sachs",
  "Wells Fargo", "icbc", "odd bank", "empty issuer", "tiebank", "unknown", "bank-of-america",
];

describe("coverage matcher generated parity corpus", () => {
  it("matches the reference implementation for the exhaustive case cross product", () => {
    const index = createCoverageMatchIndex(fixtureLocals);
    for (const name of nameCases) {
      for (const issuer of issuerCases) {
        assert.deepEqual(matchCoverage(name, issuer, index), referenceCovered(name, issuer, fixtureLocals), `${name} / ${issuer}`);
      }
    }
  });

  it("keeps zero-overlap issuer-only candidates visible", () => {
    const result = isCovered("zzzz zero overlap", "AMERICAN_EXPRESS", fixtureLocals);
    assert.equal(result.nearest, "us-amex-gold");
    assert.equal(result.score, 0.2);
    assert.equal(result.covered, false);
  });

  it("preserves original-order tie breaking for duplicate scores", () => {
    const result = isCovered("duplicate alpha", "tiebank", fixtureLocals);
    assert.equal(result.nearest, "us-duplicate-first");
  });

  it("preserves empty input behavior", () => {
    assert.deepEqual(isCovered("", "amex", fixtureLocals), referenceCovered("", "amex", fixtureLocals));
    assert.deepEqual(isCovered("gold", "", fixtureLocals), referenceCovered("gold", "", fixtureLocals));
  });
});

describe("coverage module conventions", () => {
  const files = [
    "scripts/coverage-check.ts",
    "scripts/coverage-match.ts",
    "bench/coverage.bench.ts",
    "tests/schema/coverage-match-parity.test.ts",
  ];

  it("keeps modules within line and comment budgets", () => {
    for (const file of files) {
      const lines = readFileSync(file, "utf8").split("\n");
      const codeLines = lines.filter((line) => line.trim()).length;
      const commentLines = lines.filter((line) => /^\s*(\/\/|\/\*|\*)/.test(line)).length;
      assert.ok(lines.length <= 300, `${file} has ${lines.length} lines`);
      assert.ok(commentLines <= codeLines * 0.05, `${file} comment budget exceeded`);
    }
  });

  it("keeps function bodies at or below 90 lines", () => {
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const lines = source.split("\n");
      lines.forEach((line, start) => {
        if (!/\bfunction\b|=>/.test(line) || !line.includes("{")) return;
        let depth = 0;
        let end = start;
        for (; end < lines.length; end += 1) {
          for (const char of lines[end]) {
            if (char === "{") depth += 1;
            if (char === "}") depth -= 1;
          }
          if (end === start && depth === 0) break;
          if (depth === 0 && end > start) break;
        }
        assert.ok(end - start + 1 <= 90, `${file} function at line ${start + 1} exceeds 90 lines`);
      });
    }
  });
});
