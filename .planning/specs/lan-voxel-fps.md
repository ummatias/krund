# Spec: LAN Voxel FPS ("Krund")

**Created**: 2026-12-10
**Status**: draft
**Updated**: 2026-12-10: added bots, reflex sights, and the Wi-Fi lag fixes (lag compensation) from play-testing; then a tighter dynamic crosshair and proper rifle/sniper scopes; then a longer 128×64 village map with lanes and alleys
**Author**: team
**Epic**: none

---

## Problem

A group of friends on the same local network wants to play a fast first-person shooter together without installing anything, creating accounts, or depending on internet services or a paid dedicated server. Existing options need downloads, launchers, accounts, or online matchmaking.

## Goal

One person runs `npm start`. Everyone on the same LAN opens `http://<host-ip>:3000` in a desktop browser and is in a match within **30 seconds**, with no installs.

Success looks like this:
- **Player count**: 2–12 players play Deathmatch or Arms Race at a stable **60 FPS** on a mid-range laptop.
- **Responsiveness**: input-to-hitmarker latency stays under **50 ms** on a home LAN.
- **Self-contained**: the game runs with **no internet connection** at play time. Every library and asset is served by the host.

## User Stories

1. **Host**: As the host, I want to start the server with one command and see the LAN address to share, so my friends can join without any setup.
2. **Host controls**: As the host, I want to pick the mode (Deathmatch / Arms Race) and restart the match from an in-game menu, so I don't have to restart the server.
3. **Join mid-match**: As a player, I want to type a name and join a match that's already running, and spawn right away, so I can drop in whenever I want.
4. **DM loadout**: As a Deathmatch player, I want to choose my primary weapon and pistol from a buy-style menu, so I can play the guns I like.
5. **Arms Race**: As an Arms Race player, I want each kill to give me the next weapon in a fixed ladder. A knife kill on the final level wins the match.
6. **Feel**: As a player, I want fast, fluid movement (bunny-hop and air-strafe, crouch, step-up on blocks) and crisp hit feedback (hitmarker, headshot sound, killfeed), so it feels like a Krunker-style arena shooter.
7. **Bots**: As the host testing alone or with one friend, I want to add and remove bots and pick their difficulty from the host menu, so there is someone to fight and the modes can be tried without a full lobby.
8. **Red dot**: As a player using a modern rifle, SMG, shotgun or LMG, I want a reflex sight whose dot sits exactly on target when I aim down sights, so close and mid-range aiming is faster than with iron sights.
9. **Crosshair**: As a player, I want a tight crosshair at rest that opens up smoothly as I move faster, jump or spray, so I can read my real accuracy at a glance.
10. **Scopes**: As an AUG/SG 553 player I want a low-power scope I can actually see through, and as an AWP/SSG 08 player a sniper scope with two zoom levels, so scoped guns feel like scoped guns.
11. **Map**: As a player, I want a longer map with distinct lanes, cross alleys and buildings I can enter and climb, so fights happen at different ranges and I can flank instead of everyone meeting in one open square.

## Requirements

### Must-have

**Server (Node.js, `server/`)**
- One process serves the static client over HTTP and the game over WebSocket (`/ws`) on port `3000`. The port can be overridden with `PORT`.
- On start, it prints every non-internal IPv4 LAN address as a join URL.
- The server is authoritative for:
  - **Hits and damage**: it raycasts against the voxel map and player hitboxes (head, body, legs), and applies damage falloff by distance.
  - **Ammo and fire rate**: the server tracks `mag` and `reserve` and reload timing per player. Shots that are too fast, made with an empty magazine, use a weapon the player doesn't own, or come from a dead player are rejected.
  - **Movement validation**: clients predict their own movement and send position at 30 Hz. The server rejects moves that are faster than the max allowed speed plus slack, or that end inside solid blocks, and sends a position correction instead.
  - **Health, kills, deaths, respawns, spawn protection** (1.5 s, which ends early if the player fires), and **match state** (mode, timer, winner).
- Spawn selection: from the precomputed spawn points, pick the one farthest from living enemies, with slight randomness.
- Host: the first player to connect. When the host leaves, the next-oldest player becomes host.
- Snapshots go out at 20 Hz. Other players are rendered with 100 ms interpolation.

