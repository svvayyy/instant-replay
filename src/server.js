// Plain node:http JSON API (no framework) plus a small demo page at /.

import { createServer as createHttpServer } from 'node:http';
import { CATEGORIES, DEFAULT_TYPES } from './plays.js';
import { VERSION } from './http.js';
import { demoPage } from './demo.js';

const ROUTES = {
  'GET /v1/games': 'Games for a date (?date=YYYY-MM-DD, default today US/Eastern) or ?week=N',
  'GET /v1/highlights': 'Big plays with matched clips. ?date | ?week | ?game, &types=td,long,turnover,..., &minYards=20, &team=CLE, &players=Saquon Barkley,MIN D/ST, &minConfidence=0.5, &minImpact=0.1, &onlyWithClips=true, &sort=time|impact|yards, &limit=. Add &cursor=now, then pass back the returned cursor, to get only new plays, newly arrived clips and corrections.',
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
    if (hits.size > 50_000) hits.clear(); // bounded memory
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
    'x-content-type-options': 'nosniff',
    ...(isString ? { 'content-security-policy': "default-src 'self'; frame-src https://www.youtube.com; img-src 'self' https:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'" } : {}),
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
    players: q.players,
    teams: q.teams,
    cursor: q.cursor,
    scope: q.scope,
    types: q.types ?? q.type,
    minYards: q.minYards ?? q.min_yards,
    minConfidence: q.minConfidence ?? q.min_confidence,
    minImpact: q.minImpact ?? q.min_impact,
    onlyWithClips: q.onlyWithClips ?? q.only_with_clips,
    sort: q.sort,
    limit: q.limit,
  };
}

export function createServer(replay, { rateLimitPerMinute = Number(process.env.RATE_LIMIT_PER_MINUTE ?? 120), trustProxy = process.env.TRUST_PROXY === '1', log = () => {} } = {}) {
  const allow = rateLimiter(rateLimitPerMinute);

  const handler = async (req, res) => {
    const started = Date.now();
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return send(res, 400, { error: 'Bad request URL' });
    }
    const path = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (req.method === 'OPTIONS') return send(res, 204, '');
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Only GET is supported' });
      // Only trust X-Forwarded-For behind your own proxy (TRUST_PROXY=1); use the hop the proxy appended.
      const forwarded = trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean).at(-1) : null;
      const ip = forwarded || req.socket.remoteAddress || '?';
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
      if (err.upstream) {
        // Upstream trouble is ours to report, not the caller's fault (except "no such game").
        const status = err.status === 404 ? 404 : 502;
        return send(res, status, { error: status === 404 ? 'Not found upstream' : 'Upstream data source failed, try again shortly' });
      }
      if (err.status && err.status < 500) return send(res, err.status, { error: err.message });
      log(`${req.method} ${req.url} failed: ${err.stack || err.message}`);
      return send(res, 500, { error: 'Internal error' });
    } finally {
      log(`${req.method} ${url.pathname}${url.search} ${res.statusCode} ${Date.now() - started}ms`);
    }
  };

  return createHttpServer((req, res) => {
    handler(req, res).catch((err) => {
      log(`unhandled: ${err.stack || err.message}`);
      if (!res.headersSent) send(res, 500, { error: 'Internal error' });
      else res.destroy();
    });
  });
}
