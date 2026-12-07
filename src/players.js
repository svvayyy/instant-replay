// Player filters: "Saquon Barkley", ESPN player ids ("3929630") and team defenses
// ("SEA D/ST"). Names match exactly (ignoring case, accents, punctuation and Jr./III, so
// "A.J. Brown" is "AJ Brown"); "Ken Walker" also matches "Kenneth Walker III".
// "Josh Allen (BUF)" pins a player to a team. A last name alone ("Allen") matches every
// player with that last name, so results say when it was ambiguous.

import { teamOf } from './plays.js';
import { TEAMS, canonicalAbbr } from './teams.js';
import { normalize, normalizeName } from './text.js';
import { badRequest, mapLimit } from './util.js';

const MAX_ENTRIES = 60;
const MAX_LENGTH = 60;
const ROSTER_URL = (abbr) => `https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${abbr.toLowerCase()}/roster`;
const DST = /^(.+?)[\s-]*(?:d\/st|dst|d\/s|defen[cs]e|def)$/i;
const WITH_TEAM = /^(.*?)\s*\(([A-Za-z]{2,3})\)$/;

/** Whole name without spaces: "A.J. Brown", "AJ Brown" and "a j brown" are all "ajbrown". */
const compactName = (s) => normalizeName(s).replace(/ /g, '');

/** "SEA", "Seahawks", "Seattle" or "Seattle Seahawks" -> "SEA". */
export function teamFromWords(words) {
  const abbr = canonicalAbbr(String(words).trim());
  if (abbr) return abbr;
  const n = normalize(words);
  for (const [a, t] of Object.entries(TEAMS)) {
    if (normalize(t.name) === n || normalize(t.nickname) === n || t.aliases.includes(n)) return a;
  }
  return null;
}

/**
 * Parses a list (array or comma-separated string) into match entries:
 *   { raw, kind: 'id', id } | { raw, kind: 'dst', team } | { raw, kind: 'name', full, first, last, single }
 */
