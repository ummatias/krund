# Plan: LAN Voxel FPS

**Spec**: .planning/specs/lan-voxel-fps.md
**Design**: .planning/design/screens/lan-voxel-fps.md (approved, Design Gate passed)
**Epic**: none
**Created**: 2026-12-10
**Status**: draft

---

## Stack

This isn't a Kotlin/Micronaut or Next.js project, so the Spartan backend and frontend rule sets don't apply directly. Their underlying principles still do: layered design, thin entry points, no hard-coded magic numbers (all tuning goes in `shared/constants.js` and `shared/weapons.js`), tests first, and no silently swallowed errors.

| Piece | Choice |
|---|---|
| Server | Node.js 24, ES modules, `node:http` + `ws` |
| Client | Browser ES modules (no bundler), Three.js r187 served from `node_modules/three/build`, an import map, plain CSS with the design tokens |
| Shared | `shared/*.js`. The same modules are imported by the server and served to the browser. |
| Tests | `node:test` + `node:assert` (zero extra dependencies). Browser smoke test with `playwright` as a dev dependency, using the cached chromium. |

## Architecture

```
 Browser (client/)                              Node (server/)
 ┌──────────────────────────────┐   WebSocket   ┌────────────────────────────────┐
 │ main.js  (loop, wiring)      │◄────/ws──────►│ server.js  (http, ws, /info)   │
 │  ├ net.js     protocol I/O   │               │  └ transport.js  msg ⇄ Game    │
 │  ├ input.js   keys/mouse/lock│               │      └ game.js   match rules   │
 │  ├ local-player.js  predict  │               │          ├ combat.js  shots    │
 │  │   └ weapon-state.js        │               │          ├ movement.js  checks │
 │  ├ remote-players.js  interp │               │          ├ spawns.js   pick    │
 │  ├ world.js / textures.js    │               │          └ modes.js   DM / AR  │
 │  ├ viewmodel.js / weapon-models.js           │                                │
 │  ├ effects.js / audio.js     │               │ static.js  (client, shared,    │
 │  └ hud.js / menus.js / settings.js           │             three)             │
 └──────────────┬───────────────┘               └───────────────┬────────────────┘
                └──────────── shared/  (constants, weapons, map, physics,
                                        raycast, protocol) ──────┘
```

**Layering** (each layer calls only downward):
- `server.js` (transport) → `transport.js` (decode, validate shape, route) → `game.js` (owns state and rules) → `combat.js` / `movement.js` / `spawns.js` / `modes.js` (pure functions) → `shared/*`.
- `game.js` has **no socket or timer dependencies**. It takes an injected `now()` and a `send(playerId, msg)` / `broadcast(msg)` sink, so all rules are unit-testable.
- On the client, `main.js` wires everything together. Rendering modules never touch the network, and `net.js` never touches the DOM.

## Components

