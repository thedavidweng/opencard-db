// Exact-output regression tests for the human/JSON report, CJK table layout,
// and the provenance written by --repo exports. Synthetic data only.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import { writeHumanOutput, writeJsonOutput } from '../lib/output.mjs';
import { displayWidth, renderCardTable, truncate } from '../lib/render.mjs';
import { exportArt } from '../lib/repo-write.mjs';
import { today } from '../lib/art.mjs';

function captureWrites(fn) {
  const stdout = [];
  const stderr = [];
  const outWrite = process.stdout.write;
  const errWrite = process.stderr.write;
  process.stdout.write = (chunk) => {
    stdout.push(String(chunk));
    return true;
  };
  process.stderr.write = (chunk) => {
    stderr.push(String(chunk));
    return true;
  };
  try {
    fn();
  } finally {
    process.stdout.write = outWrite;
    process.stderr.write = errWrite;
  }
  return { stdout: stdout.join(''), stderr: stderr.join('') };
}

function meter(filled) {
  const keys = ['annual_fee', 'apr', 'fx_fee', 'rewards', 'signup_bonus', 'image'];
  return {
    filled,
    total: 6,
    fields: keys.map((key, i) => ({ key, ok: i < filled })),
  };
}

function scanContext() {
  const payment = [
    {
      name: 'Aurora Signature',
      issuer: 'Northwind Bank',
      kind: 'payment',
      exportable: true,
    },
    {
      name: 'Cobalt Everyday',
      issuer: 'Northwind Bank',
      kind: 'payment',
      exportable: true,
    },
    {
      name: '招商银行经典白金卡',
      issuer: '招商银行',
      kind: 'payment',
      exportable: false,
    },
  ];
  const rows = [
    {
      rec: payment[0],
      match: {
        card: { id: 'nw-aurora-signature', name: 'Aurora Signature Card' },
        score: 0.987654,
      },
      status: 'up-to-date',
      meter: meter(6),
      art: { dbArt: 'apple-pay', sameArt: true },
      localSha: 'a'.repeat(64),
    },
    {
      rec: payment[1],
      match: {
        card: { id: 'nw-cobalt-everyday', name: 'Cobalt Everyday Card' },
        score: 0.812345,
      },
      status: 'art-wanted',
      meter: meter(2),
      art: { dbArt: 'none', sameArt: false },
      localSha: 'b'.repeat(64),
    },
    {
      rec: payment[2],
      match: null,
      status: 'not-in-database',
      meter: null,
      art: null,
      localSha: null,
    },
  ];
  return {
    rows,
    payment,
    others: [{ kind: 'passbook' }, { kind: 'passbook' }],
    records: [...payment, { kind: 'passbook' }, { kind: 'passbook' }],
    remoteNote: null,
    db: {
      source: 'file:/tmp/opencard-db.json',
      cards: [rows[0].match.card, rows[1].match.card],
    },
    args: { export: false },
    exportResults: [],
    contribution: null,
  };
}

function padCell(s, width) {
  return s + ' '.repeat(width - displayWidth(s));
}

function scanTable() {
  const row = (cols) =>
    [
      padCell(cols[0], 18),
      padCell(cols[1], 14),
      padCell(cols[2], 19),
      padCell(cols[3], 4),
      cols[4],
    ].join('  ');
  return [
    row(['NAME', 'ISSUER', 'MATCH', 'DATA', 'STATUS']),
    row(['Aurora Signature', 'Northwind Bank', 'nw-aurora-signature', '6/6', 'up to date']),
    row(['Cobalt Everyday', 'Northwind Bank', 'nw-cobalt-everyday', '2/6', 'art wanted']),
    row(['招商银行经典白金卡', '招商银行', '-', '-', 'not in database']),
  ].join('\n');
}

test('writeHumanOutput scan report is byte-exact, including CJK alignment and hints', () => {
  const ctx = scanContext();
  const { stdout, stderr } = captureWrites(() =>
    writeHumanOutput({ ...ctx, color: false }),
  );
  const expected =
    scanTable() +
    '\n\n3 payment cards: 1 art wanted, 1 not in database, 1 up to date\n' +
    'Ignored 2 non-payment passes (loyalty cards, tickets, boarding passes).\n' +
    '\nTo contribute card art (1 card), run: npx opencard-export --export\n' +
    'To request a missing card: https://github.com/thedavidweng/opencard-db/issues/new?template=add-card.yml\n';
  assert.equal(stdout, expected);
  assert.equal(stderr, '');
});

