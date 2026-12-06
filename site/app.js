// The live parts of the site: this week's big plays (from data/latest.json, which a
// GitHub Action refreshes during games), the latest play in the hero, the filter
// dropdowns, and the terminal tabs. Everything from the data file is untrusted text:
// it is only ever set with textContent, and links are checked before use.

const PAGE = 12; // divides evenly into 1, 2 and 3 columns
const $ = (id) => document.getElementById(id);
const grid = $('grid');
const meta = $('plays-meta');
const title = $('plays-title');
const controls = $('controls');
const moreButton = $('more');
const latest = $('latest');
const latestWhen = $('latest-when');
const latestText = $('latest-text');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const state = { data: null, plays: [], filter: 'all', team: '', sort: 'impact', shown: PAGE };
const dropdowns = {};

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

const time = (p) => Date.parse(p.wallclock) || 0;

/** Team logo from ESPN's CDN; the "dark" set is drawn for dark backgrounds. */
function teamLogo(abbr, { dark = false, cls = 'logo' } = {}) {
  if (!/^[A-Z]{2,3}$/.test(abbr || '')) return null;
  const img = el('img', { class: cls, src: `https://a.espncdn.com/i/teamlogos/nfl/${dark ? '500-dark' : '500'}/${abbr.toLowerCase()}.png`, alt: '', loading: 'lazy', decoding: 'async', width: '40', height: '40' });
  img.addEventListener('error', () => img.remove(), { once: true });
  return img;
}

/** Cut-out player photo (transparent PNG) from ESPN's CDN. */
function headshot(star) {
  if (!star || !/^\d{3,10}$/.test(star.id || '')) return null;
  const img = el('img', { class: 'bug-player', src: `https://a.espncdn.com/i/headshots/nfl/players/full/${star.id}.png`, alt: '', loading: 'lazy', decoding: 'async' });
  img.addEventListener('error', () => img.remove(), { once: true });
  return img;
}
const liveClip = (c) => !c.expiresAt || Date.parse(c.expiresAt) > Date.now();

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

/** How long ago a play happened, for the hero tag. Only "Just now" when it really is. */
function recency(iso) {
  const min = (Date.now() - Date.parse(iso)) / 60_000;
  if (!Number.isFinite(min)) return { text: 'Latest', fresh: false };
  if (min < 15) return { text: 'Just now', fresh: true };
  if (min < 60) return { text: `${Math.round(min)} min ago`, fresh: false };
  const h = Math.round(min / 60);
  if (h < 24) return { text: `${h} hr ago`, fresh: false };
  const d = Math.round(h / 24);
  return { text: d === 1 ? 'Yesterday' : `${d} days ago`, fresh: false };
}

const FILTERS = [
  ['all', 'All plays'],
  ['td', 'Touchdowns'],
  ['turnover', 'Turnovers'],
  ['long', 'Long plays'],
  ['return', 'Big returns'],
  ['fg', 'Long field goals'],
  ['safety', 'Safeties'],
  ['blocked', 'Blocked kicks'],
];
const SORTS = [
  ['impact', 'Biggest moments'],
  ['recent', 'Most recent'],
];

// ---------------------------------------------------------------------------
// Play cards

function matchLabel(clip) {
  if (clip.exact) return { text: 'Exact match', cls: 'match exact' };
  if (clip.label === 'high') return { text: 'Strong match', cls: 'match' };
  return { text: 'Likely match', cls: 'match likely' };
}

/** Short source name for a clip link: ESPN, NFL, or the team ("Browns"). */
function sourceName(clip) {
  if (clip.source === 'espn') return 'ESPN';
  const channel = String(clip.channel || 'YouTube');
  return channel === 'NFL' ? 'NFL' : channel.split(' ').pop();
}