| Component | Type | Purpose |
|---|---|---|
| `constants.js` | Shared config | Tick rates, player physics, modes, player colours (design tokens `--c-player-1…12`) |
| `weapons.js` | Shared config | 19 weapon stat blocks, Arms Race ladder, Deathmatch lists, falloff |
| `map.js` | Shared logic | `VoxelMap`, seeded symmetric arena generator, spawn finder |
| `physics.js` | Shared logic | AABB vs voxel movement, auto-step, Quake accel/friction |
| `raycast.js` | Shared logic | Voxel DDA, ray-box, hitboxes, `traceShot` |
| `protocol.js` | Shared contract | Message type names, snapshot flag bits, encode/decode helpers |
| `spawns.js` | Server logic | Choose the spawn farthest from enemies |
| `movement.js` | Server logic | Validate a client position update (speed, solids) |
| `combat.js` | Server logic | Validate a shot (rate, ammo, weapon, origin), resolve hits and damage |
| `modes.js` | Server logic | Deathmatch and Arms Race rules: equip on spawn, on kill, win check, timeout winner |
| `game.js` | Server orchestrator | Players, match lifecycle, host, respawn, reload timers, tick, snapshot/scores |
| `transport.js` | Server adapter | JSON parse, per-type shape validation, rate limit, routing into Game |
| `static.js` | Server adapter | Safe static file serving (no path traversal), MIME types |
| `server.js` | Entry | HTTP + WS on one port, `/info`, LAN address print, 30 Hz tick |
| `index.html` + `style.css` | Client UI shell | Canvas, HUD DOM, overlays; tokens from the design doc |
| `settings.js` | Client | `localStorage` settings with defaults and clamping |
| `net.js` | Client | WebSocket connect, reconnect, send helpers, event emitter |
| `input.js` | Client | Keys, mouse, wheel, pointer lock, the overlay precedence table, blur clearing |
| `textures.js` | Client render | Procedural 16px pixel-art atlas |
| `world.js` | Client render | Face-culled voxel mesh with AO and per-face shading |
| `weapon-state.js` | Client logic | Predicted ammo, reload, fire cooldown, spread/bloom, recoil (pure, testable) |
| `local-player.js` | Client logic | Movement prediction, camera, firing, server reconciliation |
| `remote-players.js` | Client render | Blocky avatars, interpolation, name tags, hit flash, death |
| `weapon-models.js` | Client render | Box-built gun models per weapon (viewmodel and third person) |
| `viewmodel.js` | Client render | First-person gun: bob, kick, reload, draw, ADS, muzzle flash |
| `effects.js` | Client render | Tracers, impacts, decals (pooled, capped) |
| `audio.js` | Client | Synthesized positional SFX |
| `hud.js` | Client UI | Crosshair, hitmarker, HP, ammo, killfeed, match panel, banners, toasts, damage indicators, scope |
| `menus.js` | Client UI | Main, pause, loadout, scoreboard, death, match end, disconnected, unsupported, loading |
| `main.js` | Client entry | Boot, state machine (menu → loading → playing), game loop |

## File Locations

| File | Location | Status |
|---|---|---|
| constants.js, weapons.js, map.js, physics.js, raycast.js | `shared/` | **exist (draft)**, review |
| protocol.js | `shared/` | new |
| spawns.js, movement.js, combat.js, modes.js, game.js, transport.js, static.js, server.js | `server/` | new |
| index.html, style.css | `client/` | new |
| settings.js, net.js, input.js, textures.js, world.js, weapon-state.js, local-player.js, remote-players.js, weapon-models.js, viewmodel.js, effects.js, audio.js, hud.js, menus.js, main.js | `client/js/` | new |
| `*.test.js` | `test/` | new |
| smoke.e2e.js | `test/e2e/` | new |
| README.md | root | new |

## Files to Change

| File | What changes | Why |
|---|---|---|
| `shared/constants.js` | Replace `PLAYER_COLORS` with the 12 design-token hex values. Add `MAX_PLAYERS = 12`, `DEFAULT_SEED = 1337`, `MOVE_TOLERANCE`, `PORT`. | Design §0, spec edge case 13 |
| `shared/weapons.js` | Keep the stats. Add a `WEAPON_INDEX` (id ↔ int) for the snapshot. Give the knife a finite `mag: -1` sentinel instead of `Infinity` (JSON-safe). | Snapshot `weapon_idx`, JSON safety |
| `shared/map.js` | Add a symmetry and spawn-count self-check in tests. Logic is unchanged unless tests fail. | Spec testing criteria |
| `shared/physics.js` | Add a `canStand()` helper for uncrouch | Spec: standing up is blocked under a ceiling |
| `shared/raycast.js` | No change expected. Tests may drive fixes. | — |
| `package.json` | Add the `test:e2e` script and the `playwright` devDependency | Browser smoke test |

## Key design decisions

1. **Server-authoritative ammo with client prediction.**
   - The client decrements ammo locally so firing feels instant. The server keeps the real count.
   - On a rejected shot or reload completion, the server sends `ammo`, and the client snaps to it.
   - The server checks fire rate with 15% tolerance for network jitter.
