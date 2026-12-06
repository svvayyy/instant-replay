// Offline fixtures shaped like ESPN's site API and YouTube's RSS feeds. Play texts use
// ESPN's real formatting (abbreviated names, "(Shotgun)", "reported in as eligible",
// replay reversals...). Times are on 2026-12-06, kickoff 18:00 UTC.

export const NOW = new Date('2026-12-06T19:30:00Z');
const CIN_CLE = '401873097';
const GB_NO = '401873099';
const SF_NYG = '401873095';

const team = (id, abbreviation, displayName, name) => ({ id, abbreviation, displayName, name });
const TEAMS = {
  CIN: team('4', 'CIN', 'Cincinnati Bengals', 'Bengals'),
  CLE: team('5', 'CLE', 'Cleveland Browns', 'Browns'),
  GB: team('9', 'GB', 'Green Bay Packers', 'Packers'),
  NO: team('18', 'NO', 'New Orleans Saints', 'Saints'),
  SF: team('25', 'SF', 'San Francisco 49ers', '49ers'),
  NYG: team('19', 'NYG', 'New York Giants', 'Giants'),
};

function competitors(away, home, awayScore, homeScore) {
  return [
    { homeAway: 'home', team: TEAMS[home], score: String(homeScore) },
    { homeAway: 'away', team: TEAMS[away], score: String(awayScore) },
  ];
}

function status(state, shortDetail) {
  return { type: { state, shortDetail, completed: state === 'post' } };
}

export function scoreboard() {
  const ev = (id, away, home, as, hs, state, detail) => ({
    id,
    name: `${TEAMS[away].displayName} at ${TEAMS[home].displayName}`,
    shortName: `${away} @ ${home}`,
    date: '2026-12-06T18:00Z',
    status: status(state, detail),
    competitions: [{ competitors: competitors(away, home, as, hs) }],
  });
  return {
    week: { number: 13 },
    events: [
      ev(CIN_CLE, 'CIN', 'CLE', 7, 14, 'in', '5:19 - 2nd'),
      ev(GB_NO, 'GB', 'NO', 10, 7, 'post', 'Final'),
      { ...ev(SF_NYG, 'SF', 'NYG', 0, 0, 'pre', '4:25 PM EST'), date: '2026-12-06T21:25Z' },
    ],
  };
}

let seq = 0;
function play(gameId, n, typeText, text, { yards = 0, wall, away = 0, home = 0, scoring = false, turnover = false, period = 1, clock = '10:00', down = 1, distance = 10 } = {}) {
  seq += 1;
  return {
    id: `${gameId}${n}`,
    sequenceNumber: String(n),
    type: { text: typeText },
    text,
    awayScore: away,
    homeScore: home,
    period: { number: period },
    clock: { displayValue: clock },
    scoringPlay: scoring,
    wallclock: wall,
    statYardage: yards,
    start: { down, distance, possessionText: 'CLE 35' },
    isTurnover: turnover,
  };
}

const athlete = (id, firstName, lastName) => ({ athlete: { id, firstName, lastName, displayName: `${firstName} ${lastName}` } });

