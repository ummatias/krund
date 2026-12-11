import { MSG } from '../../shared/protocol.js';
import { NET } from '../../shared/constants.js';

export function serverUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws`;
}

export async function fetchInfo() {
  const res = await fetch('/info', { cache: 'no-store' });
  if (!res.ok) throw new Error(`info ${res.status}`);
  return res.json();
}

/**
 * Opens the socket and completes the hello/welcome handshake.
 * Resolves with a connection object; rejects with { code } on timeout, error or server refusal.
 */
export function connect({ hello, onMessage, onClose }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ws = new WebSocket(serverUrl());
    const fail = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch { /* already closing */ }
      reject({ code });
    };
    const timer = setTimeout(() => fail('timeout'), NET.connectTimeoutMs);

    const conn = {
      send(msg) {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
      },
      close() {
        settled = true;
        ws.onclose = null;
        ws.onmessage = null;
        ws.close();
      },
    };

    ws.onopen = () => conn.send({ type: MSG.HELLO, ...hello });
    ws.onerror = () => fail('unreachable');
    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (!settled) {
        if (msg.type === MSG.ERROR) return fail(msg.code);
        if (msg.type === MSG.WELCOME) {
          settled = true;
          clearTimeout(timer);
          resolve({ ...conn, welcome: msg });
        }
        return;
      }
      onMessage(msg);
    };
    ws.onclose = () => {
      if (!settled) return fail('unreachable');
      onClose?.();
    };
  });
}
