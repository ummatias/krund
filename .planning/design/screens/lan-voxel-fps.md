# Screens: LAN Voxel FPS

**Date**: 2026-12-10
**Status**: approved
**Designer**: Claude (main agent)
**Critic**: design-critic agent
**Verdict**: PASSED (round 2: ACCEPT, AI-generic score 8/10)
**AI Assets**: no. All visuals are procedural (canvas textures, CSS, Three.js geometry). No image files.
**Spec**: `.planning/specs/lan-voxel-fps.md`

---

## 0. Visual language: "Blocky pixel"

The UI should feel like it was cut from the same voxels as the world:
- **Edges**: hard edges with 0 radius, 2px borders, and hard offset shadows (no blur).
- **Panels**: dark slate panels, translucent in-game so the world stays visible, solid in menus.
- **Accent**: a single warm accent, amber. It appears only on the primary action, the selection, the local player's row and important numbers (ammo, timer).
- **Type**: one monospace stack for everything. Numbers line up in columns and look chunky.

There are no gradients, no glow, and no icon sets. Labels are text: `HP`, `AMMO`, `HS`.

### Tokens (CSS custom properties, defined in `client/style.css :root`)

**Colors.** Contrast was measured with the WCAG relative-luminance formula against two backgrounds:
- **Solid**: `--c-panel-solid`.
- **HUD worst case**: `--c-panel` at 0.9 alpha over pure white (≈ `#282a2f`). The world is never brighter than white.

| Token | Value | Usage | Solid | HUD worst |
|---|---|---|---|---|
| `--c-panel` | `rgba(16, 18, 24, 0.9)` | Every in-game panel that holds text: match panel, killfeed rows, toasts, chat, banners, HP and ammo panels | — | — |
| `--c-panel-solid` | `#101218` | Menu panels, full-screen overlays | — | — |
| `--c-surface` | `#1b1e27` | Inputs, secondary buttons, table rows | — | — |
| `--c-surface-hover` | `#262a36` | Hover on surface | — | — |
| `--c-border` | `#353a48` | **Decorative dividers only** (table rules, title-bar underline) | — | — |
| `--c-border-strong` | `#646b80` | **Default boundary for every control**: inputs, sliders, buttons, tiles, panels (3.5:1 non-text) | 3.5 | — |
| `--c-text` | `#f2eee5` | Primary text | 15.9 | 12.5 |
| `--c-text-dim` | `#b5b1a7` | Labels, secondary text | 8.7 | 6.8 |
| `--c-accent` | `#f2a33a` | "The thing to look at now": primary button, selection, own row, ammo, timer, progress bars, countdowns | 8.9 | 7.0 |
| `--c-accent-ink` | `#1a1206` | Text on accent fill (9.0:1 on accent) | — | — |
| `--c-accent-tint` | `rgba(242, 163, 58, 0.16)` | Own scoreboard row, selected loadout tile | — | — |
| `--c-danger` | `#ff6b66` | Low HP, damage vignette, headshot marker, errors, `HS` caps | 6.7 | 5.2 |
| `--c-ok` | `#6cc24a` | HP bar fill, "applies now" toast | 8.4 | 6.6 |
| `--c-black` | `#000000` | Outlines on the crosshair, hitmarker and reticle; primary button border; shadow colour | — | — |
| `--c-scrim` | `rgba(6, 7, 10, 0.72)` | Heavy scrim: match end, disconnected, unsupported device | — | — |
| `--c-scrim-live` | `rgba(6, 7, 10, 0.35)` | Light scrim while still in a live match: pause, loadout | — | — |

**Player colours**
- These are assigned by join order and repeat after 12. Every one is ≥ 4.5:1 on both backgrounds.
- Identity never relies on hue alone. The scoreboard swatch carries the player's **slot number** (1–12) in `--c-black` 12px 800, and the name is always printed next to it.

| Token | Hex | Solid / HUD worst |
|---|---|---|
| `--c-player-1` | `#ff7a5c` | 7.6 / 5.9 |
| `--c-player-2` | `#5ab0ff` | 8.0 / 6.2 |
| `--c-player-3` | `#6fdc5a` | 10.6 / 8.3 |
| `--c-player-4` | `#ffd24a` | 13.0 / 10.2 |
| `--c-player-5` | `#c38cff` | 7.3 / 5.7 |
| `--c-player-6` | `#4fe0d8` | 11.3 / 8.9 |
| `--c-player-7` | `#ff9f43` | 9.1 / 7.1 |
| `--c-player-8` | `#ff7ac6` | 8.0 / 6.3 |
| `--c-player-9` | `#b8c4cc` | 10.4 / 8.2 |
| `--c-player-10` | `#c6e85a` | 13.2 / 10.4 |
| `--c-player-11` | `#8f9cff` | 7.4 / 5.8 |
| `--c-player-12` | `#e8b07c` | 9.9 / 7.8 |