2. **Movement validation.**
   - Each `state` is checked against the last accepted position: horizontal distance ≤ (maxSpeed × 1.6 + 2) × dt + 0.5, where the 1.6 allows bunny-hop gain. Vertical change is bounded too.
   - The final box must not intersect solids.
   - On failure, the server keeps the old position and sends `correction`. It sends at most one correction per 250ms to avoid fighting the client.
3. **Hit detection on the server only.** The server uses its latest positions with no rewind (lag compensation is out of scope). The client shows predicted tracers and impacts but **no hitmarker until the server's `hit`**.
4. **Spread directions come from the client.** The server checks that each dir is normalized, that the pellet count is ≤ the weapon's pellets, and that every dir is within (max possible spread + 0.02 rad) of the reported view direction. That stops aimbot-style off-view shots without simulating the client RNG.
5. **Snapshots.**
   - Snapshots are arrays rather than objects: `[id, x, y, z, yaw, pitch, flags, weapon_idx]`, with coordinates rounded to 0.001.
   - Each `id` is a small integer assigned at join.
   - Sent at 20 Hz to everyone.
6. **Deterministic map.** The map comes from the `seed` in `welcome` or `/info`. Map bytes never go over the wire.

## Tasks

Each task is one commit with at most 3 files (tests count). Tests are written first in each task (red → green).

### Phase 1: Shared core (tests for the drafts first)

| # | Task | Files | Test |
|---|---|---|---|
| 1 | Set up the test harness. Map tests: deterministic (same seed gives equal bytes), 4-fold mirror symmetry, ≥ 40 spawns, each on solid ground with headroom. | `test/map.test.js`, `shared/map.js` | as described |
| 2 | Physics tests: fall and land, wall blocks, 1-block auto-step, no 2-block step, ceiling bump, `canStand` under a ceiling | `test/physics.test.js`, `shared/physics.js` | as described |
| 3 | Raycast tests: DDA hit block and normal, miss returns maxDist, head vs body vs legs classification, wall occludes player, crouch lowers head box | `test/raycast.test.js`, `shared/raycast.js` | as described |
| 4 | Constants and weapons updates (colours, `MAX_PLAYERS`, seed, `WEAPON_INDEX`, knife sentinel). Weapons test: every ladder and Deathmatch id exists, every gun has required numeric fields, falloff is monotonic. | `shared/constants.js`, `shared/weapons.js`, `test/weapons.test.js` | as described |
| 5 | `protocol.js`: type constants, `FLAGS` bits, `encodeSnapshot` / `decodeSnapshot` | `shared/protocol.js`, `test/protocol.test.js` | round-trip encode/decode |

### Phase 2: Server rules (depends on Phase 1)

| # | Task | Files | Test |
|---|---|---|---|
| 6 | `spawns.js`: farthest-from-enemies with jitter, works with no enemies | `server/spawns.js`, `test/spawns.test.js` | picks the far spawn; random when alone |
| 7 | `movement.js`: `validateMove(map, prev, next, dt)` returns ok or reject | `server/movement.js`, `test/movement.test.js` | accepts walk and bunny-hop; rejects teleport and in-wall |
| 8 | `combat.js`: `validateShot(player, msg, now)` and `resolveShot(map, players, shooter, weapon, origin, dirs, heavy)` → hits with damage (multipliers, falloff) | `server/combat.js`, `test/combat.test.js` | rate limit, empty mag, wrong weapon, dead shooter, off-view dir, HS multiplier, falloff, wall block, shotgun pellets summed per victim |
| 9 | `modes.js`: `loadoutFor(mode, player)`, `onKill(mode, killer, victim, weapon)` (promote, knife demote floored at 1), `checkWin`, `timeoutWinner` | `server/modes.js`, `test/modes.test.js` | Deathmatch frag limit, Arms Race ladder, knife demotion floor, knife kill wins, timeout leader |
| 10 | `game.js` part 1: join and leave (name sanitize, dedupe suffix, max 12 → `server_full`), host assign and reassign, `welcome`, `scores` | `server/game.js`, `test/game.test.js` | dedupe `Matias (2)`, host migration, 13th rejected |
| 11 | `game.js` part 2: spawn with `spawn_seq`, state handling (stale seq ignored, movement validation → correction), reload and switch timers, loadout rebuy window | `server/game.js`, `test/game.test.js` | stale seq ignored, correction sent, reload completes after `reloadMs`, rebuy now vs next spawn |
| 12 | `game.js` part 3: shooting → damage, kill, respawn timer, spawn protection, match end, auto-restart, host mode change, tick and snapshot | `server/game.js`, `test/game.test.js` | kill flow, simultaneous kills, protection, match end then restart after 10s, non-host `set_mode` ignored |