**Game modes**
- **Deathmatch (FFA)**: the first player to 30 kills wins, or the leader when the 10-minute timer ends. Respawn delay is 2.5 s. Each player has a primary, a pistol and a knife.
  - A loadout change applies right away if the player spawned less than 8 s ago and hasn't fired yet. Otherwise it applies on the next respawn.
- **Arms Race (FFA)**: the ladder has 18 levels: M4A4 → AK-47 → AUG → FAMAS → Galil AR → P90 → UMP-45 → MP9 → MAC-10 → XM1014 → Nova → Negev → SSG 08 → AWP → Desert Eagle → P250 → Glock-18 → Knife.
  - One kill promotes the killer one level. The knife is always available as a secondary weapon.
  - A knife kill demotes the victim one level, never below level 1.
  - A kill on the knife level wins. If the 15-minute timer ends first, the highest level wins, with most kills as the tiebreak.
- **Match end**: show the winner and the final scoreboard for 10 s, then automatically start a new match in the same mode.

**Weapons**
- The classic CS lineup under real-world names, with original blocky models and synthesized sounds:
  - **Pistols**: Glock-18, USP-S, P250, Desert Eagle
  - **SMGs**: MAC-10, MP9, UMP-45, P90
  - **Shotguns**: Nova, XM1014
  - **Rifles**: Galil AR, FAMAS, AK-47, M4A4, AUG, SG 553
  - **Snipers**: SSG 08, AWP
  - **Machine gun**: Negev
  - **Melee**: Knife (light and heavy attack)
- Per-weapon stats:
  - damage, headshot and leg multipliers, falloff
  - RPM, auto or semi-auto, magazine and reserve, reload time, draw time
  - spread: base, moving, airborne, crouching and aim-down-sights modifiers, plus bloom
  - recoil kick and recovery, move speed multiplier
  - scope zoom (AUG/SG zoom optics, SSG/AWP full scope overlay)
- Controls:
  - **Slots**: 1 = primary, 2 = pistol, 3 = knife. Q switches to the last weapon, the mouse wheel cycles.
  - R reloads. Reload is automatic when the magazine is empty.
  - Right mouse button aims down sights or scopes. On the knife it's the heavy stab.

**World (voxel, Minecraft-inspired look)**
- A 128×24×64 block village (twice as long as it is wide), generated from a seed with mirror symmetry on both axes so it's fair. The same seed gives the same map on the server and on every client. Layout along the length:
  - **Spawn yards** at both short ends: open yards against the border wall, with low walls, crates and a tree for cover, open to the street and both alleys.
  - **Main street** down the middle, about 22 blocks wide, with a row of market stalls along its centre line that splits it into two sub-lanes.
  - **Back alleys** along both long walls, 4 blocks wide, with crates and nooks for close-range fights.
  - **Building rows** between the street and each alley, split by 3-wide **cross alleys** that connect alley ↔ street. Buildings are enterable, have a second floor with windows onto the street, and stairs to a walkable rooftop with a parapet. Plank bridges join neighbouring rooftops. The end buildings' roofs, which face the spawn yards, are walled off at the yard end and have a solid 2-high parapet so nobody can camp the spawns from above.
  - **Central square** where a wide cross street cuts through both building rows, with a raised fountain platform as the mid-map landmark.
- Every spawn point can walk to every other spawn point and back (stepping up at most one block, dropping any height). Every building's upper floor and roof is reachable, and you can walk back down from both.
- Bots that wander upstairs with nobody to fight follow the stairs back down to street level.
- Procedural pixel-art textures drawn on a canvas atlas: grass, dirt, stone, cobble, planks, log, leaves, brick, sand, stone brick, bedrock, crate. No image files.
- Face-culled world mesh with per-face shading and vertex ambient occlusion. Nearest-neighbour filtering. Fog.

**Movement (Krunker-inspired)**
- Quake-style acceleration and friction.
- Holding jump bunny-hops. Air-strafing works.
- Crouch slows you down, shrinks your hitbox and tightens your spread.
- You automatically step up onto 1-block ledges, and the camera smooths the step.

**Client (browser, Three.js, `client/`)**
- Pointer-lock mouse look, WASD movement, Space to jump, Ctrl or C to crouch.
- **HUD**:
  - health, ammo, weapon name, crosshair that widens with spread
  - hitmarker (separate headshot variant), directional damage indicator
  - killfeed, match timer and mode
  - Arms Race level with the next weapon, Deathmatch frag count against the limit