The same 12 hex values replace `PLAYER_COLORS` in `shared/constants.js`, so the 3D models match the UI.

**Typography**

| Token | Value | Usage |
|---|---|---|
| `--font` | `ui-monospace, "DejaVu Sans Mono", "Cascadia Mono", Consolas, "Liberation Mono", monospace` | Everything. System fonts only, so it works offline. |
| `--fs-xs` | `12px` | Table headers, hints, key caps |
| `--fs-sm` | `14px` | Killfeed, chat, body |
| `--fs-md` | `16px` | Buttons, inputs, scoreboard rows |
| `--fs-lg` | `20px` | Panel titles, weapon name |
| `--fs-xl` | `28px` | HP number, reserve ammo, death headline |
| `--fs-2xl` | `44px` | Magazine count, countdown |
| `--fs-3xl` | `72px` | Game title, match winner |

- **Weights**: titles 800 in uppercase with `letter-spacing: 0.08em`. Numbers 700 with `font-variant-numeric: tabular-nums`. Body 400. Most system monospace fonts have no 800 weight and fall back to 700. That's acceptable, because the uppercase and letter-spacing carry the title style.

**Spacing, radius, borders, shadows**

| Token | Value | Usage |
|---|---|---|
| `--s-1 … --s-8` | 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 px | All spacing, padding and small element sizes are on the 4px grid |
| `--radius` | `0` | Everything is square |
| `--border` | `2px solid var(--c-border-strong)` | Panels, inputs, buttons, tiles |
| `--divider` | `2px solid var(--c-border)` | Decorative rules only |
| `--shadow-block` | `4px 4px 0 rgba(0,0,0,0.55)` | Menu panels, buttons at rest |
| `--shadow-block-lg` | `6px 6px 0 rgba(0,0,0,0.55)` | Button hover |
| `--shadow-text` | `2px 2px 0 rgba(0,0,0,0.7)` | The only text allowed without a panel: crosshair-adjacent countdown, title |
| `--hud-scale` | `0.85` / `1` / `1.15` | Corner HUD panels, set per breakpoint (§3) |

**Component dimensions.** Fixed widths and heights are component sizes, not spacing, so they're exempt from the spacing scale. They're all still multiples of 4:

| Component | Size |
|---|---|
| Menu column | 360 |
| Action column | 240 |
| Scoreboard | 640 |
| Loadout tile | 132×56 |
| HP bar | 160×12 |
| Swatch | 16×16 |
| Crosshair bar | 2×8 |
| Hitmarker bar | 2×12 (headshot 3×16) |
| Loading bar | 12 tall, 8px segments |

### Base components

| Component | Spec |
|---|---|
| **Button / primary** | Accent fill, accent-ink text, 2px `--c-black` border, block shadow, uppercase 800 at 16px, padding 12×24, min height 44px. **Hover**: lighten 8% and move 2px up-left, using `--shadow-block-lg`. **Active**: move to the shadow position with no shadow. **Disabled**: surface fill, dim text, no shadow. **Focus**: 2px accent outline, 2px offset. |
| **Button / secondary** | Surface fill, text colour, `--border`. **Hover**: surface-hover and border-strong. |
| **Button / ghost** | Transparent background, dim text that turns to text colour on hover. Used for "Leave" and "Cancel". |
| **Text input** | Surface fill, `--border`, 16px, padding 12. **Focus**: border-strong plus accent outline. Labels always visible above the field. |
| **Slider** | Native range input. Track is surface with a 2px border, thumb is a 16×16 accent square. The current value is shown to the right in tabular numbers. |
| **Select (mode)** | Segmented control: two square buttons side by side. The selected one gets the accent fill, `aria-pressed`. |
| **Key cap** | Inline `<kbd>`: 12px, surface fill, 2px border-strong border, padding 4×8. Used in hints like `[B] Loadout`. |
| **Panel** | `--c-panel-solid`, `--border`, block shadow, padding 24, a title bar with a 2px bottom border. |
| **Toast** | `--c-panel` with a 4px left border (ok = green, info = accent, error = danger). Text is 14px. It stacks top-centre at y = 72px (see §2.2 Zones) and auto-dismisses after 3s. |

---

## 1. Screen inventory

