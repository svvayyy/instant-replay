#!/usr/bin/env node
// Live check against real ESPN + YouTube data (not part of `npm test`).
// Prints every highlight play with its best clip, then every clip that was NOT
// matched, so you can eyeball both precision and coverage.
//
//   node scripts/smoke.js                 # today
//   node scripts/smoke.js --date 2026-12-03
//   node scripts/smoke.js --types all --min-confidence 0.35

import { createReplay, createClipStore } from '../src/index.js';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

const replay = createReplay({ store: createClipStore({ file: opt('store', null) }) });
const started = Date.now();
const res = await replay.highlights({
  date: opt('date'),
  week: opt('week'),
  types: opt('types'),
  minConfidence: opt('min-confidence', 0.5),
});

for (const g of res.games) {
  console.log(`\n${g.shortName}  ${g.away.score ?? ''}-${g.home.score ?? ''}  (${g.detail})`);
  for (const p of res.plays.filter((x) => x.gameId === g.id)) {
    const c = p.clips[0];
    console.log(`  Q${p.period} ${p.clock?.padStart(5)}  ${p.description}  [${p.categories.join(',')}]`);
    if (c) console.log(`      ▶ ${c.label.padEnd(6)} ${c.confidence.toFixed(2)}  ${c.channel}: "${c.title}"  ${c.url}`);
    else console.log('      · no clip yet');
  }
  for (const v of g.highlightVideos) console.log(`  ▶ game highlights: "${v.title}" ${v.url}`);
}

const clips = await replay.listClips({ date: opt('date'), week: opt('week') });
const unmatched = clips.clips.filter((c) => !c.matchedPlay);
console.log(`\n${res.withClips}/${res.total} highlight plays have a clip. ${clips.total - unmatched.length}/${clips.total} clips matched to a play.`);
console.log('\nUnmatched clips (newest first):');
for (const c of unmatched.slice(0, 60)) console.log(`  ${c.publishedAt?.slice(11, 16)}  ${c.channel}: ${c.title}`);
console.log('\nSources:', res.sources.map((s) => `${s.channel ?? s.game}:${s.ok ? s.clips : 'ERR ' + s.error}`).join('  '));
if (res.notes.length) console.log('Notes:', res.notes.join(' '));
console.log(`(${Date.now() - started} ms)`);
