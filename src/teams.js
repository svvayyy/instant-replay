// NFL teams keyed by ESPN abbreviation.
// `youtube` is the official team channel ID. Verified 2026-12-06 by checking each
// channel's RSS feed title and recent uploads. Don't trust short handles: @Chiefs and
// @Lions are NOT the official channels.

export const NFL_CHANNEL = { id: 'UCDVYQ4Zhbm3S2dlz7P1GBDg', name: 'NFL' };

export const TEAMS = {
  ARI: { name: 'Arizona Cardinals', nickname: 'Cardinals', aliases: ['cardinals', 'arizona', 'cards', 'az cardinals'], youtube: 'UCzNfiKcvNjLHljohEkO83Rg' },
  ATL: { name: 'Atlanta Falcons', nickname: 'Falcons', aliases: ['falcons', 'atlanta', 'dirty birds'], youtube: 'UCzjCfV3LHyarKbdb-2ScGZg' },
  BAL: { name: 'Baltimore Ravens', nickname: 'Ravens', aliases: ['ravens', 'baltimore'], youtube: 'UCbpj2JAUMb8G_oQQFPeGrhg' },
  BUF: { name: 'Buffalo Bills', nickname: 'Bills', aliases: ['bills', 'buffalo', 'billsmafia'], youtube: 'UCcEvCxUe2Sm5W6MliEUv0vg' },
  CAR: { name: 'Carolina Panthers', nickname: 'Panthers', aliases: ['panthers', 'carolina', 'keeppounding'], youtube: 'UC6vl4XAyO5mZLczhFC8MgpA' },
  CHI: { name: 'Chicago Bears', nickname: 'Bears', aliases: ['bears', 'chicago', 'dabears'], youtube: 'UCP0Cdc6moLMyDJiO0s-yhbQ' },
  CIN: { name: 'Cincinnati Bengals', nickname: 'Bengals', aliases: ['bengals', 'cincinnati', 'cincy', 'whodey'], youtube: 'UCnQUpSnJ39KsjZKbT0CprHQ' },
  CLE: { name: 'Cleveland Browns', nickname: 'Browns', aliases: ['browns', 'cleveland', 'dawgpound'], youtube: 'UCQQQO7Kdo0cu9iEb19qOoYA' },
  DAL: { name: 'Dallas Cowboys', nickname: 'Cowboys', aliases: ['cowboys', 'dallas', 'dallascowboys'], youtube: 'UCC0BPKJxAyxjQoRTYbpW0FQ' },
  DEN: { name: 'Denver Broncos', nickname: 'Broncos', aliases: ['broncos', 'denver', 'broncoscountry'], youtube: 'UCDGdBexlDZA8T7hnweWWyow' },
  DET: { name: 'Detroit Lions', nickname: 'Lions', aliases: ['lions', 'detroit', 'onepride'], youtube: 'UCv5J06V-ESk5_1uriG65f3w' },
  GB: { name: 'Green Bay Packers', nickname: 'Packers', aliases: ['packers', 'green bay', 'gopackgo'], youtube: 'UCJtI-l6La0zniodFtSHYrBg' },
  HOU: { name: 'Houston Texans', nickname: 'Texans', aliases: ['texans', 'houston'], youtube: 'UCa_FcpOBe8G6VAR18RYS-aA' },
  IND: { name: 'Indianapolis Colts', nickname: 'Colts', aliases: ['colts', 'indianapolis', 'indy'], youtube: 'UCyYn26HPC4HIedifGnNbjBw' },
  JAX: { name: 'Jacksonville Jaguars', nickname: 'Jaguars', aliases: ['jaguars', 'jacksonville', 'jags', 'duuuval'], youtube: 'UCsGacW6z0GedR-Wv45SBRZg' },
  KC: { name: 'Kansas City Chiefs', nickname: 'Chiefs', aliases: ['chiefs', 'kansas city', 'chiefskingdom'], youtube: 'UC-hXefb6XBFSubWz6Ezf_lA' },
  LAC: { name: 'Los Angeles Chargers', nickname: 'Chargers', aliases: ['chargers', 'bolts', 'boltup'], youtube: 'UCUyz_gEY_N-KBU4zjt2s-uQ' },
  LAR: { name: 'Los Angeles Rams', nickname: 'Rams', aliases: ['rams', 'ramshouse'], youtube: 'UCyJ6yZdVUkBvt2vl4R03jcA' },
  LV: { name: 'Las Vegas Raiders', nickname: 'Raiders', aliases: ['raiders', 'las vegas', 'raidernation'], youtube: 'UC1es5fp8FEK1L0EgHjCvmtQ' },
  MIA: { name: 'Miami Dolphins', nickname: 'Dolphins', aliases: ['dolphins', 'miami', 'finsup'], youtube: 'UCHUSfEzpSRkUUsRkk_aJwDw' },
  MIN: { name: 'Minnesota Vikings', nickname: 'Vikings', aliases: ['vikings', 'minnesota', 'skol'], youtube: 'UCcsw_KrB_wg5lQ5nXWR_LFA' },
  NE: { name: 'New England Patriots', nickname: 'Patriots', aliases: ['patriots', 'new england', 'pats'], youtube: 'UCMm_V8YjmnZRhToXIqDYDuw' },
  NO: { name: 'New Orleans Saints', nickname: 'Saints', aliases: ['saints', 'new orleans', 'whodat'], youtube: 'UCwuddf1JrodMlc5fYpVlrQA' },
  NYG: { name: 'New York Giants', nickname: 'Giants', aliases: ['giants', 'nygiants', 'big blue'], youtube: 'UCk2FqoG8dN5EAz5WU3A0D7A' },
  NYJ: { name: 'New York Jets', nickname: 'Jets', aliases: ['jets', 'nyjets', 'gang green'], youtube: 'UCROj9vBjc4ZW3AL4cd_BjHg' },
  PHI: { name: 'Philadelphia Eagles', nickname: 'Eagles', aliases: ['eagles', 'philadelphia', 'philly', 'flyeaglesfly'], youtube: 'UCaogx6OHpsGg0zuGRKsjbtQ' },
  PIT: { name: 'Pittsburgh Steelers', nickname: 'Steelers', aliases: ['steelers', 'pittsburgh', 'herewego'], youtube: 'UChaRXjMDs4ppKfnTPE6Z89w' },
  SEA: { name: 'Seattle Seahawks', nickname: 'Seahawks', aliases: ['seahawks', 'seattle', 'gohawks'], youtube: 'UCzkFCRiMcOBeef8xcaqipmw' },
  SF: { name: 'San Francisco 49ers', nickname: '49ers', aliases: ['49ers', 'niners', 'san francisco', 'fttb'], youtube: 'UCeIOarQkwmGhimim9cDUTng' },
  TB: { name: 'Tampa Bay Buccaneers', nickname: 'Buccaneers', aliases: ['buccaneers', 'bucs', 'tampa bay', 'tampa'], youtube: 'UC0Wwu7r1ybaaR09ANhudTzA' },
  TEN: { name: 'Tennessee Titans', nickname: 'Titans', aliases: ['titans', 'tennessee', 'titanup'], youtube: 'UCHBsqVkFraWvtNd1w0Qx4_g' },
  WSH: { name: 'Washington Commanders', nickname: 'Commanders', aliases: ['commanders', 'washington', 'httc'], youtube: 'UC2a0ENbCZqIO5C1fWXGXZXA' },
};

