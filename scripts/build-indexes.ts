#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadAllCards, repoRoot, type Card } from "./lib.ts";

/**
 * Card-art grade, derived from `image` at build time (never written into
 * data/ source files). See docs/schema-notes.md "Card art lineage & graduation".
 *   - "apple-pay": a committed local face (`image.local_path`) whose provenance
 *     source is "apple-pay" — the lossless, SHA-anchored graduated art.
 *   - "issuer":    any other art (a local face or an issuer `image.url`) without
 *     apple-pay provenance — official site artwork.
 *   - "none":      no card face at all.
 */
export type ArtGrade = "apple-pay" | "issuer" | "none";

export const ART_GRADES: readonly ArtGrade[] = [
  "apple-pay",
  "issuer",
  "none",
] as const;

/** Derive the art grade for a single card from its `image` field. */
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

/**
 * Public base URL for repo-hosted card art (`image.local_path`, e.g.
 * `images/<card-id>.webp`). Source data keeps `image.url: null` for local
 * mirrors (images/README.md); the build derives a hosted URL so exports and
 * the API serve the real art instead of the generic placeholder.
 *
 * jsDelivr `@main` (not a release tag or commit SHA): a tag would 404 for art
 * added since the last release, and a SHA would make exports
 * non-deterministic. Deploy purges the jsDelivr `@main` cache for changed
 * images, so replaced art does not linger. Forks/self-hosters can override
 * with OPENCARD_IMAGE_BASE_URL.
 */
export const DEFAULT_IMAGE_BASE_URL =
  "https://cdn.jsdelivr.net/gh/thedavidweng/opencard-db@main";

export function imageBaseUrl(): string {
  const fromEnv = process.env.OPENCARD_IMAGE_BASE_URL?.trim();
  return (fromEnv || DEFAULT_IMAGE_BASE_URL).replace(/\/+$/, "");
}

/**
 * Derive `image.url` from `image.local_path` when the card has a committed
 * local face but no URL. Mutates the (build-time copy of the) card. An
 * explicit `image.url` always wins.
 */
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

/** Artifact key → output file name, shared by the index and export builds. */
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
};

function pushIndex(
  map: Record<string, string[]>,
  key: string,
  id: string,
): void {
  if (!map[key]) map[key] = [];
  map[key].push(id);
}

export async function buildIndexArtifacts(): Promise<IndexArtifacts> {
  const loaded = await loadAllCards();
  // Codepoint comparison (not localeCompare): deterministic across locales,
  // and the index buckets below inherit this order without re-sorting.
  const cards = loaded
    .map((x) => x.card)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const byId: Record<string, Card> = {};
  const byCountry: Record<string, string[]> = {};
  const byIssuer: Record<string, string[]> = {};
  const byNetwork: Record<string, string[]> = {};
  const byTier: Record<string, string[]> = {};
  const countries = new Set<string>();
  const artGrades: ArtGradeCounts = { "apple-pay": 0, issuer: 0, none: 0 };

  for (const card of cards) {
    // Derived at build time — never persisted to data/ source files.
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

  return {
    meta: {
      schema_version: "1.0.0",
      card_count: cards.length,
      countries: [...countries].sort(),
      art_grades: artGrades,
      generated_at: new Date().toISOString(),
    },
    "cards:all": cards,
    "cards:by-id": byId,
    "index:country": byCountry,
    "index:issuer": byIssuer,
    "index:network": byNetwork,
    "index:network_tier": byTier,
  };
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

  console.log(
    `ok: wrote ${writes.length} index files (${artifacts.meta.card_count} cards) → dist/indexes/`,
  );
}

// Run when executed as CLI; when imported by tests, only export buildIndexArtifacts.
const entry = process.argv[1] ?? "";
if (entry.includes("build-indexes")) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