- **Screens**:
  - main menu (name, settings, Join)
  - pause menu (resume, settings, host controls)
  - Deathmatch loadout menu (B)
  - scoreboard (Tab, with ping)
  - death screen (killer, weapon, respawn countdown)
  - match-end screen
  - chat (Enter)
- **Settings**, saved in `localStorage`: name, mouse sensitivity, FOV, master volume.
- Other players are blocky characters in their player colour, with a name tag, a visible weapon, walk and crouch poses, a hit flash and a death animation.
- **Synthesized audio** (Web Audio):
  - gunshots by weapon class, positional for other players
  - footsteps, reload, empty-magazine click
  - hitmarker, headshot ding, kill confirm, damage taken
- **Effects**: tracers, muzzle flash, impact particles (block-coloured for walls, red for players), and bullet-hole decals (capped).
- All JS, including Three.js, is served from the host. No CDN, no web fonts.

**Bots (server-side, for testing)**
- The host can **Add bot** and **Remove bot** from the pause menu's host controls, and choose a difficulty: **Easy / Normal / Hard** (default Normal). The difficulty applies to all bots immediately.
- Bots are server-side players. They go through the same game rules as humans: spawn, damage, kills, Arms Race promotion, Deathmatch loadouts, respawn and spawn protection. Other clients see them as normal players in snapshots, named `BOT <Name>` and marked `bot: true` in the scoreboard.
- Bot slots count toward the 12-player limit. When a human joins a full server that has bots, one bot is removed to make room. Bots never block a human from joining.
- Behaviour:
  - Bots wander between spawn points and open areas without walking through walls, using the same physics as players.
  - They turn toward the nearest visible enemy (line of sight via the voxel raycast) after a reaction delay, aim with an error that shrinks while tracking, fire within the weapon's real fire rate, reload when empty, and strafe while fighting.
  - Bot shots go through the same validation and hit resolution as human shots.
- Difficulty table:

  | | Easy | Normal | Hard |
  |---|---|---|---|
  | Reaction delay | 700 ms | 400 ms | 220 ms |
  | Aim error | 6° | 3° | 1.2° |
  | Strafes in fights | no | yes | yes, and jumps |

- When the host leaves, host status never passes to a bot. Bots are removed when no humans remain, so an empty server does not keep simulating.

**Reflex (red-dot) sights**
- These guns have an original reflex sight model on top in place of iron sights: M4A4, FAMAS, UMP-45, MP9, P90, XM1014, Negev.
- AK-47, Galil AR, Nova and MAC-10 keep iron sights. AUG, SG 553, SSG 08 and AWP keep their scopes. Pistols are unchanged.
- In first person, aiming down sights centres the red dot exactly on the screen centre (the crosshair hides while aiming, as before). The dot is bright and unlit, so it stays visible in shade.
- Gameplay stats (zoom, spread) don't change. This is a sight picture improvement only.

**Crosshair**
- At rest the gap is 2 px and each bar is 2×6 px, so it is about half its previous size.
- The gap is the weapon's real spread in pixels (the cone half-angle at the current FOV) plus that 2 px base. It eases toward its target in about 60 ms and is capped at 60 px.
- Movement inaccuracy scales with horizontal speed. Below 1 m/s there is none. From there it rises linearly until full walk speed, where the full `moveSpread` applies. The crosshair therefore grows with speed instead of jumping between two sizes, and the shots fired use the same value as the crosshair shows.

**Scopes**
- **Rifle scope (AUG, SG 553)**:
  - Holding right mouse for 120 ms shows a low-power scope view at 2× zoom.
  - The view is a circular lens of 34vh radius inside a thick dark scope housing, with the rest of the screen black.
  - The reticle is an original thin circle with a centre dot in the crosshair colour.
  - The gun model is hidden while scoped. Spread stays the gun's aim-down-sights spread (unchanged gameplay).
- **Sniper scope (SSG 08, AWP)**:
  - Holding right mouse for 120 ms scopes in. The lens is 45vh radius with edge shading toward the rim.
  - The reticle is an original duplex: thick outer posts, with fine lines in the centre 12vh.
  - There are two zoom levels: SSG 08 4× / 8×, AWP 4.5× / 10×. The mouse wheel switches level while scoped (instead of switching weapons), and a small "4.5×" readout sits under the lens.
  - The level resets to the first one when you unscope, switch weapons or die. Unscoped inaccuracy is unchanged.
