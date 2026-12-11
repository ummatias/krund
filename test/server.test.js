import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createServer } from '../server/server.js';
import { MSG } from '../shared/protocol.js';
import { MAX_PLAYERS } from '../shared/constants.js';

let srv;
let base;

before(async () => {
  srv = createServer({ port: 0, seed: 42, log: () => {} });
  await srv.listen();
  base = `127.0.0.1:${srv.port}`;
});
after(() => srv.close());

function connect() {
  const ws = new WebSocket(`ws://${base}/ws`);
  const inbox = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw);
    const i = waiters.findIndex((w) => w.type === msg.type);
    if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
    else inbox.push(msg);
  });
  const client = {
    ws,
    send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    next(type, ms = 2000) {
      const i = inbox.findIndex((m) => m.type === type);
      if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timeout waiting for ${type}`)), ms);
        waiters.push({ type, resolve: (m) => { clearTimeout(timer); resolve(m); } });
      });
    },
    open: () => new Promise((r, j) => { ws.once('open', r); ws.once('error', j); }),
    closed: () => new Promise((r) => ws.once('close', (code) => r(code))),
  };
  return client;
}

async function joined(name) {
  const c = connect();
  await c.open();
  c.send({ type: MSG.HELLO, name });
  const welcome = await c.next(MSG.WELCOME);
  return { ...c, id: welcome.id, welcome };
}

test('GET /info reports mode, players, seed and a LAN address', async () => {
  const res = await fetch(`http://${base}/info`);
  assert.equal(res.status, 200);
  const info = await res.json();
  assert.equal(info.mode, 'deathmatch');
  assert.equal(info.seed, 42);
  assert.equal(info.max_players, MAX_PLAYERS);
  assert.equal(typeof info.address, 'string');
});

test('static files are served and traversal returns 404', async () => {
  const shared = await fetch(`http://${base}/shared/protocol.js`);
  assert.equal(shared.status, 200);
  assert.match(shared.headers.get('content-type'), /javascript/);
  const three = await fetch(`http://${base}/vendor/three/three.module.js`);
  assert.equal(three.status, 200);
  const bad = await fetch(`http://${base}/shared/%2e%2e/package.json`);
  assert.equal(bad.status, 404);
});

test('hello → welcome + spawn, then snapshots stream in', async () => {
  const c = await joined('Tester');
  assert.equal(c.welcome.seed, 42);
  const spawn = await c.next(MSG.SPAWN);
  assert.equal(spawn.spawn_seq, 1);
  const snap = await c.next(MSG.SNAPSHOT);
  assert.ok(snap.players.some((row) => row[0] === c.id));
  c.ws.close();
});

test('chat is relayed to other players and garbage input does not crash the server', async () => {
  const a = await joined('A');
  const b = await joined('B');
  a.send('not json{');
  a.send({ type: 'nope' });
  a.send({ type: MSG.CHAT, text: 'gg' });
  const chat = await b.next(MSG.CHAT);
  assert.equal(chat.text, 'gg');
  assert.equal(chat.id, a.id);
  a.ws.close();
  b.ws.close();
});

test('messages before hello are ignored; a second hello is ignored', async () => {
  const c = connect();
  await c.open();
  c.send({ type: MSG.CHAT, text: 'early' });
  c.send({ type: MSG.HELLO, name: 'Late' });
  const w = await c.next(MSG.WELCOME);
  c.send({ type: MSG.HELLO, name: 'Again' });
  await c.next(MSG.SNAPSHOT);
  assert.equal(srv.game.players.get(w.id).name, 'Late');
  c.ws.close();
});

test('leaving broadcasts player_left', async () => {
  const a = await joined('Stay');
  const b = await joined('Go');
  b.ws.close();
  const left = await a.next(MSG.PLAYER_LEFT);
  assert.equal(left.id, b.id);
  a.ws.close();
});

test('the 13th connection receives server_full and is closed', async () => {
  for (let i = 0; i < 50 && srv.game.players.size > 0; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(srv.game.players.size, 0, 'previous tests left players connected');
  const clients = [];
  for (let i = 0; i < MAX_PLAYERS; i++) clients.push(await joined(`p${i}`));
  const extra = connect();
  await extra.open();
  extra.send({ type: MSG.HELLO, name: 'extra' });
  const err = await extra.next(MSG.ERROR);
  assert.equal(err.code, 'server_full');
  await extra.closed();
  for (const c of clients) c.ws.close();
});

test('a client flooding messages is disconnected with a policy close', async () => {
  const c = await joined('Flood');
  const closed = c.closed();
  for (let i = 0; i < 200; i++) c.send({ type: MSG.PONG, server_time: 0 });
  assert.equal(await closed, 1008);
});

test('an oversized message closes the connection', async () => {
  const c = await joined('Big');
  const closed = c.closed();
  c.send({ type: MSG.CHAT, text: 'x'.repeat(10_000) });
  assert.equal(await closed, 1009);
});

test('a websocket from a foreign page origin is refused', async () => {
  const ws = new WebSocket(`ws://${base}/ws`, { headers: { Origin: 'http://evil.example' } });
  const outcome = await new Promise((resolve) => {
    ws.once('open', () => resolve('open'));
    ws.once('error', () => resolve('refused'));
  });
  assert.equal(outcome, 'refused');
});

test('a same-origin browser websocket is accepted', async () => {
  const ws = new WebSocket(`ws://${base}/ws`, { headers: { Origin: `http://${base}` } });
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  ws.close();
});

test('a socket that never sends hello is closed after the timeout', async () => {
  const quick = createServer({ port: 0, seed: 1, log: () => {}, helloTimeoutMs: 150 });
  await quick.listen();
  try {
    const ws = new WebSocket(`ws://127.0.0.1:${quick.port}/ws`);
    const code = await new Promise((resolve) => ws.once('close', (c) => resolve(c)));
    assert.equal(code, 1008);
  } finally {
    await quick.close();
  }
});

test('starting on a port that is already taken rejects with EADDRINUSE instead of crashing', async () => {
  const second = createServer({ port: Number(base.split(':')[1]), seed: 1, log: () => {} });
  const uncaught = [];
  const onUncaught = (err) => uncaught.push(err);
  process.on('uncaughtException', onUncaught);
  try {
    await assert.rejects(second.listen(), { code: 'EADDRINUSE' });
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(uncaught, []);
  } finally {
    process.off('uncaughtException', onUncaught);
  }
});