test('writeJsonOutput machine report is byte-exact', () => {
  const ctx = scanContext();
  const { stdout, stderr } = captureWrites(() => writeJsonOutput(ctx));
  const expected = {
    walletCards: [
      {
        name: 'Aurora Signature',
        issuer: 'Northwind Bank',
        kind: 'payment',
        exportable: true,
        matchedId: 'nw-aurora-signature',
        matchScore: 0.988,
        status: 'up-to-date',
        db_art: 'apple-pay',
        same_art: true,
        local_sha256: 'a'.repeat(64),
        completeness: {
          filled: 6,
          total: 6,
          fields: {
            annual_fee: true,
            apr: true,
            fx_fee: true,
            rewards: true,
            signup_bonus: true,
            image: true,
          },
        },
      },
      {
        name: 'Cobalt Everyday',
        issuer: 'Northwind Bank',
        kind: 'payment',
        exportable: true,
        matchedId: 'nw-cobalt-everyday',
        matchScore: 0.812,
        status: 'art-wanted',
        db_art: 'none',
        same_art: false,
        local_sha256: 'b'.repeat(64),
        completeness: {
          filled: 2,
          total: 6,
          fields: {
            annual_fee: true,
            apr: true,
            fx_fee: false,
            rewards: false,
            signup_bonus: false,
            image: false,
          },
        },
      },
      {
        name: '招商银行经典白金卡',
        issuer: '招商银行',
        kind: 'payment',
        exportable: false,
        matchedId: null,
        matchScore: null,
        status: 'not-in-database',
        db_art: null,
        same_art: null,
        local_sha256: null,
        completeness: null,
      },
    ],
    ignoredNonPayment: 2,
    summary: {
      totalPasses: 5,
      paymentCards: 3,
      matched: 2,
      upToDate: 1,
      artWanted: 1,
      notInDb: 1,
      exportable: 2,
    },
    remote: { note: null, source: 'file:/tmp/opencard-db.json' },
  };
  assert.equal(stdout, JSON.stringify(expected, null, 2) + '\n');
  assert.equal(stderr, '');
});

test('writeHumanOutput export report is byte-exact, including provenance paste block', () => {
  const ctx = scanContext();
  ctx.args = { export: true };
  ctx.exportResults = [
    {
      name: 'Aurora Signature',
      issuer: 'Northwind Bank',
      dest: 'out/nw-aurora-signature.png',
      exported: true,
      matchedId: 'nw-aurora-signature',
      sameArt: true,
      localSha: 'a'.repeat(64),
      provenance: null,
    },
    {
      name: 'Cobalt Everyday',
      issuer: 'Northwind Bank',
      dest: 'out/nw-cobalt-everyday.png',
      exported: true,
      matchedId: 'nw-cobalt-everyday',
      sameArt: false,
      localSha: 'b'.repeat(64),
      provenance: {
        source: 'apple-pay',
        source_sha256: 'b'.repeat(64),
        width: 20,
        height: 12,
        exported_at: '2026-12-26',
      },
    },
    {
      name: 'Mystery Card',
      issuer: 'Unknown CU',
      dest: 'out/mystery-card.png',
      exported: true,
      matchedId: null,
      sameArt: false,
      localSha: 'c'.repeat(64),
      provenance: null,
    },
    {
      name: 'Secure Card',
      exported: false,
      reason: 'no extractable card-art asset (secure element)',
    },
  ];
  ctx.contribution = {
    spec: { title: 'card(update): nw-cobalt-everyday' },
    branch: 'card-art/nw-cobalt-everyday',
    files: ['images/nw-cobalt-everyday.png', 'data/nw/cobalt-everyday.json'],
    cmds: [
      'git checkout -b card-art/nw-cobalt-everyday',
      'git add images/nw-cobalt-everyday.png data/nw/cobalt-everyday.json',
      'git commit -m "card(update): nw-cobalt-everyday"',
    ],
  };
  const { stdout, stderr } = captureWrites(() =>
    writeHumanOutput({ ...ctx, color: false }),
  );
  const sha = 'b'.repeat(64);
  const expected =
    scanTable() +
    '\n\n3 payment cards: 1 art wanted, 1 not in database, 1 up to date\n' +
    'Ignored 2 non-payment passes (loyalty cards, tickets, boarding passes).\n' +
    '\n✓ nw-aurora-signature.png\n' +
    '  the database already has this exact art; nothing new to contribute\n' +
    '✓ nw-cobalt-everyday.png\n' +
    '  attribution: © Northwind Bank (Apple Pay digital card art)\n' +
    `  sha256: ${sha}\n` +
    '  paste into the card\'s "image" object:\n' +
    '    "provenance": {\n' +
    `      "source": "apple-pay",\n` +
    `      "source_sha256": "${sha}",\n` +
    '      "width": 20,\n' +
    '      "height": 12,\n' +
    '      "exported_at": "2026-12-26"\n' +
    '    }\n' +
    '✓ mystery-card.png\n' +
    '  not in the database; request the card first: https://github.com/thedavidweng/opencard-db/issues/new?template=add-card.yml\n' +
    '  attribution: © Unknown CU (Apple Pay digital card art)\n' +
    `  sha256: ${'c'.repeat(64)}\n` +
    '- skipped Secure Card: no extractable card-art asset (secure element)\n' +
    '\nExported 3 files to out\n' +
    'CI verifies the sha chain and converts the PNG to lossless WebP.\n' +
    'Card art remains the copyright of the issuing bank; export is only for contributing to OpenCard DB (takedown: SECURITY.md).\n' +
    '\nNext — contribute this art:\n' +
    '  git checkout -b card-art/nw-cobalt-everyday\n' +
    '  git add images/nw-cobalt-everyday.png data/nw/cobalt-everyday.json\n' +
    '  git commit -m "card(update): nw-cobalt-everyday"\n' +
    'Or rerun with --pr to commit and open the PR (requires gh).\n';
  assert.equal(stdout, expected);
  assert.equal(stderr, '');
});