// Phrases that name more than one team. A mention counts for every team listed.
const SHARED_ALIASES = {
  'los angeles': ['LAC', 'LAR'],
  'new york': ['NYG', 'NYJ'],
};

// Some sources use other abbreviations than ESPN (e.g. JAC/WAS/LA). Map them in.
const ABBR_ALIASES = { JAC: 'JAX', WAS: 'WSH', LA: 'LAR', ARZ: 'ARI', CLV: 'CLE', BLT: 'BAL', HST: 'HOU', SD: 'LAC', OAK: 'LV', STL: 'LAR' };

export function canonicalAbbr(abbr) {
  if (!abbr) return null;
  const up = String(abbr).toUpperCase();
  if (TEAMS[up]) return up;
  return ABBR_ALIASES[up] ?? null;
}

const CHANNEL_TO_TEAM = new Map(Object.entries(TEAMS).map(([abbr, t]) => [t.youtube, abbr]));

/** ESPN abbreviation of the team that owns this YouTube channel, or null. */
export function teamForChannel(channelId) {
  return CHANNEL_TO_TEAM.get(channelId) ?? null;
}

const ALIAS_LIST = [
  ...Object.entries(TEAMS).flatMap(([abbr, t]) => t.aliases.map((a) => [a, [abbr]])),
  ...Object.entries(SHARED_ALIASES),
];

/**
 * Teams named in an already-normalized string (see text.normalize), plus matchup
 * hashtags like #CINatCLE or #MIAvsDEN found in the raw string.
 */
export function teamsMentioned(normalized, raw = '') {
  const padded = ` ${normalized} `;
  const found = new Set();
  for (const [alias, abbrs] of ALIAS_LIST) {
    if (padded.includes(` ${alias} `)) abbrs.forEach((a) => found.add(a));
  }
  for (const m of String(raw).matchAll(/#([A-Za-z]{2,3})(?:at|vs|v)([A-Za-z]{2,3})\b/g)) {
    const a = canonicalAbbr(m[1]);
    const b = canonicalAbbr(m[2]);
    if (a && b) {
      found.add(a);
      found.add(b);
    }
  }
  return found;
}
