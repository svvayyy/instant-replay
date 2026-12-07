// Cursors ("what's new since last time"), player filters and the watch command, against
// a fake live game whose plays and clips change between checks.

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { decodeCursor, encodeCursor } from '../src/cursor.js';
import { createClipStore, createReplay } from '../src/index.js';
import { callTool } from '../src/mcp.js';
import { parsePlayers } from '../src/players.js';
import { eventsFrom, formatEvent, runWatch } from '../src/watch.js';
import { rss } from './fixtures/nfl.js';

const GAME = '401873108';
const START = '2026-12-08T01:15Z';

/** One live game (DAL @ SEA) whose plays and clips the test controls. */
function world() {
  const s = { state: 'in', plays: [], clips: [], away: 0, home: 0, summaryFails: false, calls: [] };
  const team = (id, abbreviation, displayName) => ({ id, abbreviation, displayName, name: displayName.split(' ').pop(), color: '002a5c' });
  const DAL = team('6', 'DAL', 'Dallas Cowboys');
  const SEA = team('26', 'SEA', 'Seattle Seahawks');
  const competitors = () => [
    { homeAway: 'home', team: SEA, score: String(s.home) },
    { homeAway: 'away', team: DAL, score: String(s.away) },
  ];
  const status = () => ({ type: { state: s.state, shortDetail: s.state === 'in' ? '5:00 - 2nd' : 'Final', completed: s.state === 'post' } });
  const athlete = (id, firstName, lastName) => ({ athlete: { id, firstName, lastName, displayName: `${firstName} ${lastName}` } });
  const summary = () => ({
    header: { id: GAME, competitions: [{ date: START, status: status(), competitors: competitors() }] },
    boxscore: {
      players: [
        { team: { abbreviation: 'DAL' }, statistics: [{ athletes: [athlete('101', 'Dak', 'Prescott'), athlete('102', 'CeeDee', 'Lamb'), athlete('103', 'George', 'Pickens'), athlete('104', 'Trevon', 'Diggs')] }] },
        { team: { abbreviation: 'SEA' }, statistics: [{ athletes: [athlete('201', 'Sam', 'Darnold'), athlete('202', 'Jaxon', 'Smith-Njigba'), athlete('203', 'Kenneth', 'Walker III'), athlete('204', 'Devon', 'Witherspoon')] }] },
      ],
    },
    drives: { previous: s.plays.map((p, i) => ({ id: String(i + 1), team: { id: p.offense === 'DAL' ? '6' : '26', abbreviation: p.offense }, plays: [p.raw] })) },
    winprobability: [],
  });
  const roster = (abbr) => {
    const people = {
      dal: [['101', 'Dak', 'Prescott', 'QB'], ['102', 'CeeDee', 'Lamb', 'WR'], ['103', 'George', 'Pickens', 'WR']],
      sea: [['201', 'Sam', 'Darnold', 'QB'], ['202', 'Jaxon', 'Smith-Njigba', 'WR'], ['203', 'Kenneth', 'Walker III', 'RB']],
    }[abbr] || [];
    return { athletes: [{ position: 'offense', items: people.map(([id, firstName, lastName, pos]) => ({ id, firstName, lastName, displayName: `${firstName} ${lastName}`, position: { abbreviation: pos } })) }] };
  };
  const route = (url) => {
    s.calls.push(url);
    if (url.includes('/scoreboard')) return { week: { number: 14 }, events: [{ id: GAME, shortName: 'DAL @ SEA', name: 'Dallas Cowboys at Seattle Seahawks', date: START, status: status(), competitions: [{ competitors: competitors() }] }] };
    if (url.includes(`/summary?event=${GAME}`)) {
      if (s.summaryFails) throw Object.assign(new Error('HTTP 503'), { status: 503, upstream: true });
      return summary();
    }
    const r = url.match(/\/teams\/([a-z]+)\/roster/);
    if (r) return roster(r[1]);
    if (url.includes('/v1/video/clips')) return { videos: s.clips };
    if (url.includes('feeds/videos.xml')) return rss('UCx', 'Other', []);
    throw new Error(`unexpected url ${url}`);
  };
  const http = { json: async (url) => route(url), text: async (url) => route(url), clear() {} };

  let n = 100;
  return {
    s,
    http,
    /** Adds a play and returns its ESPN id. */
    play(offense, typeText, text, { yards = 0, wall, scoring = false, turnover = false, period = 2, clock = '5:00' } = {}) {
      n += 10;
      if (scoring) {
        if (offense === 'DAL') s.away += 7;
        else s.home += 7;
      }
      const raw = { id: `${GAME}${n}`, sequenceNumber: String(n), type: { text: typeText }, text, awayScore: s.away, homeScore: s.home, period: { number: period }, clock: { displayValue: clock }, scoringPlay: scoring, wallclock: wall, statYardage: yards, start: { down: 1, distance: 10 }, isTurnover: turnover };
      s.plays.push({ offense, raw });
      return raw.id;
    },
    edit(playId, changes) {
      Object.assign(s.plays.find((p) => p.raw.id === playId).raw, changes);
    },
    remove(playId) {
      s.plays = s.plays.filter((p) => p.raw.id !== playId);
    },
    /** An ESPN clip tied to the exact play. */
    clip(id, playId, headline, published) {
      s.clips.push({
        id,
        headline,
        originalPublishDate: published,
        timeRestrictions: { expirationDate: '2026-12-10T00:00:00Z' },
        categories: [{ type: 'league', leagueId: 28, description: 'NFL' }],
        links: { web: { href: `https://www.espn.com/video/clip/_/id/${id}/play` } },
        gameId: Number(GAME),
        plays: [{ id: Number(playId) }],
      });
    },
  };
}