/** The big words on an ESPN card: who, what, how far. */
function scorebug(play) {
  const t = new Set(play.tags || play.categories || []);
  const defense = t.has('turnover') || t.has('safety') || t.has('sack');
  const team = teamOf(play) || (defense ? play.defense : play.offense) || '';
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

/** A 16:9 thumbnail (no letterbox bars), falling back to the small one if the big one is missing. */
function thumbnail(id) {
  const img = el('img', { class: 'thumb', src: `https://i.ytimg.com/vi/${id}/hq720.jpg`, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'strict-origin-when-cross-origin' });
  img.addEventListener('error', () => { img.src = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`; }, { once: true });
  return img;
}

// Some channels (the NFL, the 49ers...) block their videos from playing on other sites.
// The data file says which clips were checked; unchecked NFL clips are assumed blocked.
const blockedHere = new Set(); // videos that failed to play during this visit
const embeddable = (c) => {
  const id = youtubeId(c);
  if (!id || blockedHere.has(id) || c.embeddable === false) return false;
  return c.embeddable === true || c.channel !== 'NFL';
};

const YT_ORIGIN = 'https://www.youtube-nocookie.com';

/** Listens to the embedded player (YouTube's postMessage protocol) and calls onBlocked on a playback error. */
function watchForBlock(frame, onBlocked) {
  let timer = null;
  let tries = 0;
  const onMessage = (e) => {
    if (e.origin !== YT_ORIGIN || e.source !== frame.contentWindow) return;
    clearInterval(timer);
    let data;
    try {
      data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
    } catch {
      return;
    }
    if (data?.event === 'onError') {
      window.removeEventListener('message', onMessage);
      if (frame.isConnected) onBlocked(data.info);
    } else if (data?.event === 'infoDelivery' && data.info?.playerState === 1) {
      window.removeEventListener('message', onMessage); // it's playing
    }
  };
  window.addEventListener('message', onMessage);
  frame.addEventListener('load', () => {
    timer = setInterval(() => {
      if (++tries > 40 || !frame.isConnected) return clearInterval(timer);
      frame.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), YT_ORIGIN);
    }, 250);
  }, { once: true });
}

// ---- Team colors: a gradient in the team's color with a jersey-mesh texture (see styles.css).

const teamColor = new Map(); // abbr -> "#rrggbb", filled from the data file

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  const x = rgb(a), y = rgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Sets the card's gradient colors. Light team colors are deepened so white text stays readable. */
function paint(node, abbr) {
  let c = teamColor.get(abbr) || '#013369';
  if (luminance(c) > 0.18) c = mix(c, '#000000', 0.42);
  if (luminance(c) < 0.012) c = mix(c, '#ffffff', 0.1); // black teams still get a little sheen
  node.style.setProperty('--team', c);
  node.style.setProperty('--team-hi', mix(c, '#ffffff', 0.16));
  node.style.setProperty('--team-lo', mix(c, '#02060f', 0.72));
}

/** The graphic every card shows: team color, logo, the player, what happened, and a watch button. */
function graphic(play, tag, { href, label, button }) {
  const { head, sub } = scorebug(play);
  const team = teamOf(play) || '';
  const node = el(href ? 'a' : 'button', href
    ? { class: 'media bug', href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${label}: ${play.description} (opens in a new tab)` }
    : { class: 'media bug', type: 'button', 'aria-label': `${label}: ${play.description}` },
    headshot(play.star),
    el('span', { class: 'bug-top' },
      team ? el('span', { class: 'bug-team' }, teamLogo(team, { dark: true, cls: 'bug-logo' }), el('span', { text: team })) : el('span'),
      el('span', { class: 'bug-src', text: tag })),
    el('span', { class: 'bug-main' },
      el('span', { class: 'bug-head', text: head }),
      sub ? el('span', { class: 'bug-sub', text: sub }) : null),
    el('span', { class: `bug-btn${button.icon ? ' yt' : ''}` }, button.icon ? el('span', { class: 'bug-play', 'aria-hidden': 'true' }) : null, el('span', { text: button.text })));
  paint(node, team);
  return node;
}

function mediaFor(play) {
  // A YouTube clip that's allowed on other sites plays right here when you tap Watch.
  const yt = play.clips.find((c) => embeddable(c) && c.embeddable === true) || play.clips.find(embeddable);
  if (yt) {
    const id = youtubeId(yt);
    const node = graphic(play, `${sourceName(yt)} clip`, { label: 'Play clip', button: { icon: true, text: 'Watch' } });
    node.addEventListener('click', () => {
      const frame = el('iframe', {
        src: `${YT_ORIGIN}/embed/${id}?autoplay=1&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`,
        title: yt.title || play.description,
        allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
        referrerpolicy: 'strict-origin-when-cross-origin',
      });
      const holder = el('div', { class: 'media' }, frame);
      node.replaceWith(holder);
      frame.focus();
      // If the owner blocks playback here, swap back to the card with a YouTube link.
      watchForBlock(frame, () => {
        blockedHere.add(id);
        const href = safeUrl(yt.url) || `https://www.youtube.com/watch?v=${id}`;
        const link = graphic(play, 'Plays on YouTube only', { href, label: 'Watch on YouTube', button: { icon: true, text: 'Watch on YouTube ↗' } });
        holder.replaceWith(link);
        link.focus();
      });
    }, { once: true });
    return { node, clip: yt };
  }
  // Clips blocked on other sites (the NFL's, the 49ers'...): Watch opens YouTube.
  const blocked = play.clips.find((c) => youtubeId(c) && safeUrl(c.url));
  if (blocked) {
    return { node: graphic(play, `${sourceName(blocked)} clip`, { href: safeUrl(blocked.url), label: 'Watch on YouTube', button: { icon: true, text: 'Watch on YouTube ↗' } }), clip: blocked };
  }
  // ESPN clips can't be embedded either: Watch opens espn.com.
  const espn = play.clips.find((c) => c.source === 'espn' && safeUrl(c.url));
  if (espn) {
    return { node: graphic(play, 'ESPN clip', { href: safeUrl(espn.url), label: 'Watch on ESPN', button: { text: 'Watch on ESPN ↗' } }), clip: espn };
  }
  return null;
}

function card(play) {
  const media = mediaFor(play);
  if (!media) return null;
  const m = matchLabel(media.clip); // the label describes the clip that's shown

  const links = el('span', { class: 'play-links' });
  const seen = new Set();
  for (const clip of play.clips) {
    if (clip === media.clip && media.node.tagName === 'A') continue; // the graphic already opens it
    const href = safeUrl(clip.url);
    const name = sourceName(clip);
    if (!href || seen.has(name)) continue;
    seen.add(name);
    links.append(el('a', { href, target: '_blank', rel: 'noopener noreferrer', title: `${clip.channel || name}: ${clip.title}`, 'aria-label': `${clip.channel || name} clip: ${play.description} (opens in a new tab)`, text: `${name} ↗` }));
  }

  const when = [`Q${play.period} ${play.clock ?? ''}`.trim(), play.game].filter(Boolean).join(' · ');
  return el('article', { class: 'play', 'data-id': play.id, tabindex: '-1' },
    el('div', { class: 'play-media' }, media.node),
    el('div', { class: 'play-body' },
      el('h3', { class: 'play-title', text: play.description }),
      el('p', { class: 'play-desc', text: when }),
      el('div', { class: 'play-foot' },
        el('span', { class: m.cls, title: media.clip.reasons?.length ? media.clip.reasons.join(', ') : null, text: m.text }),
        links.childElementCount ? links : null)));
}

/** The team that made the play: the scorer's team, or the defense on a turnover, sack or safety. */
function teamOf(play) {
  if (play.star?.team) return play.star.team;
  const t = new Set(play.tags || []);
  return t.has('turnover') || t.has('sack') || t.has('safety') ? play.defense : play.offense;
}

function visiblePlays() {
  const { filter, team, sort } = state;
  let plays = state.plays;
  if (filter !== 'all') plays = plays.filter((p) => p.categories?.includes(filter));
  if (team) plays = plays.filter((p) => teamOf(p) === team);
  return [...plays].sort(sort === 'recent' ? (a, b) => time(b) - time(a) : (a, b) => (b.impact ?? 0) - (a.impact ?? 0) || time(b) - time(a));
}

function render() {
  const plays = visiblePlays();
  const cards = plays.slice(0, state.shown).map(card).filter(Boolean);
  grid.replaceChildren(...(cards.length ? cards : [el('p', { class: 'empty', text: state.plays.length ? 'No clips for these filters yet.' : 'No clips yet this week. They show up a few minutes after each big play.' })]));
  moreButton.hidden = plays.length <= state.shown;
  const status = $('plays-status');
  if (status && state.data) status.textContent = `${plays.length} play${plays.length === 1 ? '' : 's'} found`;
}

// ---------------------------------------------------------------------------
// Dropdowns: a button that opens a listbox. Keyboard: arrows, Home/End, type to
// jump, Enter or Space to pick, Escape to close.

let dropdownCount = 0;
let openDropdown = null;
document.addEventListener('pointerdown', (e) => {
  if (openDropdown && !openDropdown.root.contains(e.target)) openDropdown.close(false);
}, true);
// Phones fire resize when the address bar hides on scroll; only a width change closes menus.
let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth !== lastWidth) openDropdown?.close(false);
  lastWidth = window.innerWidth;
});