export function summaryCinCle() {
  const g = CIN_CLE;
  return {
    header: { id: g, competitions: [{ date: '2026-12-06T18:00Z', status: status('in', '5:19 - 2nd'), competitors: competitors('CIN', 'CLE', 7, 14) }] },
    boxscore: {
      players: [
        { team: { abbreviation: 'CIN' }, statistics: [{ athletes: [athlete('1', 'Joe', 'Burrow'), athlete('2', "Ja'Marr", 'Chase'), athlete('3', 'Samaje', 'Perine'), athlete('4', 'Drew', 'Sample'), athlete('5', 'Quincy', 'Williams')] }] },
        { team: { abbreviation: 'CLE' }, statistics: [{ athletes: [athlete('10', 'Shedeur', 'Sanders'), athlete('11', 'KC', 'Concepcion'), athlete('12', 'Dylan', 'Sampson'), athlete('13', 'Denzel', 'Ward'), athlete('14', 'Boye', 'Mafe'), athlete('15', 'Andre', 'Szmyt')] }] },
      ],
    },
    drives: {
      previous: [
        {
          id: '1',
          team: { id: '4', abbreviation: 'CIN' },
          plays: [
            play(g, 40, 'Kickoff', 'A.Szmyt kicks 61 yards from CLV 35 to CIN 4. D.Meyers to CIN 27 for 23 yards (T.Wallace; W.Reid).', { yards: 23, wall: '2026-12-06T18:02:35Z' }),
            play(g, 101, 'Fumble Recovery (Opponent)', '(Shotgun) S.Perine up the middle to CIN 34 for -2 yards (Q.Williams). FUMBLES (Q.Williams), RECOVERED by CLV-D.Ward at CIN 35. D.Ward to CIN 17 for 18 yards (J.Chase).', { yards: 18, wall: '2026-12-06T18:04:10Z', turnover: true }),
          ],
        },
        {
          id: '2',
          team: { id: '5', abbreviation: 'CLE' },
          plays: [
            play(g, 148, 'Rushing Touchdown', 'J.Monheim reported in as eligible.  D.Sampson right tackle for 17 yards, TOUCHDOWN. A.Szmyt extra point is GOOD, Center-R.Sunahara, Holder-C.Bojorquez.', { yards: 17, wall: '2026-12-06T18:05:51Z', home: 7, scoring: true }),
          ],
        },
        {
          id: '3',
          team: { id: '4', abbreviation: 'CIN' },
          plays: [
            play(g, 216, 'Pass Reception', '(Shotgun) J.Burrow pass deep left to J.Chase pushed ob at CLV 40 for 28 yards (T.Campbell).', { yards: 28, wall: '2026-12-06T18:10:26Z', home: 7 }),
            play(g, 363, 'Rushing Touchdown', '(Shotgun) S.Perine up the middle for 4 yards, TOUCHDOWN. E.McPherson extra point is GOOD, Center-W.Wagner, Holder-R.Rehkow.', { yards: 4, wall: '2026-12-06T18:14:38Z', away: 7, home: 7, scoring: true }),
          ],
        },
        {
          id: '4',
          team: { id: '5', abbreviation: 'CLE' },
          plays: [
            play(g, 420, 'Sack', '(Shotgun) S.Sanders sacked at CLV 30 for -6 yards (B.Mafe).', { yards: -6, wall: '2026-12-06T18:18:00Z', away: 7, home: 7 }),
            play(g, 476, 'Passing Touchdown', '(Shotgun) S.Sanders pass short middle to K.Concepcion for 66 yards, TOUCHDOWN. A.Szmyt extra point is GOOD, Center-R.Sunahara, Holder-C.Bojorquez.', { yards: 66, wall: '2026-12-06T18:20:38Z', away: 7, home: 14, scoring: true }),
          ],
        },
        {
          id: '5',
          team: { id: '4', abbreviation: 'CIN' },
          plays: [
            play(g, 500, 'Pass Reception', '(Shotgun) J.Burrow pass short middle to D.Sample to CLV 40 for 16 yards (G.Delpit).', { yards: 16, wall: '2026-12-06T18:30:00Z', away: 7, home: 14 }),
            play(g, 520, 'Penalty', '(Shotgun) J.Burrow pass deep right to J.Chase for 45 yards, TOUCHDOWN NULLIFIED by Penalty. PENALTY on CIN-O.Brown, Offensive Holding, 10 yards, enforced at CLV 45 - No Play.', { yards: -10, wall: '2026-12-06T18:33:00Z', away: 7, home: 14 }),
            play(g, 886, 'Pass Reception', '(Shotgun) J.Burrow pass short middle to J.Chase ran ob at CIN 48 for 38 yards (T.Campbell).', { yards: 38, wall: '2026-12-06T18:39:40Z', away: 7, home: 14 }),
          ],
        },
      ],
    },
    winprobability: [
      { playId: `${g}40`, homeWinPercentage: 0.5 },
      { playId: `${g}101`, homeWinPercentage: 0.58 },
      { playId: `${g}148`, homeWinPercentage: 0.66 },
      { playId: `${g}476`, homeWinPercentage: 0.8 },
    ],
  };
}