| # | Screen | States | Priority |
|---|---|---|---|
| 1 | Main menu (join) | default, connecting, connection error, server full, name invalid | must |
| 2 | In-game HUD | alive, aiming (ADS), scoped, reloading, low ammo, empty, low HP, taking damage, spawn-protected, chat open, WebGL context lost | must |
| 3 | Scoreboard (hold Tab) | Deathmatch, Arms Race, single player, 12 players | must |
| 4 | Pause menu (Esc / lost pointer lock) | player, host, saving settings, re-lock cooldown, pointer lock unavailable | must |
| 5 | Loadout (B, Deathmatch only) | default, selection applies now, applies on next spawn, opened during Arms Race (blocked) | must |
| 6 | Death screen | killed by player, headshot, respawn countdown | must |
| 7 | Match end | winner, you won, tie (time-out leader), countdown to next match | must |
| 8 | Disconnected overlay | server closed, connection lost, reconnecting | must |
| 9 | Unsupported device | viewport < 1024px, touch-only, no WebGL | must |
| 10 | Loading (building world) | building mesh, ready | must |

---

## 2. Screens

### 2.1 Main menu

Shown on page load. The world renders behind it as a slow orbiting camera over the arena, so the first thing a player sees is the map, not a blank page.

```
+------------------------------------------------------------------------------+
|  (3D arena, slow orbit, darkened by scrim at 45%)                           |
|                                                                              |
|   KRUND                                    <- 72px, 800, text + shadow-block |
|   voxel arena shooter · LAN                <- 14px dim                       |
|                                                                              |
|   +------------------------------+                                           |
|   | NAME                         |   <- 12px dim label                       |
|   | [ Matias____________ ] 16max |                                           |
|   |                              |                                           |
|   | SENSITIVITY   [=====o---] 1.0|                                           |
|   | FIELD OF VIEW [=====o---] 90 |                                           |
|   | VOLUME        [======o--] 70%|                                           |
|   |                              |                                           |
|   | [  JOIN MATCH  ]  primary    |                                           |
|   +------------------------------+                                           |
|   SERVER 192.168.10.18:3000 · DEATHMATCH · 3 PLAYING     <- 12px dim         |
|                                                                              |
|                         WASD move · SPACE jump · C crouch · R reload ·       |
|                         1/2/3 weapons · B loadout · TAB scores · ENTER chat  |
+------------------------------------------------------------------------------+
```

- **Layout**: left-aligned column starting at 8% from the left edge (asymmetric, not centred). The panel is 360px wide. The controls hint is pinned bottom-right in `<kbd>` caps.
- **Title**: `KRUND` gets a stepped block shadow (`4px 4px 0 --c-accent-ink, 8px 8px 0 rgba(0,0,0,.55)`), so it looks extruded like a voxel.
- **Server line and orbit backdrop**: both come from `GET /info` → `{ mode, players, max_players, seed, address }`.
  - The server line lets players confirm they're on the right host before joining.
  - The `seed` lets the menu build the real arena for the orbit backdrop before joining.
  - If `/info` fails, the menu shows the default seed `1337`.

| State | What the user sees | Trigger |
|---|---|---|
| Default | Form pre-filled from `localStorage`. The name field is focused. | Page load |
| Info loading | Server line reads `SERVER …` in dim text | Before `/info` returns |
| Connecting | Button reads `JOINING…`, disabled. Inputs disabled. | Join clicked |
| Connection error | Danger toast reading "Can't reach the server. Is it still running?" The button is re-enabled. | WebSocket error or 5s timeout |
| Server full | Danger toast reading "Server is full (12/12). Try again when someone leaves." The server line shows `12/12 PLAYING` in danger colour and JOIN is disabled until `/info` (polled every 5s) shows a free slot. | `error: server_full` or `/info` players ≥ max |
| Name invalid | Empty name is allowed (server assigns `Player`). Input is capped at 16 chars with a live counter turning danger colour at 16. | Typing |
| Edge: long name | The input truncates at 16. Elsewhere, names get an ellipsis at 16ch. | — |

### 2.2 In-game HUD

```
+------------------------------------------------------------------------------+
| DEATHMATCH  07:42   FRAGS 12/30            |  Matias  [AK-47]  Bob     HS    |
|      ^top-left, panel                      |  Ana     [AWP]    Matias         |
|                                            |      ^killfeed top-right (5 max) |
|                 [toast: Loadout applies next spawn]  <- top-centre, y=72px   |
|                 [ LEVEL 6 · P90 ]  <- banner zone, y=22% (never centre third) |
|                                  |                                           |
|                               -- + --     <- crosshair, gap = spread         |
|                                  |                                           |
|                                 \ /       <- hitmarker                       |
|                                                                              |
| +chat panel----------------+                                                 |
| | Ana: nice shot           |  <- last 6 lines, --c-panel, fades after 8s     |
| +--------------------------+                                                 |
| HP                                                    AK-47                  |
| 100  [##########]                                  24 / 90                   |
|  ^bottom-left       [B] Loadout · [TAB] Scores      ^bottom-right            |
|                      ^bottom-centre hint (5s)                                |
+------------------------------------------------------------------------------+
```

