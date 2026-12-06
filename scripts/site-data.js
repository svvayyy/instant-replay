#!/usr/bin/env node
// Builds the data file behind the "big plays" section of the site: this week's big
// plays that have a clip. GitHub Actions runs it on a schedule during games (see
// .github/workflows/pages.yml); you can also run it locally.
//
//   node scripts/site-data.js --out site/data/latest.json [--previous file] [--store clips.json]
//
// --previous  the last snapshot. Clips it had that have since scrolled out of the
//             sources' feeds are carried over, so the page doesn't lose them.
// --store     clip cache file (keeps every clip seen between runs).
// Prints changed=true|false (also to $GITHUB_OUTPUT) so the workflow can skip
// deploying when nothing moved.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { etDate, parseEvent } from '../src/espn.js';
import { checkEmbeddable, createClipStore, createHttp, createReplay } from '../src/index.js';

const SCOREBOARD = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard';
const TYPES = 'td,long,turnover,return,safety,blocked,fg';
const MIN_CONFIDENCE = 0.6; // public showcase: medium and high matches only
const MAX_CLIPS_PER_PLAY = 3;
const HOUR = 3_600_000;
const SITE_URL = process.env.SITE_URL || 'https://svvayyy.github.io/instant-replay/';
const KEEP_TAGS = new Set(['td', 'int', 'fumble_lost', 'turnover', 'sack', 'safety', 'blocked', 'return', 'fg_good', 'two_point']);

const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const outFile = opt('out', 'site/data/latest.json');
const previousFile = opt('previous', outFile);
const storeFile = opt('store', null);
const log = (m) => process.stderr.write(`[site-data] ${m}\n`);

function readJson(file) {
  try {
    return file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  } catch (err) {
    log(`could not read ${file}: ${err.message}`);
    return null;
  }
}

function weekLabel(type, week) {
  if (type === 1) return `Preseason Week ${week}`;
  if (type === 3) return { 1: 'Wild Card Round', 2: 'Divisional Round', 3: 'Conference Championships', 4: 'Pro Bowl', 5: 'Super Bowl' }[week] ?? `Playoffs Week ${week}`;
  return `Week ${week}`;
}

/** One week of games from ESPN's scoreboard (the current week when no query is given). */
async function loadWeek(http, query = '') {
  const data = await http.json(`${SCOREBOARD}${query}`, { ttlMs: 20_000 });
  const season = { year: data?.season?.year ?? null, type: data?.season?.type ?? null };
  const week = data?.week?.number ?? null;
  const games = (data?.events || []).map((e) => parseEvent(e, week));
  return { season, week, games };
}

function previousWeekQuery({ season, week }) {
  if (week > 1) return `?seasontype=${season.type}&week=${week - 1}&dates=${season.year}`;
  if (season.type === 3) return `?seasontype=2&week=18&dates=${season.year}`;
  return null; // start of the preseason or regular season: nothing earlier worth showing
}

const sameWeek = (a, b) => a && b && a.season?.year === b.season?.year && a.season?.type === b.season?.type && a.week === b.week;

function compactClip(c) {
  const out = {
    id: c.id,
    source: c.source,
    channel: c.channel,
    title: c.title,
    url: c.url,
    embedUrl: c.embedUrl ?? null,
    thumbnail: c.source === 'youtube' ? c.thumbnail : null, // never hotlink other sites' media
    publishedAt: c.publishedAt,
    confidence: c.confidence,
    label: c.label,
    exact: Boolean(c.exact),
    reasons: (c.reasons || []).slice(0, 4),
  };
  if (typeof c.embeddable === 'boolean') out.embeddable = c.embeddable;
  if (c.expiresAt) out.expiresAt = c.expiresAt;
  return out;
}

