#!/usr/bin/env node
// Legacy/public index derivation + read-model invocation. Art-grade lineage: docs/schema-notes.md.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadAllCards, repoRoot, type Card } from "./lib.ts";
import { buildReadModel, catalogKvPairs, type CatalogArtifacts } from "./read-model.ts";

export type ArtGrade = "apple-pay" | "issuer" | "none";

export const ART_GRADES: readonly ArtGrade[] = [
  "apple-pay",
  "issuer",
  "none",
] as const;

export function deriveArtGrade(card: Card): ArtGrade {
  const image = card.image;
  if (!image || typeof image !== "object") return "none";
  const img = image as Record<string, unknown>;
  const localPath = img.local_path;
  const hasLocal = typeof localPath === "string" && localPath.length > 0;
  const url = img.url;
  const hasUrl = typeof url === "string" && url.length > 0;
  const provenance = img.provenance;
  const provSource =
    provenance && typeof provenance === "object"
      ? (provenance as Record<string, unknown>).source
      : undefined;
  if (hasLocal && provSource === "apple-pay") return "apple-pay";
  if (hasLocal || hasUrl) return "issuer";
  return "none";
}

export const DEFAULT_IMAGE_BASE_URL =
  "https://cdn.jsdelivr.net/gh/thedavidweng/opencard-db@main";

export function imageBaseUrl(): string {
  const fromEnv = process.env.OPENCARD_IMAGE_BASE_URL?.trim();
  return (fromEnv || DEFAULT_IMAGE_BASE_URL).replace(/\/+$/, "");
}

export function withRepoImageUrl(card: Card, base = imageBaseUrl()): Card {
  const image = card.image;
  if (!image || typeof image !== "object") return card;
  const img = image as Record<string, unknown>;
  const url = img.url;
  if (typeof url === "string" && url.trim().length > 0) return card;
  const localPath = img.local_path;
  if (typeof localPath !== "string" || localPath.trim().length === 0) {
    return card;
  }
  const rel = localPath.trim().replace(/^\.?\/+/, "");
  img.url = `${base}/${rel.split("/").map(encodeURIComponent).join("/")}`;
  return card;
}

export const INDEX_FILE_MAP = {
  meta: "meta.json",
  "cards:all": "cards-all.json",
  "cards:by-id": "cards-by-id.json",
  "index:country": "index-country.json",
  "index:issuer": "index-issuer.json",
  "index:network": "index-network.json",
  "index:network_tier": "index-network-tier.json",
} as const;

export type ArtGradeCounts = Record<ArtGrade, number>;

export type IndexArtifacts = {
  meta: {
    schema_version: string;
    card_count: number;
    countries: string[];
    art_grades: ArtGradeCounts;
    generated_at: string;
  };
  "cards:all": Card[];
  "cards:by-id": Record<string, Card>;
  "index:country": Record<string, string[]>;
  "index:issuer": Record<string, string[]>;
  "index:network": Record<string, string[]>;
  "index:network_tier": Record<string, string[]>;
  catalog: CatalogArtifacts;
};

export type IndexArtifactsWithoutCatalog = Omit<IndexArtifacts, "catalog">;

export type BuildIndexArtifactsOptions = {
  includeCatalog?: boolean;
};

function pushIndex(
  map: Record<string, string[]>,
  key: string,
  id: string,
): void {
  if (!map[key]) map[key] = [];
  map[key].push(id);
}

export async function prepareCards(): Promise<Card[]> {
  const loaded = await loadAllCards();
  // Codepoint comparison (not localeCompare): deterministic across locales.
  return loaded
    .map((x) => x.card)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export async function buildIndexArtifacts(): Promise<IndexArtifacts>;
export async function buildIndexArtifacts(options: {
  includeCatalog?: true;
}): Promise<IndexArtifacts>;
export async function buildIndexArtifacts(options: {
  includeCatalog: false;
}): Promise<IndexArtifactsWithoutCatalog>;
export async function buildIndexArtifacts(
  options: BuildIndexArtifactsOptions,
): Promise<IndexArtifacts | IndexArtifactsWithoutCatalog>;
export async function buildIndexArtifacts(
  options: BuildIndexArtifactsOptions = {},
): Promise<IndexArtifacts | IndexArtifactsWithoutCatalog> {
  const includeCatalog = options.includeCatalog ?? true;
  const cards = await prepareCards();
  const generatedAt = new Date().toISOString();

  const byId: Record<string, Card> = {};
  const byCountry: Record<string, string[]> = {};
  const byIssuer: Record<string, string[]> = {};
  const byNetwork: Record<string, string[]> = {};
  const byTier: Record<string, string[]> = {};
  const countries = new Set<string>();
  const artGrades: ArtGradeCounts = { "apple-pay": 0, issuer: 0, none: 0 };

  for (const card of cards) {
    const grade = deriveArtGrade(card);
    card.art_grade = grade;
    artGrades[grade] += 1;
    withRepoImageUrl(card);

    byId[card.id] = card;
    countries.add(card.country);
    pushIndex(byCountry, card.country, card.id);
    pushIndex(byIssuer, card.issuer_id, card.id);
    pushIndex(byNetwork, card.network, card.id);
    pushIndex(byTier, card.network_tier, card.id);
  }

  const artifacts: IndexArtifactsWithoutCatalog = {
    meta: {
      schema_version: "1.0.0",
      card_count: cards.length,
      countries: [...countries].sort(),
      art_grades: artGrades,
      generated_at: generatedAt,
    },
    "cards:all": cards,
    "cards:by-id": byId,
    "index:country": byCountry,
    "index:issuer": byIssuer,
    "index:network": byNetwork,
    "index:network_tier": byTier,
  };
  if (!includeCatalog) return artifacts;
  return {
    ...artifacts,
    catalog: buildReadModel(cards, generatedAt),
  };
}

async function writeCatalog(outDir: string, artifacts: IndexArtifacts): Promise<number> {
  const pairs = catalogKvPairs(artifacts.catalog);
  const base = path.join(outDir, "catalog", "v1");
  await Promise.all(
    [base, path.join(base, "shard"), path.join(base, "index")].map((d) =>
      mkdir(d, { recursive: true }),
    ),
  );
  await Promise.all(
    pairs.map(async ({ key, value }) => {
      const rel = key.replace(/^catalog\/v1\//, "");
      const file =
        rel === "manifest"
          ? path.join(base, "manifest.json")
          : path.join(base, `${rel}.json`);
      await writeFile(file, value, "utf8");
    }),
  );
  return pairs.length;
}

async function main(): Promise<void> {
  const artifacts = await buildIndexArtifacts();
  const outDir = path.join(repoRoot(), "dist", "indexes");
  await mkdir(outDir, { recursive: true });

  const writes = Object.entries(INDEX_FILE_MAP) as [
    keyof typeof INDEX_FILE_MAP,
    string,
  ][];

  await Promise.all(
    writes.map(([key, name]) =>
      writeFile(
        path.join(outDir, name),
        JSON.stringify(artifacts[key], null, 2) + "\n",
        "utf8",
      ),
    ),
  );
  const catalogCount = await writeCatalog(outDir, artifacts);

  console.log(
    `ok: wrote ${writes.length} index files + ${catalogCount} catalog keys ` +
      `(${artifacts.meta.card_count} cards) → dist/indexes/`,
  );
}

const entry = process.argv[1] ?? "";
if (entry.includes("build-indexes")) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
