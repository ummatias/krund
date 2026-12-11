import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from '../../server/server.js';

// Prefer Playwright's own browser; fall back to CHROMIUM_PATH or any cached Chromium build.
function chromiumPath() {
  const own = chromium.executablePath();
  if (fs.existsSync(own)) return undefined;
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  const builds = fs.existsSync(cache) ? fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse() : [];
  for (const b of builds) {
    const exe = path.join(cache, b, 'chrome-linux64', 'chrome');
    if (fs.existsSync(exe)) return exe;
  }
  throw new Error('No Chromium found. Run `npx playwright install chromium` or set CHROMIUM_PATH.');
}

let srv;
let browser;
let url;

before(async () => {
  srv = createServer({ port: 0, seed: 7, log: () => {} });
  await srv.listen();
  url = `http://127.0.0.1:${srv.port}/`;
  browser = await chromium.launch({
    executablePath: chromiumPath(),
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
});

after(async () => {
  await browser?.close();
  await srv?.close();
});

async function openPlayer(name) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForSelector('#menu:not([hidden])', { timeout: 10000 });
  await page.fill('#name-input', name);
  await page.click('#join-btn');
  await page.waitForSelector('#hud:not([hidden])', { timeout: 10000 });
  return { page, errors };
}

const waitFor = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('condition not met');
};

test('smoke - menu shows server info', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(url);
  await page.waitForFunction(() => /DEATHMATCH/.test(document.querySelector('#server-line').textContent), null, { timeout: 10000 });
  await page.close();
});

test('smoke - two players join, see each other in scores, and one leaves', async () => {
  const a = await openPlayer('Alice');
  const b = await openPlayer('Bob');
  await waitFor(() => srv.game.players.size === 2);

  // Both are alive with a weapon panel rendered by the HUD.
  await a.page.waitForFunction(() => document.querySelector('#weapon-panel .wname')?.textContent.length > 0, null, { timeout: 5000 });

  // Bob's name reaches Alice through the scores feed (rendered in the scoreboard via the pause menu button).
  await a.page.evaluate(() => document.exitPointerLock?.());
  await a.page.waitForSelector('#pause:not([hidden])', { timeout: 5000 });
  await a.page.click('#pause-scores-btn');
  await a.page.waitForFunction(() => /Bob/.test(document.querySelector('#scoreboard')?.textContent ?? ''), null, { timeout: 5000 });

  // Names are rendered as text, never HTML.
  assert.equal(await a.page.locator('#scoreboard script, #scoreboard img').count(), 0);

  await b.page.evaluate(() => document.exitPointerLock?.());
  await b.page.waitForSelector('#pause:not([hidden])', { timeout: 5000 });
  await b.page.click('#leave-btn');
  await b.page.waitForSelector('#menu:not([hidden])', { timeout: 5000 });
  await waitFor(() => srv.game.players.size === 1);

  assert.deepEqual(a.errors, [], `Alice page errors: ${a.errors.join('\n')}`);
  assert.deepEqual(b.errors, [], `Bob page errors: ${b.errors.join('\n')}`);
  await a.page.close();
  await b.page.close();
});

test('smoke - a hostile name is shown literally', async () => {
  const evil = '<img src=x onerror=alert(1)>';
  const c = await openPlayer(evil);
  await c.page.evaluate(() => document.exitPointerLock?.());
  await c.page.waitForSelector('#pause:not([hidden])', { timeout: 5000 });
  await c.page.click('#pause-scores-btn');
  await c.page.waitForFunction(() => document.querySelector('#scoreboard')?.textContent.includes('<img'), null, { timeout: 5000 });
  assert.equal(await c.page.locator('#scoreboard img').count(), 0);
  assert.deepEqual(c.errors, []);
  await c.page.close();
});

test('smoke - the host adds a bot, sets its difficulty, and sees it on the scoreboard', async () => {
  await waitFor(() => srv.game.players.size === 0);
  const h = await openPlayer('Hana');
  await waitFor(() => srv.game.hostId !== null);
  await h.page.evaluate(() => document.exitPointerLock?.());
  await h.page.waitForSelector('#pause:not([hidden])', { timeout: 5000 });

  await h.page.click('.bot-controls button:has-text("Add bot")');
  await waitFor(() => [...srv.game.players.values()].filter((p) => p.isBot).length === 1);
  await h.page.click('.bot-controls button:has-text("Hard")');
  await waitFor(() => srv.game.botDifficulty === 'hard');
  await h.page.waitForFunction(() => /Bots: 1/.test(document.querySelector('.bot-controls')?.textContent ?? ''), null, { timeout: 5000 });
  await h.page.waitForSelector('.bot-controls button[aria-pressed="true"]:has-text("Hard")', { timeout: 5000 });

  await h.page.click('#pause-scores-btn');
  await h.page.waitForFunction(() => {
    const board = document.querySelector('#scoreboard');
    return /BOT Ash/.test(board?.textContent ?? '') && [...board.querySelectorAll('kbd')].some((k) => k.textContent === 'BOT');
  }, null, { timeout: 5000 });

  // Let the bot move and render as a remote player for a moment.
  await new Promise((r) => setTimeout(r, 1500));
  assert.deepEqual(h.errors, [], `Hana page errors: ${h.errors.join('\n')}`);
  await h.page.close();
  // The bot leaves with the last human.
  await waitFor(() => srv.game.players.size === 0);
});
