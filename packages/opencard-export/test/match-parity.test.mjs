// Exhaustive parity tests: the indexed `createCardMatcher` must agree with
// the reference `matchCard`/`scoreMatch` on every generated case, plus
// module convention checks (comment budget, module size, function length).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { scoreMatch, matchCard, createCardMatcher } from '../lib/match.mjs';

const here = dirname(fileURLToPath(import.meta.url));

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ISSUERS = [
  'Chase', 'American Express', 'Amex', 'Bank of America', 'BofA', 'Capital One',
  'Citi', 'Citibank', 'Wells Fargo', 'US Bank', 'TD Bank', 'RBC',
  'Royal Bank of Canada', 'Scotiabank', 'BMO', 'Bank of Montreal',
  'China Merchants Bank', 'ICBC', 'JPMorgan Chase', '招商银行', '',
];
const LINES = ['Sapphire', 'Venture', 'Gold', 'Platinum', 'Green', 'Blue', 'Explorer', 'Quest', 'Aspire', 'Cobalt', 'Aeroplan'];
const TIERS = ['Preferred', 'Reserve', 'Premier', 'Plus', 'Infinite', 'Select', 'Secured', 'Student', 'Business', 'Signature', 'Corporate', ''];
const CJK_BANKS = ['招商银行', '工商银行', '建设银行'];
const CJK_LINES = ['经典白金', '钻石', '青春', '车主'];

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

function genCorpus(seed, dbSize, walletCount) {
  const rng = mulberry32(seed);
  const db = [];
  for (let i = 0; i < dbSize; i++) {
    const issuer = pick(rng, ISSUERS);
    const roll = rng();
    const card = { issuer };
    if (roll < 0.15) {
      card.name = `${pick(rng, CJK_BANKS)}${pick(rng, CJK_LINES)}信用卡`;
      card.localized_names = { en: `${issuer} ${pick(rng, LINES)} ${pick(rng, TIERS)} Card`.replace(/\s+/g, ' ').trim() };
    } else {
      card.name = `${issuer} ${pick(rng, LINES)} ${pick(rng, TIERS)} Card`.replace(/\s+/g, ' ').trim();
      if (rng() < 0.15) card.localized_names = { zh: `${pick(rng, CJK_BANKS)}${pick(rng, CJK_LINES)}信用卡` };
    }
    card.id = `us-card-${i}`;
    if (rng() < 0.05) card.name = '';
    db.push(card);
  }
  const wallets = [];
  for (let i = 0; i < walletCount; i++) {
    const roll = rng();
    if (roll < 0.4) {
      const src = db[Math.floor(rng() * db.length)];
      wallets.push({ name: src.name, issuer: src.issuer });
    } else if (roll < 0.6) {
      const src = db[Math.floor(rng() * db.length)];
      const words = String(src.name || '').split(' ').filter((w) => !/^(card|credit)$/i.test(w));
      wallets.push({ name: words.slice(1).join(' '), issuer: src.issuer });
    } else if (roll < 0.7) {
      const src = db[Math.floor(rng() * db.length)];
      wallets.push({ name: src.name, issuer: pick(rng, ISSUERS) });
    } else if (roll < 0.8) {
      wallets.push({ name: `${pick(rng, ISSUERS)} ${pick(rng, LINES)} ${pick(rng, TIERS)}`.trim(), issuer: pick(rng, ISSUERS) });
    } else if (roll < 0.85) {
      wallets.push({ name: `${pick(rng, CJK_BANKS)}${pick(rng, CJK_LINES)}信用卡`, issuer: pick(rng, ISSUERS) });
    } else if (roll < 0.9) {
      wallets.push({ name: '', issuer: '' });
    } else if (roll < 0.95) {
      wallets.push({ name: 'The Card', issuer: '' });
    } else {
      wallets.push({ name: 'Gold Card', issuer: 'American Express' });
    }
  }
  return { db, wallets };
}

function assertParity(db, wallets, thresholds, label) {
  const matcher = createCardMatcher(db);
  for (const threshold of thresholds) {
    const opts = threshold === undefined ? {} : { threshold };
    for (const wallet of wallets) {
      const expected = matchCard(wallet, db, opts);
      const actual = matcher.match(wallet, opts);
      if (!expected || !actual) {
        assert.equal(actual, expected, `${label} null mismatch thr=${threshold} wallet=${JSON.stringify(wallet)}`);
        continue;
      }
      assert.equal(actual.card, expected.card, `${label} card mismatch thr=${threshold} wallet=${JSON.stringify(wallet)}`);
      assert.equal(actual.score, expected.score, `${label} score mismatch thr=${threshold} wallet=${JSON.stringify(wallet)}`);
    }
  }
  for (const wallet of wallets) {
    for (const card of db) {
      assert.equal(matcher.score(wallet, card), scoreMatch(wallet, card), `${label} score() mismatch`);
    }
  }
}

test('parity on generated corpus: mixed latin/CJK, aliases, empty inputs', () => {
  const { db, wallets } = genCorpus(42, 120, 60);
  assertParity(db, wallets, [undefined, 0.34, 0.1, 0.5, 0.9, 1, 0, -0.5], 'corpus');
});

test('parity on second generated corpus with different seed', () => {
  const { db, wallets } = genCorpus(1337, 200, 40);
  assertParity(db, wallets, [undefined, 0.2, 0], 'corpus2');
});

