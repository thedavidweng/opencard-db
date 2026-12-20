#!/usr/bin/env node
/**
 * Reference-only upstream coverage discovery; never copy upstream data into the repo.
 * Verify gaps against official issuer/network pages (issue #26). --strict exits 1 on gaps.
 */
import { loadAllCards } from "./lib.ts";
import { coverageIndexFor, matchCoverage, normIssuer, normName } from "./coverage-match.ts";
import type { LocalCard } from "./coverage-match.ts";

export { isCovered, normIssuer, normName } from "./coverage-match.ts";
export type { LocalCard } from "./coverage-match.ts";

type UpstreamRow = { name: string; issuer: string; business: boolean };
type Upstream = {
  key: string;
  url: string;
  extract: (raw: unknown) => UpstreamRow[];
};
type FetchedUpstream = { upstream: Upstream; raw?: unknown; error?: unknown };

const UPSTREAMS: Upstream[] = [
  {
    key: "bonuses",
    url: "https://raw.githubusercontent.com/andenacitelli/credit-card-bonuses-api/main/exports/data.json",
    extract: (raw: unknown) =>
      (raw as { name?: string; issuer?: string; discontinued?: boolean; isBusiness?: boolean }[])
        .filter((c) => !c.discontinued)
        .map((c) => ({
          name: c.name ?? "",
          issuer: (c.issuer ?? "").replace(/_/g, " "),
          business: Boolean(c.isBusiness),
        })),
  },
  {
    key: "ccdb",
    url: "https://cdn.jsdelivr.net/npm/credit-card-db-api@1.0.0/credit_cards_data.json",
    extract: (raw: unknown) =>
      (raw as { card_name?: string; name?: string; issuer?: string; bank?: string }[]).map(
        (c) => ({
          name: c.card_name ?? c.name ?? "",
          issuer: c.issuer ?? c.bank ?? "",
          business: false,
        }),
      ),
  },
];

async function fetchUpstream(upstream: Upstream): Promise<FetchedUpstream> {
  try {
    const res = await fetch(upstream.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { upstream, raw: await res.json() };
  } catch (error) {
    return { upstream, error };
  }
}

function localCards(loaded: Awaited<ReturnType<typeof loadAllCards>>): LocalCard[] {
  return loaded.map(({ card }) => ({
    id: card.id,
    nameTokens: new Set(normName(card.name).split(" ").filter(Boolean)),
    issuerId: card.issuer_id,
  }));
}

async function main(): Promise<void> {
  const strict = process.argv.includes("--strict");
  const loaded = await loadAllCards();
  const index = coverageIndexFor(localCards(loaded));
  const fetched = await Promise.all(UPSTREAMS.map(fetchUpstream));

  let total = 0;
  const gaps: { source: string; name: string; issuer: string; nearest: string | null; score: number }[] = [];
  const seen = new Set<string>();

  for (const result of fetched) {
    if (result.error !== undefined) {
      console.warn(`warning: could not fetch ${result.upstream.key} (${String(result.error)}); skipping`);
      continue;
    }
    for (const card of result.upstream.extract(result.raw)) {
      const key = `${normIssuer(card.issuer)}|${normName(card.name)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      total += 1;
      const match = matchCoverage(card.name, card.issuer, index);
      if (!match.covered) gaps.push({ source: result.upstream.key, ...card, nearest: match.nearest, score: match.score });
    }
  }

  console.log(`coverage: ${total - gaps.length}/${total} upstream-known active cards covered (${loaded.length} cards in DB)`);
  if (gaps.length) {
    console.log("\nnot covered (verify against OFFICIAL pages before adding — never copy upstream data):");
    for (const gap of gaps) {
      console.log(`  - [${gap.source}] ${gap.name} (${gap.issuer})  nearest=${gap.nearest ?? "-"} score=${gap.score}`);
    }
  }
  if (strict && gaps.length) process.exit(1);
}

const isDirectRun =
  process.argv[1] != null && import.meta.url.endsWith(process.argv[1].split("/").pop() ?? "");
if (isDirectRun) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
