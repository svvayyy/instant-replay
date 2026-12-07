// Turn ESPN play-by-play into structured plays: who did what, how far, and which
// highlight categories the play belongs to.

import { normalize, normalizeName, round } from './text.js';

// ESPN's abbreviated names: "S.Sanders", "Ja.Williams", "A.St. Brown", "J.Smith-Njigba", "K.Walker III".
const NAME = String.raw`[A-Z][A-Za-z']{0,3}\.(?:St\. ?)?[A-Z][A-Za-z'\-]+(?: (?:Jr\.?|Sr\.?|II|III|IV|V)(?![A-Za-z]))?`;
const NAME_G = new RegExp(String.raw`(?<![A-Za-z.'])${NAME}`, 'g');
const rx = (src, flags = '') => new RegExp(src.replaceAll('NAME', NAME), flags);

const RE = {
  passer: rx(String.raw`^(NAME) pass\b`),
  receiver: rx(String.raw`\bpass\b[^.]*?\bto (NAME)`),
  target: rx(String.raw`\bintended for (NAME)`),
  interceptor: rx(String.raw`\bINTERCEPTED by (NAME)`),
  sacked: rx(String.raw`^(NAME) sacked\b`),
  fumbler: rx(String.raw`(NAME) (?:FUMBLES|MUFFS)\b`),
  forcer: rx(String.raw`\bforced by (NAME)`),
  recoverer: rx(String.raw`\bRECOVERED by (?:[A-Z]{2,3}-)?(NAME)`),
  kickoff: rx(String.raw`^(NAME) kicks\b`),
  punter: rx(String.raw`^(NAME) punts\b`),
  returner: rx(String.raw`\.\s+(NAME) (?:to|pushed|ran|runs|for|up|left|right|MUFFS|FUMBLES)\b`),
  fieldGoal: rx(String.raw`^(NAME) (\d+) yard field goal`),
  blocker: rx(String.raw`\bBLOCKED by (?:[A-Z]{2,3}-)?(NAME)`),
  rusher: rx(String.raw`^(NAME) (?:up the middle|(?:left|right) (?:end|tackle|guard)|scrambles|kneels|rushes|runs|reverse|direct snap|to|for|left|right|middle)\b`),
};

// Roles that are the "star" of a clip. A QB is in every pass play, so the passer is
// only secondary evidence when matching a clip title.
export const PRIMARY_ROLES = new Set(['receiver', 'rusher', 'interceptor', 'returner', 'sacker', 'kicker', 'forcer', 'recoverer', 'blocker']);
const DEFENSE_ROLES = new Set(['interceptor', 'sacker', 'forcer', 'recoverer', 'blocker']);

const LEADING_NOISE = rx(String.raw`^\s*(?:\([^)]*\)\s*|(?:[A-Z]{2,3}-)?NAME reported in as eligible\.?\s*)+`);