let clockNow = new Date('2026-12-08T01:40:00Z');
const replayFor = (w) => createReplay({ http: w.http, store: createClipStore({ file: null }), youtubeApiKey: null, log: () => {}, now: () => clockNow, slateTtlMs: { live: 0, idle: 0 } });

const JSN_TD = ['SEA', 'Passing Touchdown', '(Shotgun) S.Darnold pass short right to J.Smith-Njigba for 12 yards, TOUCHDOWN. J.Myers extra point is GOOD.', { yards: 12, wall: '2026-12-08T01:25:00Z', scoring: true, clock: '9:00' }];
const LAMB_TD = ['DAL', 'Passing Touchdown', '(Shotgun) D.Prescott pass deep left to C.Lamb for 23 yards, TOUCHDOWN. B.Aubrey extra point is GOOD.', { yards: 23, wall: '2026-12-08T01:42:00Z', scoring: true }];
const WATCH = { players: ['Jaxon Smith-Njigba', 'CeeDee Lamb'], types: 'td' };

test('cursor flow: "now" baseline, then the play, then its clip, then a correction', async () => {
  const w = world();
  const jsn = w.play(...JSN_TD);
  const r = replayFor(w);

  let res = await r.highlights({ ...WATCH, cursor: 'now' });
  assert.equal(res.plays.length, 0, '"now" reports nothing that already happened');
  assert.match(res.cursor, /^ir1\./);
  assert.ok(res.notes.some((n) => /from now on/.test(n)));

  // Lamb scores. It's reported at once, before any clip exists.
  const lamb = w.play(...LAMB_TD);
  res = await r.highlights({ ...WATCH, cursor: res.cursor });
  assert.deepEqual(res.plays.map((p) => [p.id, p.change]), [[lamb, 'new']]);
  assert.equal(res.plays[0].clips.length, 0);
  assert.equal(res.plays[0].alert, '🏈 Dak Prescott 23-yard TD pass to CeeDee Lamb (DAL @ SEA, Q2 5:00). DAL 7, SEA 7');
  assert.deepEqual(res.plays[0].matched.map((m) => [m.name, m.role]), [['CeeDee Lamb', 'receiver']]);
  assert.equal(res.plays[0].star.name, 'CeeDee Lamb');
  assert.ok(res.since);

  // Clips arrive: Lamb's gets a follow-up, the baseline JSN TD stays quiet.
  w.clip(51000001, lamb, 'Live on ESPN: Dak Prescott finds CeeDee Lamb for a 23-yard TD', '2026-12-08T01:55:00Z');
  w.clip(51000002, jsn, 'Live on ESPN: Darnold to Smith-Njigba TD', '2026-12-08T01:40:00Z');
  res = await r.highlights({ ...WATCH, cursor: res.cursor });
  assert.deepEqual(res.plays.map((p) => [p.id, p.change]), [[lamb, 'clip']]);
  assert.equal(res.plays[0].alert, '▶️ Clip: Dak Prescott 23-yard TD pass to CeeDee Lamb (DAL @ SEA, Q2 5:00)\nhttps://www.espn.com/video/clip/_/id/51000001/play');

  res = await r.highlights({ ...WATCH, cursor: res.cursor });
  assert.equal(res.plays.length + res.corrections.length, 0, 'nothing new');

  // The TD is overturned: one quiet check first (feeds glitch), then a correction.
  w.edit(lamb, { type: { text: 'Pass Reception' }, text: '(Shotgun) D.Prescott pass deep left to C.Lamb to SEA 1 for 22 yards (D.Witherspoon).', statYardage: 22, scoringPlay: false });
  res = await r.highlights({ ...WATCH, cursor: res.cursor });
  assert.equal(res.corrections.length, 0, 'first check after the change waits');
  res = await r.highlights({ ...WATCH, cursor: res.cursor });
  assert.equal(res.corrections.length, 1);
  assert.equal(res.corrections[0].reason, 'changed');
  assert.equal(res.corrections[0].alert, "⚠️ Update: CeeDee Lamb 23-yard TD (DAL @ SEA) changed after review. It's now: Dak Prescott 22-yard pass to CeeDee Lamb.");

  res = await r.highlights({ ...WATCH, cursor: res.cursor });
  assert.equal(res.plays.length + res.corrections.length, 0, 'a correction is sent once');
});

