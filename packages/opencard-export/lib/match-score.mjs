// Pure scoring logic for wallet<->DB card matching: Jaccard token overlap,
// issuer bonus/penalty and discriminator-token penalties.

import { normalizeText, normalizeIssuer, nameTokens, dbNameVariants } from './match-normalize.mjs';

export const DISCRIMINATOR_TOKENS = new Set([
  'business', 'corp', 'corporate', 'commercial',
  'reserve', 'preferred', 'premier', 'plus', 'infinite',
  'select', 'secured', 'student', 'rise', 'flex',
  'signature', 'platinum', 'gold', 'green', 'blue',
  'explorer', 'explore', 'quest', 'gateway', 'club',
  'aspire', 'surpass', 'brilliant', 'bevy',
  'bold', 'boundless', 'bountiful',
]);

function jaccard(aArr, bArr) {
  const a = new Set(aArr);
  const b = new Set(bArr);
  if (a.size === 0 && b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function prepWallet(wallet) {
  const tokens = nameTokens(wallet.name);
  return {
    nameNorm: normalizeText(wallet.name),
    nameTokens: tokens,
    nameTokenSet: new Set(tokens),
    issuerSet: new Set(normalizeIssuer(wallet.issuer)),
  };
}

export function scorePreppedAgainstName(w, dbNameNorm, dName, dIss) {
  if (w.nameNorm && w.nameNorm === dbNameNorm) {
    return 1;
  }
  const nameScore = jaccard(w.nameTokens, dName);

  let issuerShared = false;
  for (const t of w.issuerSet) if (dIss.has(t)) { issuerShared = true; break; }

  let score = nameScore;
  if (issuerShared) score = Math.min(1, score + 0.15);
  else if (w.issuerSet.size && dIss.size) score = Math.max(0, score - 0.1);

  let penalty = 0;
  for (const t of dName) {
    if (DISCRIMINATOR_TOKENS.has(t) && !w.nameTokenSet.has(t)) penalty += 0.2;
  }
  return Math.max(0, score - penalty);
}

export function scoreMatch(wallet, db) {
  const w = prepWallet(wallet);
  const dIss = new Set(normalizeIssuer(db && db.issuer));
  let best = 0;
  for (const name of dbNameVariants(db)) {
    const s = scorePreppedAgainstName(w, normalizeText(name), nameTokens(name), dIss);
    if (s > best) best = s;
  }
  return best;
}
