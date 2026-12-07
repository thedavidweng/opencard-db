#!/usr/bin/env node
// opencard-export — scan Apple Wallet payment cards, compare against the live
// OpenCard DB, and (optionally) export digital card art for contribution.
//
// Zero dependencies, plain ESM. Everything runs locally; nothing is uploaded.

import { promises as fs } from 'node:fs';
import path from 'node:path';

import { scanCards, defaultCardsDir } from '../lib/passes.mjs';
import { createCardMatcher } from '../lib/match.mjs';
import { completenessMeter, colorEnabled } from '../lib/render.mjs';
import { sha256, parsePngDimensions, artFacts } from '../lib/art.mjs';
import {
  isOpencardRepo,
  findOpencardRepo,
  loadRepoCards,
} from '../lib/catalog.mjs';
import { parseArgs, printHelp, readVersion, ArgError } from '../lib/cli-args.mjs';
import { exportArt, buildContribution, openArtPr } from '../lib/repo-write.mjs';
import {
  Spinner,
  printFdaGuide,
  printNoWalletCardsJson,
  writeJsonOutput,
  writeHumanOutput,
} from '../lib/output.mjs';

const DB_URLS = [
  // raw.githubusercontent first: ~5-minute cache, so freshly-merged data
  // (renames, new art) is visible quickly; jsDelivr (~12h edge cache) is the
  // resilient fallback when raw is rate-limited or blocked.
  'https://raw.githubusercontent.com/thedavidweng/opencard-db/main/exports/cards-all.json',
  'https://cdn.jsdelivr.net/gh/thedavidweng/opencard-db@main/exports/cards-all.json',
];

async function fetchDb() {
  // Local override (tests / offline mirrors): read a JSON export from disk.
  const local = process.env.OPENCARD_DB_FILE;
  if (local) {
    try {
      const data = JSON.parse(await fs.readFile(local, 'utf-8'));
      if (Array.isArray(data)) return { cards: data, source: `file:${local}` };
    } catch {
      // fall through to network
    }
  }
  for (const url of DB_URLS) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'opencard-export' },
      });
      clearTimeout(t);
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data)) return { cards: data, source: url };
    } catch {
      // try next
    }
  }
  return null;
}

// Merge checkout data/ over the remote export: local wins for ids it has (so
// a just-written provenance block is visible), except art the local record
// lacks entirely.
function mergeDb(localCards, remote, repoRoot) {
  const byId = new Map();
  if (remote) {
    for (const c of remote.cards) if (c && c.id) byId.set(c.id, c);
  }
  const hasArt = (img) => !!(img && (img.url || img.local_path || img.provenance));
  for (const local of localCards) {
    if (!local || !local.id) continue;
    const prev = byId.get(local.id);
    if (!prev) {
      byId.set(local.id, local);
      continue;
    }
    const merged = { ...prev, ...local };
    if (!hasArt(local.image) && prev.image) merged.image = prev.image;
    byId.set(local.id, merged);
  }
  return {
    cards: [...byId.values()],
    source: localCards.length ? `repo:${repoRoot}` : remote.source,
  };
}