- Mouse sensitivity is scaled by the zoom, as it already is, so aim feels the same at every level.
- The scope-in fades in over 80 ms. It is instant with `prefers-reduced-motion`.
- The HUD panels stay above the scope mask, as before.

### Nice-to-have
- Kill streak announcements ("Double kill").
- Spectating your killer during the respawn delay.
- Map seed selectable by the host.
- Minimap.

### Out of scope (v1)
- Placing or breaking blocks. The map is static.
- Grenades, armor, money or an economy.
- Bot navigation meshes or path-finding beyond simple line-of-sight wandering. Bots that play the objective intelligently. Bots in a separate process.
- Teams or Team Deathmatch.
- Play over the internet, matchmaking, accounts, persistent stats or a database.
- *(Lag compensation was originally out of scope. It was added after Wi-Fi play-testing and is bounded to a 300 ms rewind.)*
- Mobile or touch controls.
- Anything from Counter-Strike's or Minecraft's actual art, maps, sounds or branding. Those games are genre inspiration only.

## Data Model

No database. Match state is in memory on the server and resets when the server restarts.

| Entity | Fields |
|---|---|
| Player (server) | `id`, `bot`, `name`, `color`, `x/y/z`, `yaw/pitch`, `crouch`, `on_ground`, `hp`, `alive`, `kills`, `deaths`, `level`, `weapons[]`, `active_weapon`, `ammo{weapon:{mag,reserve}}`, `reload_ends_at`, `next_fire_at`, `spawn_seq`, `spawned_at`, `protected_until`, `fired_since_spawn`, `pending_loadout`, `ping`, `joined_at` |
| Match | `mode`, `state` (`playing`/`ended`), `ends_at`, `winner_id`, `restart_at`, `host_id`, `seed`, `bot_difficulty` (`easy`/`normal`/`hard`) |

## API Changes

**HTTP**
- `GET /info` returns `{ "mode": "deathmatch", "players": 3, "max_players": 12, "seed": 1337, "address": "192.168.10.18:3000" }`. It's used by the main-menu server line, added during UX prototyping.

### WebSocket protocol (JSON, `snake_case` keys)

**Client → Server**

| `type` | Payload | Notes |
|---|---|---|
| `hello` | `{ name, loadout:{primary,secondary} }` | First message. |
| `state` | `{ spawn_seq, pos:[x,y,z], yaw, pitch, crouch, on_ground, ads, weapon }` | 30 Hz. Ignored if `spawn_seq` is stale or the player is dead. |
| `shoot` | `{ weapon, origin:[x,y,z], dirs:[[x,y,z],...], heavy? }` | The client picks the spread directions. The server validates the rest. |
| `reload` | `{}` | |
| `switch_weapon` | `{ weapon }` | Cancels a reload in progress. |
| `loadout` | `{ primary, secondary }` | Deathmatch only. |
| `chat` | `{ text }` | Max 120 chars. |
| `host_set_mode` | `{ mode }` | Host only. Restarts the match. |
| `host_restart` | `{}` | Host only. |
| `host_add_bot` | `{}` | Host only. Ignored when the server is full. |
| `host_remove_bot` | `{}` | Host only. Removes the most recently added bot. |
| `host_bot_difficulty` | `{ difficulty }` | Host only. `easy`, `normal` or `hard`; anything else is ignored. |
| `pong` | `{ server_time }` | Echo of the server ping. |

**Server → Client**

| `type` | Payload |
|---|---|
| `welcome` | `{ id, seed, host_id, match:{mode,state,time_left_ms,frag_limit}, players:[info] }` |
| `snapshot` | `{ players:[[id,x,y,z,yaw,pitch,flags,weapon_idx],...] }` (flags: crouch, alive, on_ground, protected, ads) |
| `player_joined` / `player_left` | `{ player:info }` / `{ id }` |
| `scores` | `{ players:[{id,name,color,kills,deaths,level,ping}], host_id, time_left_ms }` |
| `spawn` | `{ spawn_seq, pos, yaw, hp, weapons, active_weapon, ammo }` |
| `equip` | `{ weapons, active_weapon, ammo, level }` (level-up / loadout change) |
| `ammo` | `{ weapon, mag, reserve, reloading_ms? }` |
| `correction` | `{ spawn_seq, pos }` |
| `shot` | `{ id, weapon, origin, impacts:[[x,y,z,kind]] }` (sent to everyone except the shooter) |
| `hit` | `{ victim_id, damage, headshot, killed }` (shooter only) |
| `damaged` | `{ hp, attacker_id, from:[x,y,z] }` (victim only) |
| `kill` | `{ killer_id, victim_id, weapon, headshot, killer_level? }` |
| `match` | `{ mode, state, time_left_ms, winner_id? }` |
| `chat` | `{ id, name, text }` |
| `ping` | `{ server_time }` |