test('a play that disappears is corrected; a feed outage never looks like one', async () => {
  const w = world();
  w.play('SEA', 'Rush', 'K.Walker III up the middle to SEA 33 for 3 yards (T.Diggs).', { yards: 3, wall: '2026-12-08T01:20:00Z' });
  const r = replayFor(w);
  let res = await r.highlights({ ...WATCH, cursor: 'now' });
  const lamb = w.play(...LAMB_TD);
  res = await r.highlights({ ...WATCH, cursor: res.cursor });
  assert.equal(res.plays.length, 1);

  w.s.summaryFails = true;
  for (let i = 0; i < 3; i++) {
    res = await r.highlights({ ...WATCH, cursor: res.cursor });
    assert.equal(res.corrections.length, 0, 'ESPN down is not a correction');
  }
  w.s.summaryFails = false;
  res = await r.highlights({ ...WATCH, cursor: res.cursor });
  assert.equal(res.plays.length + res.corrections.length, 0, 'back to normal, nothing repeated');

  w.remove(lamb);
  res = await r.highlights({ ...WATCH, cursor: res.cursor });
  assert.equal(res.corrections.length, 0);
  res = await r.highlights({ ...WATCH, cursor: res.cursor });
  assert.deepEqual(res.corrections.map((c) => c.reason), ['removed']);
  assert.match(res.corrections[0].alert, /^⚠️ Update: CeeDee Lamb 23-yard TD \(DAL @ SEA\) was taken off the play-by-play/);
});

test('"start" includes what already happened; limit leaves the rest for the next call', async () => {
  const w = world();
  w.play(...JSN_TD);
  w.play(...LAMB_TD);
  w.play('DAL', 'Rushing Touchdown', 'C.Lamb right end for 5 yards, TOUCHDOWN. B.Aubrey extra point is GOOD.', { yards: 5, wall: '2026-12-08T01:50:00Z', scoring: true });
  const r = replayFor(w);
  let res = await r.highlights({ ...WATCH, cursor: 'start', limit: 2 });
  assert.equal(res.plays.length, 2);
  assert.equal(res.more, true);
  assert.deepEqual(res.plays.map((p) => p.description), ['Sam Darnold 12-yard TD pass to Jaxon Smith-Njigba', 'Dak Prescott 23-yard TD pass to CeeDee Lamb'], 'oldest first');
  res = await r.highlights({ ...WATCH, cursor: res.cursor, limit: 2 });
  assert.deepEqual(res.plays.map((p) => p.description), ['CeeDee Lamb 5-yard TD run']);
  assert.equal(res.more, false);
});

