#!/usr/bin/env node
// instant-replay CLI: highlights | games | find | play | watch | serve | mcp

import { createClipStore, createHttp, createReplay } from '../src/index.js';
import { runMcpServer } from '../src/mcp.js';
import { createServer } from '../src/server.js';
import { runWatch } from '../src/watch.js';

const HELP = `instant-replay: big NFL plays + official clips of that exact play

Usage:
  instant-replay [highlights] [options]   Big plays with clips (default command)
  instant-replay games [--date D|--week N]
  instant-replay find "<what happened>" [--date D]
  instant-replay play <espnPlayId>
  instant-replay watch --players "Saquon Barkley,MIN D/ST" [--types td]
                                           Alerts as they happen: each new play, then its
                                           clip, then any correction (one line each)
  instant-replay serve [--port 8787] [--host 127.0.0.1]   HTTP API + demo page
  instant-replay mcp                       MCP server on stdio (for AI agents)

Options:
  --date YYYY-MM-DD   default today (US Eastern); also "yesterday"
  --week N            regular-season week instead of a date
  --game ID           one ESPN game id
  --team ABBR         e.g. CLE, KC, SF
  --players LIST      only plays involving these players: full names or ESPN ids,
                      comma-separated; "MIN D/ST" for a team defense; "Josh Allen (BUF)"
                      to pin a player to a team
  --player TEXT       older, looser filter: any player whose name contains TEXT
  --cursor C          "now", "start" or a cursor from the last --json result: only
                      what changed since then
  --types LIST        td,long,turnover,int,fumble,sack,fg,return,safety,blocked,fourth_down,all
  --min-yards N       threshold for "long" plays (default 20)
  --min-confidence X  hide clips below X, 0-1 (default 0.5)
  --with-clips        only plays that have a clip
  --sort time|impact|yards
  --json              print raw JSON
  --no-store          don't read/write the local clip cache

Watch options:
  --players-file F    players, one per line (re-read when the file changes)
  --interval S        seconds between checks while a game is on (default 60)
  --idle-interval S   seconds between checks otherwise (default 300)
  --format F          text (default), json or compact: one line per event
  --webhook URL       POST each event there (repeat for more than one)
  --webhook-format F  json (default: the event plus text/content), discord or slack
  --state FILE        where it remembers what it reported
                      (default ~/.cache/instant-replay/watch-<filters>.json)
  --backlog           also report plays that happened before it started
  --once              check once and exit

Env:
  YOUTUBE_API_KEY         optional; lets older games find clips past the RSS window
  INSTANT_REPLAY_STORE    clip cache file (default ~/.cache/instant-replay/clips.json)
  PORT, HOST              for "serve"
`;

function parseArgs(argv) {
  const out = { _: [] };
  const set = (key, value) => {
    // A flag given twice (--webhook a --webhook b) becomes a list.
    if (key in out) out[key] = [].concat(out[key], value);
    else out[key] = value;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const k = eq >= 0 ? a.slice(2, eq) : a.slice(2);
      const key = k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      if (eq >= 0) set(key, a.slice(eq + 1));
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) set(key, argv[++i]);
      else set(key, true);
    } else out._.push(a);
  }
  return out;
}

const list = (v) => (v == null || v === true ? [] : [].concat(v).flatMap((x) => String(x).split(',')).map((x) => x.trim()).filter(Boolean));
const one = (v) => (Array.isArray(v) ? v.at(-1) : v);

const args = parseArgs(process.argv.slice(2));
const command = args._[0] ?? 'highlights';
if (args.help || args.h || command === 'help') {
  process.stdout.write(HELP);
  process.exit(0);
}

const log = (m) => process.stderr.write(`[instant-replay] ${m}\n`);
const http = createHttp();
const replay = createReplay({ http, store: createClipStore({ file: args.store === false || args.noStore ? null : undefined, log }), log });

const opts = {
  date: one(args.date),
  week: one(args.week),
  gameId: one(args.game),
  team: one(args.team),
  players: list(args.players),
  player: one(args.player),
  types: one(args.types),
  minYards: one(args.minYards),
  minConfidence: one(args.minConfidence),
  onlyWithClips: args.withClips === true,
  sort: one(args.sort),
  limit: one(args.limit),
  cursor: one(args.cursor),
  scope: one(args.scope),
};

function printPlay(p) {
  console.log(`  Q${p.period} ${String(p.clock ?? '').padStart(5)}  ${p.description}  [${p.categories.join(', ')}]`);
  if (!p.clips.length) console.log('             (no clip yet)');
  for (const c of p.clips.slice(0, 2)) console.log(`             ▶ ${c.url}  ${c.channel} · ${c.label} ${c.confidence}  "${c.title}"`);
}

