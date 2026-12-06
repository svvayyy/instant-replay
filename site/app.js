// The live parts of the site: this week's big plays (from data/latest.json, which a
// GitHub Action refreshes during games), the "Latest" ticker in the hero, and the
// copy buttons. Everything from the data file is untrusted text: it is only ever
// set with textContent, and links are checked before use.

const PAGE = 9;
const grid = document.getElementById('grid');
const meta = document.getElementById('plays-meta');
const title = document.getElementById('plays-title');
const controls = document.getElementById('controls');
const teamSelect = document.getElementById('team');
const sortSelect = document.getElementById('sort');
const moreButton = document.getElementById('more');
const ticker = document.getElementById('ticker');
const tickerText = document.getElementById('ticker-text');

const state = { data: null, filter: 'all', team: '', sort: 'impact', shown: PAGE };

const YT_ID = /^[A-Za-z0-9_-]{6,20}$/;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

/** Only links to the official sources we use. */
function safeUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    if (!/(^|\.)(youtube\.com|espn\.com)$/.test(u.hostname)) return null;
    return u.href;
  } catch {
    return null;
  }
}

function youtubeId(clip) {
  if (clip.source !== 'youtube') return null;
  const m = String(clip.embedUrl || clip.url || '').match(/(?:embed\/|shorts\/|[?&]v=)([A-Za-z0-9_-]{6,20})/);
  return m && YT_ID.test(m[1]) ? m[1] : null;
}

