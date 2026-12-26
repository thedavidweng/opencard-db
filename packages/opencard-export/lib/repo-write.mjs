// repo-write.mjs — everything that writes into (or inspects the git state of)
// an OpenCard DB checkout: card JSON provenance blocks, exported PNG copies,
// contribution assembly, and the git/gh plumbing behind --pr.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

import { attributionLine } from './attribution.mjs';
import { buildProvenanceBlock, today } from './art.mjs';
import { replaceImageBlock } from './json-edit.mjs';
import { buildArtPr, nextStepCommands } from './pr.mjs';

export function slugify(name) {
  return (
    String(name || '')
      .replace(/[™®©]/g, '')
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'card'
  );
}

/**
 * Resolve a card's on-disk data path within a checkout: data/{country}/{slug}.json
 * where id === `{country}-{slug}`.
 */
export function dataCardPath(repoRoot, card) {
  const country = card.country || String(card.id).slice(0, 2);
  const slug = String(card.id).startsWith(country + '-')
    ? String(card.id).slice(country.length + 1)
    : String(card.id);
  return path.join(repoRoot, 'data', country, `${slug}.json`);
}

/**
 * Write a provenance block into a checkout's card JSON. Reads + JSON.parses the
 * existing file (refusing if it does not exist), sets image.provenance (and
 * image.local_path when absent, so the card stays validation-coherent), and
 * re-serializes with 2-space indent + a trailing newline. Never touches any
 * other field.
 * @returns {Promise<{written:true, path:string}>}
 */
export async function writeProvenanceToRepo(repoRoot, card, provenance) {
  const file = dataCardPath(repoRoot, card);
  let raw;
  try {
    raw = await fs.readFile(file, 'utf-8');
  } catch (e) {
    if (e && e.code === 'ENOENT') {
      throw new Error(
        `card JSON not found at ${path.relative(repoRoot, file)} (refusing to create it)`,
      );
    }
    throw e;
  }
  const parsed = JSON.parse(raw);
  const image = parsed.image && typeof parsed.image === 'object' ? { ...parsed.image } : {};
  image.provenance = provenance;
  if (image.local_path == null) {
    image.local_path = `images/${card.id}.png`;
  }
  const wantAttr = attributionLine(card.issuer || parsed.issuer);
  if (!image.attribution || !/apple pay/i.test(String(image.attribution))) {
    image.attribution = wantAttr;
  }
  const next = replaceImageBlock(raw, image);
  await fs.writeFile(file, next.endsWith('\n') ? next : next + '\n', 'utf-8');
  return { written: true, path: file };
}

const EXPORT_CONCURRENCY = 8;

function planExportRows(rows, targetDir) {
  return rows.map((row, index) => {
    const { rec, match } = row;
    const exportable = !!(rec.exportable && rec.artAsset);
    const baseName = exportable ? (match ? match.card.id : slugify(rec.name)) : null;
    return {
      row,
      baseName,
      // Rows that write the same primary PNG must stay serial so duplicate
      // wallet entries overwrite copy + provenance in input order. Unrelated
      // files are independent and can share the concurrency pool.
      key: exportable ? path.resolve(targetDir, `${baseName}.png`) : `skip:${index}`,
    };
  });
}

async function mapBoundedByGroup(tasks, limit, worker) {
  const results = new Array(tasks.length);
  const groups = new Map();
  tasks.forEach((task, index) => {
    let group = groups.get(task.key);
    if (!group) groups.set(task.key, (group = []));
    group.push([task, index]);
  });
  const ordered = [...groups.values()];
  let nextGroup = 0;
  async function runGroups() {
    while (nextGroup < ordered.length) {
      const group = ordered[nextGroup];
      nextGroup += 1;
      for (const [task, index] of group) {
        results[index] = await worker(task);
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, ordered.length) }, () => runGroups()),
  );
  return results;
}

async function exportOneRow({ row, baseName }, { repoRoot, targetDir, extraDir }) {
  const { rec, match } = row;
  if (!rec.exportable || !rec.artAsset) {
    return {
      name: rec.name,
      exported: false,
      reason: 'no extractable card-art asset (secure element)',
    };
  }
  const destName = `${baseName}.png`;
  const dest = path.join(targetDir, destName);
  const src = path.join(rec.bundleDir, rec.artAsset);
  try {
    await fs.copyFile(src, dest);
    if (extraDir) {
      await fs.copyFile(src, path.join(extraDir, destName));
    }
    // Provenance block (only meaningful for a matched card: it anchors the
    // sha into the DB card's art lineage).
    let provenance = null;
    if (match && row.localSha) {
      provenance = buildProvenanceBlock({
        sha256: row.localSha,
        width: row.pngDims ? row.pngDims.width : null,
        height: row.pngDims ? row.pngDims.height : null,
        exportedAt: today(),
      });
    }
    const result = {
      name: rec.name,
      issuer: rec.issuer,
      dest,
      exported: true,
      matchedId: match ? match.card.id : null,
      sameArt: !!(row.art && row.art.sameArt),
      localSha: row.localSha,
      provenance,
    };
    // --repo mode: write the provenance block straight into the matched
    // card's JSON (surgical: only image.provenance, plus image.local_path
    // when absent so the card stays validation-coherent — provenance
    // describes a committed art file). Refuse if the card JSON is missing.
    // Skipped when the database already carries this exact art: rewriting
    // identical provenance contributes nothing and could clobber an
    // alternate-sha anchor.
    if (repoRoot && match && provenance && !(row.art && row.art.sameArt)) {
      try {
        result.repoWrite = await writeProvenanceToRepo(repoRoot, match.card, provenance);
      } catch (e) {
        result.repoWrite = { written: false, reason: e.message };
      }
    }
    return result;
  } catch (e) {
    return {
      name: rec.name,
      exported: false,
      reason: `copy failed: ${e.code || e.message}`,
    };
  }
}

