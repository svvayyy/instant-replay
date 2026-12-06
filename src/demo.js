// The page served at "/": today's highlights with the matched clips embedded.
// Plain HTML + fetch against this server's own /v1 API.

export function demoPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>instant-replay</title>
<style>
  :root { color-scheme: light dark; --muted: #8a8f98; --card: rgba(127,127,127,.08); --line: rgba(127,127,127,.2); }
  body { font: 15px/1.45 system-ui, -apple-system, sans-serif; margin: 0 auto; max-width: 1100px; padding: 24px 16px 64px; }
  h1 { margin: 0 0 4px; font-size: 26px; }
  .sub { color: var(--muted); margin: 0 0 18px; }
  form { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; align-items: center; }
  input, select, button { font: inherit; padding: 6px 8px; border-radius: 8px; border: 1px solid var(--line); background: transparent; }
  button { cursor: pointer; }
  .game { margin: 26px 0 8px; font-weight: 700; font-size: 17px; }
  .game small { color: var(--muted); font-weight: 400; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
  .play { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 12px; }
  .meta { color: var(--muted); font-size: 13px; }
  .desc { font-weight: 600; margin: 4px 0 8px; }
  .tag { display: inline-block; font-size: 11px; border: 1px solid var(--line); border-radius: 99px; padding: 0 7px; margin-right: 4px; }
  .clip iframe { width: 100%; aspect-ratio: 16 / 9; border: 0; border-radius: 10px; background: #000; }
  .clip iframe.portrait { aspect-ratio: 9 / 16; max-height: 520px; }
  .clip .why { font-size: 12px; color: var(--muted); margin-top: 4px; }
  .none { color: var(--muted); font-size: 13px; font-style: italic; }
  .high { color: #18a058; } .medium { color: #d08a00; } .low { color: #d03050; }
  code { font-size: 13px; }
</style>
</head>
<body>
<h1>instant-replay 🏈</h1>
<p class="sub">Big NFL plays matched to official clips of that exact play. JSON: <code>/v1/highlights</code> · <a href="/v1">API index</a> · <a href="https://github.com/svvayyy/instant-replay">GitHub</a></p>
<form id="f">
  <input type="date" name="date">
  <input name="team" placeholder="Team (e.g. CLE)" size="12">
  <select name="types">
    <option value="">TDs, long plays, turnovers…</option>
    <option value="td">Touchdowns</option>
    <option value="long">Long plays</option>
    <option value="turnover">Turnovers</option>
    <option value="sack">Sacks</option>
    <option value="all">Everything notable</option>
  </select>
  <label><input type="checkbox" name="onlyWithClips" value="true" checked> only plays with clips</label>
  <button>Load</button>
</form>
<div id="out">Loading…</div>
<script>
const f = document.getElementById('f');
const out = document.getElementById('out');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function load() {
  const p = new URLSearchParams();
  for (const [k, v] of new FormData(f)) if (v) p.set(k, k === 'date' ? v : v);
  out.textContent = 'Loading…';
  try {
    const res = await fetch('/v1/highlights?' + p);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || res.status);
    let html = '<p class="meta">' + data.withClips + ' of ' + data.total + ' plays have a clip.' + (data.notes || []).map((n) => ' ' + esc(n)).join('') + '</p>';
    for (const g of data.games) {
      const plays = data.plays.filter((x) => x.gameId === g.id);
      if (!plays.length && g.state === 'pre') continue;
      html += '<div class="game">' + esc(g.shortName) + ' <small>' + esc(g.away.score ?? '') + '–' + esc(g.home.score ?? '') + ' · ' + esc(g.detail) + '</small></div><div class="grid">';
      for (const pl of plays) {
        const c = pl.clips.find((x) => x.embedUrl);
        html += '<div class="play"><div class="meta">Q' + esc(pl.period) + ' ' + esc(pl.clock) + ' · ' + pl.categories.map((t) => '<span class="tag">' + esc(t) + '</span>').join('') + '</div>';
        html += '<div class="desc">' + esc(pl.description) + '</div>';
        const shape = c && c.url.includes('/shorts/') ? 'portrait' : '';
        if (c) html += '<div class="clip"><iframe class="' + shape + '" loading="lazy" src="' + esc(c.embedUrl) + '" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="why"><span class="' + esc(c.label) + '">' + esc(c.label) + ' ' + esc(c.confidence) + '</span> · ' + esc(c.channel) + ': ' + esc(c.title) + '</div></div>';
        for (const l of pl.clips.filter((x) => x !== c)) {
          html += '<div class="why">▶ <a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.channel) + ': ' + esc(l.title) + '</a> <span class="' + esc(l.label) + '">' + (l.exact ? 'exact' : esc(l.label)) + '</span></div>';
        }
        if (!pl.clips.length) html += '<div class="none">No clip found yet</div>';
        html += '</div>';
      }
      html += '</div>';
    }
    out.innerHTML = html || 'No games.';
  } catch (e) { out.textContent = 'Error: ' + e.message; }
}
f.addEventListener('submit', (e) => { e.preventDefault(); load(); });
load();
</script>
</body>
</html>`;
}
