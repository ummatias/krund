import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateMap } from '../shared/map.js';
import { DEFAULT_SEED, DEFAULT_PORT, SERVER_TICK_HZ, SNAPSHOT_HZ, MODES } from '../shared/constants.js';
import { Game } from './game.js';
import { Transport } from './transport.js';
import { serveStatic } from './static.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MOUNTS = {
  '/': path.join(ROOT, 'client'),
  '/shared/': path.join(ROOT, 'shared'),
  '/vendor/three/': path.join(ROOT, 'node_modules/three/build'),
};

export function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
}

export function createServer({
  port = DEFAULT_PORT, host = '0.0.0.0', seed = DEFAULT_SEED, mode = MODES.deathmatch.id, log = console.log, helloTimeoutMs,
} = {}) {
  const map = generateMap(seed);
  // A throw inside a timer would kill the process (and the match for everyone); log it and keep going.
  const guarded = (label, fn) => () => {
    try {
      fn();
    } catch (err) {
      log(`error in ${label}: ${err.stack ?? err}`);
    }
  };
  let address = lanAddresses()[0] ?? '127.0.0.1';

  const httpServer = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end();
    }
    if (req.url.split('?')[0] === '/info') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ...game.info(), address: `${address}:${httpServer.address().port}` }));
    }
    return serveStatic(MOUNTS, req, res);
  });

  const transport = new Transport({ server: httpServer, log, helloTimeoutMs });
  const game = new Game({ map, seed, mode, send: transport.send, broadcast: transport.broadcast });
  transport.attach(game);

  let tickTimer = null;
  let snapTimer = null;

  return {
    game,
    get port() {
      return httpServer.address().port;
    },
    listen() {
      return new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, host, () => {
          address = lanAddresses()[0] ?? '127.0.0.1';
          tickTimer = setInterval(guarded('tick', () => game.tick()), 1000 / SERVER_TICK_HZ);
          snapTimer = setInterval(guarded('snapshot', () => {
            if (game.players.size > 0) transport.broadcast(game.snapshot());
          }), 1000 / SNAPSHOT_HZ);
          resolve();
        });
      });
    },
    close() {
      clearInterval(tickTimer);
      clearInterval(snapTimer);
      transport.close();
      httpServer.closeAllConnections?.();
      return new Promise((resolve) => httpServer.close(() => resolve()));
    },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT) || DEFAULT_PORT;
  const seed = Number(process.env.SEED) || DEFAULT_SEED;
  const srv = createServer({ port, seed });
  srv.listen().then(
    () => {
      const urls = lanAddresses().map((a) => `  http://${a}:${srv.port}`);
      console.log(`\nKrund server running (seed ${seed}).`);
      console.log(`Open on this computer:  http://localhost:${srv.port}`);
      console.log(urls.length ? `Friends on your network open:\n${urls.join('\n')}` : 'No LAN address found — check your network connection.');
      console.log('\nIf friends cannot connect, allow Node.js through your firewall on this port.\n');
    },
    (err) => {
      if (err.code === 'EADDRINUSE') console.error(`Port ${port} is already in use. Try: PORT=3001 npm start`);
      else console.error(err);
      process.exit(1);
    },
  );
  const shutdown = () => srv.close().then(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
