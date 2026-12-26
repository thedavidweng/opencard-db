// Benchmark for the report/output and art-export write paths. Uses a
// deterministic synthetic corpus (--seed); no Wallet data and no network.
//
// Usage:
//   node bench/render-export.bench.mjs --seed 42 --rows 240 --art-files 96 --db-cards 20000 --iterations 20 --rounds 5 --out before.json
//   node bench/render-export.bench.mjs ... --compare before.json

import { writeFileSync, readFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import { writeHumanOutput, writeJsonOutput } from '../lib/output.mjs';
import { renderCardTable } from '../lib/render.mjs';
import { exportArt, buildContribution } from '../lib/repo-write.mjs';

function parseArgs(argv) {
  const args = {
    seed: 42,
    rows: 240,
    artFiles: 96,
    dbCards: 20000,
    iterations: 20,
    rounds: 5,
    out: null,
    compare: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    args[key] = argv[++i];
  }
  for (const key of ['seed', 'rows', 'artFiles', 'dbCards', 'iterations', 'rounds']) {
    args[key] = Number(args[key]);
  }
  return args;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function meter(filled) {
  const keys = ['annual_fee', 'apr', 'fx_fee', 'rewards', 'signup_bonus', 'image'];
  return {
    filled,
    total: 6,
    fields: keys.map((key, i) => ({ key, ok: i < filled })),
  };
}

function genRows(count, rng) {
  const rows = [];
  const payment = [];
  for (let i = 0; i < count; i++) {
    const cjk = i % 4 === 0;
    const name = cjk
      ? `招商银行经典白金卡${i}张长期旅行返现信用卡`
      : `Benchmark Travel Rewards Card ${i} With A Very Long Marketing Name`;
    const issuer = cjk ? `招商银行${i % 17}` : `Benchmark National Bank ${i % 29}`;
    const rec = { name, issuer, kind: 'payment', exportable: i % 3 !== 0 };
    payment.push(rec);
    const unmatched = i % 3 === 2;
    const status = unmatched ? 'not-in-database' : i % 5 === 0 ? 'up-to-date' : 'art-wanted';
    rows.push({
      rec,
      match: unmatched
        ? null
        : {
            card: { id: `us-bench-card-${i}`, name, issuer },
            score: 0.75 + rng() * 0.24,
          },
      status,
      meter: unmatched ? null : meter(i % 7),
      art: unmatched
        ? null
        : { dbArt: i % 5 === 0 ? 'apple-pay' : 'none', sameArt: i % 5 === 0 },
      localSha: unmatched ? null : `${i.toString(16).padStart(8, '0')}${'0'.repeat(56)}`,
    });
  }
  return { rows, payment };
}

function legacySummarizeRows(rows, payment) {
  return {
    matched: rows.filter((r) => r.match).length,
    upToDate: rows.filter((r) => r.status === 'up-to-date').length,
    artWanted: rows.filter((r) => r.status === 'art-wanted').length,
    notInDb: rows.filter((r) => r.status === 'not-in-database').length,
    exportable: payment.filter((p) => p.exportable).length,
    exportableArtWanted: rows.filter(
      (r) => r.rec && r.rec.exportable && r.status === 'art-wanted',
    ).length,
  };
}

function outputContext(rows, payment) {
  return {
    rows,
    others: Array.from({ length: Math.floor(rows.length / 8) }, () => ({ kind: 'passbook' })),
    records: [...payment, ...Array.from({ length: Math.floor(rows.length / 8) }, () => ({}))],
    payment,
    remoteNote: null,
    db: { cards: [], source: 'bench' },
    args: { export: false },
    exportResults: [],
    contribution: null,
  };
}

function elapsedMs(start) {
  return Number(process.hrtime.bigint() - start) / 1e6;
}

function timeSync(iterations, fn) {
  const start = process.hrtime.bigint();
  for (let i = 0; i < iterations; i++) fn();
  return elapsedMs(start);
}

function timeMuted(iterations, fn) {
  const outWrite = process.stdout.write;
  const errWrite = process.stderr.write;
  process.stdout.write = () => true;
  process.stderr.write = () => true;
  try {
    return timeSync(iterations, fn);
  } finally {
    process.stdout.write = outWrite;
    process.stderr.write = errWrite;
  }
}

async function timeAsync(iterations, fn) {
  const start = process.hrtime.bigint();
  for (let i = 0; i < iterations; i++) await fn();
  return elapsedMs(start);
}

async function makeExportFixture(count, dbCards) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'oce-render-bench-'));
  const repo = path.join(root, 'repo');
  const bundleDir = path.join(root, 'bench.pkpass');
  await fs.mkdir(path.join(repo, 'data', 'us'), { recursive: true });
  await fs.mkdir(bundleDir, { recursive: true });
  await fs.writeFile(path.join(repo, '.git'), 'benchmark sentinel');

  const rows = [];
  const matchedCards = [];
  const payload = Buffer.alloc(4096, 7);
  for (let i = 0; i < count; i++) {
    const id = `us-bench-card-${i}`;
    const artAsset = `art-${i}.png`;
    await fs.writeFile(path.join(bundleDir, artAsset), payload);
    const card = { id, name: `Benchmark Card ${i}`, issuer: 'Benchmark Bank', country: 'us' };
    matchedCards.push(card);
    await fs.writeFile(
      path.join(repo, 'data', 'us', `bench-card-${i}.json`),
      JSON.stringify({ id, name: card.name, issuer: card.issuer, image: { url: null } }, null, 2) + '\n',
    );
    rows.push({
      rec: {
        name: card.name,
        issuer: card.issuer,
        exportable: true,
        artAsset,
        bundleDir,
      },
      match: { card },
      localSha: `${i.toString(16).padStart(8, '0')}${'0'.repeat(56)}`,
      pngDims: { width: 20 + (i % 5), height: 12 + (i % 3) },
      art: { sameArt: false },
    });
  }

  const cards = [];
  for (let i = 0; i < dbCards - count; i++) {
    cards.push({ id: `us-decoy-${i}`, name: `Decoy ${i}`, issuer: 'Decoy Bank' });
  }
  cards.push(...matchedCards);
  return { root, repo, rows, db: { cards } };
}