function cleanText(text) {
  let t = String(text || '');
  // After a replay reversal ESPN appends the final ruling. That's the play that counts.
  const reversed = t.split(/play was REVERSED\.\s*/i);
  if (reversed.length > 1 && reversed.at(-1).trim()) t = reversed.at(-1);
  return t
    .replace(/(^|[.)])\s*(?:(?:[A-Z0-9][A-Za-z0-9]+ ){1,3}challenged|The Replay Official reviewed)[\s\S]*$/, '$1')
    .replace(/\[[^\]]*\]/g, ' ') // [V.Miller] = QB hit
    .replace(LEADING_NOISE, '') // (Shotgun), (12:34), "J.Monheim reported in as eligible."
    .replace(/\s*PENALTY on[\s\S]*$/i, '') // accepted penalties are appended after the play
    .replace(/(TOUCHDOWN[^.]*\.)[\s\S]*$/, '$1') // drop extra point / two-point text after a TD
    .replace(/\b(?:Center|Holder)-(?:[A-Z]{2,3}-)?[A-Z][^,.)]*\.?[^,.)]*,?/g, '') // keep the sentence's period
    .replace(/(?:[A-Z]{2,3}-)?[A-Z][A-Za-z']{0,3}\.[A-Za-z' -]+ was injured during the play\.?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function tidy(name) {
  return name.replace(/\s+/g, ' ').trim();
}

/** Abbreviated names and their roles, e.g. [{abbrev:'S.Sanders', role:'passer'}, ...]. */
export function extractRoles(text) {
  const raw = cleanText(text);
  const roles = [];
  const add = (abbrev, role) => {
    if (!abbrev) return;
    const a = tidy(abbrev);
    if (!roles.some((r) => r.abbrev === a && r.role === role)) roles.push({ abbrev: a, role });
  };

  // Sackers are listed in the tackler parentheses: "sacked at KC 39 for -5 yards (C.Jones)".
  const sack = raw.match(/\bsacked\b[^(]*\(([^)]*)\)/);
  if (sack) for (const n of sack[1].match(NAME_G) || []) add(n, 'sacker');
  // Same for whoever forced a fumble: "FUMBLES (Q.Williams), RECOVERED by ...".
  const forced = raw.match(/\b(?:FUMBLES|MUFFS)\b\s*\(([^)]*)\)/);
  if (forced) for (const n of forced[1].match(NAME_G) || []) add(n, 'forcer');

  const t = raw.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim(); // drop tacklers
  const first = (re) => t.match(re)?.[1];

  add(first(RE.passer) ?? first(RE.sacked), 'passer');
  const receiver = first(RE.receiver);
  if (receiver) add(receiver, /\bincomplete\b/i.test(t) ? 'target' : 'receiver');
  add(first(RE.target), 'target');
  add(first(RE.interceptor), 'interceptor');
  add(first(RE.fumbler), 'fumbler');
  add(first(RE.forcer), 'forcer');
  add(first(RE.recoverer), 'recoverer');
  add(first(RE.blocker), 'blocker');

  const fg = t.match(RE.fieldGoal);
  if (fg) add(fg[1], 'kicker');

  const kicker = first(RE.kickoff);
  const punter = first(RE.punter);
  if (kicker) add(kicker, 'kickoff_kicker');
  if (punter) add(punter, 'punter');
  if (kicker || punter) {
    const after = t.slice(t.search(/\b(?:kicks|punts)\b/));
    const ret = after.match(RE.returner)?.[1];
    if (ret && !/\b(?:Touchback|fair catch)\b/i.test(after.split('.').slice(0, 2).join('.'))) add(ret, 'returner');
  }

  if (!/\bpass\b|\bsacked\b|\bkicks\b|\bpunts\b|field goal|extra point/i.test(t)) add(first(RE.rusher), 'rusher');

  // "...for 8 yards (C.Hart). FUMBLES" names nobody: the ball carrier fumbled.
  if (/\b(?:FUMBLES|MUFFS)\b/.test(t) && !roles.some((r) => r.role === 'fumbler')) {
    const carrier = ['returner', 'receiver', 'rusher', 'passer'].map((role) => roles.find((r) => r.role === role)).find(Boolean);
    if (carrier) add(carrier.abbrev, 'fumbler');
  }

  for (const n of t.match(NAME_G) || []) {
    if (!roles.some((r) => r.abbrev === tidy(n))) add(n, 'other');
  }
  return roles;
}

/** Players who appear in the box score, used to turn "S.Sanders" into "Shedeur Sanders". */
export function buildRoster(summary) {
  const roster = [];
  const seen = new Set();
  for (const team of summary?.boxscore?.players || []) {
    const abbr = team.team?.abbreviation ?? null;
    for (const cat of team.statistics || []) {
      for (const entry of cat.athletes || []) {
        const a = entry.athlete || {};
        if (!a.id || seen.has(String(a.id))) continue;
        seen.add(String(a.id));
        const display = a.displayName || [a.firstName, a.lastName].filter(Boolean).join(' ');
        const parts = display.split(' ');
        roster.push({
          id: String(a.id),
          team: abbr,
          name: display,
          first: a.firstName ?? parts[0] ?? '',
          last: a.lastName ?? parts.slice(1).join(' '),
        });
      }
    }
  }
  return roster;
}