export function parsePlayers(input) {
  if (input == null || input === '') return [];
  const list = (Array.isArray(input) ? input : String(input).split(','))
    .map((s) => String(s ?? '').trim())
    .filter(Boolean);
  if (list.length > MAX_ENTRIES) throw badRequest(`Too many players (${MAX_ENTRIES} max)`);
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (raw.length > MAX_LENGTH) throw badRequest(`Player name is too long: "${raw.slice(0, MAX_LENGTH)}..."`);
    let entry;
    if (/^\d{3,10}$/.test(raw)) {
      entry = { raw, kind: 'id', id: raw };
    } else {
      const dst = raw.match(DST);
      if (dst) {
        const team = teamFromWords(dst[1]);
        if (!team) throw badRequest(`Unknown team in "${raw}". Use a team abbreviation, like "SEA D/ST".`);
        entry = { raw, kind: 'dst', team };
      } else {
        let name = raw;
        let team = null;
        const pinned = raw.match(WITH_TEAM);
        if (pinned) {
          team = canonicalAbbr(pinned[2]);
          if (!team) throw badRequest(`Unknown team in "${raw}". Use a team abbreviation, like "Josh Allen (BUF)".`);
          name = pinned[1];
        }
        const full = normalizeName(name);
        if (!full) throw badRequest(`Invalid player "${raw}"`);
        const tokens = full.split(' ');
        const single = tokens.length === 1;
        entry = { raw, kind: 'name', full, compact: full.replace(/ /g, ''), first: single ? null : tokens[0], last: single ? tokens[0] : tokens.slice(1).join(' '), single, team };
      }
    }
    const key = keyOf(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out;
}

function keyOf(e) {
  if (e.kind === 'name') return `name:${e.compact}${e.team ? `@${e.team}` : ''}`;
  return `${e.kind}:${e.id ?? e.team}`;
}

/** Stable text for a parsed list, for comparing filters. */
export function playersKey(entries) {
  return entries.map(keyOf).sort().join(',');
}

/** The team a player in a play was on, if we can tell (needed when ESPN only gave initials). */
function teamFor(pl, play) {
  if (pl.team) return pl.team;
  if (['interceptor', 'sacker', 'forcer', 'blocker'].includes(pl.role)) return play.defense ?? null;
  if (pl.role === 'returner') return (play.kind === 'punt' ? play.defense : play.offense) ?? null;
  if (pl.role === 'recoverer') return null;
  return play.offense ?? null;
}

/** How a name entry matches a play's player (null if it doesn't). */
function nameMatch(entry, pl, play) {
  if (entry.team) {
    const team = teamFor(pl, play);
    if (team && team !== entry.team) return null;
  }
  const last = (pl.lastKey || '').replace(/ /g, '');
  entry = { ...entry, last: entry.last.replace(/ /g, '') };
  if (pl.firstKey) {
    // Resolved from the box score: we know the full name.
    if (compactName(pl.name) === entry.compact) return 'exact';
    if (entry.single) return last === entry.last ? 'last' : null;
    if (last === entry.last && pl.firstKey.replace(/ /g, '').startsWith(entry.first)) return 'prefix';
    return null;
  }
  // Only ESPN's abbreviation is known ("S.Barkley"): first initial plus last name. That
  // can't tell two players apart, so it's only used with a team or when it's the only option.
  if (entry.single) return last === entry.last ? 'last' : null;
  const initial = normalize(pl.short || pl.name).charAt(0);
  if (last === entry.last && initial && initial === entry.first.charAt(0)) return 'initial';
  return null;
}

const DEFENSE_TAGS = ['turnover', 'safety', 'sack', 'blocked', 'return'];

/** A team defense / special teams gets credit for takeaways, safeties, sacks, blocks and returns. */
export function isDefenseOrSpecialTeams(play) {
  const t = new Set(play.tags || []);
  return DEFENSE_TAGS.some((tag) => t.has(tag));
}

/**
 * Which entries match this play, with the player each one matched:
 *   [{ query, name, id, team, role, how }]
 */
export function matchPlayers(play, entries) {
  const hits = [];
  for (const entry of entries) {
    if (entry.kind === 'dst') {
      if (isDefenseOrSpecialTeams(play) && teamOf(play) === entry.team) {
        hits.push({ query: entry.raw, name: `${TEAMS[entry.team].name} D/ST`, id: null, team: entry.team, role: 'defense', how: 'team' });
      }
      continue;
    }
    for (const pl of play.players || []) {
      const how = entry.kind === 'id' ? (pl.id === entry.id ? 'id' : null) : nameMatch(entry, pl, play);
      if (!how) continue;
      if (!hits.some((h) => h.query === entry.raw && h.name === pl.name && h.role === pl.role)) {
        hits.push({ query: entry.raw, name: pl.name, id: pl.id ?? null, team: pl.team ?? null, role: pl.role, how });
      }
    }
  }
  return hits;
}

/** Notes for last-name-only entries that matched more than one player. */
export function ambiguityNotes(entries, hitsPerPlay) {
  const notes = [];
  for (const entry of entries.filter((e) => e.kind === 'name' && e.single)) {
    const names = [...new Set(hitsPerPlay.flat().filter((h) => h.query === entry.raw).map((h) => h.name))];
    if (names.length > 1) notes.push(`"${entry.raw}" matched more than one player (${names.join(', ')}). Use full names to pick one.`);
  }
  return notes;
}

// ---------------------------------------------------------------------------
// ESPN team rosters: turn names into ESPN ids and teams, and catch typos.

/** Every player on the 32 team rosters: [{ id, name, first, last, team, position }]. */
export async function loadRosters(http) {
  const teams = Object.keys(TEAMS);
  const failed = [];
  const lists = await mapLimit(teams, 8, async (abbr) => {
    try {
      const data = await http.json(ROSTER_URL(abbr), { ttlMs: 12 * 3_600_000 });
      return (data?.athletes || [])
        .flatMap((group) => group.items || [])
        .map((a) => ({
          id: String(a.id ?? ''),
          name: a.displayName || a.fullName || '',
          first: a.firstName || '',
          last: a.lastName || '',
          team: abbr,
          position: a.position?.abbreviation ?? null,
        }))
        .filter((a) => /^\d+$/.test(a.id) && a.name);
    } catch {
      failed.push(abbr);
      return [];
    }
  });
  return { players: lists.flat(), failed };
}

/**
 * Looks each entry up on the rosters:
 *   [{ ...entry, matches: [{ id, name, team, position }] }]
 * Dst entries always resolve. An empty `matches` means the name wasn't found.
 */
export async function resolvePlayers(http, entries) {
  const needsRoster = entries.some((e) => e.kind !== 'dst');
  const { players, failed } = needsRoster ? await loadRosters(http) : { players: [], failed: [] };
  const resolved = entries.map((e) => {
    if (e.kind === 'dst') return { ...e, matches: [{ id: null, name: `${TEAMS[e.team].name} D/ST`, team: e.team, position: 'D/ST' }] };
    let found;
    if (e.kind === 'id') found = players.filter((p) => p.id === e.id);
    else {
      const pool = e.team ? players.filter((p) => p.team === e.team) : players;
      found = pool.filter((p) => compactName(p.name) === e.compact);
      if (!found.length && !e.single) {
        found = pool.filter((p) => compactName(p.last) === e.last.replace(/ /g, '') && normalize(p.first).replace(/ /g, '').startsWith(e.first));
      }
      if (!found.length && e.single) found = pool.filter((p) => compactName(p.last) === e.last.replace(/ /g, ''));
    }
    return { ...e, matches: found.map(({ id, name, team, position }) => ({ id, name, team, position })) };
  });
  return { resolved, failedTeams: failed };
}