### Phase 3: Server transport (depends on Phase 2)

| # | Task | Files | Test |
|---|---|---|---|
| 13 | `static.js`: serve `client/`, `/shared/`, `/lib/three/`. Rejects traversal. MIME types. | `server/static.js`, `test/static.test.js` | `../` is rejected, `.js` is served with the right MIME |
| 14 | `transport.js`: JSON parse, shape validation per type, per-connection message rate cap, routing into Game | `server/transport.js`, `test/transport.test.js` | malformed JSON dropped, unknown type dropped, valid message routed |
| 15 | `server.js`: HTTP and WS on `PORT`, `GET /info`, LAN IPs printed, 30 Hz tick, graceful shutdown. Integration test with a real server and 2 `ws` clients through join → snapshot → kill → respawn. | `server/server.js`, `test/integration.test.js` | as described |

### Phase 4: Client foundation (UI shell can start in parallel with Phases 2–3; depends on Phase 1)

| # | Task | Files | Test |
|---|---|---|---|
| 16 | UI shell: `index.html` (canvas, HUD DOM, overlays, import map, live region) and `style.css` (all design tokens, components, breakpoints, reduced motion) | `client/index.html`, `client/style.css` | e2e: page loads, no console errors |
| 17 | `settings.js` (defaults, clamp, persist) and `net.js` (connect, timeout 5s, events, reconnect with backoff 1/2/4s) | `client/js/settings.js`, `client/js/net.js`, `test/settings.test.js` | clamps out-of-range values, falls back when storage throws |
| 18 | `textures.js` atlas and `world.js` mesher (culling, AO, UV inset) | `client/js/textures.js`, `client/js/world.js`, `test/world.test.js` | a single block gives 6 faces; two adjacent blocks give 10; border faces culled |
| 19 | `input.js`: key state, mouse delta, wheel, pointer lock, overlay precedence table, blur clearing | `client/js/input.js` | e2e (later) |

### Phase 5: Client gameplay (depends on Phase 4)

| # | Task | Files | Test |
|---|---|---|---|
| 20 | `weapon-state.js`: ammo, reload, cooldown, semi vs auto trigger, spread composition, bloom, recoil and recovery, ADS and scope timing | `client/js/weapon-state.js`, `test/weapon-state.test.js` | semi needs a re-press, auto holds, spread grows when moving or airborne and shrinks when crouched or in ADS, reload refills from reserve |
| 21 | `local-player.js`: movement (accel, friction, bunny-hop, crouch, step-smoothing camera), firing via weapon-state, send state at 30 Hz, apply spawn, correction, ammo | `client/js/local-player.js` | e2e |
| 22 | `weapon-models.js` (box models per weapon) and `viewmodel.js` (separate scene: bob, kick, reload dip, draw, ADS, knife swing, muzzle flash) | `client/js/weapon-models.js`, `client/js/viewmodel.js` | visual QA |
| 23 | `remote-players.js`: avatar build, snapshot buffer with 100ms interpolation, poses, name tags, hit flash, death tip-over | `client/js/remote-players.js`, `test/interp.test.js` | interpolation picks the right pair and wraps yaw the short way |
| 24 | `effects.js` (pooled tracers, impact cubes, capped decals) and `audio.js` (synth shots per class, footsteps, reload, UI blips, positional) | `client/js/effects.js`, `client/js/audio.js` | visual and audio QA |

### Phase 6: Client UI and wiring (depends on Phase 5)