function contributionResults(rows, repo) {
  return rows.map((row) => ({
    exported: true,
    matchedId: row.match.card.id,
    sameArt: false,
    dest: path.join(repo, 'images', `${row.match.card.id}.png`),
    repoWrite: {
      written: true,
      path: path.join(repo, 'data', 'us', `${row.match.card.id.slice(3)}.json`),
    },
  }));
}

const SUMMARY_BATCH = 50;

function fmtMs(ms) {
  return ms < 1 ? ms.toFixed(2) : ms.toFixed(1);
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

async function main() {
  const args = parseArgs(process.argv);
  const rng = mulberry32(args.seed);
  const { rows, payment } = genRows(args.rows, rng);
  const ctx = outputContext(rows, payment);
  const entries = rows.map((r) => ({
    name: r.rec.name,
    issuer: r.rec.issuer,
    matchedId: r.match ? r.match.card.id : null,
    filled: r.meter ? r.meter.filled : null,
    total: r.meter ? r.meter.total : null,
    status: r.status,
  }));
  const outputModule = await import('../lib/output.mjs');
  const summarizeRowsImpl = outputModule.summarizeRows || legacySummarizeRows;
  const samples = {
    summaryMs: [],
    renderMs: [],
    humanMs: [],
    jsonMs: [],
    exportMs: [],
    contributionMs: [],
  };

  const fixture = await makeExportFixture(args.artFiles, args.dbCards);
  try {
    const contributed = contributionResults(fixture.rows, fixture.repo);
    for (let round = 0; round < args.rounds; round++) {
      samples.summaryMs.push(
        timeSync(args.iterations * SUMMARY_BATCH, () => summarizeRowsImpl(rows, payment)),
      );
      samples.renderMs.push(
        timeSync(args.iterations, () => renderCardTable(entries, { color: false })),
      );
      samples.humanMs.push(
        timeMuted(args.iterations, () => writeHumanOutput({ ...ctx, color: false })),
      );
      samples.jsonMs.push(timeMuted(args.iterations, () => writeJsonOutput(ctx)));
      samples.exportMs.push(
        await timeAsync(args.iterations, () =>
          exportArt(fixture.rows, { repoRoot: fixture.repo, exportDir: null }),
        ),
      );
      samples.contributionMs.push(
        await timeAsync(args.iterations, () =>
          buildContribution(contributed, { repoRoot: fixture.repo, db: fixture.db }),
        ),
      );
    }

    const summaryMs = median(samples.summaryMs) / SUMMARY_BATCH;
    const renderMs = median(samples.renderMs);
    const humanMs = median(samples.humanMs);
    const jsonMs = median(samples.jsonMs);
    const exportMs = median(samples.exportMs);
    const contributionMs = median(samples.contributionMs);
    const result = {
      seed: args.seed,
      rows: args.rows,
      artFiles: args.artFiles,
      dbCards: args.dbCards,
      iterations: args.iterations,
      rounds: args.rounds,
      summaryMs,
      renderMs,
      humanMs,
      jsonMs,
      exportMs,
      contributionMs,
      samples,
    };
    const totalMs = summaryMs + renderMs + humanMs + jsonMs + exportMs + contributionMs;
    console.log(
      `summary ${fmtMs(summaryMs)}ms; render ${fmtMs(renderMs)}ms; human ${fmtMs(humanMs)}ms; json ${fmtMs(jsonMs)}ms; ` +
        `export ${fmtMs(exportMs)}ms; contribution ${fmtMs(contributionMs)}ms; total ${fmtMs(totalMs)}ms`,
    );
    if (args.out) writeFileSync(args.out, JSON.stringify(result, null, 2));
    if (args.compare) {
      const before = JSON.parse(readFileSync(args.compare, 'utf8'));
      for (const [key, label] of [
        ['summaryMs', 'summary'],
        ['renderMs', 'render'],
        ['humanMs', 'human'],
        ['jsonMs', 'json'],
        ['exportMs', 'export'],
        ['contributionMs', 'contribution'],
      ]) {
        const ratio = before[key] / result[key];
        console.log(
          `${label}: before ${fmtMs(before[key])}ms -> after ${fmtMs(result[key])}ms (${ratio.toFixed(2)}x)`,
        );
      }
      const beforeTotal =
        before.summaryMs + before.renderMs + before.humanMs + before.jsonMs + before.exportMs + before.contributionMs;
      console.log(
        `total: before ${fmtMs(beforeTotal)}ms -> after ${fmtMs(totalMs)}ms (${(beforeTotal / totalMs).toFixed(2)}x)`,
      );
    }
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
