import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClipStore, createReplay } from '../src/index.js';
import { normalizeDate, etDate } from '../src/espn.js';
import { parseRss } from '../src/sources/youtube.js';
import { IDS, NOW, fakeHttp } from './fixtures/nfl.js';

const make = (extra = {}) => createReplay({ http: fakeHttp(), store: createClipStore({ file: null }), youtubeApiKey: null, log: () => {}, now: () => NOW, ...extra });

test('highlights: default categories, clips attached, notes', async () => {
  const data = await make().highlights({});
  assert.equal(data.date, '20261206');
  assert.deepEqual(data.filters.types, ['td', 'long', 'turnover', 'return', 'safety', 'blocked']);
  const td = data.plays.find((p) => p.description === 'Shedeur Sanders 66-yard TD pass to KC Concepcion');
  assert.equal(td.clips[0].source, 'espn', 'exact ESPN clip first');
  const yt = td.clips.find((c) => c.source === 'youtube');
  assert.equal(yt.url, 'https://www.youtube.com/shorts/td66aaaaaaa');
  assert.equal(yt.embedUrl, 'https://www.youtube.com/embed/td66aaaaaaa');
  assert.equal(yt.label, 'high');
  assert.ok(td.players.every((p) => !('lastKey' in p)), 'internal matching keys are not exposed');
  assert.equal(data.total, data.plays.length);
  assert.ok(data.withClips >= 4);
  const gbNo = data.games.find((g) => g.id === IDS.GB_NO);
  assert.equal(gbNo.highlightVideos.length, 1);
});

test('highlights: filters', async () => {
  const replay = make();
  const tds = await replay.highlights({ types: 'td', team: 'cle' });
  assert.deepEqual(tds.plays.map((p) => p.description), ['Dylan Sampson 17-yard TD run', 'Samaje Perine 4-yard TD run', 'Shedeur Sanders 66-yard TD pass to KC Concepcion']);
  const chase = await replay.highlights({ player: 'chase' });
  assert.deepEqual(chase.plays.map((p) => p.yards), [28, 38]);
  const withClips = await replay.highlights({ onlyWithClips: 'true' });
  assert.ok(withClips.plays.every((p) => p.clips.length > 0));
  const byImpact = await replay.highlights({ sort: 'impact', limit: 1 });
  assert.equal(byImpact.plays[0].description, 'Shedeur Sanders 66-yard TD pass to KC Concepcion');
  assert.equal(byImpact.total > 1, true);
  const strict = await replay.highlights({ minConfidence: 0.99 });
  assert.ok(strict.plays.flatMap((p) => p.clips).every((c) => c.confidence >= 0.99));
});

test('highlights: bad input is a 400', async () => {
  const replay = make();
  for (const bad of [{ date: 'someday' }, { types: 'dunks' }, { team: 'XYZ' }, { minYards: 'far' }, { sort: 'random' }, { minConfidence: 3 }]) {
    await assert.rejects(replay.highlights(bad), (err) => err.status === 400, JSON.stringify(bad));
  }
});

test('getPlay, findPlays, listClips', async () => {
  const replay = make();
  const one = await replay.getPlay(`${IDS.CIN_CLE}476`);
  assert.equal(one.play.description, 'Shedeur Sanders 66-yard TD pass to KC Concepcion');
  assert.ok(one.play.clips.length >= 2);
  await assert.rejects(replay.getPlay(`${IDS.CIN_CLE}999`), (err) => err.status === 404);
  await assert.rejects(replay.getPlay('abc'), (err) => err.status === 400);

  const found = await replay.findPlays({ query: 'Concepcion 66 yard touchdown' });
  assert.equal(found.results[0].description, 'Shedeur Sanders 66-yard TD pass to KC Concepcion');
  const pick = await replay.findPlays({ query: 'McKinney interception' });
  assert.equal(pick.results[0].description, 'X.McKinney intercepts Spencer Rattler');
  await assert.rejects(replay.findPlays({ query: ' ' }), (err) => err.status === 400);

  const clips = await replay.listClips({});
  assert.equal(clips.total, 14, '11 YouTube + 3 unexpired ESPN NFL clips');
  assert.equal(clips.clips.find((c) => c.id === 'youtube:td66aaaaaaa').matchedPlay.id, `${IDS.CIN_CLE}476`);
});

test('games for a date or a game id; pregame games are skipped for clips', async () => {
  const calls = [];
  const replay = make({ http: fakeHttp({ calls }) });
  const data = await replay.games({ date: '2026-12-06' });
  assert.equal(data.games.length, 3);
  const nyg = await replay.highlights({ gameId: IDS.SF_NYG });
  assert.equal(nyg.plays.length, 0);
  assert.deepEqual(nyg.games.map((g) => g.id), [IDS.SF_NYG]);
  // Clip feeds are only fetched for teams whose games have started.
  assert.ok(!calls.some((u) => u.includes('UCeIOarQkwmGhimim9cDUTng')), 'no 49ers feed for a pregame game');
  assert.ok(calls.some((u) => u.includes('UCQQQO7Kdo0cu9iEb19qOoYA')), 'Browns feed fetched');
});

test('the clip store keeps clips that scrolled out of the RSS feed', async () => {
  const store = createClipStore({ file: null });
  store.upsert(parseRss((await import('./fixtures/nfl.js')).nflFeed()));
  assert.equal(store.size, 8);
  assert.equal(store.upsert(parseRss((await import('./fixtures/nfl.js')).nflFeed())), 0, 'no duplicates');
  assert.equal(store.query({ from: '2026-12-06T18:30:00Z', to: '2026-12-06T18:40:00Z' }).length, 2);
});

test('dates are US Eastern', () => {
  assert.equal(etDate(new Date('2026-12-07T03:30:00Z')), '20261206', '10:30pm ET Sunday is still Sunday');
  assert.equal(normalizeDate('2026-12-03'), '20261203');
  assert.equal(normalizeDate('yesterday', NOW), '20261205');
  assert.throws(() => normalizeDate('12/06/2026'), (err) => err.status === 400);
});
