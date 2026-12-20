// Source-compatible facade over the matcher modules: normalization lives in
// match-normalize.mjs, scoring in match-score.mjs, indexing in match-index.mjs.

export { normalizeText, normalizeIssuer, nameTokens } from './match-normalize.mjs';
export { DISCRIMINATOR_TOKENS, scoreMatch } from './match-score.mjs';
export { createCardMatcher, matchCard } from './match-index.mjs';
