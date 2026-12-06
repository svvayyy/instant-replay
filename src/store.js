// Remembers every clip we've seen in a small JSON file, so clips that have scrolled
// out of a channel's RSS feed (15 newest only) can still be matched later.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export function defaultStorePath() {
  if (process.env.INSTANT_REPLAY_STORE) return process.env.INSTANT_REPLAY_STORE;
  const base = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(base, 'instant-replay', 'clips.json');
}

/**
 * @param {object} opts
 * @param {string|null} opts.file  JSON file path; null keeps clips in memory only.
 * @param {number} opts.keepDays   Clips older than this are dropped on save.
 */
export function createClipStore({ file = defaultStorePath(), keepDays = 45, log = () => {} } = {}) {
  const clips = new Map();
  let dirty = false;
  let timer = null;

  if (file) {
    try {
      const data = JSON.parse(readFileSync(file, 'utf8'));
      for (const c of data.clips || []) if (c && typeof c.id === 'string') clips.set(c.id, c);
    } catch (err) {
      if (err.code !== 'ENOENT') log(`clip store: could not read ${file}: ${err.message}`);
    }
  }

  // Short-lived CLI runs exit before the debounce timer fires; save on the way out.
  if (file) process.once('beforeExit', () => save());

  function save() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!file || !dirty) return;
    const cutoff = Date.now() - keepDays * 86_400_000;
    for (const [id, c] of clips) {
      if (c.publishedAt && new Date(c.publishedAt).getTime() < cutoff) clips.delete(id);
    }
    try {
      mkdirSync(dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify({ version: 1, savedAt: new Date().toISOString(), clips: [...clips.values()] }));
      renameSync(tmp, file);
      dirty = false;
    } catch (err) {
      log(`clip store: could not write ${file}: ${err.message}`);
    }
  }

  return {
    file,
    /** Add or refresh clips. Returns how many were new. */
    upsert(list) {
      let added = 0;
      let changed = false;
      const now = new Date().toISOString();
      for (const c of list) {
        if (!c?.id) continue;
        const prev = clips.get(c.id);
        if (!prev) added++;
        const next = { ...prev, ...c, firstSeenAt: prev?.firstSeenAt ?? now };
        if (!prev || prev.title !== next.title || prev.publishedAt !== next.publishedAt || prev.expiresAt !== next.expiresAt || prev.embeddable !== next.embeddable) changed = true;
        clips.set(c.id, next);
      }
      if (changed) {
        dirty = true;
        if (file && !timer) {
          timer = setTimeout(save, 1500);
          timer.unref?.();
        }
      }
      return added;
    },
    /** Clips published inside [from, to]. */
    query({ from, to } = {}) {
      const lo = from ? new Date(from).getTime() : -Infinity;
      const hi = to ? new Date(to).getTime() : Infinity;
      return [...clips.values()].filter((c) => {
        const t = c.publishedAt ? new Date(c.publishedAt).getTime() : NaN;
        return Number.isFinite(t) && t >= lo && t <= hi;
      });
    },
    get(id) {
      return clips.get(id) ?? null;
    },
    get size() {
      return clips.size;
    },
    flush() {
      if (timer) clearTimeout(timer);
      save();
    },
  };
}
