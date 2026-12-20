// Benchmark for the wallet->DB card matcher: naive `matchCard` scan vs the
// pre-indexed `createCardMatcher`. Deterministic synthetic corpus (--seed).
//
// Usage:
//   node bench/match.bench.mjs --seed 42 --db 568,5680,20000 --wallets 100 --iterations 5 --out before.json
//   node bench/match.bench.mjs ... --compare before.json

import { writeFileSync, readFileSync } from 'node:fs';
import { matchCard, createCardMatcher } from '../lib/match.mjs';

function parseArgs(argv) {
  const args = { seed: 42, db: '568,5680,20000', wallets: 100, iterations: 5, out: null, compare: null };
  for (let i = 2; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '');
    args[key] = argv[++i];
  }
  args.seed = Number(args.seed);
  args.db = String(args.db).split(',').map(Number);
  args.wallets = Number(args.wallets);
  args.iterations = Number(args.iterations);
  return args;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ISSUERS = ['Chase', 'American Express', 'Bank of America', 'Capital One', 'Citi', 'Wells Fargo', 'US Bank', 'TD Bank', 'RBC', 'Scotiabank', 'BMO', 'China Merchants Bank', 'ICBC', 'Discover'];
const LINES = ['Sapphire', 'Venture', 'Gold', 'Platinum', 'Green', 'Blue', 'Explorer', 'Quest', 'Club', 'Aspire', 'Surpass', 'Brilliant', 'Bevy', 'Bold', 'Boundless', 'Cobalt', 'Aeroplan', 'Avion', 'Scene', 'Momentum'];
const TIERS = ['Preferred', 'Reserve', 'Premier', 'Plus', 'Infinite', 'Select', 'Secured', 'Student', 'Business', 'Signature', ''];
const CJK = ['招商银行', '工商银行', '建设银行', '中国银行', '交通银行'];
const CJK_LINES = ['经典白金', '钻石', '青春', '车主', '航空联名'];

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

const PRE = ['Aero', 'Blue', 'Prime', 'Nova', 'Star', 'Peak', 'Grand', 'Atlas', 'Luna', 'Summit', 'Harbor', 'Cedar', 'Ember', 'Onyx', 'Ivory', 'Zephyr', 'Maple', 'Orbit', 'Voyage', 'Sierra', 'Echo', 'Flux', 'Amber', 'North', 'Coral', 'Azure', 'Verde', 'Solar', 'Drift', 'Halo'];
const SUF = ['traveler', 'vantage', 'horizon', 'odyssey', 'pulse', 'wave', 'stone', 'bridge', 'point', 'mile', 'crest', 'haven', 'spark', 'trail', 'line', 'wise', 'mint', 'bolt', 'leaf', 'peak'];
const BANK_PRE = ['First', 'Union', 'Pacific', 'Atlantic', 'Meridian', 'Pioneer', 'Heritage', 'Summit', 'Liberty', 'Cornerstone', 'Northstar', 'Harbor', 'Keystone', 'Redwood', 'Sterling'];
const BANK_SUF = ['National Bank', 'Trust', 'Financial', 'Bank', 'Credit Union', 'Bancorp', 'Savings'];

function genIssuerPool(rng, count) {
  const pool = [...ISSUERS];
  const seen = new Set(pool);
  while (pool.length < count) {
    const name = `${pick(rng, BANK_PRE)} ${pick(rng, BANK_SUF)}`;
    if (!seen.has(name)) {
      seen.add(name);
      pool.push(name);
    }
  }
  return pool;
}

function genLinePool(rng, count) {
  const pool = [...LINES];
  const seen = new Set(pool.map((l) => l.toLowerCase()));
  while (pool.length < count) {
    const name = pick(rng, PRE) + pick(rng, SUF);
    if (!seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      pool.push(name);
    }
  }
  return pool;
}

