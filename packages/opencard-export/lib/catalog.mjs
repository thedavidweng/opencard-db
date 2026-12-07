// Load Card records from an OpenCard DB checkout (data/{country}/*.json).
// Used so --repo / a cwd checkout compares against live data/ (including
// provenance just written) instead of a stale exports/cards-all.json.

import { promises as fs } from 'node:fs';
import path from 'node:path';

/**
 * True when `dir` looks like an OpenCard DB checkout.
 * @param {string|null|undefined} dir
 * @returns {Promise<boolean>}
 */
export async function isOpencardRepo(dir) {
  if (!dir) return false;
  try {
    await fs.access(path.join(dir, 'schema.json'));
    await fs.access(path.join(dir, 'images'));
    await fs.access(path.join(dir, 'data'));
    return true;
  } catch {
    return false;
  }
}

/**
 * Walk up from `start` until an OpenCard DB checkout is found.
 * @param {string} start
 * @returns {Promise<string|null>}
 */
export async function findOpencardRepo(start) {
  let dir = path.resolve(start);
  for (;;) {
    if (await isOpencardRepo(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * Read every card JSON under data/{country}/. Skips unreadable files.
 * @param {string} repoRoot
 * @returns {Promise<object[]>}
 */
export async function loadRepoCards(repoRoot, { concurrency = 16 } = {}) {
  const dataDir = path.join(repoRoot, 'data');
  let entries;
  try {
    entries = await fs.readdir(dataDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const ent of entries) {
    if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
    const dir = path.join(dataDir, ent.name);
    let names;
    try {
      names = await fs.readdir(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (name.endsWith('.json')) files.push(path.join(dir, name));
    }
  }
  // Bounded-concurrency fan-out: hundreds of small JSON reads are I/O-bound,
  // so a window of parallel reads beats a serial loop without flooding the
  // file descriptor table.
  const results = new Array(files.length).fill(null);
  let cursor = 0;
  async function worker() {
    while (cursor < files.length) {
      const idx = cursor++;
      try {
        const card = JSON.parse(await fs.readFile(files[idx], 'utf8'));
        if (card && typeof card === 'object' && card.id) results[idx] = card;
      } catch {
        // skip broken files; validate.ts is the place that fails the repo
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, files.length) }, () => worker()),
  );
  // Index-slotted so the card order matches the serial readdir order exactly.
  return results.filter(Boolean);
}
