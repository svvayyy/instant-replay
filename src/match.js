// Score how well a clip (title + hashtags + publish time) describes a play, then give
// each clip to the single play it fits best.
//
// Evidence, roughly in order of strength:
//   player last names (the receiver/runner/defender counts more than the QB)
//   yardage in the title ("66-YARD TD") vs the play's yards
//   play-type words (TD, pick, fumble, sack, field goal, return...)
//   team names / the channel's own team / matchup hashtags (#CINatCLE)
//   publish time shortly after the play happened
// Titles that name a team not in the game, or look like compilations, are penalized.

import { teamForChannel, teamsMentioned } from './teams.js';
import { clamp, compact, hasAny, hasPhrase, normalize, round } from './text.js';

const KEYWORDS = {
  td: ['td', 'tds', 'touchdown', 'touchdowns', 'to the house', 'house call', 'end zone', 'endzone', 'pylon', 'pick six', 'pick 6', 'paydirt', 'pay dirt', 'scores', 'six points'],
  int: ['int', 'interception', 'intercepted', 'intercepts', 'pick', 'picks', 'picked', 'picked off', 'pick six', 'pick 6'],
  fumble: ['fumble', 'fumbles', 'fumbled', 'forced fumble', 'strip', 'strips', 'stripped', 'scoop', 'punch out', 'punches it out', 'recovers'],
  sack: ['sack', 'sacks', 'sacked', 'strip sack'],
  fg: ['field goal', 'fg', 'kick is good', 'doink', 'yard boot'],
  ret: ['return', 'returns', 'returned', 'kick return', 'punt return', 'kickoff return'],
  safety: ['safety'],
  blocked: ['block', 'blocked', 'blocks'],
  score: ['on the board', 'take the lead', 'takes the lead', 'retake the lead', 'retakes the lead', 'ties it', 'tie it', 'ties the game', 'answer', 'answers', 'respond', 'responds', 'strike', 'strikes', 'strike first', 'score', 'scores'],
  pass: ['pass', 'throw', 'throws', 'threw', 'dime', 'dimes', 'catch', 'catches', 'grab', 'snag', 'snags', 'connects', 'finds', 'hookup', 'hook up', 'toss', 'deep ball', 'bomb', 'airs it out', 'one handed', 'reception'],
  rush: ['run', 'runs', 'rush', 'rushes', 'rushing', 'scamper', 'scampers', 'scramble', 'scrambles', 'keeps it', 'carries', 'rumbles', 'trudges', 'burst', 'bursts', 'breaks free', 'sneak', 'tush push'],
  // How far the play went, in words. A title that disagrees with the play's yards is a
  // different play: "squeezes in for the touchdown" is never the 40-yard run.
  short: ['squeezes in', 'squeeze in', 'squeezes into', 'punches it in', 'punch it in', 'punches in', 'plunge', 'plunges', 'sneak', 'sneaks', 'sneaks in', 'qb sneak', 'tush push', 'dives in', 'dives into', 'leaps in', 'leaps into', 'plows in', 'plows into', 'powers in', 'muscles in', 'bulldozes', 'pushes in', 'pushes into', 'falls in', 'goal line', 'goalline', 'from the 1', 'from the one', '1 yard out', 'one yard out', 'over the pile', 'over the top', 'breaks the plane', 'short yardage'],
  long: ['breaks free', 'breaks loose', 'breaks away', 'breakaway', 'races', 'outruns', 'outraces', 'goes the distance', 'takes it the distance', 'cannot be caught', 'cant be caught', 'house call', 'all the way', 'untouched', 'goes deep', 'deep ball', 'deep shot', 'bomb', 'sprints', 'zooms', 'long td', 'long touchdown', 'long run', 'big run', 'explosive'],
  compilation: ['highlights', 'top plays', 'so far', 'every catch', 'every touch', 'every snap', 'all his', 'mixtape', 'best of', 'best plays', 'every touchdown', 'every td', 'all touchdowns', 'full game', 'game recap', 'condensed game', 'mic d up', 'micd up', 'press conference', 'postgame', 'pregame', 'preview', 'all 22', 'reacts', 'reaction', 'reacting', 'interview', 'sits down', 'locker room', 'breaks down', 'film session'],
};

