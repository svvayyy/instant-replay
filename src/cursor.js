// Cursors for "what's new since last time". A cursor is an opaque string that carries
// what the caller has already been told, so the server stays stateless:
//   - each reported play, by game
//   - whether a clip was sent with it (and which one)
//   - the ruling that was sent (TD, interception, ...), to catch reversals
//   - a short label, so a later correction can say what it's correcting
//   - when watching started ("now"), so plays from before then never count as new
//
// Encoding: "ir1." + base64url(deflateRaw(JSON)). Cursors come back from untrusted
// callers, so decoding is size-capped and every field is validated.

import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { badRequest, shortHash } from './util.js';

const PREFIX = 'ir1.';
export const MAX_CURSOR_CHARS = 24_000;
// What we hand out: fits in a GET query under Node's default 16 KB header limit, with room to spare.
const BUDGET_CHARS = 12_000;
const MAX_INFLATED = 256 * 1024;
const MAX_PLAYS = 2000;
const KEEP_SECONDS = 5 * 86_400; // finished games are forgotten 5 days after their first report
const MAX_TIME = 4_102_444_800; // 2100-01-01, in seconds
const okTime = (t) => Number.isFinite(t) && t >= 0 && t <= MAX_TIME;

/** Marker for plays that existed when watching started ("now"): never followed up. */
export const BASELINE = '-';

export function emptyState(nowSec) {
  return { t: nowSec, w: 0, q: '', s: '', games: new Map() };
}

function cleanLabel(label) {
  return String(label ?? '').replace(/[|\n\r]/g, ' ').slice(0, 40);
}

/** The ruling that matters for alerts: TD, interception, lost fumble, safety, made FG, block. */
export function rulingOf(tags, star = null) {
  const t = new Set(tags || []);
  const letters = [['td', 'T'], ['int', 'I'], ['fumble_lost', 'F'], ['safety', 'S'], ['fg_good', 'G'], ['blocked', 'B']]
    .filter(([tag]) => t.has(tag))
    .map(([, letter]) => letter)
    .join('');
  // Who gets the credit, by last name (stable whether ESPN gives "J.Smith-Njigba" or the full name).
  return letters && star ? `${letters}${shortHash(star).slice(0, 5)}` : letters;
}

export function encodeCursor(state) {
  const g = {};
  for (const [gameId, game] of state.games) {
    const p = {};
    for (const [playId, e] of game.plays) {
      const key = playId.startsWith(gameId) && playId.length > gameId.length ? playId.slice(gameId.length) : `=${playId}`;
      p[key] = `${e.miss ? '?' : ''}${e.clip}|${e.flags ?? ''}|${cleanLabel(e.label)}`;
    }
    if (Object.keys(p).length) g[gameId] = { a: game.at, p };
  }
  const json = JSON.stringify({ v: 1, t: state.t, w: state.w ?? 0, q: state.q, s: state.s, g });
  return PREFIX + deflateRawSync(Buffer.from(json, 'utf8'), { level: 9 }).toString('base64url');
}

