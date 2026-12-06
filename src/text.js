// Small text helpers shared by the play parser and the clip matcher.

const SUFFIX_RE = /\s+(?:jr|sr|ii|iii|iv|v)$/;

/** Lowercase ASCII words separated by single spaces. "Ja'Marr Chase's 66-YARD TD!" -> "jamarr chase 66 yard td" */
export function normalize(input) {
  return String(input ?? '')
    .replace(/(\w)['’]s\b/gi, '$1') // possessives: Chase's -> Chase
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents
    .toLowerCase()
    .replace(/['’`]/g, '') // Ja'Marr -> jamarr, D'Andre -> dandre
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** normalize() without a trailing Jr./Sr./II/III/IV/V. */
export function normalizeName(input) {
  return normalize(input).replace(SUFFIX_RE, '').trim();
}

/** normalize() with no spaces at all, for hashtags like #lukefarrell. */
export function compact(input) {
  return normalize(input).replace(/ /g, '');
}

/** True when `phrase` appears as whole words inside a padded (" x y z ") string. */
export function hasPhrase(padded, phrase) {
  return Boolean(phrase) && padded.includes(` ${phrase} `);
}

export function hasAny(padded, phrases) {
  return phrases.some((p) => hasPhrase(padded, p));
}

export function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

export function round(n, digits = 2) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** Decode the handful of XML/HTML entities YouTube feeds use. */
export function decodeEntities(s) {
  return String(s ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