export function resolvePlayer(abbrev, roster, teamHints = []) {
  const dot = abbrev.indexOf('.');
  if (dot < 1) return null;
  const init = normalize(abbrev.slice(0, dot));
  const last = normalizeName(abbrev.slice(dot + 1));
  let found = roster.filter((p) => normalizeName(p.last) === last && normalize(p.first).startsWith(init));
  if (!found.length) {
    found = roster.filter((p) => {
      const full = normalizeName(p.name);
      return full.endsWith(` ${last}`) && full.startsWith(init);
    });
  }
  if (found.length <= 1) return found[0] ?? null;
  for (const team of teamHints) {
    const onTeam = found.filter((p) => p.team === team);
    if (onTeam.length) return onTeam[0];
  }
  return found[0];
}

function kindOf(typeText, text, roles) {
  const tt = typeText.toLowerCase();
  if (tt.includes('sack') || /\bsacked\b/.test(text)) return 'sack';
  if (tt.includes('kickoff') || /\bkicks \d+ yards\b/.test(text)) return 'kickoff';
  if (tt.includes('punt') || /\bpunts\b/.test(text)) return 'punt';
  if (tt.includes('field goal') || /\byard field goal\b/.test(text)) return 'fg';
  if (tt.includes('extra point')) return 'xp';
  if (tt.includes('pass') || tt.includes('interception') || /\bpass\b/.test(text)) return 'pass';
  if (tt.includes('rush') || roles.some((r) => r.role === 'rusher')) return 'rush';
  if (tt.includes('penalty')) return 'penalty';
  return 'other';
}

function tagsFor(p, typeText, rawText, text, kind, roles) {
  const tt = typeText.toLowerCase();
  const tags = new Set([kind]);
  // Penalty text ("No Play") is stripped from `text`, so check the raw text here.
  const nullified = /NULLIFIED|\bNo Play\b/i.test(rawText);
  if (nullified) tags.add('nullified');
  if (!nullified && (tt.includes('touchdown') || (p.scoringPlay && /TOUCHDOWN/.test(text)))) tags.add('td');
  if (tt.includes('interception') || /\bINTERCEPTED\b/.test(text)) tags.add('int');
  if (/\b(?:FUMBLES|MUFFS)\b/.test(text) || tt.includes('fumble')) tags.add('fumble');
  const recoveredByOpponent = tt.includes('fumble recovery (opponent)') || tt.includes('fumble return');
  if ((recoveredByOpponent && p.isTurnover !== false) || (tags.has('fumble') && p.isTurnover === true && !tags.has('int'))) {
    tags.add('fumble_lost');
  }
  // Trust ESPN's isTurnover when present: an interception fumbled back to the offense isn't one.
  const turnover = typeof p.isTurnover === 'boolean' ? p.isTurnover : tags.has('int') || tags.has('fumble_lost');
  if (!nullified && turnover) tags.add('turnover');
  if (kind === 'fg') tags.add(/good/.test(tt) || /field goal is GOOD/.test(text) ? 'fg_good' : 'fg_missed');
  if (/\bBLOCKED\b/.test(text) || tt.includes('blocked')) tags.add('blocked');
  if (tt.includes('safety') || /\bSAFETY\b/.test(text)) tags.add('safety');
  if ((kind === 'kickoff' || kind === 'punt') && roles.some((r) => r.role === 'returner')) tags.add('return');
  if (tt.includes('two-point') || tt.includes('two point')) tags.add('two_point');
  const start = p.start || {};
  if (start.down === 4 && (kind === 'pass' || kind === 'rush' || kind === 'sack')) {
    tags.add('fourth_down');
    const gained = Number(p.statYardage) >= Number(start.distance);
    if (!nullified && kind !== 'sack' && !tags.has('turnover') && (tags.has('td') || gained)) tags.add('fourth_down_conversion');
  }
  return tags;
}

function yd(n) {
  if (n == null || Number.isNaN(n)) return '';
  return n === 0 ? 'no-gain' : `${n}-yard`;
}

