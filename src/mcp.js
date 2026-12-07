// Minimal MCP (Model Context Protocol) server over stdio, no SDK needed.
// Newline-delimited JSON-RPC 2.0: initialize, ping, tools/list, tools/call.
// stdout is reserved for protocol messages; logs go to stderr.

import { createInterface } from 'node:readline';
import { VERSION } from './http.js';
import { CATEGORIES } from './plays.js';

const SUPPORTED_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const TYPE_NAMES = ['all', ...Object.keys(CATEGORIES)];

const dateProp = { type: 'string', description: 'Game date, YYYY-MM-DD (US Eastern). Defaults to today (or, with a cursor, to live games and the last 30 hours). Also accepts "today"/"yesterday".' };

// Measured over Week 13 of the 2026 season.
const TIMING = 'Timing: a play shows up about a minute after it happens. Clips come later: usually 5-20 minutes (fastest about 4 min; typical 13 min for team/NFL YouTube clips and 19 min for ESPN clips), sometimes hours, and many plays never get one. Clips with exact: true are ESPN clips tied to that exact play; the rest are matched by title, with a confidence from 0 to 1 (0.8+ is high). Some YouTube clips (the NFL\'s and a few teams\') only play on youtube.com, so share the url rather than embedUrl unless embeddable is true.';

const weekProp = { type: 'integer', description: 'Regular-season week number instead of a date (e.g. 13).' };