// Match every payment card against the DB and, in parallel, hash + measure
// each exportable card's local Apple Pay PNG.
async function buildRows(payment, db) {
  const matcher = db ? createCardMatcher(db.cards) : null;
  return Promise.all(
    payment.map(async (p) => {
      let localSha = null;
      let pngDims = null;
      if (p.exportable && p.artAsset) {
        try {
          const buf = await fs.readFile(path.join(p.bundleDir, p.artAsset));
          localSha = sha256(buf);
          pngDims = parsePngDimensions(buf);
        } catch {
          // unreadable art asset — leave localSha/pngDims null
        }
      }
      const match = matcher ? matcher.match({ name: p.name, issuer: p.issuer }) : null;
      const meter = match ? completenessMeter(match.card) : null;
      const art = match ? artFacts(match.card, localSha) : null;
      // The three states an outsider needs: the database has no entry for this
      // card, it has the entry but not this card face, or it has both. Null when
      // the database was not consulted (offline / --no-remote): unknown, not
      // "not in database".
      const status = !db
        ? null
        : !match
          ? 'not-in-database'
          : art && art.sameArt
            ? 'up-to-date'
            : 'art-wanted';
      return { rec: p, match, status, meter, localSha, pngDims, art };
    }),
  );
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    if (err instanceof ArgError) {
      process.stderr.write(err.message + '\n');
      return 2;
    }
    throw err;
  }
  if (args.color === false) process.env.NO_COLOR = process.env.NO_COLOR || '1';
  const color = args.color === false ? false : colorEnabled();

  if (args.help) {
    printHelp();
    return 0;
  }
  if (args.version) {
    process.stdout.write(readVersion() + '\n');
    return 0;
  }
  if (args.pr && !args.export) {
    process.stderr.write('error: --pr requires --export (and a checkout via --repo or cwd)\n');
    return 2;
  }

  // macOS-only guard (skipped when a passes dir is supplied for testing).
  if (process.platform !== 'darwin' && !args.passesDir) {
    process.stderr.write(
      'opencard-export is macOS-only: Apple Wallet stores cards locally on a Mac.\n' +
        `(detected platform: ${process.platform})\n`,
    );
    return 1;
  }

  const passesDir = args.passesDir || defaultCardsDir();
  const spinner = new Spinner(process.stderr, {
    animated: process.stderr.isTTY && !args.json,
  });

  // A checkout is the source of truth for match + lineage (includes art
  // just written). Detect --repo or walk up from cwd so `npx` from a
  // subdirectory still finds the repo.
  let repoRoot = null;
  if (args.repo) {
    const resolved = path.resolve(args.repo);
    if (await isOpencardRepo(resolved)) repoRoot = resolved;
    else {
      process.stderr.write(
        `error: --repo ${args.repo} is not an OpenCard DB checkout (need schema.json, data/, images/)\n`,
      );
      return 2;
    }
  } else {
    repoRoot = await findOpencardRepo(process.cwd());
  }

  // Scan Wallet and load both card databases concurrently — the scan, the
  // checkout read, and the remote fetch are independent I/O. The scan is
  // awaited first so a permission/empty-state error surfaces immediately
  // instead of waiting on the (possibly stalled) remote fetch.
  spinner.start('Scanning Apple Wallet…');
  const wantRemote = !args.noRemote || process.env.OPENCARD_DB_FILE;
  const localP = repoRoot ? loadRepoCards(repoRoot) : Promise.resolve([]);
  const remoteP = wantRemote ? fetchDb() : Promise.resolve(null);
  // If the scan fails we return before awaiting these; swallow late
  // rejections so they never surface as unhandled.
  localP.catch(() => {});
  remoteP.catch(() => {});
  let records;
  try {
    records = await scanCards(passesDir);
  } catch (err) {
    spinner.stop();
    if (err && (err.code === 'EACCES' || err.code === 'EPERM')) {
      printFdaGuide(process.env);
      return 2;
    }
    if (err && err.code === 'ENOENT') {
      // Distinguish "sandbox hides it" from "genuinely no passes yet".
      let parentReadable = true;
      try {
        await fs.readdir(path.dirname(passesDir));
      } catch (e2) {
        if (e2 && (e2.code === 'EACCES' || e2.code === 'EPERM'))
          parentReadable = false;
      }
      if (!parentReadable) {
        printFdaGuide(process.env);
        return 2;
      }
      // Parent readable but Cards missing -> no passes on this Mac.
      if (args.json) {
        printNoWalletCardsJson();
      } else {
        process.stdout.write(
          'No Apple Wallet cards directory on this Mac (no passes added yet?).\n',
        );
      }
      return 0;
    }
    throw err;
  }
  spinner.stop();
  const [localCards, remote] = await Promise.all([localP, remoteP]);

  const payment = records.filter((r) => r.kind === 'payment');
  const others = records.filter((r) => r.kind !== 'payment');

  let db = null;
  let remoteNote = null;
  if (localCards.length || (remote && remote.cards.length)) {
    db = mergeDb(localCards, remote, repoRoot);
    remoteNote = localCards.length ? 'repo' : remote ? null : 'offline';
  } else if (args.noRemote && !process.env.OPENCARD_DB_FILE) {
    remoteNote = 'skipped';
  } else {
    remoteNote = 'offline';
  }

  const rows = await buildRows(payment, db);

  const exportResults = args.export
    ? await exportArt(rows, { repoRoot, exportDir: args.exportDir })
    : [];

  let contribution = null;
  if (args.export && repoRoot && db) {
    contribution = await buildContribution(exportResults, { repoRoot, db });
  }

  if (args.pr) {
    if (!contribution) {
      process.stderr.write(
        'error: --pr found nothing to contribute (need a checkout, a DB match, and new art)\n',
      );
      return 2;
    }
    const prResult = openArtPr({
      repoRoot,
      branch: contribution.branch,
      files: contribution.files,
      title: contribution.spec.title,
      bodyFile: contribution.bodyFile,
    });
    if (!prResult.ok) {
      process.stderr.write(`error: --pr failed: ${prResult.message}\n`);
      return 2;
    }
    contribution.prUrl = prResult.message;
  }

  const outCtx = {
    rows,
    others,
    records,
    payment,
    remoteNote,
    db,
    args,
    exportResults,
    contribution,
  };
  if (args.json) {
    writeJsonOutput(outCtx);
  } else {
    writeHumanOutput({ ...outCtx, color });
  }
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    process.stderr.write(
      'opencard-export error: ' + (err && err.stack ? err.stack : String(err)) + '\n',
    );
    process.exit(1);
  });
