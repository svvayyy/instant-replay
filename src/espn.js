// ESPN's public (undocumented) site API. No key needed. Be gentle with it: every
// call here goes through the cached http client.

const BASE = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';

const ET_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** YYYYMMDD for a moment, in US Eastern time (how ESPN groups NFL dates). */
export function etDate(date = new Date()) {
  return ET_DATE.format(date).replaceAll('-', '');
}

/**
 * Accepts "today", "yesterday", "tomorrow", "2026-12-06", "20261206" or a Date.
 * Returns YYYYMMDD. Throws on anything else so bad input becomes a 400, not a
 * confusing empty result.
 */
export function normalizeDate(input, now = new Date()) {
  if (input == null || input === '' || input === 'today') return etDate(now);
  if (input instanceof Date) return etDate(input);
  const s = String(input).trim().toLowerCase();
  const DAY = 86_400_000;
  if (s === 'yesterday') return etDate(new Date(now.getTime() - DAY));
  if (s === 'tomorrow') return etDate(new Date(now.getTime() + DAY));
  const m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
  if (!m) {
    const err = new Error(`Invalid date "${input}". Use YYYY-MM-DD, YYYYMMDD, today or yesterday.`);
    err.status = 400;
    throw err;
  }
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  const thisYear = now.getUTCFullYear();
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d || y < 2002 || y > thisYear + 1) {
    const err = new Error(`Invalid date "${input}". Use a real date between 2002 and ${thisYear + 1}.`);
    err.status = 400;
    throw err;
  }
  return `${m[1]}${m[2]}${m[3]}`;
}

function side(competitors, homeAway) {
  const c = (competitors || []).find((x) => x.homeAway === homeAway) || {};
  const t = c.team || {};
  return {
    id: t.id ?? null,
    abbr: t.abbreviation ?? null,
    name: t.displayName ?? null,
    nickname: t.name ?? t.shortDisplayName ?? null,
    color: /^[0-9a-f]{6}$/i.test(t.color || '') ? `#${t.color}` : null,
    altColor: /^[0-9a-f]{6}$/i.test(t.alternateColor || '') ? `#${t.alternateColor}` : null,
    score: c.score != null && c.score !== '' ? Number(c.score) : null,
  };
}

function statusOf(status) {
  const type = status?.type || {};
  return {
    state: type.state ?? 'pre', // pre | in | post
    detail: type.shortDetail || type.detail || type.description || null,
    completed: Boolean(type.completed),
  };
}

/** Normalized game from a scoreboard event. */
export function parseEvent(event, weekFallback = null) {
  const comp = event.competitions?.[0] || {};
  return {
    id: String(event.id),
    name: event.name ?? null,
    shortName: event.shortName ?? null,
    start: event.date ?? comp.date ?? null,
    week: event.week?.number ?? weekFallback,
    ...statusOf(event.status || comp.status),
    away: side(comp.competitors, 'away'),
    home: side(comp.competitors, 'home'),
  };
}

/** Normalized game from a game summary's header (used when only a game id is known). */
export function gameFromSummary(summary, gameId) {
  const header = summary?.header || {};
  const comp = header.competitions?.[0] || {};
  const away = side(comp.competitors, 'away');
  const home = side(comp.competitors, 'home');
  return {
    id: String(header.id ?? comp.id ?? gameId),
    name: away.name && home.name ? `${away.name} at ${home.name}` : null,
    shortName: away.abbr && home.abbr ? `${away.abbr} @ ${home.abbr}` : null,
    start: comp.date ?? null,
    week: header.week ?? null,
    ...statusOf(comp.status),
    away,
    home,
  };
}

export async function fetchScoreboard(http, { date, week, season, seasonType = 2 } = {}) {
  let query;
  if (week != null) {
    const yr = season ?? new Date().getFullYear() - (new Date().getMonth() < 6 ? 1 : 0);
    query = `dates=${encodeURIComponent(yr)}&seasontype=${encodeURIComponent(seasonType)}&week=${encodeURIComponent(week)}`;
  } else {
    query = `dates=${normalizeDate(date)}`;
  }
  const data = await http.json(`${BASE}/scoreboard?${query}`, { ttlMs: 20_000 });
  const weekNo = data?.week?.number ?? null;
  return (data?.events || []).map((e) => parseEvent(e, weekNo));
}

/** Raw ESPN game summary. Live games refresh fast, finished games are cached longer. */
export async function fetchSummary(http, gameId, { live = true } = {}) {
  if (!/^\d{6,12}$/.test(String(gameId))) {
    const err = new Error(`Invalid game id "${gameId}"`);
    err.status = 400;
    throw err;
  }
  return http.json(`${BASE}/summary?event=${gameId}`, { ttlMs: live ? 15_000 : 300_000 });
}