function ago(iso) {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

const CATEGORY_LABEL = { td: 'TD', long: 'Big gain', turnover: 'Turnover', return: 'Return', safety: 'Safety', blocked: 'Blocked kick', fg: 'Long FG' };

function matchLabel(clip) {
  if (clip.exact) return { text: 'Exact match', cls: 'match exact' };
  if (clip.label === 'high') return { text: 'Strong match', cls: 'match' };
  return { text: 'Likely match', cls: 'match' };
}

function channelName(clip) {
  if (clip.source === 'espn') return 'ESPN';
  return clip.channel ? `${clip.channel} on YouTube` : 'YouTube';
}

function mediaFor(play) {
  // Prefer a YouTube clip: it has a thumbnail and plays right here.
  const yt = play.clips.find((c) => youtubeId(c));
  if (yt) {
    const id = youtubeId(yt);
    const thumb = /^https:\/\/i\d?\.ytimg\.com\//.test(yt.thumbnail || '') ? yt.thumbnail : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    const button = el('button', { type: 'button', class: 'media', 'aria-label': `Play clip: ${play.description}` },
      el('img', { src: thumb, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'strict-origin-when-cross-origin' }),
      el('span', { class: 'play-icon', 'aria-hidden': 'true' }));
    button.addEventListener('click', () => {
      const frame = el('iframe', {
        src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`,
        title: yt.title || play.description,
        allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
        referrerpolicy: 'strict-origin-when-cross-origin',
      });
      const holder = el('div', { class: 'media' }, frame);
      button.replaceWith(holder);
      frame.focus();
    }, { once: true });
    return { node: button, clip: yt };
  }
  // ESPN clips can't be embedded, so they get a scoreboard-style card that links out.
  const espn = play.clips.find((c) => c.source === 'espn' && safeUrl(c.url));
  if (espn) {
    const { team, head, sub } = scorebug(play);
    const link = el('a', { class: 'media bug', href: safeUrl(espn.url), target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Watch on ESPN: ${play.description}` },
      el('span', { class: 'bug-top' },
        team ? el('span', { class: 'bug-team', text: team }) : el('span'),
        el('span', { class: 'bug-src', text: 'ESPN clip' })),
      el('span', { class: 'bug-main' },
        el('span', { class: 'bug-head', text: head }),
        sub ? el('span', { class: 'bug-sub', text: sub }) : null),
      el('span', { class: 'bug-go', text: 'Watch on ESPN ↗' }));
    return { node: link, clip: espn };
  }
  return null;
}

/** The big words on an ESPN card: who, what, how far. */
function scorebug(play) {
  const t = new Set(play.tags || play.categories || []);
  const defense = t.has('turnover') || t.has('safety') || t.has('sack');
  const team = (defense ? play.defense : play.offense) || '';
  let head = 'Big play';
  if (t.has('td') && t.has('turnover')) head = t.has('int') ? 'Pick six' : 'Defensive TD';
  else if (t.has('td')) head = 'Touchdown';
  else if (t.has('int')) head = 'Interception';
  else if (t.has('fumble_lost')) head = 'Fumble';
  else if (t.has('safety')) head = 'Safety';
  else if (t.has('blocked')) head = 'Blocked kick';
  else if (play.kind === 'fg') head = 'Field goal';
  else if (t.has('return')) head = 'Big return';
  const y = Number(play.yards);
  let sub = '';
  if (play.kind === 'fg' && play.kickDistance) sub = `${play.kickDistance}-yard kick`;
  else if (t.has('turnover') || t.has('return')) sub = y > 0 ? `${y}-yard return` : '';
  else if (y > 0 && play.kind === 'pass') sub = `${y}-yard pass`;
  else if (y > 0 && play.kind === 'rush') sub = `${y}-yard run`;
  return { team, head, sub };
}

function card(play) {
  const media = mediaFor(play);
  if (!media) return null;
  const best = media.clip; // the label describes the clip that's shown
  const m = matchLabel(best);

  const cats = (play.categories || []).filter((c) => CATEGORY_LABEL[c]).slice(0, 2);
  const metaRow = el('div', { class: 'play-meta' },
    el('strong', { text: `Q${play.period} ${play.clock ?? ''}`.trim() }),
    el('span', { text: play.game || '' }),
    ...cats.map((c) => el('span', { class: `tag ${c}`, text: CATEGORY_LABEL[c] })));

  const foot = el('div', { class: 'play-foot' }, el('span', { class: m.cls, title: best.reasons?.length ? best.reasons.join(', ') : null, text: m.text }));
  const seen = new Set();
  for (const clip of play.clips) {
    const href = safeUrl(clip.url);
    const name = channelName(clip);
    if (!href || seen.has(name)) continue; // one link per channel is plenty
    seen.add(name);
    foot.append(el('a', { href, target: '_blank', rel: 'noopener noreferrer', title: clip.title, 'aria-label': `${name} clip: ${play.description} (opens in a new tab)`, text: `${name} ↗` }));
  }

  return el('article', { class: 'play' }, media.node,
    el('div', { class: 'play-body' }, metaRow, el('p', { class: 'play-desc', text: play.description }), foot));
}

const live = (c) => !c.expiresAt || Date.parse(c.expiresAt) > Date.now();

function visiblePlays() {
  const { data, filter, team, sort } = state;
  // ESPN removes game clips after about 48 hours; hide them as soon as they expire.
  let plays = data.plays.map((p) => ({ ...p, clips: (p.clips || []).filter(live) })).filter((p) => p.clips.length);
  if (filter !== 'all') plays = plays.filter((p) => p.categories?.includes(filter));
  if (team) plays = plays.filter((p) => p.offense === team || p.defense === team);
  const time = (p) => Date.parse(p.wallclock) || 0;
  plays = [...plays].sort(sort === 'recent' ? (a, b) => time(b) - time(a) : (a, b) => (b.impact ?? 0) - (a.impact ?? 0) || time(b) - time(a));
  return plays;
}

function render() {
  const plays = visiblePlays();
  grid.replaceChildren();
  const cards = plays.slice(0, state.shown).map(card).filter(Boolean);
  if (cards.length) grid.append(...cards);
  else grid.append(el('p', { class: 'empty', text: state.data.plays.length ? 'No clips for this filter yet.' : 'No clips yet this week. They show up a few minutes after each big play.' }));
  moreButton.hidden = plays.length <= state.shown;
}

function setupControls(data) {
  const teams = new Set();
  for (const g of data.games) {
    if (g.state === 'pre') continue;
    teams.add(g.away.abbr);
    teams.add(g.home.abbr);
  }
  const names = new Map(data.games.flatMap((g) => [[g.away.abbr, g.away.name], [g.home.abbr, g.home.name]]));
  for (const abbr of [...teams].filter(Boolean).sort((a, b) => (names.get(a) || a).localeCompare(names.get(b) || b))) {
    teamSelect.append(el('option', { value: abbr, text: names.get(abbr) || abbr }));
  }
  for (const chip of controls.querySelectorAll('.chip')) {
    chip.addEventListener('click', () => {
      state.filter = chip.dataset.filter;
      state.shown = PAGE;
      for (const c of controls.querySelectorAll('.chip')) c.setAttribute('aria-pressed', String(c === chip));
      render();
    });
  }
  teamSelect.addEventListener('change', () => {
    state.team = teamSelect.value;
    state.shown = PAGE;
    render();
  });
  sortSelect.addEventListener('change', () => {
    state.sort = sortSelect.value;
    state.shown = PAGE;
    render();
  });
  moreButton.addEventListener('click', () => {
    state.shown += PAGE;
    render();
  });
  controls.hidden = false;
}

function showTicker(data) {
  const latest = [...data.plays].filter((p) => p.clips?.length).sort((a, b) => (Date.parse(b.wallclock) || 0) - (Date.parse(a.wallclock) || 0))[0];
  if (!latest) return;
  tickerText.textContent = `${latest.game} · ${latest.description}`;
  ticker.hidden = false;
}

async function load() {
  try {
    const res = await fetch('data/latest.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data.plays) || !Array.isArray(data.games)) throw new Error('bad data');
    state.data = data;
    const started = data.games.filter((g) => g.state !== 'pre').length;
    title.textContent = /^Week /.test(data.label) ? `${data.label}’s big plays` : `${data.label} big plays`;
    const parts = [`Updated ${ago(data.generatedAt)}`];
    if (data.totals?.clips) parts.push(`${data.totals.clips} clips for ${data.totals.withClips} plays from ${started} game${started === 1 ? '' : 's'}`);
    meta.textContent = `${parts.join(' · ')}. Refreshes about every 20 minutes while games are on.`;
    setupControls(data);
    render();
    showTicker(data);
  } catch (err) {
    meta.textContent = 'Couldn’t load this week’s plays right now. Run it yourself with the commands below.';
    grid.replaceChildren();
  }
}

for (const button of document.querySelectorAll('.copy')) {
  button.addEventListener('click', async () => {
    const text = button.previousElementSibling?.textContent ?? '';
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(button.previousElementSibling);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      button.textContent = 'Selected';
    }
    setTimeout(() => (button.textContent = 'Copy'), 1600);
  });
}

load();