function describe(play, cleaned) {
  const has = (t) => play.tags.includes(t);
  const who = (role) => play.players.find((p) => p.role === role)?.name;
  const all = (role) => play.players.filter((p) => p.role === role).map((p) => p.name);
  const td = has('td');
  let s = null;
  if (play.kind === 'sack') {
    const sackers = all('sacker');
    s = `${sackers.length ? sackers.join(' and ') : 'Defense'} ${sackers.length > 1 ? 'sack' : 'sacks'} ${who('passer') ?? 'the QB'}`;
    if (play.yards < 0) s += ` for a loss of ${Math.abs(play.yards)}`;
    if (has('fumble_lost')) s += `, forcing a fumble${who('recoverer') ? ` recovered by ${who('recoverer')}` : ''}`;
  } else if (has('int')) {
    s = `${who('interceptor') ?? 'Defense'} intercepts ${who('passer') ?? 'the QB'}`;
    if (td) s += ' and takes it back for a TD';
  } else if (has('fumble_lost')) {
    s = `${who('fumbler') ?? 'Ball carrier'} fumbles`;
    if (who('forcer')) s += ` (forced by ${who('forcer')})`;
    if (who('recoverer')) s += `, recovered by ${who('recoverer')}`;
    if (td) s += ' and returned for a TD';
  } else if (play.kind === 'pass' && who('receiver')) {
    s = `${who('passer') ?? 'QB'} ${yd(play.yards)} ${td ? 'TD ' : ''}pass to ${who('receiver')}`;
  } else if (play.kind === 'rush' && who('rusher')) {
    s = `${who('rusher')} ${yd(play.yards)} ${td ? 'TD ' : ''}run`;
  } else if (play.kind === 'fg') {
    const result = has('fg_good') ? 'is good' : has('blocked') ? 'is blocked' : 'is no good';
    s = `${who('kicker') ?? 'Kicker'} ${play.kickDistance ?? '?'}-yard field goal ${result}`;
  } else if ((play.kind === 'kickoff' || play.kind === 'punt') && who('returner')) {
    s = `${who('returner')} ${yd(play.yards)} ${play.kind === 'punt' ? 'punt' : 'kickoff'} return${td ? ' for a TD' : ''}`;
  } else if (play.kind === 'punt' && has('blocked')) {
    s = `${who('blocker') ?? 'Defense'} blocks the punt${td ? ', returned for a TD' : ''}`;
  }
  if (!s) s = cleaned.split(/(?<=\.)\s/)[0] || cleaned;
  if (has('safety') && !/safety/i.test(s)) s += ' (safety)';
  return s.replace(/\s+/g, ' ').trim();
}

function winProbability(list) {
  const map = new Map();
  let prev = null;
  for (const e of list || []) {
    const home = Number(e.homeWinPercentage);
    if (!Number.isFinite(home)) continue;
    map.set(String(e.playId), {
      impact: prev == null ? 0 : round(Math.abs(home - prev), 3),
      homeWinProbability: round(home, 3),
    });
    prev = home;
  }
  return map;
}