test('changing filters drops plays quietly instead of sending corrections', async () => {
  const w = world();
  w.play(...JSN_TD);
  w.play(...LAMB_TD);
  const r = replayFor(w);
  let res = await r.highlights({ ...WATCH, cursor: 'start' });
  assert.equal(res.plays.length, 2);
  res = await r.highlights({ players: ['CeeDee Lamb'], types: 'td', cursor: res.cursor });
  assert.equal(res.corrections.length, 0);
  assert.ok(res.notes.some((n) => /filters changed/.test(n)));
  res = await r.highlights({ players: ['CeeDee Lamb'], types: 'td', cursor: res.cursor });
  assert.equal(res.plays.length + res.corrections.length, 0);
  assert.ok(!res.notes.some((n) => /filters changed/.test(n)));
});

test('a team defense matches its takeaways even when types is only td', async () => {
  const w = world();
  const pick = w.play('DAL', 'Pass Interception Return', 'D.Prescott pass deep left intended for C.Lamb INTERCEPTED by D.Witherspoon at SEA 10. D.Witherspoon to SEA 30 for 20 yards (C.Lamb).', { yards: 20, wall: '2026-12-08T01:45:00Z', turnover: true });
  const r = replayFor(w);
  const res = await r.highlights({ players: ['SEA D/ST', 'CeeDee Lamb'], types: 'td', cursor: 'start' });
  assert.deepEqual(res.plays.map((p) => p.id), [pick]);
  assert.deepEqual(res.plays[0].matched.map((m) => m.name), ['Seattle Seahawks D/ST'], "Lamb was only the target of the pick");
  assert.match(res.plays[0].alert, /^🔄 Devon Witherspoon intercepts Dak Prescott/);
});

test('player names: exact, nicknamed first names, ids and abbreviations', async () => {
  const w = world();
  w.play('SEA', 'Rushing Touchdown', 'K.Walker III left end for 4 yards, TOUCHDOWN. J.Myers extra point is GOOD.', { yards: 4, wall: '2026-12-08T01:30:00Z', scoring: true });
  w.play('DAL', 'Rushing Touchdown', 'J.Williams up the middle for 2 yards, TOUCHDOWN. B.Aubrey extra point is GOOD.', { yards: 2, wall: '2026-12-08T01:35:00Z', scoring: true });
  const r = replayFor(w);
  const desc = async (players) => (await r.highlights({ players, types: 'td', gameId: GAME })).plays.map((p) => p.description);
  assert.deepEqual(await desc(['Kenneth Walker III']), ['Kenneth Walker III 4-yard TD run']);
  assert.deepEqual(await desc(['Ken Walker']), ['Kenneth Walker III 4-yard TD run']);
  assert.deepEqual(await desc(['203']), ['Kenneth Walker III 4-yard TD run']);
  assert.deepEqual(await desc(['Kenneth Walker Jr']), ['Kenneth Walker III 4-yard TD run'], 'suffixes are ignored');
  assert.deepEqual(await desc(['Keith Walker']), [], 'a different first name is a different player');
  // Not in the box score yet: matched on first initial + last name.
  assert.deepEqual(await desc(['Javonte Williams']), ['J.Williams 2-yard TD run']);
  assert.throws(() => parsePlayers('Nowhere D/ST'), (err) => err.status === 400);
  assert.throws(() => parsePlayers(Array.from({ length: 61 }, (_, i) => `Player ${i}`)), (err) => err.status === 400);
});

test('cursors are validated: garbage, tampering, size and compression bombs are 400s', () => {
  const state = { t: 1765158000, q: 'abc', s: 'recent', games: new Map([[GAME, { at: 1765158000, plays: new Map([[`${GAME}110`, { miss: 0, clip: 'k3f9', label: 'CeeDee Lamb 23-yard TD' }], ['9999999999999', { miss: 1, clip: '', label: 'x|y' }]]) }]]) };
  const back = decodeCursor(encodeCursor(state));
  assert.equal(back.games.get(GAME).plays.get(`${GAME}110`).label, 'CeeDee Lamb 23-yard TD');
  assert.equal(back.games.get(GAME).plays.get('9999999999999').miss, 1);
  assert.equal(back.games.get(GAME).plays.get('9999999999999').label, 'x y', 'separator characters are stripped');

  const bad = (c) => assert.throws(() => decodeCursor(c), (err) => err.status === 400, String(c).slice(0, 40));
  bad('hello');
  bad('ir1.!!!!');
  bad('ir1.AAAA');
  bad(`ir1.${'A'.repeat(20_000)}`);
  const pack = (obj) => `ir1.${deflateRawSync(Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj))).toString('base64url')}`;
  bad(pack({ v: 2, t: 1, q: '', s: '', g: {} }));
  bad(pack({ v: 1, t: 1, q: '', s: '', g: { evil: { a: 1, p: {} } } }));
  bad(pack({ v: 1, t: 1, q: '', s: '', g: { [GAME]: { a: 1, p: { 110: 'not valid' } } } }));
  bad(pack(' '.repeat(5_000_000)));
});