// Last names that are also everyday words. On their own they're weak evidence.
const COMMON_WORD_NAMES = new Set([
  'love', 'hill', 'white', 'young', 'price', 'golden', 'rice', 'king', 'little', 'bush', 'wood', 'house', 'field', 'fields',
  'street', 'best', 'strong', 'swift', 'hunt', 'frank', 'long', 'short', 'stone', 'bell', 'cook', 'wise', 'sharp', 'smart',
  'power', 'banks', 'hardy', 'page', 'case', 'chase', 'worthy', 'moore', 'brown', 'green', 'black', 'gray', 'grey', 'west',
  'north', 'hall', 'rush', 'pass', 'run', 'more', 'new', 'still', 'way', 'day', 'law', 'wade', 'pace', 'major', 'early',
  'jones', 'smith', 'johnson', 'williams', 'davis', 'allen', 'jackson', 'wilson', 'taylor', 'thomas', 'harris', 'martin',
]);

const analyzed = new WeakMap();

/** Parse a clip title (plus hashtags from its description) into matching features. */
export function analyzeText(title, description = '', channelId = null) {
  const hashtags = [...String(description).matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]);
  const text = `${title} ${hashtags.map((h) => `#${h}`).join(' ')}`;
  const norm = normalize(text.replace(/(\d),(\d{3})\b/g, '$1$2'));
  const padded = ` ${norm} `;
  const kw = {};
  for (const [k, list] of Object.entries(KEYWORDS)) kw[k] = hasAny(padded, list);
  // Teams tag single plays with #highlights, so only the title decides "compilation".
  kw.compilation = hasAny(` ${normalize(title)} `, KEYWORDS.compilation);
  if (/🏠|🏡/u.test(title)) kw.td = true;
  if (/🎙|🎤/u.test(title)) kw.compilation = true; // mic'd up, interviews
  if (/game highlights|highlights \|/i.test(title)) kw.gameHighlights = true;
  const yards = [...norm.matchAll(/\b(\d{1,3}) ?(?:yard|yards|yd|yds)\b/g)].map((m) => Number(m[1]));
  const channelTeam = channelId ? teamForChannel(channelId) : null;
  return {
    norm,
    padded,
    compactTags: [...String(title).matchAll(/#([\p{L}\p{N}_]+)/gu), ...hashtags.map((h) => [null, h])].map((m) => compact(m[1])),
    kw,
    yards,
    teams: teamsMentioned(norm, text),
    channelTeam,
    singlePlay: /#SinglePlay\b/i.test(description),
  };
}

function analyzeClip(clip) {
  let a = analyzed.get(clip);
  if (!a) {
    a = analyzeText(clip.title, clip.description, clip.channelId);
    analyzed.set(clip, a);
  }
  return a;
}

function nameHits(a, play) {
  const out = { primary: [], secondary: [], full: false, firstOnly: false, common: true };
  const seen = new Set();
  for (const p of play.players) {
    if (!p.lastKey || p.lastKey.length < 2) continue;
    const key = `${p.firstKey}|${p.lastKey}`;
    if (seen.has(key)) continue;
    const full = p.firstKey && (hasPhrase(a.padded, `${p.firstKey} ${p.lastKey}`) || a.compactTags.some((t) => t.includes(`${p.firstKey}${p.lastKey}`.replace(/ /g, ''))));
    const last = hasPhrase(a.padded, p.lastKey) || a.compactTags.some((t) => t === p.lastKey.replace(/ /g, ''));
    if (full || last) {
      seen.add(key);
      (p.primary ? out.primary : out.secondary).push(p);
      if (full) out.full = true;
      if (full || !COMMON_WORD_NAMES.has(p.lastKey)) out.common = false;
    } else if (p.primary && p.firstKey && p.firstKey.length >= (a.channelTeam ? 2 : 4) && hasPhrase(a.padded, p.firstKey)) {
      out.firstOnly = true;
    }
  }
  return out;
}

/**
 * Score one clip against one play. Returns { score: 0..1, reasons: [] }.
 * `useTime` is false when scoring a free-text query instead of a clip.
 */
export function scoreFeatures(a, play, game, { publishedAt = null, useTime = true, latestScoreId = null } = {}) {
  const reasons = [];
  let s = 0;
  const tags = new Set(play.tags);

  // "Bengals on the board" from the Bengals channel = the Bengals' most recent score.
  const latestScore = latestScoreId != null && latestScoreId === play.id;
  if (latestScore) {
    s += 0.25;
    reasons.push(`latest ${play.scoringTeam} score`);
  }

  // Players
  const n = nameHits(a, play);
  const hitCount = n.primary.length + n.secondary.length;
  if (n.primary.length) {
    const w = n.common ? 0.3 : 0.5;
    s += w;
    reasons.push(`names ${n.primary[0].name}`);
  } else if (n.secondary.length) {
    s += n.common ? 0.15 : 0.25;
    reasons.push(`names ${n.secondary[0].name} (QB/secondary)`);
  } else if (n.firstOnly) {
    s += 0.2;
    reasons.push('first name only');
  }
  if (hitCount >= 2) s += 0.15;
  if (n.full) s += 0.05;

  // Yardage
  const target = play.kind === 'fg' ? play.kickDistance : play.yards;
  let yardsExact = false;
  if (a.yards.length && target != null) {
    if (a.yards.includes(target)) {
      s += 0.3;
      yardsExact = true;
      reasons.push(`${target} yards`);
    } else if (a.yards.some((y) => Math.abs(y - target) <= 1)) {
      s += 0.15;
      reasons.push(`~${target} yards`);
    } else {
      s -= 0.25;
      reasons.push(`yardage differs (${a.yards.join('/')} vs ${target})`);
    }
  }

  // Play type words
  let typeMatch = false;
  const check = (has, ok, plus, minus, label) => {
    if (!has) return;
    if (ok) {
      s += plus;
      typeMatch = true;
      reasons.push(label);
    } else s -= minus;
  };
  check(a.kw.td, tags.has('td'), 0.15, 0.2, 'TD');
  check(a.kw.int, tags.has('int'), 0.25, 0.15, 'interception');
  check(a.kw.fumble, tags.has('fumble'), 0.2, 0.1, 'fumble');
  check(a.kw.sack, tags.has('sack'), 0.2, 0.1, 'sack');
  check(a.kw.fg, play.kind === 'fg', 0.2, 0.15, 'field goal');
  check(a.kw.safety, tags.has('safety'), 0.2, 0.1, 'safety');
  check(a.kw.blocked, tags.has('blocked'), 0.2, 0.05, 'blocked kick');
  if (a.kw.ret && tags.has('return')) {
    s += 0.15;
    typeMatch = true;
    reasons.push('return');
  }
  if ((play.kind === 'pass' || play.kind === 'rush') && !tags.has('turnover') && play.yards != null) {
    if (a.kw.short && !a.kw.long) {
      if (play.yards >= 15) {
        s -= 0.35;
        reasons.push(`title says a short play, this one went ${play.yards} yards`);
      } else if (play.yards <= 3) s += 0.1;
    }
    if (a.kw.long && !a.kw.short) {
      if (play.yards <= 5) {
        s -= 0.35;
        reasons.push(`title says a long play, this one went ${play.yards} yard${play.yards === 1 ? '' : 's'}`);
      } else if (play.yards >= 20) s += 0.1;
    }
  }
  if (a.kw.pass && play.kind === 'pass') s += 0.05;
  if (a.kw.rush && play.kind === 'rush') s += 0.05;
  if (a.kw.pass && !a.kw.rush && play.kind === 'rush') s -= 0.05;
  if (a.kw.rush && !a.kw.pass && play.kind === 'pass') s -= 0.05;

  // Teams
  const gameTeams = [game.home.abbr, game.away.abbr];
  let teamMatch = false;
  if (a.channelTeam) {
    if (!gameTeams.includes(a.channelTeam)) return { score: 0, reasons: ['team channel for another game'] };
    teamMatch = true;
  }
  if (a.teams.size) {
    if (gameTeams.some((t) => a.teams.has(t))) teamMatch = true;
    else if (!a.channelTeam) {
      s -= 0.6;
      reasons.push('names a team not in this game');
    }
  }
  if (teamMatch) {
    s += 0.1;
    reasons.push('team');
  }

  if (a.kw.compilation || a.kw.gameHighlights) {
    s -= 0.5;
    reasons.push('looks like a compilation');
  }
  if (a.singlePlay) s += 0.05;

  // Timing: clips go up minutes after the play.
  if (useTime) {
    const pub = publishedAt ? Date.parse(publishedAt) : NaN;
    const wall = play.wallclock ? Date.parse(play.wallclock) : NaN;
    if (Number.isFinite(pub) && Number.isFinite(wall)) {
      const delayMin = (pub - wall) / 60_000;
      // ESPN logs a play within seconds; the fastest clips go up minutes later. (Dec 6 2026: a
      // clip posted 54 s before a 40-yard TD was the same player's 1-yard TD from 11 min earlier.)
      if (delayMin < 0) return { score: 0, reasons: ['published before the play'] };
      // Under a minute is too fast to be this play's clip; after ~5 min, the older the play the less likely.
      if (delayMin >= 1) s += 0.15 * Math.exp(-Math.max(delayMin - 5, 0) / 30);
      if (delayMin > 24 * 60) s -= 0.1;
      // Single-play cuts go up within minutes. Hours later it's usually a recap or reaction.
      if (delayMin > 120) {
        s = Math.min(s, 0.7);
        reasons.push('posted hours after the play');
      }
    }
  }

  // A clip has to point at this specific play, not just this game. A first name
  // alone ("just how they drew it up" vs Drew Sample) needs backup.
  const firstNameIdentity = n.firstOnly && (typeMatch || yardsExact || Boolean(a.channelTeam));
  const identity = hitCount > 0 || firstNameIdentity || latestScore || (yardsExact && (teamMatch || typeMatch));
  if (!identity) s = Math.min(s, 0.3);
  if (!n.primary.length && n.secondary.length && !yardsExact && !typeMatch) s = Math.min(s, 0.4);

  return { score: round(clamp(s, 0, 1), 3), raw: round(s, 3), reasons, namesPlayer: hitCount > 0 };
}

export function confidenceLabel(c) {
  return c >= 0.8 ? 'high' : c >= 0.6 ? 'medium' : 'low';
}

function isGameHighlights(a, game) {
  if (!a.kw.gameHighlights && !hasPhrase(a.padded, 'highlights')) return false;
  const teams = [game.home.abbr, game.away.abbr];
  const named = teams.filter((t) => a.teams.has(t)).length;
  return named === 2 || (named === 1 && teams.includes(a.channelTeam));
}

/**
 * Give each clip to the play it describes best.
 * @param {object} args
 * @param {Array} args.games  normalized games
 * @param {Array} args.plays  candidate plays (all games mixed)
 * @param {Array} args.clips  clips from all sources
 * @param {number} args.floor minimum score to keep an assignment at all
 */
function latestScoreBefore(scoresByTeam, team, pub) {
  const list = scoresByTeam.get(team);
  if (!list || !Number.isFinite(pub)) return null;
  let latest = null;
  for (const p of list) {
    const wall = Date.parse(p.wallclock);
    if (wall <= pub) latest = p;
  }
  if (!latest || pub - Date.parse(latest.wallclock) > 45 * 60_000) return null;
  return latest.id;
}

export function matchClips({ games, plays, clips, allPlays = plays, floor = 0.35 }) {
  const gameById = new Map(games.map((g) => [g.id, g]));
  const playById = new Map(allPlays.filter((p) => gameById.has(p.gameId)).map((p) => [p.id, p]));
  const byPlay = new Map();
  const gameVideos = new Map();
  const assignments = new Map();
  const unmatched = [];
  const add = (play, match) => {
    if (!byPlay.has(play.id)) byPlay.set(play.id, []);
    byPlay.get(play.id).push(match);
    assignments.set(match.clip.id, { playId: play.id, confidence: match.confidence });
  };

  const scoresByTeam = new Map();
  for (const p of plays) {
    if (!p.scoringTeam || !p.wallclock) continue;
    if (!scoresByTeam.has(p.scoringTeam)) scoresByTeam.set(p.scoringTeam, []);
    scoresByTeam.get(p.scoringTeam).push(p);
  }
  for (const list of scoresByTeam.values()) list.sort((x, y) => Date.parse(x.wallclock) - Date.parse(y.wallclock));

  for (const clip of clips) {
    // Sources that name the exact play (ESPN clips) skip the guessing entirely.
    const exactPlay = (clip.playIds || []).map((id) => playById.get(id)).find(Boolean);
    if (exactPlay) {
      add(exactPlay, { clip, confidence: 1, label: 'high', exact: true, reasons: [`exact play id from ${clip.channel ?? clip.source}`], strength: 99 });
      continue;
    }
    if (clip.gameId && !gameById.has(clip.gameId)) {
      unmatched.push(clip); // an ESPN clip from a game outside this slate
      continue;
    }

    const a = analyzeClip(clip);
    const pub = clip.publishedAt ? Date.parse(clip.publishedAt) : NaN;
    const teamContext = a.channelTeam ?? (a.teams.size === 1 ? [...a.teams][0] : null);
    const latestScoreId = (a.kw.score || a.kw.td) && teamContext ? latestScoreBefore(scoresByTeam, teamContext, pub) : null;

    // Full-game highlight videos are attached to the game, not to a play.
    let isGameVideo = false;
    for (const g of games) {
      const start = g.start ? Date.parse(g.start) : NaN;
      if (Number.isFinite(start) && Number.isFinite(pub) && (pub < start || pub > start + 48 * 3_600_000)) continue;
      if (isGameHighlights(a, g)) {
        if (!gameVideos.has(g.id)) gameVideos.set(g.id, []);
        gameVideos.get(g.id).push(clip);
        isGameVideo = true;
      }
    }
    if (isGameVideo) continue;

    const candidates = plays.filter((play) => {
      const game = gameById.get(play.gameId);
      if (!game) return false;
      if (clip.gameId && play.gameId !== clip.gameId) return false;
      if (!Number.isFinite(pub)) return true;
      const wall = play.wallclock ? Date.parse(play.wallclock) : NaN;
      if (Number.isFinite(wall)) return pub >= wall && pub <= wall + 72 * 3_600_000;
      const start = game.start ? Date.parse(game.start) : NaN;
      return !Number.isFinite(start) || (pub >= start && pub <= start + 72 * 3_600_000);
    });
    const rank = (hint) => {
      let best = null;
      let second = null;
      let namesPlayer = false;
      for (const play of candidates) {
        const r = scoreFeatures(a, play, gameById.get(play.gameId), { publishedAt: clip.publishedAt, latestScoreId: hint });
        namesPlayer ||= r.namesPlayer;
        if (r.score <= 0) continue;
        const cand = { play, ...r };
        if (!best || cand.raw > best.raw) {
          second = best;
          best = cand;
        } else if (!second || cand.raw > second.raw) {
          second = cand;
        }
      }
      return { best, second, namesPlayer };
    };
    // "Team X on the board" only stands in for a name when the title names nobody.
    let ranked = rank(null);
    if (latestScoreId && !ranked.namesPlayer) ranked = rank(latestScoreId);
    const { best, second } = ranked;

    let confidence = best ? best.score : 0;
    const reasons = best ? [...best.reasons] : [];
    if (best && second && best.raw - second.raw < 0.08) {
      confidence = Math.max(0, Math.min(confidence - 0.15, 0.55));
      reasons.push(`ambiguous with another play (${second.play.description})`);
    }
    if (!best || confidence < floor) {
      unmatched.push(clip);
      continue;
    }
    confidence = round(confidence, 2);
    add(best.play, { clip, confidence, label: confidenceLabel(confidence), reasons, strength: best.raw });
  }

  // Best evidence first; for equal evidence the earliest upload (usually the official single-play cut).
  for (const list of byPlay.values()) {
    list.sort((x, y) => y.confidence - x.confidence || y.strength - x.strength || Date.parse(x.clip.publishedAt) - Date.parse(y.clip.publishedAt));
  }
  return { byPlay, gameVideos, assignments, unmatched };
}

/** Rank plays against a free-text description like "Concepcion 66 yard TD". */
export function searchPlays(query, plays, games) {
  const gameById = new Map(games.map((g) => [g.id, g]));
  const a = analyzeText(query);
  return plays
    .map((play) => {
      const game = gameById.get(play.gameId);
      return game ? { play, ...scoreFeatures(a, play, game, { useTime: false }) } : null;
    })
    .filter((r) => r && r.score >= 0.3)
    .sort((x, y) => y.score - x.score || (y.play.impact ?? 0) - (x.play.impact ?? 0));
}
