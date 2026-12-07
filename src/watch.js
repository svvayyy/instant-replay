// `instant-replay watch`: checks for new big plays about every minute while games are
// on (every few minutes otherwise) and reports each one as it happens: the play first,
// then its clip when it shows up, then a correction if a play gets overturned.
//
// Each event is printed as one line (text or JSON) and can be POSTed to webhooks. What
// was already reported lives in a small state file, so a restart never repeats alerts.
// Webhook deliveries that fail are kept in that file and retried (at least once
// delivery; every event has a stable `id` so a receiver can drop repeats).

import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { USER_AGENT } from './http.js';
import { parsePlayers, playersKey, resolvePlayers } from './players.js';
import { shortHash, sleep as defaultSleep } from './util.js';

const FORMATS = new Set(['text', 'json', 'compact']);
const WEBHOOK_FORMATS = new Set(['json', 'discord', 'slack']);
const RESOLVE_EVERY_MS = 6 * 3_600_000;
const OUTBOX_MAX = 200;
const OUTBOX_MAX_ATTEMPTS = 10;
const OUTBOX_MAX_AGE_MS = 6 * 3_600_000;

export function defaultStateDir() {
  const base = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(base, 'instant-replay');
}

/** Players from a file: one per line, "#" starts a comment. */
export function readPlayersFile(path) {
  return readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter(Boolean);
}

function loadState(path) {
  try {
    const data = JSON.parse(readFileSync(path, 'utf8'));
    return data && data.version === 1 && typeof data.cursor === 'string' ? data : null;
  } catch {
    return null;
  }
}

function saveState(path, state) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 }); // may hold webhook payloads
  renameSync(tmp, path);
}

/** Webhook URLs carry secrets (Slack and Discord put them in the path): log "#2 (hooks.slack.com)" only. */
function hookName(urls, i) {
  let host = '?';
  try {
    host = new URL(urls[i]).host;
  } catch {}
  return `webhook #${i + 1} (${host})`;
}

function compactGame(g) {
  if (!g) return null;
  return { id: g.id, shortName: g.shortName, state: g.state, detail: g.detail, away: { abbr: g.away.abbr, score: g.away.score }, home: { abbr: g.home.abbr, score: g.home.score } };
}

/** Turns a cursor result from highlights() into events: plays (in order), then corrections. */
export function eventsFrom(res) {
  const gameById = new Map(res.games.map((g) => [g.id, g]));
  const events = [];
  // Unique per transition (a play reinstated later is a new event), stable across retries.
  const id = (type, playId, extra) => `${type}:${playId}${extra ? `:${extra}` : ''}@${res.generatedAt}`;
  for (const p of res.plays) {
    const type = p.change === 'clip' ? 'clip' : 'play';
    events.push({
      type,
      id: id(type, p.id, type === 'clip' ? p.clips[0]?.id : ''),
      alert: p.alert,
      at: res.generatedAt,
      playId: p.id,
      game: compactGame(gameById.get(p.gameId)),
      clip: p.clips[0] ?? null,
      players: p.matched ?? [],
      play: p,
    });
  }
  for (const c of res.corrections) {
    events.push({
      type: 'correction',
      id: id('correction', c.playId, `${c.reason}:${c.play?.description ?? ''}`),
      alert: c.alert,
      at: res.generatedAt,
      playId: c.playId,
      reason: c.reason,
      game: compactGame(gameById.get(c.gameId)),
      clip: c.play?.clips?.[0] ?? null,
      players: [],
      play: c.play,
    });
  }
  return events;
}

/** One output line for an event. */
export function formatEvent(ev, format) {
  if (format === 'json') return JSON.stringify(ev);
  if (format === 'compact') return JSON.stringify({ type: ev.type, alert: ev.alert, playId: ev.playId, gameId: ev.game?.id ?? null, url: ev.clip?.url ?? null });
  return `${ev.type.toUpperCase()} ${ev.alert.replace(/\s*\n\s*/g, ' ')}`;
}

export function webhookBody(ev, format) {
  if (format === 'discord') return { content: ev.alert };
  if (format === 'slack') return { text: ev.alert };
  return { ...ev, text: ev.alert, content: ev.alert };
}

/** One delivery attempt: { ok } or { ok: false, retry, retryAfterMs }. */
async function postOnce(url, body, name, { fetchImpl, log }) {
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': USER_AGENT },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { ok: true };
    log(`${name} answered HTTP ${res.status}`);
    const header = res.headers?.get?.('retry-after');
    let retryAfterMs = null;
    if (header) {
      const secs = Number(header);
      retryAfterMs = Number.isFinite(secs) ? secs * 1000 : Date.parse(header) - Date.now(); // seconds or an HTTP date
      if (!(retryAfterMs > 0)) retryAfterMs = null;
      else retryAfterMs = Math.min(retryAfterMs, 6 * 3_600_000);
    }
    return { ok: false, retry: res.status >= 500 || res.status === 429 || res.status === 408, retryAfterMs };
  } catch (err) {
    log(`${name} failed: ${err.name === 'TimeoutError' ? 'timed out' : 'network error'}`);
    return { ok: false, retry: true, retryAfterMs: null };
  }
}

