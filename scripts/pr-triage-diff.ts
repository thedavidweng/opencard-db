import type { FormIssue } from "./pr-triage-form.ts";

export type CardKeyFields = {
  name: string | null;
  issuer_id: string | null;
  network: string | null;
  network_tier: string | null;
  annual_fee_amount: number | null;
  fx_fee_percent: number | null;
  base_rate_points_per_dollar: number | null;
  official_url: string | null;
  status: string | null;
  segment: string | null;
};

export type BaseCardSnapshot = {
  path: string;
  exists: boolean;
  last_verified: string | null;
  base?: CardKeyFields | null;
  head?: CardKeyFields | null;
};

export type DiffRow = { field: string; old: string; new: string };

export function compareIsoDates(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function urlHostname(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

const DIFF_FIELDS: {
  field: string;
  get: (f: CardKeyFields) => unknown;
}[] = [
  { field: "name", get: (f) => f.name },
  { field: "issuer_id", get: (f) => f.issuer_id },
  { field: "network", get: (f) => f.network },
  { field: "network_tier", get: (f) => f.network_tier },
  { field: "annual_fee.amount", get: (f) => f.annual_fee_amount },
  { field: "fx_fee.percent", get: (f) => f.fx_fee_percent },
  {
    field: "rewards.base_rate.points_per_dollar",
    get: (f) => f.base_rate_points_per_dollar,
  },
  { field: "official_url (host)", get: (f) => urlHostname(f.official_url) },
  { field: "status", get: (f) => f.status },
  { field: "segment", get: (f) => f.segment },
];

function displayValue(v: unknown): string {
  if (v === null || v === undefined) return "∅ (null)";
  return `\`${String(v)}\``;
}

export function diffCardFields(
  base: CardKeyFields,
  head: CardKeyFields,
): DiffRow[] {
  const rows: DiffRow[] = [];
  for (const { field, get } of DIFF_FIELDS) {
    const oldV = get(base);
    const newV = get(head);
    if (oldV !== newV) {
      rows.push({ field, old: displayValue(oldV), new: displayValue(newV) });
    }
  }
  return rows;
}

export function renderDiffTable(rows: DiffRow[]): string | null {
  if (rows.length === 0) return null;
  const lines = [
    "| Field | Old → | New |",
    "| --- | --- | --- |",
  ];
  for (const r of rows) lines.push(`| \`${r.field}\` | ${r.old} | ${r.new} |`);
  return lines.join("\n");
}

/**
 * High-impact change detection for a card(update). Pure: base + head key
 * fields in, warn/error issues out. issuer_id changes are ERROR (identity must
 * never silently change); everything else is WARN — a reviewer signal, not a
 * gate, because banks block bots and false positives must not brick real PRs.
 */
export function highImpactChanges(
  cardId: string,
  base: CardKeyFields,
  head: CardKeyFields,
): FormIssue[] {
  const out: FormIssue[] = [];

  if (base.issuer_id !== head.issuer_id) {
    out.push({
      code: "high-impact-issuer-id",
      severity: "error",
      message: `**issuer_id** for \`${cardId}\` changed \`${base.issuer_id}\` → \`${head.issuer_id}\`. Issuer identity must never silently change on an update — a different issuer is a different card. If this is a genuine re-issuance, open it as a new card and mark the old one \`discontinued\` with \`replaced_by\`.`,
    });
  }

  const bf = base.annual_fee_amount;
  const hf = head.annual_fee_amount;
  const feeNullFlip = (bf === null) !== (hf === null);
  const feeBigJump =
    bf !== null && hf !== null && Math.abs(hf - bf) > 100;
  if (feeNullFlip || feeBigJump) {
    out.push({
      code: "high-impact-annual-fee",
      severity: "warn",
      message: `**annual_fee.amount** for \`${cardId}\` changed ${displayValue(bf)} → ${displayValue(hf)} (${feeNullFlip ? "to/from null" : "by more than $100"}). Verify against the official pricing page before merging.`,
    });
  }

  if (base.network !== head.network) {
    out.push({
      code: "high-impact-network",
      severity: "warn",
      message: `**network** for \`${cardId}\` changed ${displayValue(base.network)} → ${displayValue(head.network)}. A network flip is rare on an existing product — verify against the official source.`,
    });
  }

  if (base.network_tier !== head.network_tier) {
    out.push({
      code: "high-impact-network-tier",
      severity: "warn",
      message: `**network_tier** for \`${cardId}\` changed ${displayValue(base.network_tier)} → ${displayValue(head.network_tier)}. Verify the tier against the official source / Guide to Benefits.`,
    });
  }

  const oldHost = urlHostname(base.official_url);
  const newHost = urlHostname(head.official_url);
  if (oldHost !== newHost) {
    out.push({
      code: "high-impact-official-url",
      severity: "warn",
      message: `**official_url** host for \`${cardId}\` changed ${displayValue(oldHost)} → ${displayValue(newHost)}. Confirm the new host is the issuer's own domain (it must also be in the issuer's \`domains\` allowlist in data/issuers.json).`,
    });
  }

  if (head.status === "discontinued" && base.status !== "discontinued") {
    out.push({
      code: "high-impact-status-discontinued",
      severity: "warn",
      message: `**status** for \`${cardId}\` changed ${displayValue(base.status)} → \`discontinued\`. Confirm the product was actually withdrawn (set \`discontinued_date\`, and \`replaced_by\` if a successor exists).`,
    });
  }

  return out;
}