**Zones.**
- The centre third of the screen (horizontally and vertically) holds only the crosshair, the hitmarker and the damage arc.
- All transient text goes in two places: the **toast stack** (top-centre at y = 72px) and the **banner zone** (top-centre at y = 22%).

**Top-left: match panel.** `--c-panel`, padding 8×12.
- Mode in 12px dim uppercase.
- The timer in 20px accent.
- On the right:
  - Deathmatch: `FRAGS 12/30`, where 12 is the local player's kills.
  - Arms Race: `LVL 5/18  AK-47 → AUG`. The current weapon is in text colour and the next one in dim.
  - On the knife level it shows `KNIFE LEVEL` in danger colour, blinking twice when reached.

**Top-right: killfeed.**
- Each row is a `--c-panel` strip in this form: `Killer  [Weapon]  Victim  HS`.
- Names use their player colour, the weapon is dim, and `HS` is a danger-coloured key cap.
- Rows where the local player is the killer get a 2px accent left border. Rows where they're the victim get a danger left border.
- Max 5 rows. Each fades after 6s.

**Centre: crosshair.**
- 4 bars, each 2×8px, in text colour with a 1px `--c-black` outline so it reads on any background. A user-selectable crosshair colour (settings: text / accent / player-3 green / player-6 cyan) is stored in `localStorage`.
- The gap is `6px + spread × (viewport height / tan(fov/2)) × 0.5`, clamped to 6–60px, and animates with a 60ms lerp.
- Hidden while scoped and on the death screen. The knife shows a single 4×4 dot.

**Hitmarker.** It's distinct from the crosshair in shape as well as colour: diagonal (×) where the crosshair is orthogonal (+).
- **Body hit**: 4 diagonal bars, 2×12px, `--c-text` with a `--c-black` outline, shown for 120ms.
- **Headshot**: thicker and longer bars (3×16px) in `--c-danger`, plus a 4×4 centre square. This is readable without colour.
- **Kill**: the headshot shape, held for 250ms.

**Bottom-left: health.**
- `HP` label at 12px dim, the number at 28px, and a bar 160×12px with a 2px border.
- Fill is `--c-ok`. At ≤ 30 HP both the fill and the number turn `--c-danger`.

**Bottom-right: weapon.**
- Weapon name at 20px.
- Ammo shows as `mag` at 44px accent and `/ reserve` at 28px dim.
- Knife shows `—`.

**Bottom-centre: hint line.**
- 12px dim with key caps, on a `--c-panel` strip. It's shown for the first 5s after each spawn, then fades out.

**Chat.**
- Left side above the HP panel, on a `--c-panel` box (max width 420px), last 6 lines, 14px.
- Names are in the player colour and the text is in `--c-text`.
- While typing, an input opens with a `SAY:` label.

| State | What the user sees | Trigger |
|---|---|---|
| Alive (default) | As wireframed | Spawned |
| Spawn-protected | A thin accent outline pulses around the HP panel. Text `PROTECTED` (12px accent) sits under the bar. | Spawn, for 1.5s or until the first shot |
| ADS (non-scope) | Crosshair tightens, FOV zooms 1.3× (1.8× for AUG/SG 553), the viewmodel moves to centre | Right mouse held |
| Scoped (SSG 08 / AWP) | Full-screen `--c-black` mask with a centred circular hole (CSS radial mask, diameter = 90vh). Inside: a 2px `--c-black` reticle and a 4×4 `--c-text` centre dot with a black outline, so it reads on dark voxels. The viewmodel and crosshair are hidden. **HP, ammo, match panel, killfeed, hitmarker and damage indicators stay above the mask** (z-order: mask < HUD). | Right mouse held for 120ms |
| Reloading | The ammo number is replaced by `RELOADING` (14px accent) with a 2px accent progress bar under it | R, or firing on an empty magazine |
| Low ammo | Magazine number turns danger when ≤ 25% of the magazine | — |
| Empty, no reserve | `0 / 0` in danger, plus `NO AMMO, switch [1][2][3]` in the hint line | — |
| Taking damage | A danger-coloured vignette at the screen edge (opacity = damage / 100, max 0.6, fades over 400ms). A directional arc (wedge) on a 120px ring around the crosshair points toward the attacker and fades over 1s. | `damaged` message |
| Low HP | Vignette stays at 0.25 and pulses every 1.2s. HP is in danger colour. | HP ≤ 30 |
| Chat open | Input visible and focused. Movement keys are ignored. A dim `ENTER send · ESC cancel` hint shows. | Enter |
| Toast | e.g. "Loadout applies on next spawn", "Bob is now host", "Ana joined" | Events |
| Edge: Arms Race level-up | Banner in the **banner zone** (y = 22%, never the centre third): a `--c-panel` box with a 2px accent border, `--fs-xl` (28px) 800, `LEVEL 6 · P90`. Shows for 1.2s, then slides up. | Promotion |
| Edge: demoted | The same banner with a danger border: `DEMOTED · KNIFED BY BOB` | Knife demotion |
| Edge: WebGL context lost | Heavy scrim: "Graphics reset. Click to reload the world." It rebuilds meshes on `webglcontextrestored`, or falls back to a page reload. | `webglcontextlost` |

