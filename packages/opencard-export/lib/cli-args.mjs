// cli-args.mjs — argument parsing, help text, and version lookup for the
// opencard-export CLI. Pure string/argv logic, no I/O beyond reading
// package.json for --version.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class ArgError extends Error {}

export function parseArgs(argv) {
  const args = {
    help: false,
    version: false,
    export: false,
    exportDir: null,
    json: false,
    noRemote: false,
    repo: null,
    passesDir: null,
    pr: false,
    color: undefined,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '-h':
      case '--help':
        args.help = true;
        break;
      case '-v':
      case '--version':
        args.version = true;
        break;
      case '--export': {
        args.export = true;
        const next = argv[i + 1];
        if (next && !next.startsWith('-')) {
          args.exportDir = next;
          i++;
        }
        break;
      }
      case '--json':
        args.json = true;
        break;
      case '--no-remote':
        args.noRemote = true;
        break;
      case '--repo': {
        args.repo = argv[++i] || null;
        break;
      }
      case '--passes-dir': {
        args.passesDir = argv[++i] || null;
        break;
      }
      case '--pr':
        args.pr = true;
        break;
      case '--no-color':
        args.color = false;
        break;
      default:
        throw new ArgError(
          `opencard-export: unknown option '${a}'\n` +
            `Run 'opencard-export --help' to see available options.`,
        );
    }
  }
  return args;
}

export function printHelp() {
  process.stdout.write(
    `Scan Apple Wallet payment cards and contribute card art to OpenCard DB.

USAGE
  npx opencard-export [flags]

The default run scans Wallet, compares against the live database, and writes
nothing.

FLAGS
  --export [dir]    write card art PNGs (default: images/ in a checkout, else .)
  --repo <path>     an OpenCard DB checkout; also writes provenance into card JSON
  --pr              after --export --repo, commit and open a GitHub PR (needs gh)
  --json            machine-readable output
  --no-remote       skip the remote export; a checkout still compares against data/
  --passes-dir <p>  override the Wallet passes directory
  --no-color        disable color (NO_COLOR is also honored)
  -h, --help        show help
  -v, --version     show version

Runs locally and uploads nothing; reads card names and art only, never card
numbers or tokens.
`,
  );
}

export function readVersion() {
  try {
    const pkg = JSON.parse(
      readFileSync(path.join(__dirname, '..', 'package.json'), 'utf-8'),
    );
    return pkg.version || '0.0.0';
  } catch {
    return '0.0.0';
  }
}