export function summaryGbNo() {
  const g = GB_NO;
  return {
    header: { id: g, competitions: [{ date: '2026-12-06T18:00Z', status: status('post', 'Final'), competitors: competitors('GB', 'NO', 10, 7) }] },
    boxscore: {
      players: [
        { team: { abbreviation: 'GB' }, statistics: [{ athletes: [athlete('20', 'Jordan', 'Love'), athlete('21', 'Matthew', 'Golden'), athlete('22', 'Micah', 'Parsons')] }] },
        { team: { abbreviation: 'NO' }, statistics: [{ athletes: [athlete('30', 'Spencer', 'Rattler'), athlete('31', 'Noah', 'Fant'), athlete('32', 'Tyler', 'Shough')] }] },
      ],
    },
    drives: {
      previous: [
        {
          id: '1',
          team: { id: '9', abbreviation: 'GB' },
          plays: [play(g, 300, 'Passing Touchdown', '(Shotgun) J.Love pass short right to M.Golden for 9 yards, TOUCHDOWN. B.McManus extra point is GOOD.', { yards: 9, wall: '2026-12-06T18:21:00Z', away: 7, scoring: true })],
        },
        {
          id: '2',
          team: { id: '18', abbreviation: 'NO' },
          plays: [
            play(g, 350, 'Pass Interception Return', '(Shotgun) S.Rattler pass deep left intended for N.Fant INTERCEPTED by X.McKinney at GB 10. X.McKinney to GB 30 for 20 yards (N.Fant).', { yards: 20, wall: '2026-12-06T18:30:00Z', away: 7, turnover: true }),
            play(g, 420, 'Passing Touchdown', 'S.Rattler pass short left to N.Fant for 8 yards, TOUCHDOWN. B.Grupe extra point is GOOD.', { yards: 8, wall: '2026-12-06T18:40:00Z', away: 7, home: 7, scoring: true }),
          ],
        },
      ],
    },
    winprobability: [],
  };
}

function entry({ id, channelId, channel, title, published, description = '', shorts = true }) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  return `<entry>
  <id>yt:video:${id}</id>
  <yt:videoId>${id}</yt:videoId>
  <yt:channelId>${channelId}</yt:channelId>
  <title>${esc(title)}</title>
  <link rel="alternate" href="https://www.youtube.com/${shorts ? `shorts/${id}` : `watch?v=${id}`}"/>
  <author><name>${channel}</name><uri>https://www.youtube.com/channel/${channelId}</uri></author>
  <published>${published}</published>
  <media:group>
   <media:title>${esc(title)}</media:title>
   <media:thumbnail url="https://i1.ytimg.com/vi/${id}/hqdefault.jpg" width="480" height="360"/>
   <media:description>${esc(description)}</media:description>
   <media:community><media:statistics views="1234"/></media:community>
  </media:group>
 </entry>`;
}

export function rss(channelId, channel, entries) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <title>${channel}</title>
 ${entries.map((e) => entry({ channelId, channel, ...e })).join('\n')}
