// output.mjs — everything the CLI writes to stdout/stderr after the scan:
// the transient spinner, the Full Disk Access guide, the --json report, and
// the human-readable table/summary/export blocks.

import path from 'node:path';

import { renderCardTable, colorEnabled, ANSI } from './render.mjs';
import { attributionLine, attributionNotice } from './attribution.mjs';
import { provenanceSnippet } from './art.mjs';

export const ISSUE_FORM_URL =
  'https://github.com/thedavidweng/opencard-db/issues/new?template=add-card.yml';

// ── FDA guide (the single most important UX in the tool) ─────────────────────
export function terminalAppName(env = process.env) {
  switch (env.TERM_PROGRAM) {
    case 'Apple_Terminal':
      return 'Terminal';
    case 'iTerm.app':
      return 'iTerm2';
    case 'vscode':
      return 'Visual Studio Code';
    case 'WarpTerminal':
      return 'Warp';
    case 'Hyper':
      return 'Hyper';
    case 'Tabby':
      return 'Tabby';
    default:
      return 'your terminal app';
  }
}

export function printFdaGuide(env = process.env) {
  const app = terminalAppName(env);
  const color = colorEnabled(env);
  const b = (s) => (color ? ANSI.bold + s + ANSI.reset : s);
  const dim = (s) => (color ? ANSI.dim + s + ANSI.reset : s);
  const lines = [
    'error: cannot read Apple Wallet passes (~/Library/Passes)',
    '',
    `${b(app)} needs macOS Full Disk Access to read Wallet data:`,
    '',
    '  1. Open System Settings > Privacy & Security > Full Disk Access',
    `  2. Add ${b(app)}, or turn its existing toggle on`,
    `  3. Quit ${b(app)} fully (Cmd+Q) and reopen it`,
    `  4. Run ${b('npx opencard-export')} again`,
    '',
    dim('Everything runs locally; nothing is uploaded.'),
    '',
  ];
  process.stderr.write(lines.join('\n'));
}

// ── transient progress ("spinner") ───────────────────────────────────────────
// Node built-ins only. Animates via \r on a TTY; degrades to a single plain
// line otherwise (or in --json mode). Written to stderr so stdout stays clean.
export class Spinner {
  constructor(stream, { animated }) {
    this.stream = stream;
    this.animated = animated;
    this.frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
    this.frame = 0;
    this.timer = null;
    this.text = '';
  }
  start(text) {
    this.text = text;
    if (!this.animated) {
      this.stream.write(text + '\n');
      return;
    }
    this.#render();
    this.timer = setInterval(() => this.#render(), 80);
    if (this.timer.unref) this.timer.unref();
  }
  #render() {
    const f = this.frames[this.frame++ % this.frames.length];
    this.stream.write('\r\x1b[2K' + f + ' ' + this.text);
  }
  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.stream.write('\r\x1b[2K');
    }
  }
}

export function printNoWalletCardsJson() {
  process.stdout.write(
    JSON.stringify(
      {
        walletCards: [],
        ignoredNonPayment: 0,
        summary: { totalPasses: 0, paymentCards: 0 },
        note: 'no-wallet-cards',
      },
      null,
      2,
    ) + '\n',
  );
}

function plural(n, singular, pluralForm) {
  return n === 1 ? singular : pluralForm;
}

/**
 * Count every row state the reports need in one pass, plus the payment-pass
 * exportable total. Keeps the human and JSON summaries consistent and avoids
 * repeated rows.filter(...) scans as reports grow.
 */
export function summarizeRows(rows, payment) {
  const counts = {
    matched: 0,
    upToDate: 0,
    artWanted: 0,
    notInDb: 0,
    exportable: 0,
    exportableArtWanted: 0,
  };
  for (const row of rows) {
    if (row.match) counts.matched += 1;
    if (row.status === 'up-to-date') counts.upToDate += 1;
    else if (row.status === 'art-wanted') counts.artWanted += 1;
    else if (row.status === 'not-in-database') counts.notInDb += 1;
    if (row.rec && row.rec.exportable && row.status === 'art-wanted') {
      counts.exportableArtWanted += 1;
    }
  }
  for (const pass of payment) {
    if (pass.exportable) counts.exportable += 1;
  }
  return counts;
}