test('parity: exact tie ordering picks first strictly-best card', () => {
  const db = [
    { id: 'us-a', name: 'Bank One Gold Card', issuer: 'Bank One' },
    { id: 'us-b', name: 'Bank One Gold Card', issuer: 'Bank One' },
  ];
  const matcher = createCardMatcher(db);
  const wallet = { name: 'Bank One Gold Card', issuer: 'Bank One' };
  assert.equal(matcher.match(wallet).card.id, matchCard(wallet, db).card.id);
  assert.equal(matcher.match(wallet).card.id, 'us-a');
});

test('parity: discriminator-heavy sibling products', () => {
  const db = [
    { id: 'us-amex-business-gold', name: 'American Express Business Gold Card', issuer: 'American Express' },
    { id: 'us-amex-gold', name: 'American Express Gold Card', issuer: 'American Express' },
    { id: 'us-chase-sapphire-preferred', name: 'Chase Sapphire Preferred Card', issuer: 'Chase' },
    { id: 'us-chase-sapphire-reserve', name: 'Chase Sapphire Reserve', issuer: 'Chase' },
  ];
  const wallets = [
    { name: 'Gold Card', issuer: 'American Express' },
    { name: 'Business Gold', issuer: 'Amex' },
    { name: 'Sapphire Preferred', issuer: 'JPMorgan Chase' },
    { name: 'Sapphire Reserve', issuer: 'chase bank' },
  ];
  assertParity(db, wallets, [undefined, 0.34, 0.05, 0], 'siblings');
});

test('parity: empty and edge inputs', () => {
  const matcher = createCardMatcher([]);
  assert.equal(matcher.match({ name: 'X', issuer: 'Y' }), null);
  assert.equal(matcher.match({ name: '', issuer: '' }), null);
  const db = [{ id: 'us-x', name: '', issuer: '' }];
  const m2 = createCardMatcher(db);
  for (const thr of [undefined, 0.34, 0, -1]) {
    const opts = thr === undefined ? {} : { threshold: thr };
    const expected = matchCard({ name: '', issuer: '' }, db, opts);
    const actual = m2.match({ name: '', issuer: '' }, opts);
    assert.deepEqual(actual && actual.card, expected && expected.card);
    assert.deepEqual(actual && actual.score, expected && expected.score);
  }
  assert.equal(createCardMatcher(null).match({ name: 'X' }), null);
});

test('parity: score() falls back for foreign cards', () => {
  const db = [{ id: 'us-x', name: 'Chase Sapphire Preferred', issuer: 'Chase' }];
  const matcher = createCardMatcher(db);
  const foreign = { id: 'us-other', name: 'Other Card', issuer: 'Citi' };
  const wallet = { name: 'Other', issuer: 'Citi' };
  assert.equal(matcher.score(wallet, foreign), scoreMatch(wallet, foreign));
});

test('conventions: comment budget, module size, function length', () => {
  const modules = ['match.mjs', 'match-normalize.mjs', 'match-score.mjs', 'match-index.mjs'];
  for (const mod of modules) {
    const src = readFileSync(join(here, '..', 'lib', mod), 'utf8');
    const lines = src.split('\n');
    const nonBlank = lines.filter((l) => l.trim()).length;
    const comments = lines.filter((l) => /^\s*(\/\/|\/\*|\*)/.test(l)).length;
    assert.ok(nonBlank <= 300, `${mod}: ${nonBlank} non-blank lines > 300`);
    assert.ok(comments <= nonBlank * 0.05 + 2, `${mod}: ${comments} comment lines exceed 5% of ${nonBlank}`);
    let fnStart = null;
    let depth = 0;
    let maxFn = 0;
    lines.forEach((line, i) => {
      const opens = (line.match(/[{]/g) || []).length;
      const closes = (line.match(/[}]/g) || []).length;
      if (fnStart === null && /function\s+\w+\s*\(|=>\s*{?\s*$/.test(line) && line.includes('function')) {
        fnStart = i;
      }
      if (fnStart !== null) {
        depth += opens - closes;
        if (depth <= 0) {
          maxFn = Math.max(maxFn, i - fnStart + 1);
          fnStart = null;
          depth = 0;
        }
      }
    });
    assert.ok(maxFn <= 90, `${mod}: longest function ${maxFn} lines > 90`);
  }
});

test('memory: postings index stays within 3x baseline variant representation', () => {
  const rng = mulberry32(7);
  const db = [];
  for (let i = 0; i < 500; i++) {
    db.push({
      id: `us-card-${i}`,
      name: `${pick(rng, ISSUERS)} ${pick(rng, LINES)} ${pick(rng, TIERS)} Card`.trim(),
      issuer: pick(rng, ISSUERS),
      localized_names: { zh: `${pick(rng, CJK_BANKS)}${pick(rng, CJK_LINES)}` },
    });
  }
  const structuralSize = (value, seen = new Set()) => {
    if (value === null || typeof value !== 'object') return typeof value === 'string' ? value.length : 1;
    if (seen.has(value)) return 0;
    seen.add(value);
    let size = 1;
    if (value instanceof Map || value instanceof Set) {
      for (const [k, v] of value instanceof Map ? value : [...value].map((x) => [x, x])) {
        size += structuralSize(k, seen) + structuralSize(v, seen);
      }
    } else {
      for (const v of Object.values(value)) size += structuralSize(v, seen);
    }
    return size;
  };
  const matcher = createCardMatcher(db);
  const { entries, exactMap, tokenPostings, issuerPostings } = matcher._internals;
  const baselineSize = structuralSize(entries);
  const postingsSize = structuralSize(exactMap) + structuralSize(tokenPostings) + structuralSize(issuerPostings);
  const total = baselineSize + postingsSize;
  assert.ok(baselineSize > 0);
  assert.ok(
    total < baselineSize * 3,
    `indexed memory ${total} not < 3x baseline ${baselineSize} (postings ${postingsSize})`,
  );
});