</feed>`;
}

export const NFL_ID = 'UCDVYQ4Zhbm3S2dlz7P1GBDg';
export const CLE_ID = 'UCQQQO7Kdo0cu9iEb19qOoYA';
export const CIN_ID = 'UCnQUpSnJ39KsjZKbT0CprHQ';

export function nflFeed() {
  return rss(NFL_ID, 'NFL', [
    { id: 'td66aaaaaaa', title: 'SHEDEUR SANDERS TO KC CONCEPCION FOR A 66-YARD TD 😱⌚️', published: '2026-12-06T18:29:28+00:00', description: '#NFL #SinglePlay' },
    { id: 'td66bbbbbbb', title: 'Browns rookie receivers are outrageous! TD by KC Concepcion!!', published: '2026-12-06T18:52:50+00:00', shorts: false },
    { id: 'perinetdccc', title: 'Bengals respond right away! Samaje Perine trudges his way to a TD', published: '2026-12-06T18:35:26+00:00', shorts: false },
    { id: 'goldentdddd', title: 'A Golden touchdown in New Orleans', published: '2026-12-06T18:47:47+00:00', shorts: false },
    { id: 'drewupeeeee', title: 'just how they drew it up 😂', published: '2026-12-06T18:54:02+00:00' },
    { id: 'otherggffff', title: 'Jameis Winston fights to break the pylon! Giants take the lead!', published: '2026-12-06T18:54:29+00:00', shorts: false },
    { id: 'mckinneyint', title: 'Xavier McKinney picks off Rattler & takes it 20 yards', published: '2026-12-06T18:36:00+00:00' },
    { id: 'gamehlhhhhh', title: 'Packers vs. Saints Game Highlights | NFL 2026 Season Week 13', published: '2026-12-06T21:40:00+00:00', shorts: false },
  ]);
}

export function cleFeed() {
  return rss(CLE_ID, 'Cleveland Browns', [
    { id: 'sampsontdii', title: 'Sampson takes it to the house! 🏠', published: '2026-12-06T18:09:00+00:00' },
    { id: 'tunneljjjjj', title: 'Run out of the tunnel with Shedeur Sanders! 🔥', published: '2026-12-06T17:50:00+00:00' },
  ]);
}

export function cinFeed() {
  return rss(CIN_ID, 'Cincinnati Bengals', [{ id: 'boardkkkkkk', title: 'Bengals on the board #CINatCLE on CBS/Paramount+', published: '2026-12-06T18:22:00+00:00' }]);
}

/** ESPN's global clips feed: game clips carry the exact ESPN play id. */
export function espnClipsFeed() {
  const nfl = [{ type: 'league', leagueId: 28, description: 'NFL' }];
  const clip = (id, headline, published, extra) => ({
    id,
    headline,
    description: headline,
    originalPublishDate: published,
    timeRestrictions: { expirationDate: '2026-12-08T18:00:00Z' },
    categories: nfl,
    links: { web: { href: `https://www.espn.com/video/clip/_/id/${id}/slug` }, source: { href: 'https://cdn.example/raw.mp4' } },
    thumbnail: `https://espnmedia-cdn.akamaized.net/${id}.jpg`,
    ...extra,
  });
  return {
    videos: [
      clip(50700001, 'Live on CBS: Quincy Williams forces Samaje Perine fumble', '2026-12-06T18:20:00Z', { gameId: Number(CIN_CLE), plays: [{ id: Number(`${CIN_CLE}101`) }] }),
      clip(50700002, 'Live on CBS: Shedeur Sanders finds KC Concepcion for a 66-yard Browns TD', '2026-12-06T18:33:18Z', { gameId: Number(CIN_CLE), plays: [{ id: Number(`${CIN_CLE}476`) }] }),
      clip(50700003, 'Bengals QB exits with injury', '2026-12-06T18:45:00Z', { gameId: Number(CIN_CLE), plays: [] }),
      clip(50700004, 'Old clip that already expired', '2026-12-06T18:46:00Z', { gameId: Number(CIN_CLE), plays: [{ id: Number(`${CIN_CLE}216`) }], timeRestrictions: { expirationDate: '2026-12-06T19:00:00Z' } }),
      { ...clip(50700005, 'College hoops buzzer beater', '2026-12-06T18:50:00Z'), categories: [{ type: 'league', leagueId: 41, description: 'NCAAM' }] },
      clip(50700006, 'Sneaky link', '2026-12-06T18:51:00Z', { links: { web: { href: 'javascript:alert(1)' } } }),
    ],
  };
}

/** A fake http client (same shape as createHttp()) that serves the fixtures. */
export function fakeHttp({ calls = [] } = {}) {
  const route = (url) => {
    calls.push(url);
    if (url.includes('/scoreboard')) return scoreboard();
    if (url.includes(`/summary?event=${CIN_CLE}`)) return summaryCinCle();
    if (url.includes(`/summary?event=${GB_NO}`)) return summaryGbNo();
    if (url.includes(`/summary?event=${SF_NYG}`)) return { header: { id: SF_NYG, competitions: [{ date: '2026-12-06T21:25Z', status: status('pre', '4:25 PM EST'), competitors: competitors('SF', 'NYG', 0, 0) }] } };
    if (url.includes('/summary?event=')) {
      const err = new Error('HTTP 404');
      err.status = 404;
      throw err;
    }
    if (url.includes('/v1/video/clips')) return espnClipsFeed();
    if (url.includes(`channel_id=${NFL_ID}`)) return nflFeed();
    if (url.includes(`channel_id=${CLE_ID}`)) return cleFeed();
    if (url.includes(`channel_id=${CIN_ID}`)) return cinFeed();
    if (url.includes('feeds/videos.xml')) return rss('UCx', 'Other', []);
    throw new Error(`unexpected url ${url}`);
  };
  return {
    calls,
    json: async (url) => route(url),
    text: async (url) => route(url),
    clear() {},
  };
}

export const IDS = { CIN_CLE, GB_NO, SF_NYG };