## UI Changes / Frontend Changes

There's no React/Next app. The client is plain ES modules plus Three.js, served statically.

**Files**
- `client/index.html`: canvas, HUD markup, menus.
- `client/style.css`
- `client/js/`:
  - `main.js`: bootstrap and game loop
  - `net.js`, `input.js`
  - `textures.js`, `world.js`
  - `local-player.js`, `remote-players.js`, `viewmodel.js`, `weapon-models.js`
  - `effects.js`, `audio.js`, `hud.js`, `menus.js`, `settings.js`
- `server/bots.js`: bot brain (perception, aim, wander, difficulty), driven by the game tick.

**Screens and behaviour**
- **Main menu**: name input (pre-filled from storage), sensitivity/FOV/volume sliders, Join button. Join is disabled while connecting. An error is shown if the server can't be reached.
- **In game**: clicking the canvas locks the pointer. Losing the lock opens the pause menu, and the player stays in the world and can be shot.
- **Pause menu**: Resume and settings. The host also sees a mode select and a Restart button. Everyone else sees "Host: <name>".
  - **Bots (host only)**, under the mode select: a "Bots: N" count, **Add bot** and **Remove bot** buttons, and an Easy / Normal / Hard segmented control (same component as the mode select). Add is disabled at 12 players, and Remove when there are no bots. Non-hosts see "Bots: N (Normal)" as text.
- **Loadout (B, Deathmatch only)**: a grid of primaries and pistols. The current pick is highlighted. A toast confirms whether the change applies now or on the next spawn.
- **Scoreboard (hold Tab)**: rank, name, kills, deaths (and level in Arms Race), ping. Bot rows show a `BOT` tag in place of ping. The host is marked and the local player's row is highlighted.
- **Death screen**: "Killed by <name> with <weapon> (headshot)" with a respawn countdown. The camera turns toward the killer.
- **Match end**: winner banner, final scoreboard, "Next match in N".
- **Aim down sights with a red-dot gun**: the sight's frame surrounds the screen centre and the red dot sits on it. The rest of the ADS behaviour is unchanged.
- **Chat**: Enter opens it, Enter sends, Esc cancels. Movement is disabled while typing. Text is rendered with `textContent`, never `innerHTML`.

## Edge Cases

1. **The host disconnects**: host status passes to the next-oldest player and everyone gets a `scores` update.
2. **Two players kill each other in the same tick**: both die and both kills count. In Arms Race, a promotion that reaches the win condition ends the match, and the first one processed wins.
3. **Shot from a dead, unspawned, or too-fast player, or with an empty magazine**: dropped silently, and the server sends an `ammo` resync.
4. **Stale `state` packets after a respawn**: the `spawn_seq` check ignores them, so the player doesn't get teleported back to where they died.
5. **Teleport or speed hack, or moving into a wall**: the server rejects the move and sends a `correction`.
6. **Tab loses focus or pointer lock mid-fight**: the pause menu opens, inputs are cleared (no stuck keys), and the player remains vulnerable.
7. **Duplicate or empty names, or HTML in names or chat**: names are trimmed to 16 chars, an empty name becomes `Player`, duplicates get a suffix (`Matias (2)`), and everything is rendered as text.
8. **Arms Race knife demotion at level 1**: the victim stays at level 1.
9. **Timer expires with no winner**: the leader wins (Deathmatch: kills; Arms Race: level, then kills). Results show for 10 s, then the match auto-restarts.
10. **A player joins during match-end**: they see the results screen and spawn when the next match starts.
11. **Only one player connected**: the game is playable (practice movement and guns). The timer still runs.
12. **The WebSocket drops**: a "Disconnected" overlay with a Reconnect button. The server removes the player immediately.
13. **A 13th player joins 12 humans**: the server rejects them with `{ type: "error", code: "server_full" }`, and the menu shows "Server is full (12/12)".
14. **A human joins a full server that has bots**: the newest bot leaves (`left` is broadcast) and the human gets its slot.
15. **The host leaves and only bots remain**: all bots are removed. If other humans remain, host passes to the oldest human, never to a bot.
16. **Invalid bot commands**: a non-host sending `host_add_bot`, an unknown difficulty, or removing when there are no bots is ignored.
17. **Bot stuck against a wall or in a corner**: it picks a new wander target after 2 s without progress.
18. **Switching to a red-dot gun while aiming down sights**: the sight picture follows the new gun's dot height, with no jump of the crosshair.
19. **Wheel while scoped on a gun with one zoom level (AUG, SG 553)**: nothing happens. It does not switch weapons either, so a scroll doesn't drop you out of the scope.
20. **Reloading while scoped**: the scope closes, as aiming already does during a reload, and the zoom level resets.
21. **Spawning on a rooftop or inside a building**: spawns are only at street level (any 3×3 open ground with headroom, including building ground floors), never on rooftops or stall canopies, so nobody spawns somewhere unreachable or camps a roof spawn. Every spawn must be reachable on foot.
22. **Longer map and render distance**: fog starts at 60 and ends at 140 blocks, so the far end of the 128-block street fades out rather than popping in.

