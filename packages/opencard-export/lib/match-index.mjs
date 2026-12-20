// Indexed matcher: inverted postings (exact name, name tokens, issuer tokens)
// select candidates; any score > 0 requires one of those hits. Candidates are
// scanned in original DB order (first-strictly-better ties); threshold <= 0
// falls back to a full scan since zero-score cards can then win.

import { normalizeText, normalizeIssuer, nameTokens, dbNameVariants } from './match-normalize.mjs';
import { prepWallet, scoreMatch, DISCRIMINATOR_TOKENS } from './match-score.mjs';

function jaccardSets(aSet, bSet) {
  if (aSet.size === 0 && bSet.size === 0) return 0;
  let inter = 0;
  const [small, big] = aSet.size <= bSet.size ? [aSet, bSet] : [bSet, aSet];
  for (const t of small) if (big.has(t)) inter++;
  const union = aSet.size + bSet.size - inter;
  return union === 0 ? 0 : inter / union;
}

function buildEntries(dbCards) {
  return (dbCards || []).map((card) => ({
    card,
    variants: dbNameVariants(card).map((name) => {
      const tokens = nameTokens(name);
      return {
        normalized: normalizeText(name),
        tokens,
        tokenSet: new Set(tokens),
      };
    }),
    issuerSet: new Set(normalizeIssuer(card && card.issuer)),
  }));
}

function pushPosting(map, key, idx) {
  let arr = map.get(key);
  if (!arr) {
    arr = [];
    map.set(key, arr);
  }
  arr.push(idx);
}

function buildPostings(entries) {
  const exactMap = new Map();
  const tokenPostings = new Map();
  const issuerPostings = new Map();
  entries.forEach((entry, idx) => {
    const seenNorm = new Set();
    const seenTok = new Set();
    for (const v of entry.variants) {
      if (v.normalized && !seenNorm.has(v.normalized)) {
        seenNorm.add(v.normalized);
        pushPosting(exactMap, v.normalized, idx);
      }
      for (const t of v.tokens) {
        if (!seenTok.has(t)) {
          seenTok.add(t);
          pushPosting(tokenPostings, t, idx);
        }
      }
    }
    for (const t of entry.issuerSet) {
      pushPosting(issuerPostings, t, idx);
    }
  });
  return { exactMap, tokenPostings, issuerPostings };
}

// Set-based equivalent of scorePreppedAgainstName: identical math, but the
// token Sets and the issuer flags are computed once per card/wallet instead
// of once per (variant x wallet) pair.
function scoreVariantFast(w, v, issuerShared, issuerPenalty) {
  if (w.nameNorm && w.nameNorm === v.normalized) return 1;
  let score = jaccardSets(w.nameTokenSet, v.tokenSet);
  if (issuerShared) score = Math.min(1, score + 0.15);
  else if (issuerPenalty) score = Math.max(0, score - 0.1);
  let penalty = 0;
  for (const t of v.tokens) {
    if (DISCRIMINATOR_TOKENS.has(t) && !w.nameTokenSet.has(t)) penalty += 0.2;
  }
  return Math.max(0, score - penalty);
}

export function scoreEntry(w, entry) {
  let issuerShared = false;
  for (const t of w.issuerSet) if (entry.issuerSet.has(t)) { issuerShared = true; break; }
  const issuerPenalty = !issuerShared && w.issuerSet.size > 0 && entry.issuerSet.size > 0;
  let best = 0;
  for (const v of entry.variants) {
    const s = scoreVariantFast(w, v, issuerShared, issuerPenalty);
    if (s > best) best = s;
    if (best === 1) break;
  }
  return best;
}

export function createCardMatcher(dbCards) {
  const entries = buildEntries(dbCards);
  const byCard = new Map(entries.map((e) => [e.card, e]));
  const { exactMap, tokenPostings, issuerPostings } = buildPostings(entries);
  const scratch = new Uint8Array(entries.length);

  function candidateIndexes(w) {
    const list = [];
    const add = (arr) => {
      if (!arr) return;
      for (const i of arr) {
        if (!scratch[i]) {
          scratch[i] = 1;
          list.push(i);
        }
      }
    };
    if (w.nameNorm) add(exactMap.get(w.nameNorm));
    for (const t of w.nameTokenSet) add(tokenPostings.get(t));
    for (const t of w.issuerSet) add(issuerPostings.get(t));
    list.sort((a, b) => a - b);
    for (const i of list) scratch[i] = 0;
    return list;
  }

  function scanIndexes(w, indexes) {
    let best = null;
    for (const i of indexes) {
      const entry = entries[i];
      const score = scoreEntry(w, entry);
      if (!best || score > best.score) best = { card: entry.card, score };
      if (best && best.score === 1) break;
    }
    return best;
  }

  const matcher = {
    // Test/debug introspection only; not part of the public API.
    _internals: { entries, exactMap, tokenPostings, issuerPostings },
    match(wallet, opts = {}) {
      const threshold = opts.threshold ?? 0.34;
      const w = prepWallet(wallet);
      let best;
      if (threshold <= 0) {
        best = scanIndexes(w, entries.map((_, i) => i));
      } else {
        best = scanIndexes(w, candidateIndexes(w));
      }
      if (best && best.score >= threshold) return best;
      return null;
    },
    score(wallet, card) {
      const entry = byCard.get(card);
      if (!entry) return scoreMatch(wallet, card);
      return scoreEntry(prepWallet(wallet), entry);
    },
  };
  return matcher;
}

export function matchCard(wallet, dbCards, opts = {}) {
  const threshold = opts.threshold ?? 0.34;
  let best = null;
  for (const card of dbCards || []) {
    const score = scoreMatch(wallet, card);
    if (!best || score > best.score) best = { card, score };
  }
  if (best && best.score >= threshold) return best;
  return null;
}
