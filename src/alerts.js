// Ready-to-send alert messages: one short line plus a link, no markdown, so they work
// as texts, chat messages and webhook payloads.

import { starOf } from './plays.js';

function when(play) {
  const p = play.period;
  const q = !p ? '' : p <= 4 ? `Q${p}` : p === 5 ? 'OT' : `${p - 4}OT`;
  return [q, play.clock].filter(Boolean).join(' ');
}

function where(play, game) {
  return [game?.shortName ?? play.game, when(play)].filter(Boolean).join(', ');
}

function scoreLine(play, game) {
  if (!game?.away?.abbr || !game?.home?.abbr || play.score?.away == null || play.score?.home == null) return '';
  return `${game.away.abbr} ${play.score.away}, ${game.home.abbr} ${play.score.home}`;
}

function emoji(play) {
  const t = new Set(play.tags || []);
  if (t.has('td')) return '🏈';
  if (t.has('turnover')) return '🔄';
  if (t.has('safety') || t.has('sack')) return '💥';
  if (play.kind === 'fg') return '🎯';
  return '⚡';
}

/** Short name for a play, kept in cursors so a later correction can say what it's about. */
export function playLabel(play) {
  const star = starOf(play);
  const who = star?.name ?? play.players?.[0]?.name ?? 'A play';
  const t = new Set(play.tags || []);
  const what = t.has('td') ? 'TD'
    : t.has('int') ? 'interception'
    : t.has('fumble_lost') ? 'fumble'
    : t.has('safety') ? 'safety'
    : t.has('sack') ? 'sack'
    : play.kind === 'fg' ? 'field goal'
    : t.has('return') ? 'return'
    : play.kind === 'pass' ? 'catch'
    : play.kind === 'rush' ? 'run'
    : 'play';
  const yards = play.kind === 'fg' ? play.kickDistance : play.yards;
  const distance = yards > 0 && what !== 'sack' && what !== 'interception' ? `${yards}-yard ` : '';
  return `${who} ${distance}${what}`;
}

/** Message for a new play ('new') or for its clip arriving later ('clip'). */
export function playAlert(play, game, change = 'new') {
  const clip = play.clips?.[0];
  if (change === 'clip' && clip) return `▶️ Clip: ${play.description} (${where(play, game)})\n${clip.url}`;
  const score = scoreLine(play, game);
  const head = `${emoji(play)} ${play.description} (${where(play, game)})${score ? `. ${score}` : ''}`;
  return clip ? `${head}\n▶️ ${clip.url}` : head;
}

/** Message correcting something already sent. `play` is the play as it is now, if it still exists. */
export function correctionAlert(reason, label, play, game) {
  const about = `${label}${game?.shortName ? ` (${game.shortName})` : ''}`;
  switch (reason) {
    case 'changed':
      return `⚠️ Update: ${about} changed after review. It's now: ${play?.description ?? 'a different play'}.`;
    case 'nullified':
      return `⚠️ Update: ${about} was wiped out by a penalty.`;
    case 'clip_changed': {
      const clip = play?.clips?.[0];
      return clip
        ? `⚠️ Update: the clip sent for ${about} showed a different play. This is the right one:\n▶️ ${clip.url}`
        : `⚠️ Update: the clip sent for ${about} showed a different play. The right clip will follow when it shows up.`;
    }
    case 'removed':
    default:
      return `⚠️ Update: ${about} was taken off the play-by-play, so it was probably overturned.`;
  }
}