export function decodeCursor(cursor) {
  const invalid = () => Object.assign(badRequest('Invalid cursor. Pass "now" to start fresh, or the cursor from the previous result.'), { code: 'CURSOR_INVALID' });
  if (typeof cursor !== 'string' || !cursor.startsWith(PREFIX)) throw invalid();
  if (cursor.length > MAX_CURSOR_CHARS) throw Object.assign(badRequest('Cursor is too long. Start again with "now".'), { code: 'CURSOR_INVALID' });
  const body = cursor.slice(PREFIX.length);
  if (!/^[A-Za-z0-9_-]+$/.test(body)) throw invalid();
  let data;
  try {
    const json = inflateRawSync(Buffer.from(body, 'base64url'), { maxOutputLength: MAX_INFLATED }).toString('utf8');
    data = JSON.parse(json);
  } catch {
    throw invalid();
  }
  if (!data || typeof data !== 'object' || data.v !== 1 || !okTime(data.t) || !okTime(data.w ?? 0)) throw invalid();
  if (typeof data.q !== 'string' || data.q.length > 32 || typeof data.s !== 'string' || data.s.length > 160) throw invalid();
  if (!data.g || typeof data.g !== 'object' || Array.isArray(data.g)) throw invalid();
  const games = new Map();
  let count = 0;
  for (const [gameId, game] of Object.entries(data.g)) {
    if (!/^\d{6,12}$/.test(gameId) || !game || typeof game !== 'object' || !okTime(game.a)) throw invalid();
    if (!game.p || typeof game.p !== 'object' || Array.isArray(game.p)) throw invalid();
    const plays = new Map();
    for (const [key, value] of Object.entries(game.p)) {
      if (++count > MAX_PLAYS) throw invalid();
      const m = typeof value === 'string' && value.length <= 80 ? value.match(/^(\??)([0-9a-z]{0,8}|-)\|([A-Z]{0,8}[0-9a-z]{0,6})\|([^|\n\r]{0,40})$/) : null;
      if (!m) throw invalid();
      let playId;
      if (/^=\d{6,24}$/.test(key)) playId = key.slice(1);
      else if (/^\d{1,12}$/.test(key)) playId = gameId + key;
      else throw invalid();
      plays.set(playId, { miss: m[1] === '?' ? 1 : 0, clip: m[2], flags: m[3], label: m[4] });
    }
    games.set(gameId, { at: game.a, plays });
  }
  return { t: data.t, w: data.w ?? 0, q: data.q, s: data.s, games };
}

function cloneState(state) {
  const games = new Map();
  for (const [gameId, game] of state.games) {
    games.set(gameId, { at: game.at, plays: new Map([...game.plays].map(([id, e]) => [id, { ...e }])) });
  }
  return { t: state.t, w: state.w ?? 0, q: state.q, s: state.s, games };
}

function findEntry(state, playId) {
  for (const [gameId, game] of state.games) {
    const e = game.plays.get(playId);
    if (e) return { gameId, game, e };
  }
  return null;
}

/**
 * Compares what the caller was told (prev) with the plays matching their filters now.
 *
 * current: Map(playId -> { gameId, time (ms), flags, clip: hash of the best clip or '', clips: Set of hashes, label })
 * ctx:
 *   scopeGames    games whose plays were loaded this time (others are left alone)
 *   sameFilters   false when the caller changed filters: no corrections for plays that
 *                 dropped out, since that's the filter change, not the game
 *   lookup(id)    the play as it is now, matching or not (null if ESPN dropped it)
 *   clipOwner(h)  the play a clip (by hash) is attached to now, if any
 *   stillCounts(id) true when the play is still the same kind of play for the same
 *                 players and only dropped out on a moving number (clips, impact):
 *                 that's not a correction, so it's kept quietly
 *   requireClip   only report new plays once they have a clip (onlyWithClips)
 *
 * Returns { next, events, silent }. Events: { type: 'new' | 'clip' | 'correction', playId, gameId, reason?, label? }.
 * `silent` lists plays to record without reporting (they happened before watching started).
 * `next` already reflects pending checks; commit() records what you deliver.
 */
