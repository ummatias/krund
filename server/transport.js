import { WebSocketServer } from 'ws';
import { MSG, ERROR_CODE } from '../shared/protocol.js';
import { NET } from '../shared/constants.js';

const CLOSE_FULL = 4001;
const CLOSE_POLICY = 1008;

/**
 * Browsers always send Origin. Only accept pages served by this same server, so a random web page
 * open in someone's browser on the LAN cannot join the match. Non-browser clients (tests, bots) send none.
 */
export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

/**
 * Bridges WebSocket connections to a Game. The game is pure; this layer owns sockets,
 * JSON parsing, the hello handshake and per-connection flood limits.
 */
export class Transport {
  constructor({ server, path = '/ws', log = console.log, helloTimeoutMs = NET.helloTimeoutMs }) {
    this.log = log;
    this.helloTimeoutMs = helloTimeoutMs;
    this.sockets = new Map(); // playerId -> ws
    this.game = null;
    this.wss = new WebSocketServer({
      server, path, maxPayload: NET.maxMessageBytes,
      verifyClient: ({ req }) => sameOrigin(req),
    });
    this.wss.on('connection', (ws, req) => this.#onConnection(ws, req));
    // ws re-emits the HTTP server's errors (e.g. EADDRINUSE). listen() already reports those; without a
    // handler here the re-emit is an unhandled 'error' event and kills the process before the message prints.
    this.wss.on('error', () => {});
  }

  attach(game) {
    this.game = game;
  }

  send = (id, msg) => {
    const ws = this.sockets.get(id);
    if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  };

  broadcast = (msg, exceptId) => {
    const data = JSON.stringify(msg);
    for (const [id, ws] of this.sockets) {
      if (id !== exceptId && ws.readyState === ws.OPEN) ws.send(data);
    }
  };

  close() {
    for (const ws of this.wss.clients) ws.terminate();
    this.wss.close();
  }

  #onConnection(ws, req) {
    let playerId = null;
    let windowStart = Date.now();
    let count = 0;
    // Idle sockets that never say hello would otherwise stay open forever.
    const helloTimer = setTimeout(() => {
      if (playerId === null) ws.close(CLOSE_POLICY, 'hello timeout');
    }, this.helloTimeoutMs);

    ws.on('message', (raw) => {
      const now = Date.now();
      if (now - windowStart >= 1000) {
        windowStart = now;
        count = 0;
      }
      if (++count > NET.maxMessagesPerSecond) {
        this.log(`flood from ${req.socket.remoteAddress}, closing`);
        ws.close(CLOSE_POLICY, 'rate limit');
        return;
      }

      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

      if (playerId === null) {
        if (msg.type !== MSG.HELLO) return;
        // Register the socket before join() so the welcome message can reach it.
        const pendingId = this.game.nextId;
        this.sockets.set(pendingId, ws);
        const result = this.game.join(msg.name, msg.loadout);
        if (!result.ok) {
          this.sockets.delete(pendingId);
          ws.send(JSON.stringify({ type: MSG.ERROR, code: result.code }));
          ws.close(result.code === ERROR_CODE.SERVER_FULL ? CLOSE_FULL : CLOSE_POLICY, result.code);
          return;
        }
        playerId = result.id;
        clearTimeout(helloTimer);
        this.log(`+ ${this.game.players.get(playerId).name} (${req.socket.remoteAddress})`);
        return;
      }
      if (msg.type === MSG.HELLO) return;
      try {
        this.game.handle(playerId, msg);
      } catch (err) {
        // One malformed message must not take the match down for everyone.
        this.log(`error handling ${msg.type} from ${playerId}: ${err.stack ?? err}`);
      }
    });

    ws.on('close', () => {
      clearTimeout(helloTimer);
      if (playerId === null) return;
      const name = this.game.players.get(playerId)?.name;
      this.sockets.delete(playerId);
      this.game.leave(playerId);
      this.log(`- ${name}`);
    });
    ws.on('error', (err) => this.log(`socket error: ${err.message}`));
  }
}