const backoffMs = (attempts) => Math.min(15 * 60_000, 30_000 * 2 ** Math.max(0, attempts - 1));

function describe(r) {
  if (r.kind === 'dst') return `${r.raw}: ${r.matches[0].name}`;
  if (!r.matches.length) return `${r.raw}: not found on any NFL roster (check the spelling); matching by name in every game`;
  const list = r.matches.map((m) => `${m.name} (${m.team}${m.position ? ` ${m.position}` : ''}, id ${m.id})`).join(', ');
  return `${r.raw}: ${r.matches.length > 1 ? `more than one player: ${list}. Use a full name or an id to pick one` : list}`;
}

/**
 * Runs the watch loop until `signal` aborts (or after one check with `once`).
 *
 * options: players | playersFile, types, minYards, minConfidence, onlyWithClips,
 *   interval (s, while games are live), idleInterval (s, otherwise), webhooks [], webhookFormat,
 *   format (text|json|compact), statePath, backlog, once, out(line), log(msg), sleep, signal, now
 */
export async function runWatch({
  replay,
  http,
  players,
  playersFile,
  types,
  minYards,
  minConfidence,
  onlyWithClips,
  interval = 60,
  idleInterval = 300,
  webhooks = [],
  webhookFormat = 'json',
  format = 'text',
  statePath,
  backlog = false,
  once = false,
  out = (line) => process.stdout.write(`${line}\n`),
  log = (msg) => process.stderr.write(`[instant-replay watch] ${msg}\n`),
  sleep = defaultSleep,
  signal,
  now = () => Date.now(),
  fetchImpl = globalThis.fetch,
}) {
  if (!FORMATS.has(format)) throw new Error(`--format must be text, json or compact`);
  if (!WEBHOOK_FORMATS.has(webhookFormat)) throw new Error(`--webhook-format must be json, discord or slack`);
  webhooks.forEach((url, i) => {
    if (!/^https?:\/\//i.test(url)) throw new Error(`Webhook #${i + 1} must be an http(s) URL`);
  });
  const destOf = (url) => shortHash(`hook:${url}`);
  if (!(interval >= 10) || !(idleInterval >= interval)) throw new Error('--interval must be at least 10 seconds and --idle-interval at least --interval');

  let entries = [];
  let teams = null;
  let resolvedAt = 0;
  let filesMtime = 0;
  let key = null;
  let path = null;
  let cursor = null;
  let outbox = [];
  let failures = 0;

  const currentPlayers = () => {
    if (!playersFile) return players;
    const mtime = statSync(playersFile).mtimeMs;
    if (mtime !== filesMtime) {
      filesMtime = mtime;
      return readPlayersFile(playersFile);
    }
    return null; // unchanged
  };

  let query = [];
  async function refreshFilter(list) {
    entries = parsePlayers(list);
    query = entries.map((e) => e.raw);
    teams = null;
    if (entries.length && http) {
      try {
        const { resolved, failedTeams } = await resolvePlayers(http, entries);
        for (const r of resolved) log(describe(r));
        if (failedTeams.length) log(`couldn't load rosters for ${failedTeams.join(', ')}; checking every game`);
        else if (resolved.every((r) => r.matches.length)) teams = [...new Set(resolved.flatMap((r) => r.matches.map((m) => m.team)))].sort();
        // A name that's on exactly one roster gets pinned to that team, so a play where ESPN
        // only gave initials ("J.Allen") can't be someone else's. Only with every roster loaded.
        if (!failedTeams.length) query = resolved.map((r) => (r.kind === 'name' && !r.team && r.matches.length === 1 ? `${r.matches[0].name} (${r.matches[0].team})` : r.raw));
      } catch (err) {
        log(`couldn't look players up (${err.message}); checking every game`);
      }
    }
    resolvedAt = now();
    const nextKey = shortHash(JSON.stringify([playersKey(entries), types ?? null, minYards ?? null, minConfidence ?? null, Boolean(onlyWithClips)]));
    if (nextKey !== key) {
      key = nextKey;
      path = statePath || join(defaultStateDir(), `watch-${key}.json`);
      const saved = loadState(path);
      cursor = saved?.key === key ? saved.cursor : backlog ? 'start' : 'now';
      // Pending webhook deliveries survive filter changes: they're for things already reported.
      if (Array.isArray(saved?.outbox)) outbox = [...outbox, ...saved.outbox.filter((o) => !outbox.some((x) => x.id === o.id && x.dest === o.dest))];
      log(`watching ${entries.length ? entries.map((e) => e.raw).join(', ') : 'every game'}${teams ? ` (games with ${teams.join(', ')})` : ''}; ${cursor === 'now' ? 'starting from now' : cursor === 'start' ? 'including plays that already happened' : 'picking up where it left off'}`);
    }
  }

  async function deliverOutbox(items) {
    const keep = [];
    const blocked = new Set(); // destinations where an earlier item is still waiting
    for (const item of items) {
      const i = webhooks.findIndex((url) => destOf(url) === item.dest);
      if (i < 0) continue; // that webhook isn't configured anymore
      if (blocked.has(item.dest) || item.next > now()) {
        blocked.add(item.dest);
        keep.push(item);
        continue;
      }
      const sent = await postOnce(webhooks[i], item.body, hookName(webhooks, i), { fetchImpl, log });
      if (sent.ok) continue;
      const attempts = item.attempts + 1;
      if (!sent.retry || attempts >= OUTBOX_MAX_ATTEMPTS || now() - item.first > OUTBOX_MAX_AGE_MS) {
        log(`giving up on ${item.id} for ${hookName(webhooks, i)} after ${attempts} tries`);
        continue;
      }
      blocked.add(item.dest);
      keep.push({ ...item, attempts, next: now() + (sent.retryAfterMs ?? backoffMs(attempts)) });
    }
    return keep;
  }

  await refreshFilter(playersFile ? currentPlayers() : players);

  for (;;) {
    let delay = idleInterval;
    try {
      if (playersFile) {
        const changed = currentPlayers();
        if (changed) await refreshFilter(changed);
      }
      if (now() - resolvedAt > RESOLVE_EVERY_MS) await refreshFilter(playersFile ? readPlayersFile(playersFile) : players);

      // Retry webhook deliveries that failed before.
      outbox = await deliverOutbox(outbox);

      const res = await replay.highlights({ players: query, types, minYards, minConfidence, onlyWithClips, teams, cursor, limit: 25 });
      const events = eventsFrom(res);
      for (const ev of events) out(formatEvent(ev, format));
      for (const ev of events) {
        for (let i = 0; i < webhooks.length; i++) {
          const body = webhookBody(ev, webhookFormat);
          const dest = destOf(webhooks[i]);
          // Keep order per webhook: if earlier events are still waiting, queue behind them.
          const waiting = outbox.filter((o) => o.dest === dest);
          if (waiting.length) {
            outbox.push({ dest, id: ev.id, body, attempts: 0, first: now(), next: Math.max(...waiting.map((o) => o.next)) });
            continue;
          }
          const sent = await postOnce(webhooks[i], body, hookName(webhooks, i), { fetchImpl, log });
          if (!sent.ok && sent.retry) outbox.push({ dest, id: ev.id, body, attempts: 1, first: now(), next: now() + (sent.retryAfterMs ?? backoffMs(1)) });
        }
      }
      if (outbox.length > OUTBOX_MAX) {
        log(`dropping ${outbox.length - OUTBOX_MAX} old webhook deliveries that kept failing`);
        outbox = outbox.slice(-OUTBOX_MAX);
      }
      // Save first: if this fails, the same events come again next time rather than never.
      saveState(path, { version: 1, key, cursor: res.cursor, outbox, updatedAt: new Date(now()).toISOString() });
      cursor = res.cursor;
      failures = 0;

      // Every `interval` while a game is on, otherwise wake up for the next kickoff.
      const t = now();
      const live = res.games.some((g) => g.state === 'in');
      const kickoffs = res.games.filter((g) => g.state === 'pre').map((g) => Date.parse(g.start)).filter(Number.isFinite);
      delay = live ? interval : idleInterval;
      if (!live && kickoffs.length) delay = Math.max(interval, Math.min(idleInterval, (Math.min(...kickoffs) - t) / 1000));
      if (outbox.length) delay = Math.min(delay, Math.max(5, (Math.min(...outbox.map((o) => o.next)) - t) / 1000));
      if (res.more) delay = 1;
    } catch (err) {
      failures += 1;
      log(`check failed: ${err.message}`);
      if (once) throw err; // so cron and scripts see a failed run
      if (err.code === 'CURSOR_INVALID') {
        cursor = 'now'; // a damaged state file: start over instead of stopping
        failures = 0;
      } else if (err.status === 400) throw err; // bad filters won't fix themselves
      delay = Math.min(idleInterval, interval * 2 ** Math.min(failures, 4));
    }
    if (once || signal?.aborted) return { cursor, statePath: path };
    await sleep(delay * 1000, signal);
    if (signal?.aborted) return { cursor, statePath: path };
  }
}
