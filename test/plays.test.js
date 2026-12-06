import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvent } from '../src/espn.js';
import { categoriesFor, extractRoles, parseSummary, parseTypes } from '../src/plays.js';
import { scoreboard, summaryCinCle, summaryGbNo } from './fixtures/nfl.js';

const roles = (text) => extractRoles(text).map((r) => `${r.role}:${r.abbrev}`);

test('extractRoles: passes, receivers, tacklers ignored', () => {
  assert.deepEqual(roles('(Shotgun) S.Sanders pass short middle to K.Concepcion for 66 yards, TOUCHDOWN. A.Szmyt extra point is GOOD, Center-R.Sunahara, Holder-C.Bojorquez.'), [
    'passer:S.Sanders',
    'receiver:K.Concepcion',
  ]);
  assert.deepEqual(roles('(Shotgun) J.Burrow pass deep left to J.Chase pushed ob at CLV 40 for 28 yards (T.Campbell).'), ['passer:J.Burrow', 'receiver:J.Chase']);
});

test('extractRoles: tricky names', () => {
  assert.deepEqual(roles('J.Goff pass short right to A.St. Brown for 12 yards (T.Diggs).'), ['passer:J.Goff', 'receiver:A.St. Brown']);
  assert.deepEqual(roles('S.Darnold pass deep left to J.Smith-Njigba for 41 yards.'), ['passer:S.Darnold', 'receiver:J.Smith-Njigba']);
  assert.deepEqual(roles('K.Walker III left end for 22 yards (J.Doe).'), ['rusher:K.Walker III']);
});

test('extractRoles: rushers after "reported in as eligible"', () => {
  assert.deepEqual(roles('A.Stinnie reported in as eligible.  J.Winston up the middle for 1 yard, TOUCHDOWN. D.Zvada extra point is GOOD.'), ['rusher:J.Winston']);
  assert.deepEqual(roles('(Shotgun) J.Monheim reported in as eligible.  T.Lawrence scrambles right end to CHI 14 for 26 yards (T.Edwards).'), ['rusher:T.Lawrence']);
});

test('extractRoles: sacks, interceptions, fumbles', () => {
  assert.deepEqual(roles('(Shotgun) M.Stafford sacked at KC 39 for -5 yards (C.Jones).'), ['sacker:C.Jones', 'passer:M.Stafford']);
  assert.deepEqual(roles('P.Mahomes pass deep right intended for T.Kelce INTERCEPTED by K.Kinchens at LA 26. K.Kinchens pushed ob at LA 29 for 3 yards (E.Johnson).'), [
    'passer:P.Mahomes',
    'target:T.Kelce',
    'interceptor:K.Kinchens',
  ]);
  // Nobody is named before FUMBLES: the ball carrier fumbled; the forcer is in parentheses.
  assert.deepEqual(roles('(Shotgun) S.Perine up the middle to CIN 34 for -2 yards (Q.Williams). FUMBLES (Q.Williams), RECOVERED by CLV-D.Ward at CIN 35. D.Ward to CIN 17 for 18 yards (J.Chase).'), [
    'forcer:Q.Williams',
    'recoverer:D.Ward',
    'rusher:S.Perine',
    'fumbler:S.Perine',
  ]);
});

test('extractRoles: returns, field goals, replay reversals', () => {
  assert.deepEqual(roles('E.Evans punts 48 yards to KC 41, Center-J.Cardona. J.Downs pushed ob at LA 41 for 18 yards (J.Cardona).'), ['punter:E.Evans', 'returner:J.Downs']);
  assert.deepEqual(roles('J.Tucker 49 yard field goal is GOOD, Center-J.Winchester, Holder-M.Araiza.'), ['kicker:J.Tucker']);
  const reversed = 'B.Irving up the middle to TB 44 for no gain (T.Jefferson).The Replay Official reviewed the short of the line to gain ruling, and the play was REVERSED.B.Irving up the middle to TB 45 for 1 yard (T.Jefferson).';
  assert.deepEqual(roles(reversed), ['rusher:B.Irving']);
});

test('parseSummary: descriptions, tags, names, scoring team, impact', () => {
  const sb = scoreboard();
  const game = parseEvent(sb.events[0], 13);
  const plays = parseSummary(summaryCinCle(), game);
  const byId = Object.fromEntries(plays.map((p) => [p.id.slice(9), p]));

  assert.equal(byId['476'].description, 'Shedeur Sanders 66-yard TD pass to KC Concepcion');
  assert.deepEqual(byId['476'].tags.sort(), ['pass', 'td']);
  assert.equal(byId['476'].scoringTeam, 'CLE');
  assert.equal(byId['476'].impact, 0.14);

  assert.equal(byId['148'].description, 'Dylan Sampson 17-yard TD run');
  assert.equal(byId['363'].scoringTeam, 'CIN');

  assert.equal(byId['101'].description, 'Samaje Perine fumbles (forced by Quincy Williams), recovered by Denzel Ward');
  assert.ok(byId['101'].tags.includes('turnover'));

  assert.equal(byId['420'].description, 'Boye Mafe sacks Shedeur Sanders for a loss of 6');
  assert.ok(byId['520'].tags.includes('nullified'));
  assert.ok(!byId['520'].tags.includes('td'));

  const kc = byId['476'].players.find((p) => p.role === 'receiver');
  assert.equal(kc.name, 'KC Concepcion');
  assert.equal(kc.team, 'CLE');
});

test('categories: defaults, long threshold, nullified plays excluded', () => {
  const game = parseEvent(scoreboard().events[0], 13);
  const plays = parseSummary(summaryCinCle(), game);
  const pick = (types, minYards = 20) => plays.filter((p) => categoriesFor(p, parseTypes(types), { minYards }).length).map((p) => p.id.slice(9));
  assert.deepEqual(pick(undefined), ['101', '148', '216', '363', '476', '886']);
  assert.deepEqual(pick('td'), ['148', '363', '476']);
  assert.deepEqual(pick('long', 30), ['476', '886']);
  assert.deepEqual(pick('sack'), ['420']);
  assert.deepEqual(pick('turnover'), ['101']);
  assert.ok(!pick('all').includes('520'), 'nullified TD is never a highlight');
});

test('interceptions: turnover follows ESPN isTurnover', () => {
  const sb = scoreboard();
  const plays = parseSummary(summaryGbNo(), parseEvent(sb.events[1], 13));
  const int = plays.find((p) => p.id.endsWith('350'));
  assert.equal(int.description, 'X.McKinney intercepts Spencer Rattler');
  assert.ok(int.tags.includes('int') && int.tags.includes('turnover'));
});

test('parseTypes validates input', () => {
  assert.deepEqual(parseTypes('TDs, turnovers'), ['td', 'turnover']);
  assert.deepEqual(parseTypes(['all', 'td']), ['all']);
  assert.throws(() => parseTypes('td,dunks'), (err) => err.status === 400 && /dunks/.test(err.message));
});

test('a two-point try appended to a rushing TD does not turn it into a pass', () => {
  const game = parseEvent(scoreboard().events[0], 13);
  const summary = summaryCinCle();
  summary.drives.previous[1].plays[0].text = 'D.Sampson left end for 17 yards, TOUCHDOWN. TWO-POINT CONVERSION ATTEMPT. S.Sanders pass to K.Concepcion is complete. ATTEMPT SUCCEEDS.';
  const play = parseSummary(summary, game).find((p) => p.id.endsWith('148'));
  assert.equal(play.kind, 'rush');
  assert.equal(play.description, 'Dylan Sampson 17-yard TD run');
});