### 2.3 Scoreboard (hold Tab)

```
+---------------------------- DEATHMATCH · 07:42 ------------------------------+
|  #  PLAYER                    K     D    K/D    PING                         |
| --------------------------------------------------------------------------- |
|  1  ■ Ana            HOST    18     6   3.00     4                           |
| >2  ■ Matias                 12     9   1.33     3   <- own row: accent bar  |
|  3  ■ Bob                     7    14   0.50    11                           |
|                                                                              |
|  First to 30 frags wins · 192.168.10.18:3000                                 |
+------------------------------------------------------------------------------+
```

- **Layout**: centred panel 640px wide (scoreboards are the one centred element; that's the convention players expect). `--c-panel` translucent background so the world stays visible.
- **Columns**: `■` is a 16×16 square in the player colour, with the slot number inside it in `--c-black` 12px 800. Numbers are right-aligned in tabular numbers.
- **Arms Race**: adds a `LVL` column first (sort: level desc, then kills desc). The weapon name for that level shows in dim next to the level.
- **Own row**: 4px accent left border plus `--c-accent-tint`. The `>` marker is also there for colour-independent identification.
- **Host**: marked with a `HOST` key cap.
- **Never scrolls**: it's opened by holding Tab with the pointer locked, so the player can't scroll. 12 rows × 28px plus a 40px header and a 32px footer comes to 408px, which fits at the minimum supported height of 640px.

| State | What the user sees |
|---|---|
| Single player | One row, plus a dim footer: "Share 192.168.10.18:3000 with friends on your network" |
| 12 players | All 12 rows visible at 28px. Nothing scrolls. |
| Ping unknown | `—` |

### 2.4 Pause menu (pointer lock lost / Esc)

```
+------------------------------------------------------------------------------+
| (scrim)                                                                      |
|   PAUSED  · you can still be shot            <- 28px + 14px danger           |
|   +-------------------------+  +-------------------------------------+       |
|   | [  RESUME  ]  primary   |  | SETTINGS                            |       |
|   | [  LOADOUT  ] secondary |  | SENSITIVITY  [====o----] 1.00        |       |
|   | [  SCOREBOARD ] second. |  | FIELD OF VIEW[=====o---] 90          |       |
|   | [  LEAVE  ]   ghost     |  | VOLUME       [======o--] 70%         |       |
|   +-------------------------+  +-------------------------------------+       |
|                                +-------------------------------------+       |
|                                | HOST CONTROLS                        |       |
|                                | MODE  [DEATHMATCH][ARMS RACE]        |       |
|                                | [ RESTART MATCH ]  secondary         |       |
|                                +-------------------------------------+       |
+------------------------------------------------------------------------------+
```

- **Layout**: two columns, left-aligned starting at 8%. The action column is 240px and the settings column 360px. Mode select and restart need a confirm step: the first click changes the button text to `CONFIRM: RESTARTS MATCH` for 3s.
- **Settings**: crosshair colour (4 swatches) and the full controls list, as a key-cap list below the settings panel (players forget bindings mid-session).
- **Scrim**: uses `--c-scrim-live` (0.35), so the world stays readable behind the panels. The player is still in a live match.
  - The panels themselves are solid.
  - The damage vignette and the direction arc render **above** the scrim, so a player in the menu can see they're being shot.
- The warning "you can still be shot" is deliberate: the game doesn't pause in multiplayer.
- **Loadout button**: hidden in Arms Race.
- **Overflow**: the panel area scrolls vertically if the viewport is too short, which is fine because the mouse is free here.

| State | What the user sees |
|---|---|
| Player (non-host) | The Host Controls panel is replaced by dim text: `HOST: Ana · only the host can change mode` |
| Host | Panel as wireframed |
| Settings changed | Values apply live and save to `localStorage` on change. There's no save button. |
| Resume | Click RESUME or the canvas to re-request pointer lock. |
| Re-lock refused | Browsers block re-locking for about 1s after Esc. The RESUME button shows `RESUME (1)` disabled for the remaining cooldown, then becomes active. If the request still fails, show the toast "Click RESUME again". |
| Pointer Lock unavailable | The browser doesn't support it, or the lock fails 3 times in a row. Show a persistent danger toast: "Mouse capture blocked. Check browser permissions." |
| Dead while paused | The death countdown still shows above the scrim |

#### Input and overlay precedence

The browser always uses Esc to release pointer lock, and a page can't cancel that. These rules make every combination predictable:

| Situation | Key / event | Result |
|---|---|---|
| Playing (locked) | Esc | The browser unlocks, `pointerlockchange` fires, and the **pause** menu opens |
| Playing | Tab (hold) | `preventDefault` stops focus moving. The scoreboard shows while held. **The lock is kept.** |
| Playing | Enter | Chat opens. **The lock is kept.** Keys go to the input. Movement keys are ignored and held keys are cleared. |
| Chat open | Enter | Send, close chat, stay locked |
| Chat open | Esc | The browser unlocks. The `pointerlockchange` handler sees that chat was open, so it **cancels chat and does not open pause**. A toast says "Click to resume". |
| Playing | B (Deathmatch) | The game calls `exitPointerLock()` with a `loadout-intent` flag, and the **loadout opens instead of pause** |
| Loadout open | B / Esc / ✕ | Loadout closes. B and ✕ re-request the lock straight away. Esc leaves the player on pause, because Esc can't be told apart from the unlock. |
| Any overlay | Match ends | Match end replaces the overlay |
| Any overlay | Disconnect | The disconnected overlay replaces everything |
| Window blur | — | All held keys and mouse buttons are cleared (no stuck movement or firing) |

### 2.5 Loadout (B, Deathmatch only)

```
+------------------------------------------------------------------------------+
| (scrim)                                                                      |
|  LOADOUT                                     applies next spawn · [B] close  |
|  PRIMARY                                                                     |
|  RIFLES   [AK-47 ][M4A4 ][AUG  ][SG 553][FAMAS][GALIL AR]                     |
|  SNIPERS  [AWP   ][SSG 08]                                                   |
|  SMGS     [P90   ][UMP-45][MP9 ][MAC-10]                                     |
|  HEAVY    [NOVA  ][XM1014][NEGEV]                                            |
|  PISTOL                                                                      |
|           [GLOCK-18][USP-S][P250][DESERT EAGLE]                              |
|                                                                              |
|  AK-47 · DMG 34 · RPM 600 · MAG 30 · ONE-TAP HEAD          <- stat line      |
+------------------------------------------------------------------------------+
```

- **Weapon tiles**: 132×56, surface fill, `--border`, name in 14px 800 uppercase, class letter top-right in 12px dim.
  - **Hover**: border-strong and the stat line updates.
  - **Selected**: accent border, `--c-accent-tint` fill, and a `✓` before the name. The tick means selection isn't shown by colour alone.
- **Keyboard**: arrow keys move between tiles, Enter selects, B closes and resumes. Esc follows the precedence table in §2.4.
- **Scrim**: `--c-scrim-live`. The damage indicators render above it, the same as pause.

| State | What the user sees |
|---|---|
| Applies now | Within 8s of spawning and before firing: header says `applies now`, ok-coloured toast "Equipped AWP". |
| Applies next spawn | Header says `applies next spawn` in dim, accent toast. |
| Arms Race | B shows the toast "Loadout is fixed in Arms Race. Kill to level up". The panel doesn't open. |
| Dead | Allowed. The header says `applies on respawn`. |

### 2.6 Death screen

```
+------------------------------------------------------------------------------+
| (world visible, desaturated via CSS filter on canvas: grayscale(.7))         |
|                                                                              |
|                     KILLED BY  Bob                <- 28px, Bob in his color  |
|                     AWP · HEADSHOT · 63 HP LEFT   <- 14px dim, HS in danger  |
|                                                                              |
|                     RESPAWN IN  2                 <- 44px accent             |
|                                                                              |
+------------------------------------------------------------------------------+
```

- The camera eases its yaw toward the killer's last known position over 600ms.
- The HUD panels hide except the killfeed and the match panel.
- The killer's remaining HP ("63 HP LEFT") gives useful feedback, a CS-style kill-cam stat.
- **Arms Race**: one more line, `YOU: LVL 7 · M4A4` (or `DEMOTED TO LVL 6` in danger colour).

| State | Notes |
|---|---|
| Countdown | Shows `Math.ceil(remaining_ms / 1000)`. A 2.5s delay shows 3 (for 0.5s), then 2, then 1. At 0 the player respawns and the screen closes in the same frame. |
| Match ended while dead | Hand off to Match end |

### 2.7 Match end

Two columns, so the screen fits a 1366×768 laptop (about 650px usable height):

```
+------------------------------------------------------------------------------+
| (scrim, world orbit camera)                                                  |
|   MATCH OVER          <- 14px dim     | +-- scoreboard (2.3, static) ------+ |
|   ANA                 <- 72px, color  | |  1 ■ Ana        30   8  ...      | |
|   WINS                <- 44px         | | >2 ■ Matias     22  12  ...      | |
|   30 FRAGS · 7:12     <- 20px         | |  ... up to 12 rows × 28px        | |
|                                       | +----------------------------------+ |
|   NEXT MATCH IN 8     <- 44px accent  |                                      |
|   DEATHMATCH          <- 14px dim     |                                      |
+------------------------------------------------------------------------------+
```

- **Left column**: 8% inset, max 420px. The scoreboard sits on the right.
- **Heights under 720px**: the headline drops to `--fs-2xl` (44px).

| State | What the user sees |
|---|---|
| Someone else won | As wireframed |
| You won | Headline `YOU WIN` in accent with the subline `30 FRAGS` |
| Time-out | Subline reads `TIME UP · MOST FRAGS` (Arms Race: `TIME UP · HIGHEST LEVEL`) |
| No players scored | `NO WINNER` in dim |
| Joined during end | Same screen. Spawn when the next match starts. |

### 2.8 Disconnected overlay

```
+------------------------------------------------------------------------------+
| (scrim, solid)                                                               |
|   DISCONNECTED                                                               |
|   The server at 192.168.10.18:3000 closed the connection.                    |
|   Reconnecting joins as a new player. Your score for this match resets.      |
|   [ RECONNECT ] primary    [ MAIN MENU ] ghost                               |
+------------------------------------------------------------------------------+
```

| State | Notes |
|---|---|
| Lost | As above |
| Reconnecting | Button reads `RECONNECTING…`, disabled. Up to 3 attempts with backoff of 1, 2 and 4s, then back to Lost with "Still can't reach the server." |

### 2.9 Unsupported device

Full-screen solid panel:
- **Too small or touch-only**: "KRUND needs a desktop browser with a mouse and keyboard." The current size is shown, e.g. `window 390×700 · need 1024×640+`. If the viewport is too small but the device isn't touch-only, a `[ TRY ANYWAY ]` ghost button is offered.
- **No WebGL**: "Your browser can't run WebGL. Try Chrome, Firefox or Edge." No buttons.

### 2.10 Loading

```
  KRUND
  BUILDING WORLD  [########------]   <- 12px tall block bar, accent fill, chunky 8px segments
```

- Shown during the WebSocket welcome and the mesh build. Usually under 500ms.
- Shown only if loading takes longer than 150ms, to avoid a flash.

---

## 3. Responsive behaviour

The spec puts mobile and touch out of scope, so the breakpoints follow desktop viewport sizes rather than the generic 375/768/1440. Anything narrower than 1024px or shorter than 640px goes to screen 2.9, which is a deliberate, designed state rather than a broken layout.

**Width**

| Breakpoint | Layout change |
|---|---|
| < 1024px wide, < 640px tall, or touch-only | Unsupported device screen (2.9), with "try anyway" when only the size is too small |
| 1024–1365px | HUD scale 0.85 (`--hud-scale` applied with `transform: scale` on the corner panels). Pause menu columns stack: settings and host controls go below the actions. Loadout tiles wrap to 4 per row. Scoreboard is 92vw, max 640. |
| 1366–1919px | Base layout as wireframed |
| ≥ 1920px | HUD scale 1.15. Menus keep their pixel widths. The world fills the extra space. |

**Height** (checked against 1366×768, about 650px usable)

| Height | Change |
|---|---|
| 640–719px | Match-end headline drops to 44px. Main-menu title drops to 44px. Main-menu controls hint is hidden (it's also in the pause menu). |
| ≥ 720px | Base |
| Every height | The scoreboard never scrolls (408px max). Pause and loadout scroll internally if needed. The HUD is anchored to the corners, so it's never affected. |

---

## 4. Motion plan

| Element | Animation | Trigger | Duration | Easing |
|---|---|---|---|---|
| Menus / overlays | Fade in, plus a 2-step 4px "block snap" translate (steps(2)) | Open | 120ms | steps(2) |
| Toast | Slide down 8px plus fade | Show / auto-hide at 3s | 150ms | ease-out |
| Killfeed row | Slide in from the right by 16px | New kill | 120ms | ease-out |
| Crosshair gap | Lerp | Spread change | 60ms | linear |
| Hitmarker | Appear at full, scale 1.15 → 1 | Hit | 120ms (250 on kill) | ease-out |
| Damage vignette | Opacity spike then fade | Damaged | 400ms | ease-out |
| Damage direction arc | Fade | Damaged | 1000ms | linear |
| Level-up banner | Scale 0.9 → 1 with fade, then slide up 12px | Promotion | 150ms in, 1.2s hold, 200ms out | ease-out |
| Respawn countdown | Number swap with a 1-frame flash of accent | Each second | — | — |
| Death camera | Yaw ease toward the killer | Death | 600ms | ease-in-out |
| Menu orbit camera | Continuous slow orbit | Main menu, match end | 60s per revolution | linear |
| Button press | Translate to the shadow position | Active | 60ms | linear |

**Reduced motion** (`prefers-reduced-motion: reduce`):
- The `KNIFE LEVEL` double-blink becomes a static danger border.
- The low-HP pulse becomes a static 0.25 vignette.
- UI transitions become instant.
- The orbit camera becomes a static wide shot.
- The vignette shows at a steady low opacity instead of pulsing.
- The level-up banner appears and disappears without moving.
- **Gameplay camera effects stay** (recoil kick, view bob), since they're gameplay feedback. A "View bob" toggle in settings is a nice-to-have.

---

## 5. Accessibility

- [x] **Contrast**:
  - Every text token is ≥ 4.5:1 on both the solid panel and the HUD worst case (`--c-panel` 0.9 over white). Measured values are in the token table.
  - Control boundaries use `--c-border-strong` (3.5:1, WCAG 1.4.11). `--c-border` is decorative only.
  - All HUD text sits on a `--c-panel`. The only bare text is the countdown and the title, which use `--shadow-text`.
  - These are measured against flat colours. Verify against the rendered scene during `/spartan:ux qa`.
- [x] **Keyboard**: all menus work without a mouse. Tab order follows the visual order (left column, then right). The loadout uses a roving tabindex with arrow keys. Esc closes overlays.
- [x] **Focus**: a 2px accent outline with 2px offset on every interactive element. Never `outline: none` without a replacement.
- [x] **Labels**: every input and slider has a visible `<label>`. Slider values are mirrored in `aria-valuetext`.
- [x] **Not by colour alone**:
  - headshots are marked with `HS` text as well as red
  - the own row has a `>` marker
  - the selected weapon has a `✓`
  - low HP uses colour plus the pulsing vignette plus the number itself
- [x] **Screen reader**: a live region (`aria-live="polite"`) announces toasts, kills involving the local player, and match end. The gameplay canvas has `aria-label="Game view"`.
- [x] **Motion**: `prefers-reduced-motion` is honoured (see the motion plan).
- [x] **Targets**: every button is at least 44px tall. Loadout tiles are 56px.
- [x] **Images**: none. The 3D world is decorative and the canvas is labelled.
- [ ] **Colour-blind player colours**: the 12 player colours aren't all distinguishable for deuteranopes. Names are always shown in text next to the swatch, which is acceptable for v1.

---

## 6. Self-check

1. **Does it look like a generic AI template?** No:
   - square block language and hard shadows tied to the voxel world
   - asymmetric left-aligned menus with the 3D arena behind
   - one amber accent
   - no gradients, glow, icon sets or card grids
2. **Visual hierarchy**: in game, ammo and HP are the biggest elements, the crosshair is centred, and everything else is small. In menus, the title and the primary button stand out.
3. **Accent use**: the rule is "accent = the thing to look at now": primary button, ammo, timer, own row, selection, progress bars, countdowns, level-up border. Only a few of these are visible at once, which keeps accent well under 15% of the screen.
4. **Whitespace**: HUD corners keep a 24px margin. The centre third of the screen holds only the crosshair, hitmarker and damage arc. Banners and toasts live in the top zones (§2.2 Zones).
5. **Copy**: specific ("Can't reach the server. Is it still running?", "you can still be shot", "applies next spawn"), with no marketing filler.
6. **Personality**: matches the "Blocky pixel" choice.
7. **States**: every screen has its non-happy states listed (connecting, error, empty ammo, low HP, single player, 12 players, disconnected, unsupported device, loading).