/**
 * Copy each exportable row's art PNG into the export target(s) and, in --repo
 * mode, write the provenance block into the matched card's JSON. Returns one
 * result object per row (exported or skipped, with a reason), in input order.
 */
export async function exportArt(rows, { repoRoot, exportDir }) {
  // PNGs that will go into a PR must land in images/ so CI can convert
  // them. An extra --export dir is a convenience copy, not a substitute.
  const imagesDir = repoRoot ? path.join(repoRoot, 'images') : null;
  const targetDir = imagesDir || exportDir || '.';
  const extraDir =
    exportDir && imagesDir && path.resolve(exportDir) !== path.resolve(imagesDir)
      ? exportDir
      : null;
  await fs.mkdir(targetDir, { recursive: true });
  if (extraDir) await fs.mkdir(extraDir, { recursive: true });

  const tasks = planExportRows(rows, targetDir);
  return mapBoundedByGroup(tasks, EXPORT_CONCURRENCY, (task) =>
    exportOneRow(task, { repoRoot, targetDir, extraDir }),
  );
}

/**
 * Assemble the contribution (PR spec, file list, branch, next-step commands)
 * from export results, or null when nothing new was written into the checkout.
 */
export async function buildContribution(exportResults, { repoRoot, db }) {
  const contributed = exportResults.filter(
    (r) => r.exported && r.matchedId && r.repoWrite && r.repoWrite.written && !r.sameArt,
  );
  if (contributed.length === 0) return null;
  const cardsById = new Map();
  for (const card of db.cards) {
    if (!cardsById.has(card.id)) cardsById.set(card.id, card);
  }
  const prCards = contributed.map(
    (r) => cardsById.get(r.matchedId) || { id: r.matchedId },
  );
  const spec = buildArtPr(prCards, today());
  const files = [];
  for (const r of contributed) {
    files.push(path.relative(repoRoot, r.dest));
    if (r.repoWrite && r.repoWrite.path) {
      files.push(path.relative(repoRoot, r.repoWrite.path));
    }
  }
  const branch =
    spec.kind === 'card-update' ? `card-art/${prCards[0].id}` : 'card-art/apple-pay';
  const bodyFile = path.join(repoRoot, '.git', 'opencard-export-pr.md');
  try {
    await fs.mkdir(path.dirname(bodyFile), { recursive: true });
    await fs.writeFile(bodyFile, spec.body, 'utf-8');
  } catch {
    // tests / missing .git
  }
  return {
    spec,
    files: [...new Set(files)],
    branch,
    bodyFile,
    cmds: nextStepCommands({
      branch,
      files: [...new Set(files)],
      title: spec.title,
      bodyFile: path.relative(repoRoot, bodyFile),
    }),
  };
}

function runGit(repoRoot, args) {
  return spawnSync('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
  });
}

export function openArtPr({ repoRoot, branch, files, title, bodyFile }) {
  const gitDir = runGit(repoRoot, ['rev-parse', '--is-inside-work-tree']);
  if (gitDir.status !== 0 || String(gitDir.stdout).trim() !== 'true') {
    return { ok: false, message: `${repoRoot} is not a git work tree` };
  }
  const head = runGit(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const current = String(head.stdout || '').trim();
  if (current === 'main' || current === 'master') {
    const co = runGit(repoRoot, ['checkout', '-b', branch]);
    if (co.status !== 0) {
      return {
        ok: false,
        message: `could not create branch ${branch}: ${(co.stderr || co.stdout || '').trim()}`,
      };
    }
  }
  const add = runGit(repoRoot, ['add', '--', ...files]);
  if (add.status !== 0) {
    return { ok: false, message: `git add failed: ${(add.stderr || '').trim()}` };
  }
  const commit = runGit(repoRoot, ['commit', '-m', title]);
  if (commit.status !== 0) {
    const msg = `${commit.stderr || ''} ${commit.stdout || ''}`;
    if (!/nothing to commit/i.test(msg)) {
      return { ok: false, message: `git commit failed: ${msg.trim()}` };
    }
  }
  const push = runGit(repoRoot, ['push', '-u', 'origin', 'HEAD']);
  if (push.status !== 0) {
    return {
      ok: false,
      message: `git push failed: ${(push.stderr || push.stdout || '').trim()}`,
    };
  }
  const pr = spawnSync(
    'gh',
    ['pr', 'create', '--title', title, '--body-file', bodyFile],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  if (pr.status !== 0) {
    return {
      ok: false,
      message: `gh pr create failed: ${(pr.stderr || pr.stdout || '').trim()}`,
    };
  }
  return { ok: true, message: String(pr.stdout || '').trim() || 'PR opened' };
}