export function planChanges(prev, current, { scopeGames, sameFilters, lookup, clipOwner = () => null, stillCounts = () => false, requireClip = false }) {
  const next = cloneState(prev);
  const events = [];
  const silent = [];
  for (const [gameId, game] of prev.games) {
    for (const [playId, e] of game.plays) {
      const cur = current.get(playId);
      const entry = next.games.get(gameId).plays.get(playId);
      if (cur) {
        entry.miss = 0;
        if (e.clip === BASELINE) continue; // existed before watching started
        // The ruling changed on review (a TD that's now a catch at the 1, or the other way round).
        if (e.flags !== cur.flags) events.push({ type: 'correction', reason: 'changed', playId, gameId, label: e.label });
        if (e.clip === '' && cur.clip !== '') events.push({ type: 'clip', playId, gameId });
        else if (e.clip !== '' && !cur.clips.has(e.clip)) {
          // The clip we sent is gone from this play. Only a clip that now belongs to a
          // different play was wrong; one that expired (ESPN, after 48 hours) wasn't.
          const owner = clipOwner(e.clip);
          if (owner && owner !== playId) events.push({ type: 'correction', reason: 'clip_changed', playId, gameId, label: e.label });
        }
        continue;
      }
      if (!scopeGames.has(gameId)) continue; // that game wasn't checked this time
      if (sameFilters && stillCounts(playId)) {
        entry.miss = 0;
        continue;
      }
      if (!sameFilters || e.clip === BASELINE) {
        next.games.get(gameId).plays.delete(playId);
        continue;
      }
      // Gone or changed. Wait one more check before saying so: feeds glitch.
      if (!e.miss) {
        entry.miss = 1;
        continue;
      }
      const now = lookup(playId);
      const reason = !now ? 'removed' : (now.tags || []).includes('nullified') ? 'nullified' : 'changed';
      events.push({ type: 'correction', reason, playId, gameId, label: e.label });
    }
  }
  const startMs = (prev.w || 0) * 1000;
  for (const [playId, cur] of current) {
    if (findEntry(prev, playId)) continue;
    // Plays from before watching started never count as new, even if a feed hiccup hid
    // them at the start or they were logged a little late.
    if (startMs && cur.time && cur.time < startMs) silent.push({ type: 'new', playId, gameId: cur.gameId });
    else if (!(requireClip && cur.clip === '')) events.push({ type: 'new', playId, gameId: cur.gameId });
  }
  return { next, events, silent };
}

/**
 * Records delivered events (and silent baseline plays) in `next`. Old finished games
 * are forgotten unless they're still in scope.
 */
export function commit(next, delivered, current, { nowSec, silent = [], scopeGames = new Set() } = {}) {
  const gameFor = (gameId) => {
    let game = next.games.get(gameId);
    if (!game) {
      game = { at: nowSec, plays: new Map() };
      next.games.set(gameId, game);
    }
    return game;
  };
  for (const ev of delivered) {
    const cur = current.get(ev.playId);
    const entry = next.games.get(ev.gameId)?.plays.get(ev.playId);
    if (ev.type === 'correction') {
      if (ev.reason === 'clip_changed') {
        if (entry) Object.assign(entry, { miss: 0, clip: cur?.clip ?? '' });
      } else if (cur && entry) {
        Object.assign(entry, { miss: 0, flags: cur.flags, label: cur.label }); // still listed, now with the new ruling
      } else next.games.get(ev.gameId)?.plays.delete(ev.playId);
      continue;
    }
    if (!cur) continue;
    if (ev.type === 'clip' && entry) {
      entry.clip = cur.clip;
      continue;
    }
    gameFor(cur.gameId).plays.set(ev.playId, { miss: 0, clip: cur.clip, flags: cur.flags, label: cur.label });
  }
  for (const ev of silent) {
    const cur = current.get(ev.playId);
    if (cur) gameFor(cur.gameId).plays.set(ev.playId, { miss: 0, clip: BASELINE, flags: cur.flags, label: cur.label });
  }
  for (const [gameId, game] of next.games) {
    if (!game.plays.size || (!scopeGames.has(gameId) && nowSec - game.at > KEEP_SECONDS)) next.games.delete(gameId);
  }
  next.t = nowSec;
  return next;
}

/**
 * Encodes `next`, dropping the oldest games that aren't being watched right now if it
 * gets too big. If the games in scope alone don't fit, the query is too broad to track.
 */
export function fitCursor(next, scopeGames) {
  const count = () => [...next.games.values()].reduce((n, g) => n + g.plays.size, 0);
  let encoded = encodeCursor(next);
  if (encoded.length > BUDGET_CHARS || count() > MAX_PLAYS) {
    // Too big: forget every game that isn't being watched right now, in one go.
    for (const id of [...next.games.keys()]) if (!scopeGames.has(id)) next.games.delete(id);
    encoded = encodeCursor(next);
  }
  if (encoded.length > BUDGET_CHARS || count() > MAX_PLAYS) {
    throw Object.assign(badRequest('Too many plays to track with one cursor. Narrow it down with players, team or types.'), { code: 'CURSOR_TOO_BIG' });
  }
  return encoded;
}