test('MCP get_highlights with a cursor: one line per change and the next cursor', async () => {
  const w = world();
  const r = replayFor(w);
  let out = await callTool(r, 'get_highlights', { players: ['CeeDee Lamb'], types: ['td'], cursor: 'now' });
  assert.match(out.content[0].text, /Next cursor \(pass it as "cursor" next time\): ir1\./);
  w.play(...LAMB_TD);
  out = await callTool(r, 'get_highlights', { players: ['CeeDee Lamb'], types: ['td'], cursor: out.structuredContent.cursor });
  const text = out.content[0].text;
  assert.match(text, /1 new play, 0 clips ready, 0 corrections/);
  assert.match(text, /NEW \(play 401873108\d+\) \[players: CeeDee Lamb\]: 🏈 Dak Prescott 23-yard TD pass to CeeDee Lamb/);
});

test('watch: remembers what it reported, prints one line per event and posts webhooks', async () => {
  const w = world();
  w.play(...JSN_TD);
  const r = replayFor(w);
  const dir = mkdtempSync(join(tmpdir(), 'ir-watch-'));
  const statePath = join(dir, 'state.json');
  const posts = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      posts.push({ path: req.url, body: JSON.parse(body) });
      res.end('ok');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const lines = [];
  const logs = [];
  const run = (extra = {}) => runWatch({ replay: r, http: w.http, ...WATCH, statePath, once: true, out: (l) => lines.push(l), log: (m) => logs.push(m), sleep: async () => {}, ...extra });
  try {
    await run({ webhooks: [`${base}/hook`] });
    assert.deepEqual(lines, [], 'first run starts from now');
    assert.ok(logs.some((m) => /CeeDee Lamb: CeeDee Lamb \(DAL WR, id 102\)/.test(m)), 'players are looked up on the rosters');
    assert.ok(logs.some((m) => /games with DAL, SEA/.test(m)), 'only those teams\' games are loaded');

    const lamb = w.play(...LAMB_TD);
    await run({ webhooks: [`${base}/hook`, `${base}/discord`], webhookFormat: 'json' });
    assert.deepEqual(lines, ['PLAY 🏈 Dak Prescott 23-yard TD pass to CeeDee Lamb (DAL @ SEA, Q2 5:00). DAL 7, SEA 7']);
    assert.equal(posts.length, 2);
    assert.equal(posts[0].body.type, 'play');
    assert.equal(posts[0].body.text, posts[0].body.alert);
    assert.equal(posts[0].body.content, posts[0].body.alert);

    // A restart picks up where it left off: no repeat. Then the clip follows.
    await run();
    assert.equal(lines.length, 1);
    w.clip(51000003, lamb, 'Live on ESPN: Lamb TD', '2026-12-08T01:58:00Z');
    await run({ format: 'compact' });
    assert.deepEqual(JSON.parse(lines[1]), { type: 'clip', alert: '▶️ Clip: Dak Prescott 23-yard TD pass to CeeDee Lamb (DAL @ SEA, Q2 5:00)\nhttps://www.espn.com/video/clip/_/id/51000003/play', playId: lamb, gameId: GAME, url: 'https://www.espn.com/video/clip/_/id/51000003/play' });
  } finally {
    server.close();
  }
});

test('watch: a players file is re-read when it changes', async () => {
  const w = world();
  const r = replayFor(w);
  const dir = mkdtempSync(join(tmpdir(), 'ir-watch-'));
  const file = join(dir, 'players.txt');
  writeFileSync(file, '# my team\nCeeDee Lamb\n');
  const lines = [];
  const run = () => runWatch({ replay: r, http: w.http, playersFile: file, types: 'td', statePath: join(dir, 's.json'), once: true, out: (l) => lines.push(l), log: () => {}, sleep: async () => {} });
  await run();
  w.play(...LAMB_TD);
  w.play(...JSN_TD);
  await run();
  assert.equal(lines.length, 1);
  assert.match(lines[0], /CeeDee Lamb/);
});