export function parsePlay(p, ctx) {
  const typeText = p.type?.text || '';
  const text = p.text || '';
  const roles = extractRoles(text);
  // Two-point tries and penalties are appended to the play text; only the play itself
  // decides what kind of play it was ("...TOUCHDOWN. TWO-POINT ... pass to ..." is a run).
  const clean = cleanText(text);
  const kind = kindOf(typeText, clean, roles);
  const tags = tagsFor(p, typeText, text, clean, kind, roles);
  const fg = text.match(/(\d+) yard field goal/);
  const offenseFirst = [ctx.offense, ctx.defense].filter(Boolean);
  const defenseFirst = [ctx.defense, ctx.offense].filter(Boolean);

  const players = roles.map(({ abbrev, role }) => {
    const hit = resolvePlayer(abbrev, ctx.roster || [], DEFENSE_ROLES.has(role) ? defenseFirst : offenseFirst);
    const dot = abbrev.indexOf('.');
    return {
      name: hit?.name ?? abbrev,
      short: abbrev,
      role: role === 'kickoff_kicker' ? 'kicker' : role,
      id: hit?.id ?? null,
      team: hit?.team ?? null,
      // Matching keys (stripped from API output).
      lastKey: normalizeName(hit?.last ?? abbrev.slice(dot + 1)),
      firstKey: hit ? normalize(hit.first) : null,
      primary: PRIMARY_ROLES.has(role) && !(role === 'kicker' && kind !== 'fg'),
    };
  });

  const wp = ctx.wp || null;
  const play = {
    id: String(p.id),
    gameId: ctx.game.id,
    sequence: p.sequenceNumber != null ? Number(p.sequenceNumber) : null,
    period: p.period?.number ?? null,
    clock: p.clock?.displayValue ?? null,
    wallclock: p.wallclock ?? null,
    offense: ctx.offense ?? null,
    defense: ctx.defense ?? null,
    type: typeText,
    kind,
    yards: Number.isFinite(p.statYardage) ? p.statYardage : null,
    kickDistance: fg ? Number(fg[1]) : null,
    down: p.start?.down || null,
    distance: p.start?.distance ?? null,
    fieldPosition: p.start?.possessionText ?? null,
    tags: [...tags],
    description: '',
    text,
    players,
    score: { away: p.awayScore ?? null, home: p.homeScore ?? null },
    scoringTeam: null,
    impact: wp ? wp.impact : null,
    homeWinProbability: wp ? wp.homeWinProbability : null,
  };
  play.description = describe(play, cleanText(text));
  return play;
}

/** All plays of one game, in order. */
export function parseSummary(summary, game) {
  const roster = buildRoster(summary);
  const wp = winProbability(summary?.winprobability);
  const drives = [...(summary?.drives?.previous || [])];
  const current = summary?.drives?.current;
  if (current && !drives.some((d) => d.id === current.id)) drives.push(current);
  const abbrById = { [game.home.id]: game.home.abbr, [game.away.id]: game.away.abbr };

  const seen = new Set();
  const plays = [];
  for (const drive of drives) {
    const offense = drive.team?.abbreviation ?? abbrById[drive.team?.id] ?? null;
    const defense = offense === game.home.abbr ? game.away.abbr : offense === game.away.abbr ? game.home.abbr : null;
    for (const p of drive.plays || []) {
      const id = String(p.id);
      if (seen.has(id)) continue;
      seen.add(id);
      plays.push(parsePlay(p, { game, offense, defense, roster, wp: wp.get(id) }));
    }
  }
  plays.sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));

  // Who scored on each play: whichever side's score went up.
  let prev = { away: 0, home: 0 };
  for (const play of plays) {
    const { away, home } = play.score;
    if (away == null || home == null) continue;
    if (home > prev.home) play.scoringTeam = game.home.abbr;
    else if (away > prev.away) play.scoringTeam = game.away.abbr;
    prev = { away, home };
  }
  return plays;
}

/**
 * The player a play is about: whoever scored, picked it off, recovered or forced the
 * fumble, made the sack, blocked the kick, returned it or kicked the field goal.
 * On an offensive TD that's the receiver or runner, not the quarterback.
 */
export function starOf(play) {
  const t = new Set(play.tags || []);
  const order = t.has('td') && t.has('int') ? ['interceptor']
    : t.has('td') && t.has('fumble_lost') ? ['recoverer', 'forcer']
    : t.has('int') ? ['interceptor']
    : t.has('fumble_lost') ? ['recoverer', 'forcer'] // a muffed return goes to whoever recovered it
    : t.has('return') ? ['returner']
    : t.has('sack') || t.has('safety') ? ['sacker']
    : t.has('blocked') ? ['blocker']
    : play.kind === 'fg' ? ['kicker']
    : ['receiver', 'rusher', 'passer'];
  for (const role of order) {
    const pl = (play.players || []).find((x) => x.role === role);
    if (pl) return pl;
  }
  return null;
}