function dropdown({ label, getOptions, value, onChange }) {
  const id = `dd${++dropdownCount}`;
  const valueEl = el('span', { class: 'dd-value' });
  const button = el('button', { type: 'button', class: 'dd-btn', id: `${id}-btn`, 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-controls': `${id}-list` },
    el('span', { class: 'dd-label', id: `${id}-label`, text: label }),
    valueEl,
    el('span', { class: 'dd-chev', 'aria-hidden': 'true' }));
  const list = el('ul', { class: 'dd-menu', role: 'listbox', id: `${id}-list`, 'aria-labelledby': `${id}-label`, tabindex: '-1', hidden: true });
  const root = el('div', { class: 'dd' }, button, list);

  let items = [];
  let current = value;
  let active = -1;
  let typed = '';
  let typedAt = 0;

  function sync() {
    const selected = items.find((x) => x.value === current) || items[0];
    valueEl.replaceChildren(...[selected?.logo ? teamLogo(selected.logo, { cls: 'dd-logo' }) : null, selected ? selected.label : ''].filter(Boolean));
    for (const x of items) x.li.setAttribute('aria-selected', String(x.value === current));
  }

  function setOptions(opts) {
    items = opts.map((o, i) => {
      const li = el('li', { class: o.count === 0 ? 'dd-opt none' : 'dd-opt', role: 'option', id: `${id}-o${i}`, 'aria-selected': 'false' },
        el('span', { class: 'dd-check', 'aria-hidden': 'true' }),
        o.logo ? teamLogo(o.logo, { cls: 'dd-logo' }) : null,
        el('span', { class: 'dd-opt-label', text: o.label }),
        o.count != null ? el('span', { class: 'dd-count', text: String(o.count) }) : null);
      li.addEventListener('click', () => {
        choose(i);
        close(true);
      });
      li.addEventListener('pointermove', () => setActive(i, false));
      return { ...o, li };
    });
    list.replaceChildren(...items.map((x) => x.li));
    sync();
  }

  function setActive(i, scroll = true) {
    if (!items.length) return;
    active = Math.max(0, Math.min(items.length - 1, i));
    items.forEach((x, j) => x.li.classList.toggle('active', j === active));
    list.setAttribute('aria-activedescendant', items[active].li.id);
    if (scroll) items[active].li.scrollIntoView({ block: 'nearest' });
  }

  function choose(i) {
    const next = items[i]?.value;
    if (next === undefined || next === current) return;
    current = next;
    sync();
    onChange(next);
  }

  function open() {
    if (openDropdown && openDropdown !== api) openDropdown.close(false);
    setOptions(getOptions());
    list.hidden = false;
    root.classList.add('open');
    button.setAttribute('aria-expanded', 'true');
    list.classList.remove('flip');
    if (list.getBoundingClientRect().right > window.innerWidth - 8) list.classList.add('flip');
    setActive(Math.max(0, items.findIndex((x) => x.value === current)));
    list.focus({ preventScroll: true });
    openDropdown = api;
  }

  function close(focusButton = true) {
    if (list.hidden) return;
    list.hidden = true;
    root.classList.remove('open');
    button.setAttribute('aria-expanded', 'false');
    list.removeAttribute('aria-activedescendant');
    if (openDropdown === api) openDropdown = null;
    if (focusButton) button.focus();
  }

  function typeahead(ch) {
    const now = Date.now();
    typed = now - typedAt > 700 ? ch : typed + ch;
    typedAt = now;
    // Pressing the same letter again cycles through the options that start with it.
    if (typed.length > 1 && [...typed].every((c) => c === typed[0])) typed = typed[0];
    const start = typed.length === 1 ? active + 1 : active;
    for (let n = 0; n < items.length; n++) {
      const j = (start + n) % items.length;
      if (items[j].label.toLowerCase().startsWith(typed)) return setActive(j);
    }
  }

  button.addEventListener('click', () => (list.hidden ? open() : close()));
  button.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      open();
    }
  });
  list.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowDown') setActive(active + 1);
    else if (k === 'ArrowUp') setActive(active - 1);
    else if (k === 'Home') setActive(0);
    else if (k === 'End') setActive(items.length - 1);
    else if (k === 'PageDown') setActive(active + 8);
    else if (k === 'PageUp') setActive(active - 8);
    else if (k === 'Enter' || k === ' ') {
      choose(active);
      close(true);
    } else if (k === 'Escape') close(true);
    else if (k === 'Tab') {
      close(false);
      return;
    } else if (k.length === 1 && /\S/.test(k) && !e.metaKey && !e.ctrlKey && !e.altKey) typeahead(k.toLowerCase());
    else return;
    e.preventDefault();
  });
  list.addEventListener('focusout', (e) => {
    if (!root.contains(e.relatedTarget)) close(false);
  });

  const api = {
    root,
    close,
    setOptions,
    setValue(v) {
      current = v;
      sync();
    },
  };
  setOptions(getOptions());
  return api;
}