/** The player the play is about: who scored, picked it off, made the sack... */
function starOf(p) {
  const t = new Set(p.tags || []);
  const order = t.has('td') && t.has('int') ? ['interceptor']
    : t.has('td') && t.has('fumble_lost') ? ['recoverer', 'forcer']
    : t.has('return') ? ['returner']
    : t.has('int') ? ['interceptor']
    : t.has('fumble_lost') ? ['forcer', 'recoverer']
    : t.has('sack') || t.has('safety') ? ['sacker']
    : t.has('blocked') ? ['blocker']
    : p.kind === 'fg' ? ['kicker']
    : ['receiver', 'rusher', 'passer'];
  for (const role of order) {
    const pl = (p.players || []).find((x) => x.role === role && /^\d+$/.test(String(x.id || '')));
    if (pl) return { id: String(pl.id), name: pl.name, team: pl.team ?? null };
  }
  return null;
}

function compactGame(g) {
  return {
    id: g.id,
    shortName: g.shortName,
    start: g.start,
    state: g.state,
    detail: g.detail,
    away: { abbr: g.away.abbr, name: g.away.name, score: g.away.score, color: g.away.color ?? null },
    home: { abbr: g.home.abbr, name: g.home.name, score: g.home.score, color: g.home.color ?? null },
  };
}

function sortClips(clips) {
  return clips
    .sort((a, b) => Number(b.exact) - Number(a.exact) || b.confidence - a.confidence || Date.parse(a.publishedAt) - Date.parse(b.publishedAt))
    .slice(0, MAX_CLIPS_PER_PLAY);
}

const notExpired = (c, now) => !c.expiresAt || Date.parse(c.expiresAt) > now;

function fingerprint(snapshot) {
  if (!snapshot) return '';
  const { generatedAt, ...rest } = snapshot;
  return JSON.stringify(rest);
}