test('truncate uses display cells at ASCII and CJK boundaries', () => {
  assert.equal(truncate('abcdefghi', 5), 'abcd…');
  assert.equal(truncate('招商abc', 5), '招商…');
  assert.equal(truncate('招商银行经典白金卡', 32), '招商银行经典白金卡');
});

test('renderCardTable keeps CJK columns aligned exactly', () => {
  const out = renderCardTable(
    [
      {
        name: '招商银行经典白金卡',
        issuer: '招商银行',
        matchedId: 'cn-cmb-classic-platinum',
        filled: 4,
        total: 6,
        status: 'art-wanted',
      },
      {
        name: 'Short',
        issuer: 'Bank',
        matchedId: 'us-short',
        filled: 6,
        total: 6,
        status: 'up-to-date',
      },
    ],
    { color: false },
  );
  const [header, cjk, latin] = out.split('\n');
  const offset = (line, text) => displayWidth(line.slice(0, line.indexOf(text)));
  assert.equal(offset(cjk, 'cn-cmb-classic-platinum'), offset(header, 'MATCH'));
  assert.equal(offset(latin, 'us-short'), offset(header, 'MATCH'));
  assert.equal(offset(cjk, '4/6'), offset(header, 'DATA'));
  assert.equal(offset(latin, '6/6'), offset(header, 'DATA'));
});