## Testing Criteria

**Automated (`node --test`)**

Shared logic:
- The map generator is deterministic (same seed gives the same bytes), symmetric, and has at least 40 spawn points, all standing on solid ground with headroom.
- Map layout: 128×64; both back alleys are open corridors along the whole building section; each cross alley connects its alley to the main street; the main street is open from one spawn yard to the other; every spawn can reach every other spawn on foot; at least one building per quadrant has a reachable second floor and rooftop.
- Physics: a body falls and lands on the ground, can't pass through walls, steps up 1 block, and doesn't step up 2 blocks. Crouching lowers the height, and standing up is blocked under a ceiling.
- Raycast: the voxel ray hits the expected block and normal. Headshot vs bodyshot is classified correctly. Walls block shots.

Server game logic:
- Fire-rate and ammo validation rejects spam.
- Damage falloff and multipliers are applied.
- A kill increments the score, and the victim respawns after the delay.
- Arms Race: promotion, knife demotion (floored at level 1), and a knife kill wins.
- Deathmatch: the frag limit ends the match, and an expired timer picks the leader.
- Host reassignment works, and only the host can change the mode.
- Movement validation rejects a teleport.
- Bots: only the host can add or remove them and set difficulty. They respect the 12-player cap and are replaced by joining humans. Host status never goes to a bot, and bots are removed when no humans remain. A bot that sees a target shoots it dead within a bounded time (faster on Hard than Easy). A bot never shoots through walls. Bot movement never fails the server movement check.
- Crosshair: the gap at rest is the minimum, rises with speed, and rises further in the air and while spraying. Spread is continuous in speed, with half speed sitting between standing and full speed.
- Scopes: AUG/SG 553 are rifle scopes and SSG 08/AWP are sniper scopes. The zoom levels are correct. The wheel cycles levels only while scoped. The level resets on unscope or weapon switch.
- Reflex sights: exactly the listed guns have a sight. The model's sight point is the point the ADS camera centres on.

Integration:
- A real server plus 2 `ws` clients: join, receive `welcome`/`snapshot`, one shoots the other to death, `kill` is broadcast, and the victim respawns.

**Manual (browser QA)**
- 2+ browsers on different machines on the LAN.
- Join and move, check every weapon's fire, reload and scope.
- Play both modes end to end, including the host mode switch.
- Check the pause and loadout menus, the scoreboard and chat.
- Confirm 60 FPS.
- Add 6 bots on each difficulty and play both modes against them. Aim down sights with every red-dot gun and check the dot sits on the crosshair point.

## Dependencies

- Node.js ≥ 20 (24 installed)
- npm packages: `three` (rendering, served to the browser from `node_modules`), `ws` (WebSocket server)
- A desktop browser with WebGL2, Pointer Lock and Web Audio (Chrome, Firefox, Edge)
- Players must be able to reach the host's port 3000. The host's firewall may need to allow it; this goes in the README.

## Notes

- Draft shared modules already exist in `shared/`: `constants.js`, `weapons.js`, `map.js`, `physics.js`, `raycast.js`. They were written before this spec. `/spartan:plan` should review them against the spec and keep or adjust them rather than rewrite them.
