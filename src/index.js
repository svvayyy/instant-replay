// instant-replay: big NFL plays + official video clips of those exact plays.
// This file wires ESPN play-by-play, the YouTube sources, the clip store and the
// matcher into one service used by the HTTP API, the MCP server and the CLI.

import { correctionAlert, playAlert, playLabel } from './alerts.js';
import { commit, decodeCursor, emptyState, fitCursor, planChanges, rulingOf } from './cursor.js';
import { etDate, fetchScoreboard, fetchSummary, gameFromSummary, normalizeDate } from './espn.js';
import { createHttp, VERSION } from './http.js';
import { matchClips, searchPlays } from './match.js';
import { ambiguityNotes, matchPlayers, parsePlayers, playersKey, resolvePlayers } from './players.js';
import { CATEGORIES, DEFAULT_TYPES, categoriesFor, isNotable, parseSummary, parseTypes, starOf } from './plays.js';
import { fetchEspnClips } from './sources/espn-clips.js';
import { checkEmbeddable, fetchChannelRss, fetchChannelUploadsApi } from './sources/youtube.js';
import { createClipStore } from './store.js';
import { NFL_CHANNEL, TEAMS, canonicalAbbr } from './teams.js';
import { normalize } from './text.js';
import { badRequest, mapLimit, notFound, shortHash } from './util.js';

export { VERSION, CATEGORIES, DEFAULT_TYPES, checkEmbeddable, createHttp, createClipStore, parsePlayers, resolvePlayers };

const HOUR = 3_600_000;
// What a team defense / special teams gets credit for, whatever `types` says.
const DST_TYPES = ['td', 'turnover', 'safety', 'blocked', 'return'];

const truthy = (v) => v === true || v === 'true' || v === '1';
const playTime = (p) => Date.parse(p.wallclock) || 0;

/** "CLE,SF" or ["CLE", "SF"] -> ["CLE", "SF"]. */
function parseTeams(input) {
  if (input == null || input === '') return [];
  const list = (Array.isArray(input) ? input : String(input).split(',')).map((s) => String(s).trim()).filter(Boolean);
  if (list.length > 32) throw badRequest('Too many teams');
  return [...new Set(list.map((t) => {
    const abbr = canonicalAbbr(t);
    if (!abbr) throw badRequest(`Unknown team "${t}". Use an abbreviation like CLE, KC, SF.`);
    return abbr;
  }))];
}

