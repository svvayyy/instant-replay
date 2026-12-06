import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClipStore, createReplay } from '../src/index.js';
import { createServer } from '../src/server.js';
import { IDS, NOW, fakeHttp } from './fixtures/nfl.js';

let server;
let base;

before(async () => {
  const replay = createReplay({ http: fakeHttp(), store: createClipStore({ file: null }), youtubeApiKey: null, log: () => {}, now: () => NOW });
  server = createServer(replay, { rateLimitPerMinute: 40 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((r) => server.close(r)));

const get = async (path) => {
  const res = await fetch(base + path);
  const type = res.headers.get('content-type') || '';
  return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() };
};

test('GET /v1/highlights returns plays with clips and CORS headers', async () => {
  const r = await get('/v1/highlights?date=2026-12-06&types=td&team=CLE');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  assert.equal(r.body.plays.length, 3);
  const clips = r.body.plays.find((p) => p.yards === 66).clips;
  assert.ok(clips.some((c) => c.embedUrl?.startsWith('https://www.youtube.com/embed/')));
  assert.ok(clips.some((c) => c.exact && c.url.startsWith('https://www.espn.com/video/clip/')));
});

test('GET /v1/plays/:id, /v1/search, /v1/games, /v1/clips', async () => {
  const play = await get(`/v1/plays/${IDS.CIN_CLE}476`);
  assert.equal(play.status, 200);
  assert.equal(play.body.play.yards, 66);
  const search = await get('/v1/search?q=Perine%20touchdown&date=2026-12-06');
  assert.equal(search.body.results[0].description, 'Samaje Perine 4-yard TD run');
  const games = await get('/v1/games?date=20261206');
  assert.equal(games.body.games.length, 3);
  const clips = await get('/v1/clips?date=2026-12-06');
  assert.equal(clips.status, 200);
  assert.ok(clips.body.clips.length > 0);
});

test('errors are JSON with the right status', async () => {
  assert.equal((await get('/v1/highlights?date=nope')).status, 400);
  assert.equal((await get('/v1/highlights?types=dunks')).status, 400);
  assert.equal((await get(`/v1/plays/${IDS.CIN_CLE}999`)).status, 404);
  const missing = await get('/v2/whatever');
  assert.equal(missing.status, 404);
  assert.match(missing.body.error, /No route/);
  const post = await fetch(`${base}/v1/highlights`, { method: 'POST' });
  assert.equal(post.status, 405);
});

test('index, health and demo page', async () => {
  const index = await get('/v1');
  assert.equal(index.body.name, 'instant-replay');
  assert.ok(index.body.types.td);
  assert.equal((await get('/health')).body.ok, true);
  const page = await get('/');
  assert.match(page.body, /<title>instant-replay<\/title>/);
});

test('rate limit per IP', async () => {
  let last;
  for (let i = 0; i < 45; i++) last = await get('/health');
  assert.equal(last.status, 429);
  assert.equal(last.headers.get('retry-after'), '60');
});

test('a malformed request line gets a 400 instead of crashing the server', async () => {
  const net = await import('node:net');
  const { port } = server.address();
  const reply = await new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1', () => sock.write('GET http://[ HTTP/1.1\r\nHost: x\r\n\r\n'));
    let buf = '';
    sock.on('data', (d) => (buf += d));
    sock.on('end', () => resolve(buf));
    sock.on('close', () => resolve(buf));
    sock.on('error', reject);
    setTimeout(() => { sock.destroy(); resolve(buf); }, 1000);
  });
  assert.match(reply, /^HTTP\/1\.1 400/);
  const up = await fetch(`${base}/v1`).catch(() => null);
  assert.ok(up, 'server still accepting connections');
});

test('X-Forwarded-For is ignored unless TRUST_PROXY is set', async () => {
  const replay = createReplay({ http: fakeHttp(), store: createClipStore({ file: null }), youtubeApiKey: null, log: () => {}, now: () => NOW });
  const s = createServer(replay, { rateLimitPerMinute: 2 });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${s.address().port}/health`;
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await fetch(url, { headers: { 'x-forwarded-for': `10.0.0.${i}` } })).status);
  await new Promise((r) => s.close(r));
  assert.deepEqual(codes, [200, 200, 429, 429]);
});
