// instant-replay: big NFL plays + official video clips of those exact plays.
// This file wires ESPN play-by-play, the YouTube sources, the clip store and the
// matcher into one service used by the HTTP API, the MCP server and the CLI.

import { etDate, fetchScoreboard, fetchSummary, gameFromSummary, normalizeDate } from './espn.js';
import { createHttp, VERSION } from './http.js';
import { matchClips, searchPlays } from './match.js';
import { CATEGORIES, DEFAULT_TYPES, categoriesFor, isNotable, parseSummary, parseTypes } from './plays.js';
import { fetchEspnClips } from './sources/espn-clips.js';
import { checkEmbeddable, fetchChannelRss, fetchChannelUploadsApi } from './sources/youtube.js';
import { createClipStore } from './store.js';
import { NFL_CHANNEL, TEAMS, canonicalAbbr } from './teams.js';
import { normalize } from './text.js';

export { VERSION, CATEGORIES, DEFAULT_TYPES, checkEmbeddable, createHttp, createClipStore };

const HOUR = 3_600_000;

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function notFound(message) {
  const err = new Error(message);
  err.status = 404;
  return err;
}

function num(value, fallback, { min = -Infinity, max = Infinity, name = 'value' } = {}) {
  if (value == null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw badRequest(`Invalid ${name} "${value}"`);
  return n;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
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

/**
 * @param {object} [opts]
 * @param {object} [opts.http]           from createHttp(); inject a fake one in tests
 * @param {object} [opts.store]          from createClipStore()
 * @param {string} [opts.youtubeApiKey]  optional, unlocks older games
 * @param {Function} [opts.log]
 * @param {Function} [opts.now]          () => Date, for tests
 */
export function createReplay({
  http = createHttp(),
  store = createClipStore(),
  youtubeApiKey = process.env.YOUTUBE_API_KEY || null,
  log = (msg) => process.stderr.write(`[instant-replay] ${msg}\n`),
  now = () => new Date(),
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

  async function resolveGames({ date, week, season, gameId } = {}) {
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
    const { key, label, games } = await resolveGames(query);
    const cached = slates.get(key);
    if (cached && cached.expires > Date.now()) return cached.promise;

    const promise = (async () => {
      const errors = [];
      const playLists = await mapLimit(games, 4, async (g) => {
        if (g.state === 'pre') return [];
        try {
          const summary = await fetchSummary(http, g.id, { live: g.state !== 'post' });
          return parseSummary(summary, g);
        } catch (err) {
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
      return { key, label, games, plays, matched, clipsConsidered: clips, sources: [...errors, ...sources], builtAt: new Date().toISOString() };
    })();

    const live = games.some((g) => g.state === 'in');
    const t = Date.now();
    for (const [k, v] of slates) if (v.expires <= t) slates.delete(k); // evict expired
    while (slates.size >= 50) slates.delete(slates.keys().next().value); // and cap
    slates.set(key, { promise, expires: t + (live ? 20_000 : 120_000) });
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

  async function highlights(opts = {}) {
    const types = parseTypes(opts.types);
    const minYards = num(opts.minYards, 20, { min: 0, max: 109, name: 'minYards' });
    const minConfidence = num(opts.minConfidence, 0.5, { min: 0, max: 1, name: 'minConfidence' });
    const minImpact = num(opts.minImpact, 0, { min: 0, max: 1, name: 'minImpact' });
    const limit = num(opts.limit, 200, { min: 1, max: 1000, name: 'limit' });
    const team = opts.team ? canonicalAbbr(opts.team) : null;
    if (opts.team && !team) throw badRequest(`Unknown team "${opts.team}". Use an abbreviation like CLE, KC, SF.`);
    const player = opts.player ? normalize(opts.player) : null;
    const sort = opts.sort || 'time';
    if (!['time', 'impact', 'yards'].includes(sort)) throw badRequest('sort must be time, impact or yards');

    const slate = await getSlate(opts);
    let games = slate.games;
    if (opts.gameId) games = games.filter((g) => g.id === String(opts.gameId));
    if (team) games = games.filter((g) => g.home.abbr === team || g.away.abbr === team);
    const gameIds = new Set(games.map((g) => g.id));
    const order = new Map(games.map((g, i) => [g.id, i]));

    let items = slate.plays
      .filter((p) => gameIds.has(p.gameId))
      .map((p) => ({ p, categories: categoriesFor(p, types, { minYards }) }))
      .filter((x) => x.categories.length);
    if (minImpact) items = items.filter((x) => (x.p.impact ?? 0) >= minImpact);
    if (player) items = items.filter((x) => x.p.players.some((pl) => normalize(pl.name).includes(player) || pl.lastKey === player));

    let plays = items.map((x) => playOut(x.p, slate, { categories: x.categories, minConfidence }));
    if (opts.onlyWithClips === true || opts.onlyWithClips === 'true' || opts.onlyWithClips === '1') plays = plays.filter((p) => p.clips.length);
    if (sort === 'impact') plays.sort((a, b) => (b.impact ?? 0) - (a.impact ?? 0));
    else if (sort === 'yards') plays.sort((a, b) => (b.yards ?? 0) - (a.yards ?? 0));
    else plays.sort((a, b) => order.get(a.gameId) - order.get(b.gameId) || a.id.localeCompare(b.id, 'en', { numeric: true }));
    const total = plays.length;
    plays = plays.slice(0, limit);

    return {
      ...slate.label,
      generatedAt: new Date().toISOString(),
      filters: { types, minYards, minConfidence, minImpact, team, player: opts.player ?? null, gameId: opts.gameId ?? null, sort, limit },
      total,
      withClips: plays.filter((p) => p.clips.length).length,
      games: games.map((g) => gameOut(g, slate)),
      plays,
      sources: slate.sources,
      notes: notesFor(slate),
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
