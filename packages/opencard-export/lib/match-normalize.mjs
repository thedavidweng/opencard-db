// Normalization primitives for wallet/DB card matching: text normalization,
// issuer aliases, stopword filtering and DB name-variant extraction.

const ISSUER_ALIASES = new Map([
  ['american express', 'amex'],
  ['amex', 'amex'],
  ['bank of america', 'boa'],
  ['boa', 'boa'],
  ['bofa', 'boa'],
  ['jpmorgan chase', 'chase'],
  ['jp morgan chase', 'chase'],
  ['jpmorgan', 'chase'],
  ['chase', 'chase'],
  ['capital one', 'capitalone'],
  ['capitalone', 'capitalone'],
  ['wells fargo', 'wellsfargo'],
  ['citibank', 'citi'],
  ['citi', 'citi'],
  ['us bank', 'usbank'],
  ['u s bank', 'usbank'],
  ['td bank', 'td'],
  ['toronto dominion', 'td'],
  ['royal bank of canada', 'rbc'],
  ['rbc', 'rbc'],
  ['scotiabank', 'scotiabank'],
  ['bank of montreal', 'bmo'],
  ['bmo', 'bmo'],
  ['china merchants bank', 'cmb'],
  ['cmb', 'cmb'],
  ['industrial and commercial bank of china', 'icbc'],
  ['icbc', 'icbc'],
]);

const NAME_STOPWORDS = new Set([
  'card', 'cards', 'credit', 'debit', 'charge', 'the', 'a', 'an',
  'visa', 'mastercard', 'amex', 'discover', 'unionpay', 'jcb',
  'rewards', 'reward',
]);

export function normalizeText(s) {
  if (!s) return '';
  return String(s)
    .replace(/[™®©]/g, ' ')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9一-鿿]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeIssuer(issuer) {
  const norm = normalizeText(issuer);
  if (!norm) return [];
  if (ISSUER_ALIASES.has(norm)) return [ISSUER_ALIASES.get(norm)];
  for (const [phrase, canon] of ISSUER_ALIASES) {
    if (norm === phrase || norm.startsWith(phrase + ' ') || norm.includes(' ' + phrase)) {
      return [canon];
    }
  }
  return norm.split(' ').filter(Boolean);
}

export function nameTokens(name) {
  return normalizeText(name)
    .split(' ')
    .filter((t) => t && !NAME_STOPWORDS.has(t));
}

export function dbNameVariants(db) {
  const out = [];
  if (db && db.name) out.push(db.name);
  if (db && db.localized_names && typeof db.localized_names === 'object') {
    for (const v of Object.values(db.localized_names)) {
      if (v) out.push(String(v));
    }
  }
  if (db && db.id) {
    out.push(String(db.id).replace(/^[a-z]{2}-/, '').replace(/-/g, ' '));
  }
  return out;
}
