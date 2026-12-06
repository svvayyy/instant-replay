import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { createClipStore, createReplay } from '../src/index.js';
import { runMcpServer } from '../src/mcp.js';
import { NOW, fakeHttp } from './fixtures/nfl.js';

/** Send JSON-RPC lines to the server and collect every reply. */
async function session(lines) {
  const input = new PassThrough();
  const output = new PassThrough();
  const replay = createReplay({ http: fakeHttp(), store: createClipStore({ file: null }), youtubeApiKey: null, log: () => {}, now: () => NOW });
  const done = runMcpServer({ replay, input, output, log: () => {} });
  let buf = '';
  output.on('data', (d) => (buf += d));
  for (const l of lines) input.write(`${typeof l === 'string' ? l : JSON.stringify(l)}\n`);
  input.end();
  await done;
  return buf.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

const byId = (msgs, id) => msgs.find((m) => m.id === id);

test('initialize negotiates the protocol version and lists tools', async () => {
  const msgs = await session([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'ping' },
  ]);
  assert.equal(msgs.length, 3, 'notifications get no reply');
  assert.equal(byId(msgs, 1).result.protocolVersion, '2025-06-18');
  assert.equal(byId(msgs, 1).result.serverInfo.name, 'instant-replay');
  assert.deepEqual(byId(msgs, 2).result.tools.map((t) => t.name), ['list_games', 'get_highlights', 'find_play', 'get_play']);
  assert.deepEqual(byId(msgs, 3).result, {});
});

test('unknown protocol versions fall back to the newest supported one', async () => {
  const [msg] = await session([{ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } }]);
  assert.match(msg.result.protocolVersion, /^\d{4}-\d{2}-\d{2}$/);
  assert.notEqual(msg.result.protocolVersion, '1999-01-01');
});

test('tools/call returns readable text plus structured data', async () => {
  const msgs = await session([
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_highlights', arguments: { date: '2026-12-06', team: 'CLE', types: ['td'] } } },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'find_play', arguments: { query: 'Concepcion 66 yard TD', date: '2026-12-06' } } },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_games', arguments: { date: '2026-12-06' } } },
  ]);
  const hl = byId(msgs, 1).result;
  assert.equal(hl.structuredContent.plays.length, 3);
  assert.match(hl.content[0].text, /KC Concepcion/);
  assert.match(hl.content[0].text, /youtube\.com\/shorts\/td66aaaaaaa/);
  assert.match(byId(msgs, 2).result.content[0].text, /66-yard TD pass/);
  assert.match(byId(msgs, 3).result.content[0].text, /CIN @ CLE/);
});

test('tool errors are reported in-band; protocol errors as JSON-RPC errors', async () => {
  const msgs = await session([
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_highlights', arguments: { types: ['dunks'] } } },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'nope', arguments: {} } },
    { jsonrpc: '2.0', id: 3, method: 'resources/list' },
    'this is not json',
  ]);
  assert.equal(byId(msgs, 1).result.isError, true);
  assert.match(byId(msgs, 1).result.content[0].text, /dunks/);
  assert.equal(byId(msgs, 2).error.code, -32602);
  assert.equal(byId(msgs, 3).error.code, -32601);
  assert.equal(byId(msgs, null).error.code, -32700);
});

test('JSON-RPC batches get one array reply; bad arguments are -32602', async () => {
  const msgs = await session([
    [
      { jsonrpc: '2.0', id: 1, method: 'ping' },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    ],
    [],
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_games', arguments: 'str' } },
  ]);
  const batch = msgs.find(Array.isArray);
  assert.deepEqual(batch.map((m) => m.id).sort(), [1, 2]);
  assert.equal(msgs.find((m) => !Array.isArray(m) && m.id === null).error.code, -32600);
  assert.equal(byId(msgs.filter((m) => !Array.isArray(m)), 3).error.code, -32602);
});
