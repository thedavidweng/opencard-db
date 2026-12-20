export type SearchableCard = {
  id: string;
  name: string;
  issuer: string;
  issuer_id: string;
  network: string;
  network_tier: string;
  localized_names?: Record<string, string>;
};

export const NETWORK_LABELS: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  discover: "Discover",
  unionpay: "UnionPay",
  jcb: "JCB",
};

export const SEARCH_ALIASES: Record<string, Record<string, string[]>> = {
  mastercard: {
    world_elite: ["wemc", "wem"],
    world: ["wmc"],
    world_legend: ["wlmc"],
  },
  visa: {
    infinite: ["vi"],
    infinite_privilege: ["vip"],
    signature: ["vs"],
  },
  amex: { "*": ["amex"] },
};

export const TIER_ALIASES: Record<string, string[]> = {
  platinum: ["plat"],
};

export function normalizeSearchText(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[®™©]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function cardAliases(card: SearchableCard): string[] {
  const byNetwork = SEARCH_ALIASES[card.network] ?? {};
  return [
    ...(byNetwork["*"] ?? []),
    ...(byNetwork[card.network_tier] ?? []),
    ...(TIER_ALIASES[card.network_tier] ?? []),
  ];
}

export function searchText(card: SearchableCard): string {
  const tier =
    card.network_tier && card.network_tier !== "none" ? card.network_tier : "";
  return normalizeSearchText(
    [
      card.name,
      card.issuer,
      card.issuer_id,
      card.id,
      ...Object.values(card.localized_names ?? {}),
      card.network,
      NETWORK_LABELS[card.network] ?? "",
      tier,
      ...cardAliases(card),
    ].join(" "),
  );
}

const NON_ASCII = /[^\x00-\x7f]/;

export type CompiledSearchQuery = { tokens: string[] };

export function compileSearchQuery(q: string): CompiledSearchQuery | null {
  const tokens = normalizeSearchText(q).split(" ").filter(Boolean);
  if (tokens.length === 0) return null;
  return { tokens };
}

export function matchCompiledSearch(
  precomputedText: string,
  compiled: CompiledSearchQuery,
): boolean {
  const text = ` ${precomputedText}`;
  return compiled.tokens.every((t) =>
    NON_ASCII.test(t) ? text.includes(t) : text.includes(` ${t}`),
  );
}

export function searchMatch(card: SearchableCard, q: string): boolean {
  const compiled = compileSearchQuery(q);
  if (!compiled) return false;
  return matchCompiledSearch(searchText(card), compiled);
}