function genDb(size, rng) {
  const issuers = genIssuerPool(rng, 100);
  const lines = genLinePool(rng, 400);
  const cards = [];
  for (let i = 0; i < size; i++) {
    const issuer = pick(rng, issuers);
    const isCjk = rng() < 0.15;
    let name;
    const localized = {};
    if (isCjk) {
      name = `${pick(rng, CJK)}${pick(rng, CJK_LINES)}信用卡${i % 97 === 0 ? '升级版' : ''}`.replace(/信用卡$/, '信用卡');
      localized.en = `${issuer} ${pick(rng, lines)} ${pick(rng, TIERS)} Card`.trim();
    } else {
      name = `${issuer} ${pick(rng, lines)} ${pick(rng, TIERS)} Card`.replace(/\s+/g, ' ').trim();
      if (rng() < 0.2) localized.zh = `${pick(rng, CJK)}${pick(rng, CJK_LINES)}信用卡`;
    }
    const id = `us-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${i}`;
    const card = { id, name, issuer };
    if (Object.keys(localized).length) card.localized_names = localized;
    cards.push(card);
  }
  return cards;
}

function genWallets(count, rng, db, issuers, lines) {
  const wallets = [];
  for (let i = 0; i < count; i++) {
    if (rng() < 0.6 && db.length) {
      const src = db[Math.floor(rng() * db.length)];
      const words = String(src.name).split(' ').filter((w) => !/^(card|credit)$/i.test(w));
      const drop = rng() < 0.5 ? 1 : 0;
      wallets.push({ name: words.slice(drop).join(' ') || src.name, issuer: rng() < 0.8 ? src.issuer : pick(rng, issuers) });
    } else {
      wallets.push({ name: `${pick(rng, issuers)} ${pick(rng, lines)} ${pick(rng, TIERS)}`.trim(), issuer: pick(rng, issuers) });
    }
  }
  return wallets;
}

function timeIt(fn) {
  const start = process.hrtime.bigint();
  fn();
  return Number(process.hrtime.bigint() - start) / 1e6;
}

function main() {
  const args = parseArgs(process.argv);
  const result = { seed: args.seed, wallets: args.wallets, iterations: args.iterations, sizes: {} };
  for (const size of args.db) {
    const rng = mulberry32(args.seed * 1000 + size);
    const db = genDb(size, rng);
    const wallets = genWallets(args.wallets, rng, db, genIssuerPool(mulberry32(args.seed * 1000 + size), 100), genLinePool(mulberry32(args.seed * 1000 + size), 400));
    const buildMs = timeIt(() => createCardMatcher(db));
    const matcher = createCardMatcher(db);
    const naiveMs = timeIt(() => {
      for (let it = 0; it < args.iterations; it++) {
        for (const w of wallets) matchCard(w, db);
      }
    });
    const indexedMs = timeIt(() => {
      for (let it = 0; it < args.iterations; it++) {
        for (const w of wallets) matcher.match(w);
      }
    });
    result.sizes[size] = { buildMs, naiveMs, indexedMs, speedup: naiveMs / indexedMs };
    console.log(`db=${size}: naive ${naiveMs.toFixed(1)}ms, indexed ${indexedMs.toFixed(1)}ms (build ${buildMs.toFixed(1)}ms), speedup ${(naiveMs / indexedMs).toFixed(1)}x`);
  }
  if (args.out) writeFileSync(args.out, JSON.stringify(result, null, 2));
  if (args.compare) {
    const before = JSON.parse(readFileSync(args.compare, 'utf8'));
    for (const size of args.db) {
      const b = before.sizes[size];
      const a = result.sizes[size];
      if (!b) continue;
      console.log(`db=${size}: indexed before ${b.indexedMs.toFixed(1)}ms -> after ${a.indexedMs.toFixed(1)}ms (${(b.indexedMs / a.indexedMs).toFixed(1)}x faster); indexed vs naive ${a.speedup.toFixed(1)}x`);
    }
  }
}

main();