test('event formats', () => {
  const ev = eventsFrom({ generatedAt: 'x', games: [], plays: [{ id: '1', gameId: 'g', change: 'new', alert: 'a\nhttps://u', clips: [{ url: 'https://u' }], matched: [] }], corrections: [] })[0];
  assert.equal(formatEvent(ev, 'text'), 'PLAY a https://u');
  assert.equal(JSON.parse(formatEvent(ev, 'json')).type, 'play');
  assert.equal(Object.keys(JSON.parse(formatEvent(ev, 'json')))[0], 'type', '"type" comes first so line matchers can key on it');
});

test('onlyWithClips: a play is reported once it has a clip; an expiring clip is not a correction', async () => {
  const w = world();
  w.play('SEA', 'Rush', 'K.Walker III up the middle to SEA 33 for 3 yards (T.Diggs).', { yards: 3, wall: '2026-12-08T01:20:00Z' });
  const before = w.play(...JSN_TD);
  const r = replayFor(w);
  const q = { ...WATCH, onlyWithClips: true };
  let res = await r.highlights({ ...q, cursor: 'now' });
  w.clip(51000010, before, 'Live on ESPN: JSN TD', '2026-12-08T01:41:00Z');
  res = await r.highlights({ ...q, cursor: res.cursor });
  assert.equal(res.plays.length, 0, 'a play from before "now" stays quiet when its clip shows up');

  const lamb = w.play(...LAMB_TD);
  res = await r.highlights({ ...q, cursor: res.cursor });
  assert.equal(res.plays.length, 0, 'no clip yet, so nothing to report');
  w.clip(51000011, lamb, 'Live on ESPN: Lamb TD', '2026-12-08T01:55:00Z');
  res = await r.highlights({ ...q, cursor: res.cursor });
  assert.deepEqual(res.plays.map((p) => [p.id, p.change, p.clips.length]), [[lamb, 'new', 1]]);

  // Two days later ESPN takes the clip down: the play is still a TD, so no correction.
  const saved = clockNow;
  clockNow = new Date('2026-12-10T02:00:00Z');
  try {
    for (let i = 0; i < 3; i++) {
      res = await r.highlights({ ...q, cursor: res.cursor, gameId: GAME });
      assert.equal(res.corrections.length, 0);
    }
  } finally {
    clockNow = saved;
  }
});

// ---- Fixes from review