// ── JSON output ───────────────────────────────────────────────────────────
export function writeJsonOutput({
  rows,
  others,
  records,
  payment,
  remoteNote,
  db,
  args,
  exportResults,
  contribution,
}) {
  const counts = summarizeRows(rows, payment);
  const out = {
    walletCards: rows.map((r) => ({
      name: r.rec.name,
      issuer: r.rec.issuer,
      kind: r.rec.kind,
      exportable: r.rec.exportable,
      matchedId: r.match ? r.match.card.id : null,
      matchScore: r.match ? Number(r.match.score.toFixed(3)) : null,
      status: r.status,
      db_art: r.art ? r.art.dbArt : null,
      same_art: r.art ? r.art.sameArt : null,
      local_sha256: r.localSha,
      completeness: r.meter
        ? {
            filled: r.meter.filled,
            total: r.meter.total,
            fields: Object.fromEntries(r.meter.fields.map((f) => [f.key, f.ok])),
          }
        : null,
      // NOTE: suffix is intentionally omitted from JSON (local-only).
    })),
    ignoredNonPayment: others.length,
    summary: {
      totalPasses: records.length,
      paymentCards: payment.length,
      matched: counts.matched,
      upToDate: counts.upToDate,
      artWanted: counts.artWanted,
      notInDb: counts.notInDb,
      exportable: counts.exportable,
    },
    remote: { note: remoteNote, source: db ? db.source : null },
    export: args.export ? exportResults : undefined,
    contribution: contribution
      ? {
          title: contribution.spec.title,
          branch: contribution.branch,
          files: contribution.files,
          cmds: contribution.cmds,
          prUrl: contribution.prUrl || null,
        }
      : undefined,
  };
  process.stdout.write(JSON.stringify(out, null, 2) + '\n');
}

// ── human output ──────────────────────────────────────────────────────────
function paint(color) {
  return (code, s) => (color ? code + s + ANSI.reset : s);
}

function ignoredNonPaymentLine(others, c) {
  if (others.length === 0) return null;
  return c(
    ANSI.dim,
    `Ignored ${others.length} non-payment ${plural(
      others.length,
      'pass',
      'passes',
    )} (loyalty cards, tickets, boarding passes).`,
  );
}

function writeEmptyWalletOutput(ignoredLine, c) {
  process.stdout.write('No Apple Pay payment cards in Wallet.\n');
  if (ignoredLine) process.stdout.write(ignoredLine + '\n');
  process.stdout.write(
    c(ANSI.dim, 'Add a card to Apple Pay and rerun to contribute its art to OpenCard DB.') +
      '\n',
  );
}

function writeCardTable(rows, color) {
  process.stdout.write(
    renderCardTable(
      rows.map((r) => ({
        name: r.rec.name,
        issuer: r.rec.issuer,
        matchedId: r.match ? r.match.card.id : null,
        filled: r.meter ? r.meter.filled : null,
        total: r.meter ? r.meter.total : null,
        status: r.status,
      })),
      { color },
    ) + '\n',
  );
}

function writePaymentSummary({ payment, db, counts, ignoredLine }) {
  const segments = [];
  if (counts.artWanted) segments.push(`${counts.artWanted} art wanted`);
  if (counts.notInDb) segments.push(`${counts.notInDb} not in database`);
  if (counts.upToDate) segments.push(`${counts.upToDate} up to date`);
  const head = `${payment.length} payment ${plural(payment.length, 'card', 'cards')}`;
  process.stdout.write(
    '\n' + head + (segments.length && db ? `: ${segments.join(', ')}` : '') + '\n',
  );
  if (ignoredLine) process.stdout.write(ignoredLine + '\n');
}

function writeRemoteNote(remoteNote) {
  if (remoteNote === 'offline') {
    process.stderr.write(
      'note: OpenCard DB unreachable; match columns unavailable\n',
    );
  } else if (remoteNote === 'skipped') {
    process.stderr.write('note: database comparison skipped (--no-remote)\n');
  }
}

function writeActionHints({ args, db, counts, c }) {
  // Hints: only when actionable, never on offline runs where match state is
  // unknown, and not while already exporting.
  if (args.export || !db) return;
  const hints = [];
  if (counts.exportableArtWanted > 0) {
    hints.push(
      `To contribute card art (${counts.exportableArtWanted} ${plural(
        counts.exportableArtWanted,
        'card',
        'cards',
      )}), run: npx opencard-export --export`,
    );
  }
  if (counts.notInDb > 0) {
    hints.push(`To request a missing card: ${ISSUE_FORM_URL}`);
  }
  if (hints.length) {
    process.stdout.write(
      '\n' + hints.map((h) => c(ANSI.dim, h)).join('\n') + '\n',
    );
  }
}

