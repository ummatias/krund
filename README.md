# KRUND

A blocky arena shooter for your local network. One person runs the server, everyone else opens a browser tab. No accounts, no installs for players, no internet needed while you play.

- **Deathmatch**: free-for-all, first to 30 frags (or most frags after 10 minutes). Pick a primary and a pistol from the loadout menu.
- **Arms Race**: everyone climbs the same 18-weapon ladder, one level per kill. The last level is the knife; a knife kill there wins. Getting knifed costs you a level.

The weapons are the classic CS lineup by name (AK-47, M4A4, AWP, Desert Eagle, …). All models, textures and sounds are original and generated in code.

## Hosting a game

Needs Node.js 20 or newer.

```bash
npm install
npm start
```

The server prints the addresses your friends should open, for example:

```
Krund server running (seed 1337).
Open on this computer:  http://localhost:3000
Friends on your network open:
  http://192.168.1.23:3000
```

Everyone on the same network opens that URL in Chrome, Firefox or Edge on a computer with a mouse and keyboard, types a name and clicks **Join match**. The host plays the same way from their own browser.

Options (environment variables):

| Variable | Default | What it does |
|----------|---------|--------------|
| `PORT` | `3000` | Port for the web page and game connection |
| `SEED` | `1337` | Map seed. Same seed, same map (the seed only moves a few crates; the layout is fixed) |

If friends can't connect, allow Node.js (or the port) through the host's firewall, and make sure everyone is on the same Wi-Fi/LAN and not a guest network.

If `npm start` says the port is already in use, another Krund server (or something else) is running on it. Stop that one, or start on another port with `PORT=3001 npm start`.

Up to 12 players. The first player to join is the host and can switch mode or restart the match from the pause menu (`Esc`). If the host leaves, the next player who joined becomes host.

### The map

A long walled village, 128 × 64 blocks, mirrored so every spawn is fair:

- **Spawn yards** at both short ends, with low walls, crates and a tree.
- **Main street** down the middle, with market stalls along its centre that split it into two lanes and a fountain square at mid-map.
- **Back alleys** along both long walls: narrow, with crates for close fights.
- **Buildings** between the street and the alleys, split by **cross alleys**. Each building has doors on every side, an upper floor with windows over the street and alley, and stairs to a walkable rooftop. Plank bridges join neighbouring rooftops.

You always spawn at ground level (in the yards, streets, alleys or a building's ground floor), never on a roof. The roofs next to the spawn yards are walled off at the yard end so nobody can camp the spawns from above.

### Bots

The host can add bots from the pause menu (**Add bot** / **Remove bot**) and pick their difficulty: **Easy** (slow to react, wide aim; good target practice), **Normal**, or **Hard** (fast, accurate, strafes and jumps). Bots play by the same server rules as people, show up as `BOT <name>` with a `BOT` tag on the scoreboard, and leave automatically when a friend needs their slot or when the last person leaves.

### Sights

The M4A4, FAMAS, UMP-45, MP9, P90, XM1014 and Negev have a red-dot sight; aiming down sights puts the dot on your crosshair point. The AK-47, Galil AR, Nova and MAC-10 use iron sights.

Scopes (hold right click briefly to look through them):
- **AUG, SG 553:** a low-power 2× rifle scope with a circle-and-dot reticle.
- **SSG 08, AWP:** a sniper scope with two zoom levels (SSG 08 4×/8×, AWP 4.5×/10×). Scroll the mouse wheel while scoped to switch level. Snipers are inaccurate unless scoped.

The crosshair shows your real accuracy: tight when standing still, opening up as you move faster, jump or spray.

## Controls

| Key | Action |
|-----|--------|
| `W` `A` `S` `D` | Move |
| Mouse | Look |
| Left click | Fire (knife: quick stab) |
| Right click | Aim down sights / scope (knife: heavy stab) |
| Mouse wheel while scoped | Change sniper zoom level |
| `Space` | Jump (hold through landings to keep speed) |
| `C` or `Ctrl` | Crouch |
| `R` | Reload |
| `1` `2` `3`, wheel, `Q` | Primary, pistol, knife, cycle, last weapon |
| `B` | Loadout (Deathmatch) |
| `Tab` (hold) | Scoreboard |
| `Enter` | Chat |
| `Esc` | Pause, settings, host controls |

Sensitivity, field of view, volume and crosshair colour are saved in your browser.

## How it works

- `server/`: Node HTTP + WebSocket server on one port. The server owns the rules: it checks movement speed, fire rate, ammo and line of sight, decides every hit and kill, and sends 30 snapshots per second. Bots run here too, sending the same messages a browser would, so the same checks apply to them.
- `client/`: static files (Three.js, no build step). The client predicts your own movement and shots so it feels instant, and draws other players slightly in the past, timed by the server clock, so they move smoothly even when Wi-Fi delivers updates in bursts. The FPS · ping readout in the top-right corner tells you whether lag is the computer (low FPS) or the network (high ping).
- `shared/`: code used by both sides: map generator, physics, raycasts, weapon stats, message format.

Shots are checked against where the target was on the shooter's screen (lag compensation, up to 300 ms back), so hits that look like hits count on Wi-Fi.

The game is made for trusted friends on a LAN. It validates what clients send, but it is not hardened for the open internet, so don't port-forward it.

## Development

```bash
npm run dev        # server with auto-restart
npm test           # unit + integration tests (node:test)
npm run test:e2e   # headless browser smoke test
```

The e2e test uses Playwright's Chromium. Install it once with `npx playwright install chromium`, or point `CHROMIUM_PATH` at an existing Chromium binary.