function finish(snapshot, previous) {
  const changed = fingerprint(snapshot) !== fingerprint(previous);
  // Always write what should be live, so a deploy never ships an older file.
  const effective = changed ? snapshot : previous;
  if (effective) {
    mkdirSync(dirname(outFile), { recursive: true });
    writeFileSync(outFile, `${JSON.stringify(effective)}\n`);
  }
  const line = `changed=${changed}`;
  console.log(line);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${line}\n`);
  if (snapshot) log(`${snapshot.label}: ${snapshot.plays.length} plays with clips (${snapshot.totals.clips} clips) from ${snapshot.games.filter((g) => g.state !== 'pre').length} games`);
}

async function main() {
  const now = Date.now();
  const previous = readJson(previousFile);
  const http = createHttp();
  const store = createClipStore({ file: storeFile, log });
  const replay = createReplay({ http, store, log });

  // The current week, or last week if nothing has kicked off yet.
  let wk = await loadWeek(http);
  if (!wk.games.some((g) => g.state !== 'pre')) {
    const q = previousWeekQuery(wk);
    if (q) wk = await loadWeek(http, q);
  }
  const started = wk.games.filter((g) => g.state !== 'pre');
  if (!started.length) {
    log('no games have started this week or last week; keeping the previous snapshot');
    return finish(previous, previous);
  }

  // Between game days there's nothing new to find: just drop expired ESPN clips.
  const live = started.some((g) => g.state === 'in');
  const lastStart = Math.max(...started.map((g) => Date.parse(g.start)).filter(Number.isFinite));
  if (!live && now - lastStart > 10 * HOUR && sameWeek(previous, wk)) {
    const plays = previous.plays
      .map((p) => ({ ...p, clips: p.clips.filter((c) => notExpired(c, now)) }))
      .filter((p) => p.clips.length);
    const kept = { ...previous, plays, totals: { ...previous.totals, withClips: plays.length, clips: plays.reduce((n, p) => n + p.clips.length, 0) } };
    log('no game today since 10+ hours; only pruning expired clips');
    return finish({ ...kept, generatedAt: new Date(now).toISOString() }, previous);
  }

  // Highlights for every game day in the week (Thursday, Sunday, Monday...).
  const weekGameIds = new Set(wk.games.map((g) => g.id));
  const days = [...new Set(started.map((g) => etDate(new Date(g.start))))].sort();
  const plays = [];
  const considered = new Set(); // every clip this run could still see, matched or not
  const games = new Map(wk.games.map((g) => [g.id, g]));
  for (const date of days) {
    for (const c of (await replay.listClips({ date })).clips) considered.add(c.id);
    const res = await replay.highlights({ date, types: TYPES, minConfidence: MIN_CONFIDENCE, limit: 1000 });
    for (const g of res.games) if (weekGameIds.has(g.id)) games.set(g.id, g);
    for (const p of res.plays) if (weekGameIds.has(p.gameId)) plays.push(p);
    for (const s of res.sources.filter((x) => !x.ok)) log(`source failed: ${s.channel ?? s.game}: ${s.error}`);
  }

  const byId = new Map(
    plays.map((p) => [
      p.id,
      {
        id: p.id,
        gameId: p.gameId,
        game: p.game,
        period: p.period,
        clock: p.clock,
        wallclock: p.wallclock,
        offense: p.offense,
        defense: p.defense,
        description: p.description,
        star: starOf(p),
        kind: p.kind,
        tags: p.tags.filter((t) => KEEP_TAGS.has(t)),
        categories: p.categories,
        yards: p.yards,
        kickDistance: p.kickDistance,
        impact: p.impact,
        clips: p.clips.map(compactClip),
      },
    ]),
  );

  // Carry over clips the last snapshot had that have since dropped out of every feed.
  // Clips still visible were re-judged this run, so a rejected match stays rejected.
  if (sameWeek(previous, wk)) {
    for (const p of previous.plays || []) {
      const target = byId.get(p.id);
      if (!target) continue;
      for (const c of p.clips || []) if (!considered.has(c.id) && notExpired(c, now)) target.clips.push(c);
    }
  }

  const withClips = [...byId.values()].map((p) => ({ ...p, clips: sortClips(p.clips) })).filter((p) => p.clips.length);

  // Can each YouTube clip play on the site? The NFL and some teams block other websites.
  // Known answers carry over from the last snapshot; new clips get checked once.
  const known = new Map();
  for (const p of previous?.plays || []) for (const c of p.clips || []) if (typeof c.embeddable === 'boolean') known.set(c.id, c.embeddable);
  const toCheck = [];
  for (const p of withClips) {
    for (const c of p.clips) {
      if (c.source !== 'youtube') continue;
      if (typeof c.embeddable !== 'boolean' && known.has(c.id)) c.embeddable = known.get(c.id);
      if (typeof c.embeddable !== 'boolean') toCheck.push(c);
    }
  }
  const queue = [...toCheck];
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const ok = await checkEmbeddable(http, c.id.split(':')[1], { referer: SITE_URL });
      if (ok === null) continue;
      c.embeddable = ok;
      if (store.get(c.id)) store.upsert([{ id: c.id, embeddable: ok }]);
    }
  }));
  if (toCheck.length) log(`checked ${toCheck.length} YouTube clip(s) for embedding: ${toCheck.filter((c) => c.embeddable === false).length} blocked`);
  withClips.sort((a, b) => Date.parse(a.wallclock) - Date.parse(b.wallclock) || a.id.localeCompare(b.id));

  const snapshot = {
    version: 1,
    generatedAt: new Date(now).toISOString(),
    season: wk.season,
    week: wk.week,
    label: weekLabel(wk.season.type, wk.week),
    games: [...games.values()].map(compactGame).sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || a.id.localeCompare(b.id)),
    plays: withClips,
    totals: { plays: byId.size, withClips: withClips.length, clips: withClips.reduce((n, p) => n + p.clips.length, 0) },
  };
  store.flush();
  return finish(snapshot, previous);
}

main().catch((err) => {
  log(`failed: ${err.stack || err.message}`);
  process.exitCode = 1;
});
