import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvent } from '../src/espn.js';
import { analyzeText, matchClips } from '../src/match.js';
import { isNotable, parseSummary } from '../src/plays.js';
import { parseRss } from '../src/sources/youtube.js';
import { cinFeed, cleFeed, nflFeed, scoreboard, summaryCinCle, summaryGbNo } from './fixtures/nfl.js';

function setup() {
  const sb = scoreboard();
  const games = sb.events.map((e) => parseEvent(e, 13));
  const plays = [...parseSummary(summaryCinCle(), games[0]), ...parseSummary(summaryGbNo(), games[1])];
  const clips = [...parseRss(nflFeed()), ...parseRss(cleFeed()), ...parseRss(cinFeed())];
  const result = matchClips({ games, plays: plays.filter(isNotable), clips });
  const assigned = (videoId) => {
    const a = result.assignments.get(`youtube:${videoId}`);
    return a ? { play: plays.find((p) => p.id === a.playId).description, confidence: a.confidence } : null;
  };
  return { games, plays, clips, result, assigned };
}

test('analyzeText pulls out yards, keywords, teams and hashtags', () => {
  const a = analyzeText('SHEDEUR SANDERS TO KC CONCEPCION FOR A 66-YARD TD 😱', '#NFL #SinglePlay');
  assert.deepEqual(a.yards, [66]);
  assert.ok(a.kw.td && !a.kw.int);
  assert.ok(a.singlePlay);
  const b = analyzeText('Bengals on the board #CINatCLE on CBS');
  assert.deepEqual([...b.teams].sort(), ['CIN', 'CLE']);
  assert.ok(b.kw.score);
  const c = analyzeText('access denied 🚫', 'access denied\n\n#highlights #fumble #camhart');
  assert.ok(c.kw.fumble, 'hashtags count as keywords');
  assert.ok(!c.kw.compilation, '#highlights on a single play is not a compilation');
  assert.ok(c.compactTags.includes('camhart'));
});

test('clips go to the exact play they show', () => {
  const { assigned } = setup();
  assert.equal(assigned('td66aaaaaaa').play, 'Shedeur Sanders 66-yard TD pass to KC Concepcion');
  assert.equal(assigned('td66aaaaaaa').confidence, 1);
  assert.equal(assigned('td66bbbbbbb').play, 'Shedeur Sanders 66-yard TD pass to KC Concepcion');
  assert.equal(assigned('perinetdccc').play, 'Samaje Perine 4-yard TD run');
  assert.equal(assigned('sampsontdii').play, 'Dylan Sampson 17-yard TD run');
  assert.equal(assigned('goldentdddd').play, 'Jordan Love 9-yard TD pass to Matthew Golden');
  assert.equal(assigned('mckinneyint').play, 'X.McKinney intercepts Spencer Rattler');
});

test('the best clip for a play comes first', () => {
  const { result, plays } = setup();
  const td = plays.find((p) => p.description === 'Shedeur Sanders 66-yard TD pass to KC Concepcion');
  const titles = result.byPlay.get(td.id).map((m) => m.clip.title);
  assert.match(titles[0], /66-YARD TD/);
});

test('vague, pregame, other-game and first-name-only clips stay unmatched', () => {
  const { assigned } = setup();
  assert.equal(assigned('drewupeeeee'), null, '"drew it up" is not Drew Sample');
  assert.equal(assigned('tunneljjjjj'), null, 'pregame tunnel walk is before any play');
  assert.equal(assigned('otherggffff'), null, 'a game that has not started');
});

test('"Team on the board" falls back to that team\'s latest score, with low confidence', () => {
  const { assigned } = setup();
  const a = assigned('boardkkkkkk');
  assert.equal(a.play, 'Samaje Perine 4-yard TD run');
  assert.ok(a.confidence < 0.5);
});

test('full-game highlight videos attach to the game, not a play', () => {
  const { result, assigned, games } = setup();
  assert.equal(assigned('gamehlhhhhh'), null);
  assert.deepEqual(result.gameVideos.get(games[1].id).map((c) => c.videoId), ['gamehlhhhhh']);
});

test('team channel clips only match their own team\'s game', () => {
  const { games, plays } = setup();
  const clip = parseRss(cleFeed())[0];
  const gbNoPlays = plays.filter((p) => p.gameId === games[1].id && isNotable(p));
  const r = matchClips({ games, plays: gbNoPlays, clips: [{ ...clip, title: 'Golden takes it to the house! 🏠' }] });
  assert.equal(r.assignments.size, 0);
});

test('a clip published before the play cannot match it', () => {
  const { games, plays } = setup();
  const clip = { ...parseRss(nflFeed())[0], publishedAt: '2026-12-06T18:00:00.000Z' };
  const r = matchClips({ games, plays: plays.filter(isNotable), clips: [clip] });
  assert.equal(r.assignments.size, 0);
});

test('uppercase possessives and late reaction clips', () => {
  assert.ok(analyzeText('MAX KLARE’S FIRST NFL CATCH IS A TOUCHDOWN').padded.includes(' klare '));
  assert.ok(analyzeText('Max Klare reacts to his first NFL touchdown 🎙️').kw.compilation);
  const { games, plays } = setup();
  const clip = { ...parseRss(nflFeed())[0], publishedAt: '2026-12-06T22:30:00.000Z' };
  const r = matchClips({ games, plays: plays.filter(isNotable), clips: [clip] });
  const a = [...r.assignments.values()][0];
  assert.ok(a && a.confidence <= 0.7, 'clips posted hours later are capped');
});

test('parseEmbeddable reads the embed page status in every escaping style', async () => {
  const { parseEmbeddable, checkEmbeddable } = await import('../src/sources/youtube.js');
  assert.equal(parseEmbeddable('x\\"previewPlayabilityStatus\\":{\\"status\\":\\"OK\\",'), true);
  assert.equal(parseEmbeddable('"previewPlayabilityStatus":{"status":"UNPLAYABLE","reason":"Video unavailable"}'), false);
  assert.equal(parseEmbeddable('previewPlayabilityStatus\\x22:{\\x22status\\x22:\\x22LOGIN_REQUIRED\\x22'), false);
  assert.equal(parseEmbeddable('"previewPlayabilityStatus":{"status":"ERROR"}'), null);
  assert.equal(parseEmbeddable('<html>no player here</html>'), null);
  const seen = [];
  const http = { text: async (url, opts) => { seen.push([url, opts.headers.referer]); return '"previewPlayabilityStatus":{"status":"UNPLAYABLE"}'; } };
  assert.equal(await checkEmbeddable(http, 'l3C7H2RvZVM', { referer: 'https://example.com/' }), false);
  assert.deepEqual(seen, [['https://www.youtube-nocookie.com/embed/l3C7H2RvZVM', 'https://example.com/']]);
  assert.equal(await checkEmbeddable({ text: async () => { throw new Error('offline'); } }, 'l3C7H2RvZVM'), null);
  assert.equal(await checkEmbeddable(http, 'not a video id!'), null);
});
