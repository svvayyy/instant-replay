import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClipStore, createReplay } from '../src/index.js';
import { parseEspnClips } from '../src/sources/espn-clips.js';
import { IDS, NOW, espnClipsFeed, fakeHttp } from './fixtures/nfl.js';

test('parseEspnClips keeps NFL clips with safe espn.com links only', () => {
  const clips = parseEspnClips(espnClipsFeed());
  assert.deepEqual(clips.map((c) => c.videoId), ['50700001', '50700002', '50700003', '50700004']);
  const td = clips[1];
  assert.equal(td.url, 'https://www.espn.com/video/clip/_/id/50700002/slug');
  assert.equal(td.embedUrl, null);
  assert.deepEqual(td.playIds, [`${IDS.CIN_CLE}476`]);
  assert.ok(!JSON.stringify(clips).includes('raw.mp4'), 'raw video files are never kept');
});

test('ESPN clips attach to their exact play, expired ones are dropped', async () => {
  const replay = createReplay({ http: fakeHttp(), store: createClipStore({ file: null }), youtubeApiKey: null, log: () => {}, now: () => NOW });
  const data = await replay.highlights({ types: 'all', minConfidence: 0 });
  const td = data.plays.find((p) => p.id === `${IDS.CIN_CLE}476`);
  const espn = td.clips.find((c) => c.source === 'espn');
  assert.equal(espn.exact, true);
  assert.equal(espn.confidence, 1);
  assert.deepEqual(espn.reasons, ['exact play id from ESPN']);
  assert.equal(td.clips[0].id, espn.id, 'exact matches sort first');

  const fumble = data.plays.find((p) => p.id === `${IDS.CIN_CLE}101`);
  assert.equal(fumble.clips[0].title, 'Live on CBS: Quincy Williams forces Samaje Perine fumble');

  const all = data.plays.flatMap((p) => p.clips.map((c) => c.id));
  assert.ok(!all.includes('espn:50700004'), 'expired clip is not returned');
  assert.ok(!all.includes('espn:50700003'), 'non-play clip is not attached to a play');
  assert.ok(data.sources.some((s) => s.source === 'espn-clips' && s.ok));
});