/** The team that made the play: the star's team, else the defense on takeaways, sacks and safeties. */
export function teamOf(play) {
  const star = starOf(play);
  if (star?.team) return star.team;
  // No name to go on. ESPN files a kickoff under the receiving team's drive and a punt
  // under the punting team's, so special teams need their own rules.
  const t = new Set(play.tags || []);
  const punt = play.kind === 'punt';
  if (t.has('blocked')) return play.defense;
  if (t.has('turnover')) return punt ? play.offense : play.defense; // a muffed punt goes to the punting team
  if (t.has('return')) return punt ? play.defense : play.offense;
  if (t.has('sack') || t.has('safety')) return play.defense;
  return play.offense;
}

// ---------------------------------------------------------------------------
// Highlight categories

export const CATEGORIES = {
  td: { label: 'Touchdowns (offense, defense, special teams)', test: (p) => p.tags.includes('td') },
  long: { label: 'Long runs and catches (>= minYards, default 20)', test: (p, o) => (p.kind === 'pass' || p.kind === 'rush') && !p.tags.includes('turnover') && p.yards >= o.minYards },
  turnover: { label: 'Interceptions and lost fumbles', test: (p) => p.tags.includes('turnover') },
  int: { label: 'Interceptions', test: (p) => p.tags.includes('int') },
  fumble: { label: 'Lost fumbles', test: (p) => p.tags.includes('fumble_lost') },
  sack: { label: 'Sacks', test: (p) => p.tags.includes('sack') },
  fg: { label: 'Made field goals of 50+ yards', test: (p) => p.tags.includes('fg_good') && p.kickDistance >= 50 },
  return: { label: 'Kick/punt returns of 40+ yards or for a TD', test: (p, o) => p.tags.includes('return') && (p.tags.includes('td') || p.yards >= Math.max(o.minYards, 40)) },
  safety: { label: 'Safeties', test: (p) => p.tags.includes('safety') },
  blocked: { label: 'Blocked kicks and punts', test: (p) => p.tags.includes('blocked') },
  fourth_down: { label: '4th-down conversions', test: (p) => p.tags.includes('fourth_down_conversion') },
};

export const DEFAULT_TYPES = ['td', 'long', 'turnover', 'return', 'safety', 'blocked'];

/** Wider net than the default categories. Clips are matched against all of these. */
export function isNotable(p) {
  const t = new Set(p.tags);
  if (t.has('nullified')) return false;
  return (
    t.has('td') ||
    t.has('turnover') ||
    t.has('fumble') ||
    t.has('sack') ||
    t.has('fg_good') ||
    (t.has('fg_missed') && p.kickDistance >= 40) ||
    t.has('blocked') ||
    t.has('safety') ||
    (t.has('return') && p.yards >= 20) ||
    ((p.kind === 'pass' || p.kind === 'rush') && p.yards >= 10) ||
    t.has('fourth_down') ||
    t.has('two_point')
  );
}

export function parseTypes(input) {
  if (input == null || input === '') return DEFAULT_TYPES;
  const list = (Array.isArray(input) ? input : String(input).split(','))
    .map((s) => String(s).trim().toLowerCase())
    .filter(Boolean)
    .map((s) => ({ tds: 'td', touchdown: 'td', touchdowns: 'td', turnovers: 'turnover', interception: 'int', interceptions: 'int', sacks: 'sack', returns: 'return', '4th_down': 'fourth_down' })[s] ?? s);
  if (list.includes('all')) return ['all'];
  const bad = list.filter((s) => !CATEGORIES[s]);
  if (bad.length) {
    const err = new Error(`Unknown type(s): ${bad.join(', ')}. Valid: all, ${Object.keys(CATEGORIES).join(', ')}`);
    err.status = 400;
    throw err;
  }
  return list;
}

/** Which of the requested categories this play falls in (empty = not a highlight). */
export function categoriesFor(play, types, opts) {
  if (play.tags.includes('nullified')) return [];
  if (types.includes('all')) {
    if (!isNotable(play)) return [];
    const hits = Object.entries(CATEGORIES).filter(([, c]) => c.test(play, opts)).map(([k]) => k);
    return hits.length ? hits : ['notable'];
  }
  return types.filter((k) => CATEGORIES[k].test(play, opts));
}
