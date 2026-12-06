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

// Regression (Dec 6 2026, PHI @ ARI): Saquon Barkley scored on a 1-yard run (Q2 10:45) and a
// 40-yard run (Q2 7:18). The Eagles' "squeezes in for the touchdown" clip of the 1-yard TD was
// posted 54 s before the 40-yard TD happened, yet got matched to the 40-yard TD.
function barkleyGame() {
  const team = (id, abbreviation, displayName) => ({ id, abbreviation, displayName, name: displayName.split(' ').pop() });
  const competitors = [
    { homeAway: 'home', team: team('22', 'ARI', 'Arizona Cardinals'), score: '14' },
    { homeAway: 'away', team: team('21', 'PHI', 'Philadelphia Eagles'), score: '28' },
  ];
  const game = parseEvent({ id: '401873104', shortName: 'PHI @ ARI', date: '2026-12-06T21:05Z', status: { type: { state: 'in', shortDetail: '5:57 - 2nd' } }, competitions: [{ competitors }] }, 13);
  const td = (id, text, yards, wallclock, away, clock) => ({
    id, sequenceNumber: id.slice(9), type: { text: 'Rushing Touchdown' }, text, statYardage: yards, wallclock,
    awayScore: away, homeScore: 14, period: { number: 2 }, clock: { displayValue: clock }, scoringPlay: true,
    start: { down: 1, distance: 10 }, isTurnover: false,
  });
  const summary = {
    boxscore: { players: [{ team: { abbreviation: 'PHI' }, statistics: [{ athletes: [{ athlete: { id: '3929630', firstName: 'Saquon', lastName: 'Barkley', displayName: 'Saquon Barkley' } }] }] }] },
    drives: { previous: [
      { id: '1', team: { id: '21', abbreviation: 'PHI' }, plays: [td('4018731041265', '(No Huddle, Shotgun) S.Barkley up the middle for 1 yard, TOUCHDOWN. J.Elliott extra point is GOOD, Center-R.Underwood, Holder-B.Mann.', 1, '2026-12-06T21:52:44Z', 21, '10:45')] },
      { id: '2', team: { id: '21', abbreviation: 'PHI' }, plays: [td('4018731041478', '(Shotgun) S.Barkley left guard for 40 yards, TOUCHDOWN. J.Elliott extra point is GOOD, Center-R.Underwood, Holder-B.Mann.', 40, '2026-12-06T22:03:56Z', 28, '7:18')] },
    ] },
    winprobability: [],
  };
  return { game, plays: parseSummary(summary, game) };
}

test('a clip posted before a play happened goes to the earlier play it shows', async () => {
  const { makeClip } = await import('../src/sources/youtube.js');
  const { game, plays } = barkleyGame();
  const clip = makeClip({ videoId: 'GI7s4FQFhNM', channelId: 'UCaogx6OHpsGg0zuGRKsjbtQ', channelName: 'Philadelphia Eagles', title: 'Saquon Barkley squeezes in for the touchdown #shorts', description: '', publishedAt: '2026-12-06T22:03:02Z' });
  const r = matchClips({ games: [game], plays, clips: [clip] });
  const a = r.assignments.get(clip.id);
  assert.equal(plays.find((p) => p.id === a.playId).description, 'Saquon Barkley 1-yard TD run');
  assert.ok(a.confidence >= 0.8, `confidence ${a.confidence}`);
});

test('"squeezes in" is a short play, even when both TDs came before the clip', async () => {
  const { makeClip } = await import('../src/sources/youtube.js');
  const { game, plays } = barkleyGame();
  const clip = makeClip({ videoId: 'GI7s4FQFhNM', channelId: 'UCaogx6OHpsGg0zuGRKsjbtQ', channelName: 'Philadelphia Eagles', title: 'Saquon Barkley squeezes in for the touchdown #shorts', description: '', publishedAt: '2026-12-06T22:16:00Z' });
  const a = matchClips({ games: [game], plays, clips: [clip] }).assignments.get(clip.id);
  assert.equal(plays.find((p) => p.id === a.playId).yards, 1);
  const long = makeClip({ videoId: 'longrunclip', channelId: 'UCaogx6OHpsGg0zuGRKsjbtQ', channelName: 'Philadelphia Eagles', title: 'Saquon Barkley breaks free and cannot be caught! #shorts', description: '', publishedAt: '2026-12-06T22:16:00Z' });
  const b = matchClips({ games: [game], plays, clips: [long] }).assignments.get(long.id);
  assert.equal(plays.find((p) => p.id === b.playId).yards, 40);
});

test('a clip that could be either of two plays is low confidence, not a strong match', async () => {
  const { makeClip } = await import('../src/sources/youtube.js');
  const { game, plays } = barkleyGame();
  const clip = makeClip({ videoId: 'genericclip', channelId: 'UCaogx6OHpsGg0zuGRKsjbtQ', channelName: 'Philadelphia Eagles', title: 'Saquon Barkley scores again! #shorts', description: '', publishedAt: '2026-12-06T22:16:00Z' });
  const r = matchClips({ games: [game], plays, clips: [clip] });
  const a = r.assignments.get(clip.id);
  if (a) {
    assert.ok(a.confidence <= 0.55, `confidence ${a.confidence}`);
    const m = r.byPlay.get(a.playId).find((x) => x.clip.id === clip.id);
    assert.ok(m.reasons.some((x) => x.startsWith('ambiguous')));
  }
});

test('"so far" clips are compilations', () => {
  assert.ok(analyzeText('All Eli Raridon so far 🔥 📺CBS #patriots #nfl #shorts').kw.compilation);
});