async function main() {
  switch (command) {
    case 'highlights': {
      const data = await replay.highlights(opts);
      if (args.json) return console.log(JSON.stringify(data, null, 2));
      if (data.cursor) {
        for (const p of data.plays) console.log(`${p.change === 'clip' ? 'CLIP' : 'NEW'}  ${p.alert.replace(/\s*\n\s*/g, ' ')}`);
        for (const c of data.corrections) console.log(`CORRECTION  ${c.alert.replace(/\s*\n\s*/g, ' ')}`);
        if (!data.plays.length && !data.corrections.length) console.log(data.since ? `Nothing new since ${data.since}.` : 'Nothing to report yet.');
        data.notes.forEach((n) => console.log(`note: ${n}`));
        console.log(`\nnext cursor: ${data.cursor}`);
        return;
      }
      for (const g of data.games) {
        const plays = data.plays.filter((p) => p.gameId === g.id);
        if (!plays.length && g.state === 'pre') continue;
        console.log(`\n${g.shortName}  ${g.away.score ?? 0}-${g.home.score ?? 0}  (${g.detail})`);
        plays.forEach(printPlay);
        for (const v of g.highlightVideos) console.log(`  ▶ full game highlights: ${v.url}  "${v.title}"`);
      }
      console.log(`\n${data.total} plays, ${data.withClips} with clips.`);
      data.notes.forEach((n) => console.log(`note: ${n}`));
      return;
    }
    case 'games': {
      const data = await replay.games(opts);
      if (args.json) return console.log(JSON.stringify(data, null, 2));
      for (const g of data.games) console.log(`${g.id}  ${g.shortName.padEnd(11)} ${String(g.away.score ?? 0).padStart(2)}-${String(g.home.score ?? 0).padEnd(2)}  ${g.detail}`);
      return;
    }
    case 'find': {
      const query = args._.slice(1).join(' ') || args.query;
      const data = await replay.findPlays({ ...opts, query, limit: args.limit ?? 3 });
      if (args.json) return console.log(JSON.stringify(data, null, 2));
      if (!data.results.length) console.log(`No play matched "${query}".`);
      for (const r of data.results) {
        console.log(`${r.game}  (match ${r.matchScore})`);
        printPlay(r);
      }
      return;
    }
    case 'play': {
      const data = await replay.getPlay(args._[1], { gameId: args.game });
      if (args.json) return console.log(JSON.stringify(data, null, 2));
      console.log(data.game.shortName);
      printPlay(data.play);
      return;
    }
    case 'watch': {
      const controller = new AbortController();
      process.on('SIGINT', () => controller.abort());
      process.on('SIGTERM', () => controller.abort());
      await runWatch({
        replay,
        http,
        players: list(args.players ?? args.player),
        playersFile: one(args.playersFile),
        types: one(args.types),
        minYards: one(args.minYards),
        minConfidence: one(args.minConfidence),
        onlyWithClips: args.withClips === true,
        interval: Number(one(args.interval) ?? 60),
        idleInterval: Number(one(args.idleInterval) ?? 300),
        webhooks: args.webhook == null || args.webhook === true ? [] : [].concat(args.webhook).map(String), // verbatim: URLs can contain commas
        webhookFormat: one(args.webhookFormat) ?? 'json',
        format: one(args.format) ?? 'text',
        statePath: one(args.state),
        backlog: args.backlog === true,
        once: args.once === true,
        signal: controller.signal,
        log: (m) => process.stderr.write(`[instant-replay watch] ${m}\n`),
      });
      replay.store.flush();
      return;
    }
    case 'serve': {
      const port = Number(args.port ?? process.env.PORT ?? 8787);
      const host = args.host ?? process.env.HOST ?? '127.0.0.1';
      const server = createServer(replay, { log });
      const stopPolling = replay.startPolling();
      server.listen(port, host, () => log(`listening on http://${host}:${port}  (demo page at /, API at /v1)`));
      const shutdown = () => {
        stopPolling();
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 2000).unref();
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
      return;
    }
    case 'mcp': {
      await runMcpServer({ replay });
      replay.store.flush();
      return;
    }
    default:
      process.stderr.write(`Unknown command "${command}".\n\n${HELP}`);
      process.exitCode = 2;
  }
}

main().catch((err) => {
  process.stderr.write(`Error: ${err.message}\n`);
  process.exitCode = 1;
});