| # | Task | Files | Test |
|---|---|---|---|
| 25 | `hud.js`: crosshair gap from spread, hitmarker body/HS/kill, HP and ammo states, killfeed, match panel (Deathmatch and Arms Race), toasts, banner zone, damage vignette and arc, scope mask, chat log, hint line | `client/js/hud.js` | e2e assertions on DOM |
| 26 | `menus.js`: main (with `/info` polling, server full), loadout (roving tabindex), pause (host controls with confirm, re-lock cooldown), scoreboard, death (ceil countdown), match end, disconnected, unsupported, loading | `client/js/menus.js` | e2e |
| 27 | `main.js`: boot (WebGL and size check), menu orbit with the `/info` seed, join → loading → playing state machine, game loop, message handlers wiring everything | `client/js/main.js` | e2e |

### Phase 7: Verify and ship (depends on all)

| # | Task | Files | Test |
|---|---|---|---|
| 28 | E2E smoke with Playwright: start the server, open 2 pages, join both, check HUD visible, no console errors, both appear in each other's scoreboard, a mode switch by the host reaches the second client | `test/e2e/smoke.e2e.js`, `package.json` | as described |
| 29 | README: run instructions, firewall note, controls, modes, weapons table | `README.md` | — |

## Parallel vs Sequential

| Parallel group | Tasks | Why |
|---|---|---|
| A | 1, 2, 3, 4, 5 | Independent shared modules |
| B | 6, 7, 8, 9 | Independent pure server rule modules |
| C | 16, 17, 18, 19 | Independent client foundation (only needs shared) |
| D | 22, 23, 24 | Independent render modules |

| Sequential | Depends on | Why |
|---|---|---|
| 10 → 11 → 12 | 6–9 | `game.js` composes the rule modules, built in 3 slices |
| 13–15 | 12 | Transport wraps Game |
| 20 → 21 | 17, 19 | Local player uses input, net and weapon-state |
| 25, 26 | 16 | Fill the DOM from the shell |
| 27 | 15, 21–26 | Final wiring |
| 28 | 27 | Needs everything |

## Testing Plan

| Spec item | Test |
|---|---|
| Map is deterministic and symmetric, ≥ 40 spawns | task 1 |
| Physics: fall, land, walls, step 1 not 2, crouch and uncrouch | task 2 |
| Raycast: block and normal, head/body/legs, walls block | task 3 |
| Fire rate, ammo, wrong weapon, dead shooter, off-view (edge case 3) | task 8 |
| Damage multipliers and falloff | task 8 |
| Arms Race promote, knife demote floored at 1 (edge case 8), knife kill wins | task 9 |
| Deathmatch frag limit, timeout leader (edge case 9) | task 9 |
| Name sanitize and dedupe (edge case 7), server full (edge case 13), host migration (edge case 1) | task 10 |
| Stale `spawn_seq` (edge case 4), teleport → correction (edge case 5) | task 11 |
| Simultaneous kills (edge case 2), joining during match end (edge case 10), single player (edge case 11) | task 12 |
| Malformed or unknown messages | task 14 |
| Path traversal | task 13 |
| Full join → kill → respawn over real sockets | task 15 |
| Weapon client prediction (spread, semi/auto, reload) | task 20 |
| Interpolation | task 23 |
| Mesher culling | task 18 |
| Browser: loads, two clients see each other, host mode switch, no console errors; disconnect overlay (edge case 12) | task 28 |
| Manual: 60 FPS, feel, all weapons, blur and pointer lock (edge case 6) | `/spartan:qa` after the build |

There's no data layer (the database is out of scope), so the "data layer tests" in Gate 2 are covered by the in-memory state tests in tasks 10–12.

## Risks

| Risk | Mitigation |
|---|---|
| Pointer-lock edge cases differ per browser | Precedence table, cooldown UI, tested in Chromium and Firefox manually |
| Movement validation rejecting legit bunny-hop and step-ups | Generous tolerance, tests with real physics output, rate-limited corrections |
| Performance of the world mesh | Single static mesh (about 100k verts), `MeshBasicMaterial` with vertex colours, no shadows |
| Firewall blocks port 3000 | README section plus the LAN URL printed at startup |
