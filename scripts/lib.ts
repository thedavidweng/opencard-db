import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type Card = {
  id: string;
  country: string;
  issuer_id: string;
  network: string;
  network_tier: string;
  status: string;
  name: string;
  [key: string]: unknown;
};

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function repoRoot(): string {
  return rootDir;
}

export function repoRelative(file: string): string {
  return path.relative(rootDir, file).split(path.sep).join("/");
}

export type Issuer = {
  id: string;
  name: string;
  aliases?: string[];
  domains?: string[];
  [key: string]: unknown;
};

export async function loadIssuers(): Promise<Issuer[]> {
  const raw = await readFile(
    path.join(rootDir, "data", "issuers.json"),
    "utf8",
  );
  return (JSON.parse(raw) as { issuers: Issuer[] }).issuers;
}

export async function loadSchema(): Promise<object> {
  const raw = await readFile(path.join(rootDir, "schema.json"), "utf8");
  return JSON.parse(raw) as object;
}

export async function listCardFiles(): Promise<string[]> {
  const dataDir = path.join(rootDir, "data");
  const countries = await readdir(dataDir, { withFileTypes: true });
  const perCountry = await Promise.all(
    countries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map(async (entry) => {
        const countryDir = path.join(dataDir, entry.name);
        const names = await readdir(countryDir);
        return names
          .filter((name) => name.endsWith(".json"))
          .map((name) => path.join(countryDir, name));
      }),
  );
  return perCountry.flat().sort();
}

const CONCURRENCY = 48;

export async function loadAllCards(): Promise<
  { file: string; card: Card }[]
> {
  const files = await listCardFiles();
  const out: ({ file: string; card: Card } | undefined)[] = new Array(
    files.length,
  );
  let next = 0;
  async function worker(): Promise<void> {
    while (next < files.length) {
      const i = next++;
      const raw = await readFile(files[i], "utf8");
      out[i] = { file: files[i], card: JSON.parse(raw) as Card };
    }
  }
  const workers = Array.from(
    { length: Math.min(CONCURRENCY, files.length) },
    () => worker(),
  );
  await Promise.all(workers);
  return out as { file: string; card: Card }[];
}

export function expectedIdFromPath(file: string): {
  country: string;
  slug: string;
  id: string;
} {
  const country = path.basename(path.dirname(file));
  const slug = path.basename(file, ".json");
  return { country, slug, id: `${country}-${slug}` };
}
