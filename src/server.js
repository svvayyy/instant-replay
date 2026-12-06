// Plain node:http JSON API (no framework) plus a small demo page at /.

import { createServer as createHttpServer } from 'node:http';
import { CATEGORIES, DEFAULT_TYPES } from './plays.js';
import { VERSION } from './http.js';
import { demoPage } from './demo.js';

const ROUTES = {
  'GET /v1/games': 'Games for a date (?date=YYYY-MM-DD, default today US/Eastern) or ?week=N',
  'GET /v1/highlights': 'Big plays with matched clips. ?date | ?week | ?game, &types=td,long,turnover,..., &minYards=20, &team=CLE, &player=Chase, &minConfidence=0.5, &minImpact=0.1, &onlyWithClips=true, &sort=time|impact|yards, &limit=',
  'GET /v1/plays/:playId': 'One play (any ESPN play id) with every candidate clip',
  'GET /v1/search': 'Find a play from a description: ?q=Concepcion 66 yard touchdown&date=...',
  'GET /v1/clips': 'Every clip considered for a date and which play it was matched to (debugging/transparency)',
};

/** Simple fixed-window limiter per IP, so a public instance can't be hammered. */
function rateLimiter(perMinute) {
  const hits = new Map();
  setInterval(() => hits.clear(), 60_000).unref();
  return (ip) => {
    if (!perMinute) return true;
    const n = (hits.get(ip) || 0) + 1;
    hits.set(ip, n);
    return n <= perMinute;
  };
}

function send(res, status, body, headers = {}) {
  const isString = typeof body === 'string';
  res.writeHead(status, {
    'content-type': isString ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, OPTIONS',
    'cache-control': status === 200 && !isString ? 'public, max-age=15' : 'no-store',
    ...headers,
  });
  res.end(isString ? body : JSON.stringify(body, null, 2));
}

function queryOpts(url) {
  const q = Object.fromEntries(url.searchParams.entries());
  return {
    date: q.date,
    week: q.week,
    season: q.season,
    gameId: q.game ?? q.gameId,
    team: q.team,
    player: q.player,
    types: q.types ?? q.type,
    minYards: q.minYards ?? q.min_yards,
    minConfidence: q.minConfidence ?? q.min_confidence,
    minImpact: q.minImpact ?? q.min_impact,
    onlyWithClips: q.onlyWithClips ?? q.only_with_clips,
    sort: q.sort,
    limit: q.limit,
  };
}

export function createServer(replay, { rateLimitPerMinute = Number(process.env.RATE_LIMIT_PER_MINUTE ?? 120), log = () => {} } = {}) {
  const allow = rateLimiter(rateLimitPerMinute);

  return createHttpServer(async (req, res) => {
    const started = Date.now();
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (req.method === 'OPTIONS') return send(res, 204, '');
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Only GET is supported' });
      const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress || '?';
      if (!allow(ip)) return send(res, 429, { error: 'Too many requests, slow down (limit per minute per IP).' }, { 'retry-after': '60' });

      if (path === '/') return send(res, 200, demoPage());
      if (path === '/health') return send(res, 200, { ok: true, version: VERSION });
      if (path === '/v1') {
        return send(res, 200, {
          name: 'instant-replay',
          version: VERSION,
          description: 'Big NFL plays matched to official video clips of that exact play.',
          routes: ROUTES,
          types: Object.fromEntries(Object.entries(CATEGORIES).map(([k, c]) => [k, c.label])),
          defaultTypes: DEFAULT_TYPES,
          source: 'https://github.com/svvayyy/instant-replay',
        });
      }
      if (path === '/v1/games') return send(res, 200, await replay.games(queryOpts(url)));
      if (path === '/v1/highlights') return send(res, 200, await replay.highlights(queryOpts(url)));
      if (path === '/v1/clips') return send(res, 200, await replay.listClips(queryOpts(url)));
      if (path === '/v1/search') {
        const q = url.searchParams.get('q') ?? url.searchParams.get('query');
        return send(res, 200, await replay.findPlays({ ...queryOpts(url), query: q }));
      }
      const play = path.match(/^\/v1\/plays\/(\d+)$/);
      if (play) return send(res, 200, await replay.getPlay(play[1], { gameId: url.searchParams.get('game') ?? undefined }));
      return send(res, 404, { error: `No route ${path}. See /v1 for the list.` });
    } catch (err) {
      const status = err.status && err.status < 500 ? err.status : 502;
      if (status >= 500) log(`${req.method} ${req.url} failed: ${err.stack || err.message}`);
      return send(res, status, { error: err.message });
    } finally {
      log(`${req.method} ${url.pathname}${url.search} ${res.statusCode} ${Date.now() - started}ms`);
    }
  });
}
