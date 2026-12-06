#!/usr/bin/env node
// instant-replay CLI: highlights | games | find | play | serve | mcp

import { createClipStore, createReplay } from '../src/index.js';
import { runMcpServer } from '../src/mcp.js';
import { createServer } from '../src/server.js';

const HELP = `instant-replay: big NFL plays + official clips of that exact play

Usage:
  instant-replay [highlights] [options]   Big plays with clips (default command)
  instant-replay games [--date D|--week N]
  instant-replay find "<what happened>" [--date D]
  instant-replay play <espnPlayId>
  instant-replay serve [--port 8787] [--host 127.0.0.1]   HTTP API + demo page
  instant-replay mcp                       MCP server on stdio (for AI agents)

Options:
  --date YYYY-MM-DD   default today (US Eastern); also "yesterday"
  --week N            regular-season week instead of a date
  --game ID           one ESPN game id
  --team ABBR         e.g. CLE, KC, SF
  --player NAME       only plays involving this player
  --types LIST        td,long,turnover,int,fumble,sack,fg,return,safety,blocked,fourth_down,all
  --min-yards N       threshold for "long" plays (default 20)
  --min-confidence X  hide clips below X, 0-1 (default 0.5)
  --with-clips        only plays that have a clip
  --sort time|impact|yards
  --json              print raw JSON
  --no-store          don't read/write the local clip cache

Env:
  YOUTUBE_API_KEY         optional; lets older games find clips past the RSS window
  INSTANT_REPLAY_STORE    clip cache file (default ~/.cache/instant-replay/clips.json)
  PORT, HOST              for "serve"
`;

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, inline] = a.slice(2).split('=', 2);
      const key = k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      if (inline !== undefined) out[key] = inline;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) out[key] = argv[++i];
      else out[key] = true;
    } else out._.push(a);
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const command = args._[0] ?? 'highlights';
if (args.help || args.h || command === 'help') {
  process.stdout.write(HELP);
  process.exit(0);
}

const log = (m) => process.stderr.write(`[instant-replay] ${m}\n`);
const replay = createReplay({ store: createClipStore({ file: args.store === false || args.noStore ? null : undefined, log }), log });

const opts = {
  date: args.date,
  week: args.week,
  gameId: args.game,
  team: args.team,
  player: args.player,
  types: args.types,
  minYards: args.minYards,
  minConfidence: args.minConfidence,
  onlyWithClips: args.withClips === true,
  sort: args.sort,
  limit: args.limit,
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