export const TOOLS = [
  {
    name: 'list_games',
    description: 'List NFL games for a date or week with scores and status (pre / in / post). Use the returned game ids with get_highlights.',
    inputSchema: { type: 'object', properties: { date: dateProp, week: weekProp }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'get_highlights',
    description:
      'Big plays from NFL games (touchdowns, long runs/catches, turnovers, etc.) with official clips of that exact play (ESPN, and the NFL and team YouTube channels) when one exists. Each play has a plain-English description, yards, quarter/clock, players, the star of the play and clips with a confidence score. ' +
      'For alerts ("tell me when my players score"), use cursor: call once with cursor "now", then keep calling with the cursor from the last result. Each call returns only what changed: new plays (change "new"), plays whose clip just arrived (change "clip"), and corrections for plays that were overturned or changed. Every changed play has a ready-to-send `alert` message. ' +
      TIMING,
    inputSchema: {
      type: 'object',
      properties: {
        date: dateProp,
        week: weekProp,
        gameId: { type: 'string', description: 'ESPN game id to limit results to one game.' },
        team: { type: 'string', description: 'Team abbreviation (CLE, KC, SF, ...). Limits to that team\'s game.' },
        players: {
          type: 'array',
          items: { type: 'string' },
          description: 'Only plays involving these players: full names ("Saquon Barkley", "Ken Walker" works for Kenneth Walker III) or ESPN player ids. A team defense like "MIN D/ST" matches that team\'s takeaways, safeties, blocked kicks and return TDs. A last name alone matches every player with that name.',
        },
        player: { type: 'string', description: 'Deprecated: use players.' },
        cursor: {
          type: 'string',
          description: 'For polling and alerts. First call: "now" (start from this moment) or "start" (also get plays that already happened). Then pass the cursor from the previous result to get only what changed since. With a cursor and no date/week/gameId, it follows live games and games from the last 30 hours.',
        },
        types: { type: 'array', items: { type: 'string', enum: TYPE_NAMES }, description: `Play categories. Default: td, long, turnover, return, safety, blocked. Options: ${Object.entries(CATEGORIES).map(([k, c]) => `${k} = ${c.label}`).join('; ')}; all = every notable play.` },
        minYards: { type: 'integer', description: 'Yards needed for a "long" play. Default 20.' },
        minConfidence: { type: 'number', description: 'Hide clips below this match confidence (0-1). Default 0.5.' },
        onlyWithClips: { type: 'boolean', description: 'Only return plays that have at least one clip.' },
        sort: { type: 'string', enum: ['time', 'impact', 'yards'], description: 'time (default), impact (win-probability swing) or yards.' },
        limit: { type: 'integer', description: 'Max plays to return. Default 25 for agents.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'find_play',
    description: 'Find a specific play from a description, e.g. "Concepcion 66 yard touchdown" or "Tykee Smith interception", and return it with its clips.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'What happened, in plain words. Player names help most.' },
        date: dateProp,
        week: weekProp,
        team: { type: 'string', description: 'Optional team abbreviation to narrow the search.' },
        limit: { type: 'integer', description: 'Max results. Default 3.' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'get_play',
    description: 'Get one play by its ESPN play id, with every candidate clip and why it matched.',
    inputSchema: { type: 'object', properties: { playId: { type: 'string' } }, required: ['playId'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
];

function playLine(p) {
  const head = `${p.game ?? ''} Q${p.period} ${p.clock ?? ''}: ${p.description} [${(p.categories || []).join(', ')}] (play ${p.id})`;
  const clips = (p.clips || []).slice(0, 3).map((c) => `   ▶ ${c.url}  (${c.channel}, ${c.label} confidence ${c.confidence}) "${c.title}"`);
  return [head, ...(clips.length ? clips : ['   no clip found yet'])].join('\n');
}

/** What changed since the cursor, one line each, then the next cursor. */
function changesText(data) {
  const flat = (s) => s.replace(/\s*\n\s*/g, ' ');
  const lines = [];
  const added = data.plays.filter((p) => p.change === 'new').length;
  const clips = data.plays.filter((p) => p.change === 'clip').length;
  if (!data.plays.length && !data.corrections.length) {
    lines.push(data.since ? `Nothing new since ${data.since}.` : 'Nothing to report yet.');
  } else {
    lines.push(`${data.since ? `Since ${data.since}` : 'So far'}: ${added} new play${added === 1 ? '' : 's'}, ${clips} clip${clips === 1 ? '' : 's'} ready, ${data.corrections.length} correction${data.corrections.length === 1 ? '' : 's'}.`);
  }
  for (const p of data.plays) {
    const who = p.matched?.length ? ` [players: ${[...new Set(p.matched.map((m) => m.name))].join(', ')}]` : '';
    lines.push(`${p.change === 'clip' ? 'CLIP' : 'NEW'} (play ${p.id})${who}: ${flat(p.alert)}`);
  }
  for (const c of data.corrections) lines.push(`CORRECTION (play ${c.playId}): ${flat(c.alert)}`);
  if (data.more) lines.push('More updates are waiting: call again right away with the next cursor.');
  lines.push(...data.notes);
  lines.push(`Next cursor (pass it as "cursor" next time): ${data.cursor}`);
  return lines.join('\n');
}

function gameLine(g) {
  return `${g.id}  ${g.shortName}  ${g.away.score ?? 0}-${g.home.score ?? 0}  ${g.detail ?? g.state}`;
}

/** Compact text for the model, full JSON in structuredContent for programs. */
function toResult(text, data) {
  return { content: [{ type: 'text', text }], structuredContent: data };
}

export async function callTool(replay, name, args = {}) {
  switch (name) {
    case 'list_games': {
      const data = await replay.games(args);
      return toResult(data.games.length ? data.games.map(gameLine).join('\n') : 'No games found.', data);
    }
    case 'get_highlights': {
      const data = await replay.highlights({ limit: 25, ...args });
      if (data.cursor) return toResult(changesText(data), data);
      const listed = data.total > data.plays.length ? ` Showing the first ${data.plays.length}.` : '';
      const lines = [`${data.total} plays found; ${data.withClips} of those listed have clips.${listed}`, ...data.plays.map(playLine), ...data.notes];
      return toResult(lines.join('\n'), data);
    }
    case 'find_play': {
      const data = await replay.findPlays({ limit: 3, ...args });
      const text = data.results.length ? data.results.map(playLine).join('\n') : `No play matched "${args.query}".${data.notes.length ? ` ${data.notes.join(' ')}` : ''}`;
      return toResult(text, data);
    }
    case 'get_play': {
      const data = await replay.getPlay(args.playId);
      return toResult(playLine(data.play), data);
    }
    default: {
      const err = new Error(`Unknown tool: ${name}`);
      err.code = -32602;
      throw err;
    }
  }
}

export function runMcpServer({ replay, input = process.stdin, output = process.stdout, log = (m) => process.stderr.write(`[instant-replay mcp] ${m}\n`) } = {}) {
  const send = (msg) => output.write(`${JSON.stringify(msg)}\n`);
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

  async function handle(msg, out = send) {
    const reply = (id, result) => out({ jsonrpc: '2.0', id, result });
    const fail = (id, code, message) => out({ jsonrpc: '2.0', id, error: { code, message } });
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      if (msg && msg.id !== undefined && msg.method === undefined) return; // a response to us; ignore
      return fail(msg?.id ?? null, -32600, 'Invalid Request');
    }
    const { id, method, params } = msg;
    const isNotification = id === undefined;
    try {
      let result;
      switch (method) {
        case 'initialize': {
          const asked = params?.protocolVersion;
          result = {
            protocolVersion: SUPPORTED_PROTOCOLS.includes(asked) ? asked : SUPPORTED_PROTOCOLS[0],
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'instant-replay', title: 'Instant Replay (NFL plays + clips)', version: VERSION },
            instructions: 'Use get_highlights for "what happened" questions (big plays + video links), find_play to locate one specific play, list_games for scores and game ids. For alerts, call get_highlights with players and cursor "now", then call it again on a schedule (every 1-5 minutes during games) with the cursor from the last result; send each play\'s `alert` text, then send the clip when the same play comes back with change "clip". Clips come 5-20 minutes after a play, sometimes much later. Always share the clip url.',
          };
          break;
        }
        case 'ping':
          result = {};
          break;
        case 'tools/list':
          result = { tools: TOOLS };
          break;
        case 'tools/call': {
          const args = params?.arguments ?? {};
          if (typeof args !== 'object' || Array.isArray(args)) {
            const err = new Error('Invalid params: arguments must be an object');
            err.code = -32602;
            throw err;
          }
          try {
            result = await callTool(replay, params?.name, args);
          } catch (err) {
            if (err.code === -32602) throw err;
            result = { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
          }
          break;
        }
        default:
          if (isNotification) return; // notifications/initialized, notifications/cancelled, ...
          return fail(id, -32601, `Method not found: ${method}`);
      }
      if (!isNotification) reply(id, result);
    } catch (err) {
      log(`${method} failed: ${err.message}`);
      if (!isNotification) fail(id, typeof err.code === 'number' ? err.code : -32603, err.message);
    }
  }

  const rl = createInterface({ input, crlfDelay: Infinity });
  const pending = new Set();
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return fail(null, -32700, 'Parse error');
    }
    let p;
    if (Array.isArray(msg)) {
      if (!msg.length) return fail(null, -32600, 'Invalid Request');
      // JSON-RPC batch (older MCP versions): one array reply, notifications omitted.
      const replies = [];
      p = Promise.all(msg.map((m) => handle(m, (r) => replies.push(r)))).then(() => {
        if (replies.length) output.write(`${JSON.stringify(replies)}\n`);
      });
    } else {
      p = handle(msg);
    }
    p = p.finally(() => pending.delete(p));
    pending.add(p);
  });
  return new Promise((resolve) => rl.on('close', async () => {
    await Promise.allSettled([...pending]);
    resolve();
  }));
}