function writeManualAttribution(r, c) {
  // No checkout to write into: print what a PR needs, paste-ready.
  process.stdout.write(
    c(ANSI.dim, `  attribution: ${attributionLine(r.issuer)}`) + '\n',
  );
  if (r.localSha) {
    process.stdout.write(c(ANSI.dim, `  sha256: ${r.localSha}`) + '\n');
  }
  if (r.provenance) {
    const snippet = provenanceSnippet(r.provenance)
      .split('\n')
      .map((l) => '    ' + l)
      .join('\n');
    process.stdout.write(
      c(ANSI.dim, '  paste into the card\'s "image" object:') +
        '\n' +
        c(ANSI.dim, snippet) +
        '\n',
    );
  }
}

function writeRepoWriteNote(repoWrite, c) {
  if (repoWrite.written) {
    process.stdout.write(
      c(ANSI.dim, `  provenance written to ${repoWrite.path}`) + '\n',
    );
  } else {
    process.stdout.write(
      c(ANSI.yellow, `  provenance not written: ${repoWrite.reason}`) + '\n',
    );
  }
}

function writeExportResult(r, db, c) {
  if (!r.exported) {
    process.stdout.write(c(ANSI.dim, `- skipped ${r.name}: ${r.reason}`) + '\n');
    return;
  }
  process.stdout.write(c(ANSI.green, '✓') + ` ${path.basename(r.dest)}` + '\n');
  if (r.sameArt) {
    process.stdout.write(
      c(ANSI.dim, '  the database already has this exact art; nothing new to contribute') + '\n',
    );
    return;
  }
  if (db && !r.matchedId) {
    process.stdout.write(
      c(ANSI.dim, `  not in the database; request the card first: ${ISSUE_FORM_URL}`) +
        '\n',
    );
  }
  if (r.repoWrite) writeRepoWriteNote(r.repoWrite, c);
  else writeManualAttribution(r, c);
}

function writeExportSummary(exportResults, c) {
  const nExported = exportResults.filter((r) => r.exported).length;
  const destDir = exportResults.find((r) => r.exported)?.dest;
  const summaryBits = [
    `Exported ${nExported} ${plural(nExported, 'file', 'files')}` +
      (destDir ? ` to ${path.dirname(destDir)}` : ''),
  ];
  if (nExported > 0) {
    summaryBits.push(
      'CI verifies the sha chain and converts the PNG to lossless WebP.',
    );
    summaryBits.push(attributionNotice());
  }
  process.stdout.write(
    '\n' + summaryBits.map((l) => c(ANSI.dim, l)).join('\n') + '\n',
  );
}

function writeContribution(contribution, c) {
  process.stdout.write(
    '\n' +
      c(ANSI.dim, 'Next — contribute this art:') +
      '\n' +
      contribution.cmds.map((line) => c(ANSI.dim, '  ' + line)).join('\n') +
      '\n',
  );
  if (contribution.prUrl) {
    process.stdout.write(c(ANSI.green, '✓') + ` ${contribution.prUrl}\n`);
  } else {
    process.stdout.write(
      c(ANSI.dim, 'Or rerun with --pr to commit and open the PR (requires gh).') +
        '\n',
    );
  }
}

export function writeHumanOutput({
  rows,
  others,
  payment,
  remoteNote,
  db,
  args,
  exportResults,
  contribution,
  color,
}) {
  const c = paint(color);
  const ignoredLine = ignoredNonPaymentLine(others, c);

  if (payment.length === 0) {
    writeEmptyWalletOutput(ignoredLine, c);
    return;
  }

  const counts = summarizeRows(rows, payment);
  writeCardTable(rows, color);
  writePaymentSummary({ payment, db, counts, ignoredLine });
  writeRemoteNote(remoteNote);
  writeActionHints({ args, db, counts, c });

  if (!args.export) return;
  process.stdout.write('\n');
  for (const r of exportResults) writeExportResult(r, db, c);
  writeExportSummary(exportResults, c);
  if (contribution) writeContribution(contribution, c);
}