test('exportArt preserves result order and writes byte-exact provenance', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'oce-out-render-'));
  const repo = path.join(root, 'repo');
  const extra = path.join(root, 'extra');
  const bundleA = path.join(root, 'A.pkpass');
  const bundleB = path.join(root, 'B.pkpass');
  const sha = 'd'.repeat(64);
  try {
    await fs.mkdir(bundleA, { recursive: true });
    await fs.mkdir(bundleB, { recursive: true });
    await fs.writeFile(path.join(bundleA, 'cardBackgroundCombined@2x.png'), Buffer.from('art-a'));
    await fs.writeFile(path.join(bundleB, 'cardBackgroundCombined@2x.png'), Buffer.from('art-b'));
    await fs.mkdir(path.join(repo, 'data', 'nw'), { recursive: true });
    const cardPath = path.join(repo, 'data', 'nw', 'cobalt-everyday.json');
    await fs.writeFile(
      cardPath,
      '{\n' +
        '  "id": "nw-cobalt-everyday",\n' +
        '  "name": "Cobalt Everyday Card",\n' +
        '  "issuer": "Northwind Bank",\n' +
        '  "image": {\n' +
        '    "url": null\n' +
        '  }\n' +
        '}\n',
    );
    const rows = [
      {
        rec: {
          name: 'Cobalt Everyday',
          issuer: 'Northwind Bank',
          exportable: true,
          artAsset: 'cardBackgroundCombined@2x.png',
          bundleDir: bundleA,
        },
        match: { card: { id: 'nw-cobalt-everyday', issuer: 'Northwind Bank', country: 'nw' } },
        localSha: sha,
        pngDims: { width: 20, height: 12 },
        art: { sameArt: false },
      },
      {
        rec: { name: 'Secure Card', exportable: false, artAsset: null },
        match: null,
      },
      {
        rec: {
          name: 'Aurora Signature',
          issuer: 'Northwind Bank',
          exportable: true,
          artAsset: 'cardBackgroundCombined@2x.png',
          bundleDir: bundleB,
        },
        match: { card: { id: 'nw-aurora-signature', issuer: 'Northwind Bank', country: 'nw' } },
        localSha: 'e'.repeat(64),
        pngDims: { width: 10, height: 6 },
        art: { sameArt: true },
      },
    ];

    const results = await exportArt(rows, { repoRoot: repo, exportDir: extra });
    assert.deepEqual(
      results.map((r) => [r.name, r.exported]),
      [
        ['Cobalt Everyday', true],
        ['Secure Card', false],
        ['Aurora Signature', true],
      ],
    );
    assert.equal(results[0].repoWrite.written, true);
    assert.equal(results[2].repoWrite, undefined);
    assert.equal(
      await fs.readFile(path.join(repo, 'images', 'nw-cobalt-everyday.png'), 'utf8'),
      'art-a',
    );
    assert.equal(
      await fs.readFile(path.join(extra, 'nw-cobalt-everyday.png'), 'utf8'),
      'art-a',
    );
    assert.equal(
      await fs.readFile(path.join(repo, 'images', 'nw-aurora-signature.png'), 'utf8'),
      'art-b',
    );

    const expectedJson =
      '{\n' +
      '  "id": "nw-cobalt-everyday",\n' +
      '  "name": "Cobalt Everyday Card",\n' +
      '  "issuer": "Northwind Bank",\n' +
      '  "image": {\n' +
      '    "url": null,\n' +
      '    "provenance": {\n' +
      '      "source": "apple-pay",\n' +
      `      "source_sha256": "${sha}",\n` +
      '      "width": 20,\n' +
      '      "height": 12,\n' +
      `      "exported_at": "${today()}"\n` +
      '    },\n' +
      '    "local_path": "images/nw-cobalt-everyday.png",\n' +
      '    "attribution": "© Northwind Bank (Apple Pay digital card art)"\n' +
      '  }\n' +
      '}\n';
    assert.equal(await fs.readFile(cardPath, 'utf8'), expectedJson);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('exportArt keeps duplicate destination writes in input order', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'oce-duplicate-export-'));
  const out = path.join(root, 'out');
  const bundleA = path.join(root, 'A.pkpass');
  const bundleB = path.join(root, 'B.pkpass');
  try {
    await fs.mkdir(bundleA, { recursive: true });
    await fs.mkdir(bundleB, { recursive: true });
    await fs.writeFile(path.join(bundleA, 'cardBackgroundCombined@2x.png'), 'first');
    await fs.writeFile(path.join(bundleB, 'cardBackgroundCombined@2x.png'), 'second');
    const row = (bundleDir) => ({
      rec: {
        name: 'Duplicate Card',
        issuer: 'Benchmark Bank',
        exportable: true,
        artAsset: 'cardBackgroundCombined@2x.png',
        bundleDir,
      },
      match: null,
      localSha: null,
      pngDims: null,
      art: null,
    });
    const results = await exportArt([row(bundleA), row(bundleB)], {
      repoRoot: null,
      exportDir: out,
    });
    assert.deepEqual(
      results.map((r) => [r.exported, path.basename(r.dest)]),
      [
        [true, 'duplicate-card.png'],
        [true, 'duplicate-card.png'],
      ],
    );
    assert.equal(await fs.readFile(path.join(out, 'duplicate-card.png'), 'utf8'), 'second');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