function setupControls(data) {
  // Counts follow the other filters, so a choice never leads to an empty page by surprise.
  const matches = ({ filter = state.filter, team = state.team } = {}) => state.plays.filter((p) =>
    (filter === 'all' || p.categories?.includes(filter)) && (!team || teamOf(p) === team)).length;

  const names = new Map(data.games.flatMap((g) => [[g.away.abbr, g.away.name], [g.home.abbr, g.home.name]]));
  const teams = [...new Set(data.games.filter((g) => g.state !== 'pre').flatMap((g) => [g.away.abbr, g.home.abbr]).filter(Boolean))]
    .map((abbr) => ({ abbr, name: names.get(abbr) || abbr }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const filterOptions = () => FILTERS
    .map(([value, label]) => ({ value, label, count: matches({ filter: value }) }))
    .filter((o) => o.value === 'all' || o.value === state.filter || state.plays.some((p) => p.categories?.includes(o.value)));
  const teamOptions = () => [
    { value: '', label: 'All teams', count: matches({ team: '' }) },
    ...teams.map((t) => ({ value: t.abbr, label: t.name, logo: t.abbr, count: matches({ team: t.abbr }) })),
  ];

  const update = (key) => (value) => {
    state[key] = value;
    state.shown = PAGE;
    render();
  };
  dropdowns.filter = dropdown({ label: 'Plays', getOptions: filterOptions, value: state.filter, onChange: update('filter') });
  dropdowns.team = dropdown({ label: 'Team', getOptions: teamOptions, value: state.team, onChange: update('team') });
  dropdowns.sort = dropdown({ label: 'Sort', getOptions: () => SORTS.map(([value, label]) => ({ value, label })), value: state.sort, onChange: update('sort') });
  controls.replaceChildren(dropdowns.filter.root, dropdowns.team.root, dropdowns.sort.root);
  controls.hidden = false;

  moreButton.addEventListener('click', () => {
    const from = state.shown;
    state.shown += PAGE;
    render();
    // Keep keyboard focus on the page: move it to the first new card.
    grid.querySelectorAll('.play')[from]?.focus();
  });
}

// ---------------------------------------------------------------------------
// The latest play in the hero

function showLatest() {
  const play = [...state.plays].sort((a, b) => time(b) - time(a))[0];
  if (!play) return;
  const r = recency(play.wallclock);
  latestWhen.textContent = r.text;
  latest.classList.toggle('fresh', r.fresh);
  latestText.textContent = `${play.game} · ${play.description}`;
  latest.setAttribute('aria-label', `Latest play, ${r.text.toLowerCase()}: ${play.game}, ${play.description}`);
  latest.hidden = false;
}

// Clicking it shows the plays newest first, with that play at the top.
latest.addEventListener('click', (e) => {
  if (!state.data) return;
  e.preventDefault();
  Object.assign(state, { filter: 'all', team: '', sort: 'recent', shown: PAGE });
  dropdowns.filter?.setValue('all');
  dropdowns.team?.setValue('');
  dropdowns.sort?.setValue('recent');
  render();
  history.replaceState(null, '', '#plays');
  $('plays').scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  title.focus({ preventScroll: true });
  const first = grid.querySelector('.play');
  if (first) {
    first.classList.add('flash');
    setTimeout(() => first.classList.remove("flash"), 3200);
  }
});

// ---------------------------------------------------------------------------
// Load this week's plays

async function load() {
  try {
    const res = await fetch('data/latest.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data.plays) || !Array.isArray(data.games)) throw new Error('bad data');
    state.data = data;
    for (const g of data.games) for (const t of [g.away, g.home]) if (t?.abbr && /^#[0-9a-f]{6}$/i.test(t.color || '')) teamColor.set(t.abbr, t.color);
    // ESPN removes game clips after about 48 hours, so expired ones are dropped here too.
    state.plays = data.plays.map((p) => ({ ...p, clips: (p.clips || []).filter(liveClip) })).filter((p) => p.clips.length);
    const started = data.games.filter((g) => g.state !== 'pre').length;
    title.textContent = /^Week /.test(data.label) ? `${data.label}’s big plays` : `${data.label} big plays`;
    const parts = [`Updated ${ago(data.generatedAt)}`];
    const clips = state.plays.reduce((n, p) => n + p.clips.length, 0);
    if (clips) parts.push(`${clips} clips for ${state.plays.length} plays from ${started} game${started === 1 ? '' : 's'}`);
    meta.textContent = `${parts.join(' · ')}. Refreshes every few minutes while games are on.`;
    setupControls(data);
    render();
    showLatest();
    setInterval(showLatest, 60_000);
  } catch {
    meta.textContent = 'Couldn’t load this week’s plays right now. Run it yourself with the commands below.';
    grid.replaceChildren();
  }
}

// ---------------------------------------------------------------------------
// "Use it your way": tabs that switch the terminal window, and its copy button

const tabs = [...document.querySelectorAll('.mode')];
const panel = $('term-panel');
const outputs = [...panel.querySelectorAll('.term-pre')];
const termTitle = $('term-title');
const copyButton = $('term-copy');

function selectMode(tab, focus = false) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  }
  for (const pre of outputs) pre.hidden = pre.dataset.mode !== tab.dataset.mode;
  panel.setAttribute('aria-labelledby', tab.querySelector('.mode-name').id);
  termTitle.textContent = tab.dataset.title || '';
  if (focus) tab.focus();
}

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectMode(tab));
  tab.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    let j = null;
    if (step) j = (i + step + tabs.length) % tabs.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = tabs.length - 1;
    if (j === null) return;
    e.preventDefault();
    selectMode(tabs[j], true);
  });
});

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or no clipboard permission: copy through a hidden textarea.
    const area = el('textarea', { readonly: true, 'aria-hidden': 'true', class: 'visually-hidden' });
    area.value = text;
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    area.remove();
    copyButton.focus();
    return ok;
  }
}

copyButton.addEventListener('click', async () => {
  const pre = outputs.find((p) => !p.hidden);
  const ok = await copyText(pre?.dataset.copy || '');
  copyButton.textContent = ok ? 'Copied' : 'Couldn’t copy';
  setTimeout(() => (copyButton.textContent = 'Copy command'), 1600);
});

load();
