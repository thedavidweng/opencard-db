import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import type { Card } from "./lib.ts";

function resolveRepoPath(root: string, rel: string): string {
  return path.isAbsolute(rel) ? rel : path.join(root, rel);
}

/**
 * Card-id groups that may share one official face because the issuer
 * actually prints the same plastic for those variants (e.g. Quicksilver
 * secured uses the unsecured Quicksilver art). Distinct products must
 * not share a URL unless listed here.
 */
export const SHARED_ART_FAMILIES: readonly (readonly string[])[] = [
  [
    "us-capital-one-quicksilver",
    "us-capital-one-quicksilver-cash-rewards",
    "us-capital-one-quicksilver-secured-cash-rewards",
  ],
  // The archived official U.S. Bank product pages for both Club Carlson
  // Visa Signature cards (2016-05-08) show the same 222x139-ccsig.png face.
  [
    "us-us-bank-club-carlson-premier-visa-signature",
    "us-us-bank-club-carlson-rewards-visa-signature",
  ],
];

export function cardImageUrl(card: Card): string | null {
  const image = card.image as { url?: string | null } | null | undefined;
  if (!image || typeof image !== "object") return null;
  const url = image.url;
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  return trimmed ? trimmed : null;
}

/**
 * URL-only heuristics for "this is not a card face". No network fetch —
 * banks block bots, and a flaky download must never brick validate.
 */
export function lintImageUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return `image.url "${url}" is not a valid URL`;
  }
  const host = parsed.hostname.toLowerCase();
  let path = parsed.pathname.toLowerCase();
  try {
    path = decodeURIComponent(parsed.pathname).toLowerCase();
  } catch {
    // keep the raw lowercased path
  }

  if (host.includes("gettyimages") || path.includes("getty-") || path.includes("/getty")) {
    return `image.url looks like Getty stock photography, not card art`;
  }
  if (path.includes("social_banner") || path.includes("social-banner")) {
    return `image.url filename is a social/OG banner, not isolated card art`;
  }
  if (
    path.includes("/og__") ||
    path.includes("og-image") ||
    path.includes("opengraph") ||
    path.includes("/meta/og")
  ) {
    return `image.url looks like an Open Graph share image, not card art`;
  }
  if (/award/i.test(path) && /(badge|ribbon|best[-_]|cashccaward)/i.test(path)) {
    return `image.url looks like an award badge, not card art`;
  }
  return null;
}

/**
 * Provenance / local_path must point at a file that is actually in the
 * checkout. Otherwise a JSON-only PR can merge with a dangling face path
 * (Optimize Images never runs without a raster).
 */
export function findMissingArtFiles(
  cards: Array<{ file: string; card: Card }>,
  root: string,
): Array<{ file: string; message: string }> {
  // One readdir snapshot of images/ and images/archive/ instead of a stat
  // syscall per card. Paths outside images/ fall back to existsSync.
  const imagesDir = path.join(root, "images");
  const snapshot = new Set<string>();
  try {
    for (const rel of readdirSync(imagesDir, { recursive: true })) {
      const name = String(rel);
      snapshot.add(path.join(imagesDir, ...name.split(/[\\/]/)));
    }
  } catch {
    // no images/ tree — every lookup under it reports missing
  }
  const present = (rel: string): boolean => {
    const abs = resolveRepoPath(root, rel);
    if (abs.startsWith(imagesDir + path.sep)) {
      return snapshot.has(abs);
    }
    return existsSync(abs);
  };

  const out: Array<{ file: string; message: string }> = [];
  for (const { file, card } of cards) {
    const image = card.image as
      | {
          local_path?: string | null;
          history?: Array<{ local_path?: string }>;
        }
      | null
      | undefined;
    if (!image || typeof image !== "object") continue;
    const lp = image.local_path;
    if (typeof lp === "string" && lp.trim()) {
      if (!present(lp)) {
        out.push({
          file,
          message: `image.local_path "${lp}" does not exist — commit the art file (or set local_path to null)`,
        });
      }
    }
    if (Array.isArray(image.history)) {
      for (const [i, h] of image.history.entries()) {
        const hp = h?.local_path;
        if (typeof hp !== "string" || !hp.trim()) continue;
        if (!present(hp)) {
          out.push({
            file,
            message: `image.history[${i}].local_path "${hp}" does not exist`,
          });
        }
      }
    }
  }
  return out;
}

export function findSharedImageUrlProblems(
  cards: { id: string; url: string | null }[],
): Array<{ id: string; message: string }> {
  const familyIndex = new Map<string, number>();
  SHARED_ART_FAMILIES.forEach((family, i) => {
    for (const id of family) familyIndex.set(id, i);
  });

  const byUrl = new Map<string, string[]>();
  for (const card of cards) {
    if (!card.url) continue;
    const list = byUrl.get(card.url) ?? [];
    list.push(card.id);
    byUrl.set(card.url, list);
  }

  const out: Array<{ id: string; message: string }> = [];
  for (const ids of byUrl.values()) {
    if (ids.length < 2) continue;
    const fam = ids.map((id) => familyIndex.get(id));
    const first = fam[0];
    const allowed =
      first !== undefined && fam.every((f) => f !== undefined && f === first);
    if (allowed) continue;
    const others = (id: string) => ids.filter((x) => x !== id).join(", ");
    for (const id of ids) {
      out.push({
        id,
        message: `image.url is also used by ${others(id)} — distinct cards must not share art unless they belong to the same SHARED_ART_FAMILIES group in scripts/validate.ts (issuer really uses the same plastic)`,
      });
    }
  }
  return out;
}