test('a TD reversed into a long catch is still corrected (the ruling is tracked, not just membership)', async () => {
  const w = world();
  const r = replayFor(w);
  const q = { players: ['CeeDee Lamb'], types: 'td,long' };
  let res = await r.highlights({ ...q, cursor: 'now' });
  const lamb = w.play(...LAMB_TD);
  res = await r.highlights({ ...q, cursor: res.cursor });
  assert.equal(res.plays.length, 1);
  w.edit(lamb, { type: { text: 'Pass Reception' }, text: '(Shotgun) D.Prescott pass deep left to C.Lamb to SEA 1 for 22 yards (D.Witherspoon).', statYardage: 22, scoringPlay: false });
  res = await r.highlights({ ...q, cursor: res.cursor });
  assert.deepEqual(res.corrections.map((c) => c.reason), ['changed'], 'still a long play, but no longer a TD');
  assert.match(res.corrections[0].alert, /It's now: Dak Prescott 22-yard pass to CeeDee Lamb/);
  res = await r.highlights({ ...q, cursor: res.cursor });
  assert.equal(res.plays.length + res.corrections.length, 0);
});

test('"now" while a game fails to load: its older plays stay quiet once it loads', async () => {
  const w = world();
  w.play('SEA', 'Rush', 'K.Walker III up the middle to SEA 33 for 3 yards (T.Diggs).', { yards: 3, wall: '2026-12-08T01:20:00Z' });
  w.play(...JSN_TD); // 01:25, before watching starts at 01:40
  const r = replayFor(w);
  w.s.summaryFails = true;
  let res = await r.highlights({ ...WATCH, cursor: 'now' });
  w.s.summaryFails = false;
  res = await r.highlights({ ...WATCH, cursor: res.cursor });
  assert.equal(res.plays.length, 0, 'the JSN TD happened before "now"');
  const lamb = w.play(...LAMB_TD); // 01:42, after
  res = await r.highlights({ ...WATCH, cursor: res.cursor });
  assert.deepEqual(res.plays.map((p) => p.id), [lamb]);
});

test('names: punctuation-insensitive, team pins, legacy player filter', async () => {
  const w = world();
  w.play('DAL', 'Passing Touchdown', '(Shotgun) D.Prescott pass short right to A.Brown for 9 yards, TOUCHDOWN. B.Aubrey extra point is GOOD.', { yards: 9, wall: '2026-12-08T01:30:00Z', scoring: true });
  w.play('SEA', 'Passing Touchdown', '(Shotgun) S.Darnold pass short right to J.Allen for 4 yards, TOUCHDOWN. J.Myers extra point is GOOD.', { yards: 4, wall: '2026-12-08T01:35:00Z', scoring: true });
  // A.J. Brown is in the box score as "AJ Brown"; J.Allen is not in the box score at all.
  const box = w.http.json;
  w.http.json = async (url) => {
    const data = await box(url);
    if (url.includes('/summary?')) data.boxscore.players[0].statistics[0].athletes.push({ athlete: { id: '105', firstName: 'AJ', lastName: 'Brown', displayName: 'AJ Brown' } });
    return data;
  };
  const r = replayFor(w);
  const desc = async (opts) => (await r.highlights({ types: 'td', gameId: GAME, ...opts })).plays.map((p) => p.description);
  assert.deepEqual(await desc({ players: ['A.J. Brown'] }), ['Dak Prescott 9-yard TD pass to AJ Brown']);
  assert.deepEqual(await desc({ players: ['Josh Allen'] }), ['Sam Darnold 4-yard TD pass to J.Allen'], 'initials still match when nothing else can');
  assert.deepEqual(await desc({ players: ['Josh Allen (BUF)'] }), [], 'pinned to Buffalo, so the Seattle J.Allen is someone else');
  assert.deepEqual(await desc({ players: ['Josh Allen (SEA)'] }), ['Sam Darnold 4-yard TD pass to J.Allen']);
  assert.deepEqual(await desc({ player: 'Dak' }), ['Dak Prescott 9-yard TD pass to AJ Brown'], 'the old single `player` filter still matches any part of a name');
  const res = await r.highlights({ types: 'td', gameId: GAME, player: 'Dak' });
  assert.equal(res.filters.player, 'Dak');
});

test('a blocked kick with an unnamed blocker counts for the blocking team', async () => {
  const w = world();
  const block = w.play('DAL', 'Blocked Field Goal', 'B.Aubrey 45 yard field goal is BLOCKED, Center-T.Sieg, Holder-B.Anger.', { wall: '2026-12-08T01:31:00Z' });
  const r = replayFor(w);
  const ids = async (players) => (await r.highlights({ players, types: 'td', gameId: GAME })).plays.map((p) => p.id);
  assert.deepEqual(await ids(['SEA D/ST']), [block]);
  assert.deepEqual(await ids(['DAL D/ST']), []);
});

test('cursor timestamps out of range are rejected before any work', async () => {
  const pack = (obj) => `ir1.${deflateRawSync(Buffer.from(JSON.stringify(obj))).toString('base64url')}`;
  assert.throws(() => decodeCursor(pack({ v: 1, t: 1e20, q: '', s: '', g: {} })), (err) => err.status === 400);
  assert.throws(() => decodeCursor(pack({ v: 1, t: 1, w: -5, q: '', s: '', g: {} })), (err) => err.status === 400);
  const w = world();
  await assert.rejects(replayFor(w).highlights({ cursor: pack({ v: 1, t: 1e20, q: '', s: '', g: {} }) }), (err) => err.status === 400);
  assert.equal(w.s.calls.length, 0, 'nothing was fetched');
});

test('watch: failed webhook deliveries are retried later, and secret URLs never reach the log', async () => {
  const w = world();
  const r = replayFor(w);
  const dir = mkdtempSync(join(tmpdir(), 'ir-watch-'));
  const statePath = join(dir, 'state.json');
  let failNext = 1;
  const posts = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      if (failNext > 0) {
        failNext -= 1;
        res.writeHead(503, { 'retry-after': '1' });
        return res.end('busy');
      }
      posts.push(JSON.parse(body));
      res.end('ok');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const hook = `http://127.0.0.1:${server.address().port}/api/webhooks/123/SECRET-TOKEN`;
  const logs = [];
  let t = Date.parse('2026-12-08T01:45:00Z');
  const run = () => runWatch({ replay: r, http: w.http, players: ['CeeDee Lamb'], types: 'td', statePath, once: true, out: () => {}, log: (m) => logs.push(m), sleep: async () => {}, webhooks: [hook], webhookFormat: 'discord', now: () => t });
  try {
    await run();
    w.play(...LAMB_TD);
    await run();
    assert.equal(posts.length, 0, 'the first delivery failed');
    assert.ok(logs.some((m) => /webhook #1 \(127\.0\.0\.1:\d+\) answered HTTP 503/.test(m)));
    assert.ok(!logs.some((m) => m.includes('SECRET-TOKEN')), 'the secret path is never logged');
    t += 2000; // past Retry-After
    await run();
    assert.equal(posts.length, 1, 'retried from the saved outbox');
    assert.deepEqual(Object.keys(posts[0]), ['content']);
    await run();
    assert.equal(posts.length, 1, 'and only once');
  } finally {
    server.close();
  }
});

test('watch --once fails loudly when the check fails', async () => {
  const w = world();
  const r = replayFor(w);
  const dir = mkdtempSync(join(tmpdir(), 'ir-watch-'));
  r.highlights = async () => {
    throw Object.assign(new Error('HTTP 503 from ESPN'), { status: 503, upstream: true });
  };
  await assert.rejects(runWatch({ replay: r, http: w.http, players: ['CeeDee Lamb'], statePath: join(dir, 's.json'), once: true, out: () => {}, log: () => {}, sleep: async () => {} }), /503/);
});

test('a TD re-credited to a different receiver on review is a correction', async () => {
  const w = world();
  const r = replayFor(w);
  const q = { players: ['Dak Prescott'], types: 'td' };
  let res = await r.highlights({ ...q, cursor: 'now' });
  const td = w.play(...LAMB_TD);
  res = await r.highlights({ ...q, cursor: res.cursor });
  assert.equal(res.plays.length, 1);
  w.edit(td, { text: '(Shotgun) D.Prescott pass deep left to G.Pickens for 23 yards, TOUCHDOWN. B.Aubrey extra point is GOOD.' });
  res = await r.highlights({ ...q, cursor: res.cursor });
  assert.deepEqual(res.corrections.map((c) => c.reason), ['changed']);
  assert.match(res.corrections[0].alert, /It's now: Dak Prescott 23-yard TD pass to George Pickens/);
});

test('watch: a new alert waits behind an earlier one still being retried', async () => {
  const w = world();
  const r = replayFor(w);
  const dir = mkdtempSync(join(tmpdir(), 'ir-watch-'));
  const order = [];
  let fail = 1;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      if (fail-- > 0) {
        res.writeHead(503);
        return res.end();
      }
      order.push(JSON.parse(body).content);
      res.end('ok');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let t = Date.parse('2026-12-08T01:45:00Z');
  const run = () => runWatch({ replay: r, http: w.http, players: ['CeeDee Lamb'], types: 'td', statePath: join(dir, 's.json'), once: true, out: () => {}, log: () => {}, sleep: async () => {}, webhooks: [`http://127.0.0.1:${server.address().port}/h`], webhookFormat: 'discord', now: () => t });
  try {
    await run();
    const lamb = w.play(...LAMB_TD);
    await run(); // the TD alert fails and is queued
    w.clip(51000020, lamb, 'Live on ESPN: Lamb TD', '2026-12-08T01:58:00Z');
    await run(); // the clip must not jump ahead of the TD
    assert.deepEqual(order, []);
    t += 60 * 60_000;
    await run();
    assert.equal(order.length, 2);
    assert.match(order[0], /^🏈/);
    assert.match(order[1], /^▶️ Clip/);
  } finally {
    server.close();
  }
});