function num(value, fallback, { min = -Infinity, max = Infinity, name = 'value' } = {}) {
  if (value == null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw badRequest(`Invalid ${name} "${value}"`);
  return n;
}

export function publicClip(clip) {
  return {
    id: clip.id,
    source: clip.source,
    channel: clip.channel,
    title: clip.title,
    url: clip.url,
    embedUrl: clip.embedUrl ?? null,
    thumbnail: clip.thumbnail,
    publishedAt: clip.publishedAt,
    ...(clip.expiresAt ? { expiresAt: clip.expiresAt } : {}),
    // Whether embedUrl can play on other websites, when it has been checked (see checkEmbeddable).
    ...(typeof clip.embeddable === 'boolean' ? { embeddable: clip.embeddable } : {}),
  };
}

function publicPlayer({ lastKey, firstKey, primary, ...rest }) {
  return rest;
}

function publicStar(play) {
  const star = starOf(play);
  return star ? { id: star.id ?? null, name: star.name, team: star.team ?? null, role: star.role } : null;
}

/**
 * @param {object} [opts]
 * @param {object} [opts.http]           from createHttp(); inject a fake one in tests
 * @param {object} [opts.store]          from createClipStore()
 * @param {string} [opts.youtubeApiKey]  optional, unlocks older games
 * @param {Function} [opts.log]
 * @param {Function} [opts.now]          () => Date, for tests
 * @param {object} [opts.slateTtlMs]     how long built results are reused: { live, idle }
 */
export function createReplay({
  http = createHttp(),
  store = createClipStore(),
  youtubeApiKey = process.env.YOUTUBE_API_KEY || null,
  log = (msg) => process.stderr.write(`[instant-replay] ${msg}\n`),
  now = () => new Date(),
  slateTtlMs = { live: 20_000, idle: 120_000 },
} = {}) {
  const slates = new Map();

  function weekQuery(week, season) {
    const w = Number(week);
    if (!Number.isInteger(w) || w < 1 || w > 18) throw badRequest(`Invalid week "${week}" (regular season weeks 1-18)`);
    let s = null;
    if (season != null && season !== '') {
      s = Number(season);
      if (!Number.isInteger(s) || s < 2002 || s > now().getFullYear() + 1) throw badRequest(`Invalid season "${season}"`);
    }
    return { week: w, season: s };
  }

  async function listGames({ date, week, season } = {}) {
    if (week != null && week !== '') return fetchScoreboard(http, weekQuery(week, season));
    return fetchScoreboard(http, { date: normalizeDate(date, now()) });
  }

  async function refreshClips(games) {
    const teams = new Set(games.flatMap((g) => [canonicalAbbr(g.home.abbr), canonicalAbbr(g.away.abbr)]).filter(Boolean));
    const channels = [
      { id: NFL_CHANNEL.id, name: NFL_CHANNEL.name, maxPages: 10 },
      ...[...teams].map((t) => ({ id: TEAMS[t].youtube, name: TEAMS[t].name, maxPages: 3 })),
    ];
    const starts = games.map((g) => Date.parse(g.start)).filter(Number.isFinite);
    const since = starts.length ? Math.min(...starts) - HOUR : Date.now() - 6 * HOUR;
    const sources = [];
    try {
      const clips = await fetchEspnClips(http);
      sources.push({ source: 'espn-clips', channel: 'ESPN', ok: true, clips: clips.length, new: store.upsert(clips) });
    } catch (err) {
      sources.push({ source: 'espn-clips', channel: 'ESPN', ok: false, error: err.message });
    }
    await mapLimit(channels, 6, async (ch) => {
      let oldest = Infinity;
      try {
        const clips = await fetchChannelRss(http, ch.id);
        for (const c of clips) oldest = Math.min(oldest, Date.parse(c.publishedAt) || Infinity);
        sources.push({ source: 'youtube-rss', channel: ch.name, ok: true, clips: clips.length, new: store.upsert(clips) });
      } catch (err) {
        sources.push({ source: 'youtube-rss', channel: ch.name, ok: false, error: err.message });
      }
      // The RSS feed only has the newest 15 uploads. If that doesn't reach back to
      // the first kickoff, page through the uploads playlist (needs a free API key).
      // Only for recent games: older uploads are past what 10 pages reach anyway, and
      // this keeps arbitrary historical requests from burning the key's daily quota.
      const recent = now().getTime() - since < 10 * 24 * HOUR;
      if (youtubeApiKey && recent && !(oldest <= since)) {
        try {
          const clips = await fetchChannelUploadsApi(http, ch.id, youtubeApiKey, { since: new Date(since), maxPages: ch.maxPages });
          sources.push({ source: 'youtube-api', channel: ch.name, ok: true, clips: clips.length, new: store.upsert(clips) });
        } catch (err) {
          sources.push({ source: 'youtube-api', channel: ch.name, ok: false, error: err.message });
        }
      }
    });
    return sources;
  }

  async function resolveGames({ date, week, season, gameId, recent } = {}) {
    if (recent) {
      // Live games plus anything from the last 30 hours: survives midnight in the middle
      // of a night game, and keeps finished games around for clips that arrive late.
      const t = now();
      const today = etDate(t);
      const cutoff = t.getTime() - 30 * HOUR;
      // Every US Eastern date the window touches (two, or three just after midnight).
      const dates = [];
      for (let ms = cutoff; ms < t.getTime() + 6 * HOUR; ms += 6 * HOUR) dates.push(etDate(new Date(Math.min(ms, t.getTime()))));
      dates.splice(0, dates.length, ...new Set(dates));
      const boards = await Promise.all(dates.map((date) => fetchScoreboard(http, { date })));
      const byId = new Map();
      for (const g of boards.flat()) byId.set(g.id, g); // the latest date wins
      const games = [...byId.values()].filter((g) => g.state !== 'post' || Date.parse(g.start) >= cutoff);
      return { key: `recent:${today}`, label: { scope: 'recent' }, games };
    }
    if (gameId != null && gameId !== '') {
      const id = String(gameId);
      const summary = await fetchSummary(http, id, { live: true });
      const game = gameFromSummary(summary, id);
      if (!game.start) throw notFound(`Game ${id} not found`);
      const day = etDate(new Date(game.start));
      const games = await fetchScoreboard(http, { date: day });
      if (!games.some((g) => g.id === game.id)) games.push(game);
      return { key: `date:${day}`, label: { date: day }, games };
    }
    if (week != null && week !== '') {
      const q = weekQuery(week, season);
      const games = await fetchScoreboard(http, q);
      return { key: `week:${q.season ?? ''}:${q.week}`, label: { week: q.week, season: q.season }, games };
    }
    const day = normalizeDate(date, now());
    return { key: `date:${day}`, label: { date: day }, games: await listGames({ date: day }) };
  }

  /** Everything for a set of games: plays, clips and the clip-to-play matches. Cached briefly. */
  async function getSlate(query = {}) {
    const resolved = await resolveGames(query);
    const { label } = resolved;
    // Only load the games these teams play in (e.g. the teams of the players being watched).
    const teamSet = query.teams?.length ? new Set(query.teams) : null;
    const games = teamSet ? resolved.games.filter((g) => teamSet.has(g.home.abbr) || teamSet.has(g.away.abbr)) : resolved.games;
    const key = teamSet ? `${resolved.key}|${[...teamSet].sort().join(',')}` : resolved.key;
    const cached = slates.get(key);
    if (cached && cached.expires > Date.now()) return cached.promise;

    const promise = (async () => {
      const errors = [];
      const failedGames = new Set();
      const playLists = await mapLimit(games, 4, async (g) => {
        if (g.state === 'pre') return [];
        try {
          const summary = await fetchSummary(http, g.id, { live: g.state !== 'post' });
          return parseSummary(summary, g);
        } catch (err) {
          failedGames.add(g.id);
          errors.push({ source: 'espn', game: g.shortName, ok: false, error: err.message });
          return [];
        }
      });
      const plays = playLists.flat();
      const started = games.filter((g) => g.state !== 'pre');
      const sources = started.length ? await refreshClips(started) : [];
      const starts = started.map((g) => Date.parse(g.start)).filter(Number.isFinite);
      const live = (c) => !c.expiresAt || Date.parse(c.expiresAt) > now().getTime();
      const clips = starts.length ? store.query({ from: new Date(Math.min(...starts) - HOUR), to: new Date(Math.max(...starts) + 72 * HOUR) }).filter(live) : [];
      const matched = matchClips({ games, plays: plays.filter(isNotable), allPlays: plays, clips });
      return { key, label, games, plays, matched, clipsConsidered: clips, failedGames, sources: [...errors, ...sources], builtAt: new Date().toISOString() };
    })();

    const live = games.some((g) => g.state === 'in');
    const t = Date.now();
    for (const [k, v] of slates) if (v.expires <= t) slates.delete(k); // evict expired
    while (slates.size >= 50) slates.delete(slates.keys().next().value); // and cap
    slates.set(key, { promise, expires: t + (live ? slateTtlMs.live : slateTtlMs.idle) });
    promise.catch(() => slates.delete(key));
    return promise;
  }

  function playOut(play, slate, { categories, minConfidence }) {
    const game = slate.games.find((g) => g.id === play.gameId);
    const matches = slate.matched.byPlay.get(play.id) || [];
    return {
      id: play.id,
      gameId: play.gameId,
      game: game?.shortName ?? null,
      period: play.period,
      clock: play.clock,
      wallclock: play.wallclock,
      offense: play.offense,
      defense: play.defense,
      description: play.description,
      categories,
      type: play.type,
      kind: play.kind,
      yards: play.yards,
      kickDistance: play.kickDistance,
      down: play.down,
      distance: play.distance,
      fieldPosition: play.fieldPosition,
      tags: play.tags,
      impact: play.impact,
      homeWinProbability: play.homeWinProbability,
      score: play.score,
      star: publicStar(play),
      players: play.players.map(publicPlayer),
      text: play.text,
      clips: matches
        .filter((m) => m.confidence >= minConfidence)
        .map((m) => ({ ...publicClip(m.clip), confidence: m.confidence, label: m.label, exact: Boolean(m.exact), reasons: m.reasons })),
    };
  }

  function notesFor(slate) {
    const notes = [];
    const oldest = Math.min(...slate.games.filter((g) => g.state !== 'pre').map((g) => Date.parse(g.start)).filter(Number.isFinite));
    if (!youtubeApiKey && Number.isFinite(oldest) && now().getTime() - oldest > 3 * HOUR) {
      notes.push('Without YOUTUBE_API_KEY only the 15 newest uploads per channel are visible (plus anything this server already saved), so older plays may be missing clips. A free YouTube Data API key fixes that.');
    }
    if (slate.sources.some((s) => !s.ok)) notes.push('Some sources failed; see `sources`.');
    return notes;
  }

  function gameOut(g, slate) {
    return { ...g, highlightVideos: (slate.matched.gameVideos.get(g.id) || []).map(publicClip) };
  }

  /**
   * Big plays with clips. With `cursor`, only what's new since that cursor: new plays,
   * plays whose clip just arrived, and corrections. See README "Alerts and agents".
   */
  async function highlights(opts = {}) {
    const types = parseTypes(opts.types);
    const minYards = num(opts.minYards, 20, { min: 0, max: 109, name: 'minYards' });
    const minConfidence = num(opts.minConfidence, 0.5, { min: 0, max: 1, name: 'minConfidence' });
    const minImpact = num(opts.minImpact, 0, { min: 0, max: 1, name: 'minImpact' });
    const limit = num(opts.limit, 200, { min: 1, max: 1000, name: 'limit' });
    const team = opts.team ? canonicalAbbr(opts.team) : null;
    if (opts.team && !team) throw badRequest(`Unknown team "${opts.team}". Use an abbreviation like CLE, KC, SF.`);
    const entries = parsePlayers(opts.players);
    // The original single `player` filter keeps its loose meaning (any part of the name).
    const legacyPlayer = opts.player ? normalize(opts.player) : null;
    const teams = parseTeams(opts.teams);
    const onlyWithClips = truthy(opts.onlyWithClips);
    const sort = opts.sort || 'time';
    if (!['time', 'impact', 'yards'].includes(sort)) throw badRequest('sort must be time, impact or yards');
    if (opts.scope != null && opts.scope !== '' && opts.scope !== 'recent') throw badRequest('scope must be "recent" (or leave it out)');

    const cursorIn = opts.cursor == null || opts.cursor === '' ? null : String(opts.cursor).trim();
    const cursorMode = cursorIn !== null;
    const prev = cursorMode && cursorIn !== 'now' && cursorIn !== 'start' ? decodeCursor(cursorIn) : null;
    // A cursor follows live games by default, not a calendar day.
    const explicitScope = [opts.date, opts.week, opts.gameId].some((v) => v != null && v !== '');
    const recent = opts.scope === 'recent' || (cursorMode && !explicitScope);

    const slate = await getSlate({ ...opts, recent, teams });
    let games = slate.games;
    if (opts.gameId) games = games.filter((g) => g.id === String(opts.gameId));
    if (team) games = games.filter((g) => g.home.abbr === team || g.away.abbr === team);
    const gameIds = new Set(games.map((g) => g.id));
    const gameById = new Map(games.map((g) => [g.id, g]));
    const order = new Map(games.map((g, i) => [g.id, i]));

    const items = [];
    const hitsPerPlay = [];
    const coreIds = new Set(); // right kind of play for the right players, before impact/clip filters
    for (const p of slate.plays) {
      if (!gameIds.has(p.gameId)) continue;
      let categories = categoriesFor(p, types, { minYards });
      let matched = null;
      if (entries.length) {
        const hits = matchPlayers(p, entries);
        const personal = categories.length ? hits.filter((h) => h.role !== 'defense') : [];
        const dstHits = hits.filter((h) => h.role === 'defense');
        const dstCategories = dstHits.length ? categoriesFor(p, DST_TYPES, { minYards }) : [];
        if (!personal.length && !dstCategories.length) continue;
        categories = [...new Set([...(personal.length ? categories : []), ...dstCategories])];
        matched = [...personal, ...(dstCategories.length ? dstHits : [])];
        hitsPerPlay.push(matched);
      } else if (!categories.length) continue;
      if (legacyPlayer && !p.players.some((pl) => normalize(pl.name).includes(legacyPlayer) || pl.lastKey === legacyPlayer)) continue;
      coreIds.add(p.id);
      if (minImpact && (p.impact ?? 0) < minImpact) continue;
      items.push({ p, categories, matched });
    }

    const eligible = items.map((x) => {
      const out = playOut(x.p, slate, { categories: x.categories, minConfidence });
      return x.matched ? { ...out, matched: x.matched } : out;
    });
    let plays = onlyWithClips ? eligible.filter((p) => p.clips.length) : eligible;
    const notes = [...notesFor(slate), ...ambiguityNotes(entries, hitsPerPlay)];
    const filters = { types, minYards, minConfidence, minImpact, team, players: entries.map((e) => e.raw), player: opts.player ?? null, gameId: opts.gameId ?? null, sort, limit };

    if (!cursorMode) {
      if (sort === 'impact') plays.sort((a, b) => (b.impact ?? 0) - (a.impact ?? 0));
      else if (sort === 'yards') plays.sort((a, b) => (b.yards ?? 0) - (a.yards ?? 0));
      else plays.sort((a, b) => order.get(a.gameId) - order.get(b.gameId) || a.id.localeCompare(b.id, 'en', { numeric: true }));
      const total = plays.length;
      plays = plays.slice(0, limit);
      return {
        ...slate.label,
        generatedAt: new Date().toISOString(),
        filters,
        total,
        withClips: plays.filter((p) => p.clips.length).length,
        games: games.map((g) => gameOut(g, slate)),
        plays,
        sources: slate.sources,
        notes,
      };
    }

    // ---- What's new since the cursor
    const nowSec = Math.floor(now().getTime() / 1000);
    const filterKey = shortHash(JSON.stringify([playersKey(entries), legacyPlayer, [...types].sort(), minYards, minConfidence, minImpact, onlyWithClips]));
    // All plays that pass the filters (with or without a clip); "new" waits for a clip with onlyWithClips.
    const byId = new Map(eligible.map((p) => [p.id, p]));
    const allById = new Map(slate.plays.map((p) => [p.id, p]));
    const current = new Map(eligible.map((p) => [p.id, {
      gameId: p.gameId,
      time: playTime(p),
      flags: rulingOf(p.tags, starOf(allById.get(p.id) ?? p)?.lastKey ?? p.star?.name ?? null),
      clip: p.clips[0] ? shortHash(p.clips[0].id) : '',
      clips: new Set(p.clips.map((c) => shortHash(c.id))),
      label: playLabel(p),
    }]));
    // Games whose plays loaded this time. Corrections are only judged for these, so a
    // failed fetch never looks like every play being taken back.
    const loaded = new Set(slate.plays.map((p) => p.gameId));
    const scopeGames = new Set([...gameIds].filter((id) => loaded.has(id) && !slate.failedGames.has(id)));
    const owners = new Map([...slate.matched.assignments].map(([clipId, a]) => [shortHash(clipId), a.playId]));
    const base = prev ?? emptyState(nowSec);
    const sameFilters = !prev || prev.q === filterKey;
    const { next, events, silent } = planChanges(base, current, {
      scopeGames,
      sameFilters,
      lookup: (id) => allById.get(id) ?? null,
      clipOwner: (h) => owners.get(h) ?? null,
      stillCounts: (id) => coreIds.has(id),
      requireClip: onlyWithClips,
    });
    next.q = filterKey;
    next.s = recent ? 'recent' : slate.key;
    if (prev && !sameFilters) notes.push('Your filters changed since this cursor, so plays that no longer match were dropped without corrections.');

    if (cursorIn === 'now') {
      // Everything that exists right now is the starting point, with or without a clip, and
      // anything ESPN logs later with an earlier time (a game that didn't load, a slow feed) too.
      next.w = nowSec;
      commit(next, [], current, { nowSec, scopeGames, silent: [...current].map(([playId, cur]) => ({ type: 'new', playId, gameId: cur.gameId })) });
      notes.push('Watching from now on. Pass this cursor next time to get only what happens after this.');
      return cursorResult({ slate, games, filters, notes, next, scopeGames, prev, plays: [], corrections: [], more: false });
    }

    const corrections = events.filter((e) => e.type === 'correction');
    const changes = events
      .filter((e) => e.type !== 'correction')
      .sort((a, b) => playTime(byId.get(a.playId)) - playTime(byId.get(b.playId)) || a.playId.localeCompare(b.playId, 'en', { numeric: true }));
    const delivered = changes.slice(0, limit);
    commit(next, [...corrections, ...delivered], current, { nowSec, silent, scopeGames });

    const outPlays = delivered.map((ev) => {
      const p = byId.get(ev.playId);
      return { ...p, change: ev.type, alert: playAlert(p, gameById.get(p.gameId), ev.type) };
    });
    const outCorrections = corrections.map((ev) => {
      const game = gameById.get(ev.gameId) ?? slate.games.find((g) => g.id === ev.gameId) ?? null;
      const raw = allById.get(ev.playId);
      const nowPlay = byId.get(ev.playId) ?? (raw ? playOut(raw, slate, { categories: categoriesFor(raw, ['all'], { minYards }), minConfidence }) : null);
      return {
        playId: ev.playId,
        gameId: ev.gameId,
        game: game?.shortName ?? null,
        reason: ev.reason,
        label: ev.label,
        play: nowPlay,
        alert: correctionAlert(ev.reason, ev.label, nowPlay, game),
      };
    });
    return cursorResult({ slate, games, filters, notes, next, scopeGames, prev, plays: outPlays, corrections: outCorrections, more: changes.length > delivered.length });
  }

  function cursorResult({ slate, games, filters, notes, next, scopeGames, prev, plays, corrections, more }) {
    return {
      ...slate.label,
      generatedAt: new Date().toISOString(),
      filters,
      since: prev ? new Date(prev.t * 1000).toISOString() : null,
      cursor: fitCursor(next, scopeGames),
      more,
      total: plays.length,
      withClips: plays.filter((p) => p.clips.length).length,
      games: games.map((g) => gameOut(g, slate)),
      plays,
      corrections,
      sources: slate.sources,
      notes,
    };
  }

  async function getPlay(playId, { gameId } = {}) {
    const id = String(playId || '');
    if (!/^\d{10,}$/.test(id)) throw badRequest(`Invalid play id "${playId}"`);
    // ESPN NFL play ids start with the 9-digit game id.
    const slate = await getSlate({ gameId: gameId ?? id.slice(0, 9) });
    const play = slate.plays.find((p) => p.id === id);
    if (!play) throw notFound(`Play ${id} not found`);
    const categories = categoriesFor(play, ['all'], { minYards: 20 });
    return { play: playOut(play, slate, { categories, minConfidence: 0.35 }), game: gameOut(slate.games.find((g) => g.id === play.gameId), slate) };
  }

  async function findPlays({ query, limit, minConfidence, ...rest } = {}) {
    if (!query || !String(query).trim()) throw badRequest('query is required, e.g. "Concepcion 66 yard touchdown"');
    const max = num(limit, 5, { min: 1, max: 50, name: 'limit' });
    const minConf = num(minConfidence, 0.5, { min: 0, max: 1, name: 'minConfidence' });
    const slate = await getSlate(rest);
    const team = rest.team ? canonicalAbbr(rest.team) : null;
    if (rest.team && !team) throw badRequest(`Unknown team "${rest.team}". Use an abbreviation like CLE, KC, SF.`);
    if (String(query).length > 200) throw badRequest('query is too long (200 characters max)');
    const games = team ? slate.games.filter((g) => g.home.abbr === team || g.away.abbr === team) : slate.games;
    const ids = new Set(games.map((g) => g.id));
    const ranked = searchPlays(String(query), slate.plays.filter((p) => ids.has(p.gameId) && isNotable(p)), games).slice(0, max);
    return {
      ...slate.label,
      query: String(query),
      results: ranked.map((r) => ({
        matchScore: r.score,
        ...playOut(r.play, slate, { categories: categoriesFor(r.play, ['all'], { minYards: 20 }), minConfidence: minConf }),
      })),
      notes: notesFor(slate),
    };
  }

  async function listClips(opts = {}) {
    const slate = await getSlate(opts);
    const playById = new Map(slate.plays.map((p) => [p.id, p]));
    return {
      ...slate.label,
      total: slate.clipsConsidered.length,
      clips: slate.clipsConsidered
        .slice()
        .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
        .map((c) => {
          const a = slate.matched.assignments.get(c.id);
          const play = a ? playById.get(a.playId) : null;
          return { ...publicClip(c), matchedPlay: play ? { id: play.id, gameId: play.gameId, description: play.description, confidence: a.confidence } : null };
        }),
      sources: slate.sources,
    };
  }

  async function games(opts = {}) {
    const list = await listGames(opts);
    return { ...(opts.week != null && opts.week !== '' ? weekQuery(opts.week, opts.season) : { date: normalizeDate(opts.date, now()) }), games: list };
  }

  /**
   * Keep collecting clips in the background while games are on. RSS only shows the
   * newest 15 uploads per channel, so polling is what builds up history.
   */
  function startPolling({ liveMs = 120_000, idleMs = 15 * 60_000 } = {}) {
    let timer = null;
    let stopped = false;
    const tick = async () => {
      let delay = idleMs;
      try {
        const today = await listGames({});
        const yesterday = await listGames({ date: 'yesterday' });
        const recent = [...today, ...yesterday].filter((g) => g.state === 'in' || (g.state === 'post' && Date.now() - Date.parse(g.start) < 8 * HOUR));
        if (recent.length) {
          await refreshClips(recent);
          if (recent.some((g) => g.state === 'in')) delay = liveMs;
        }
      } catch (err) {
        log(`poll failed: ${err.message}`);
      }
      if (!stopped) {
        timer = setTimeout(tick, delay);
        timer.unref?.();
      }
    };
    tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      store.flush?.();
    };
  }

  return { games, highlights, getPlay, findPlays, listClips, startPolling, store, version: VERSION };
}
