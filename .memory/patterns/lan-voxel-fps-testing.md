# LAN voxel FPS — testing and design lessons

- **Negative-behaviour tests need a positive control.** "Bot never shoots through a wall" passed even with line-of-sight deleted, because the test reset brain state each loop and the bot never fired at all. Run the same scene without the wall and assert it *does* fire; never reset AI state inside the test loop.
- **Mutation-check new tests.** Copy the tree to a scratch dir, break one rule, run the suite. Every round of review found tests that survived their own mutation.
- **Bots act through `Game.handle`.** BotBrain emits the same messages a client sends, so server validation (movement, fire rate, line of sight) is reused, not duplicated. Re-sync the brain body if the server position drifts > 0.75 m.
- **Client accuracy must stay inside the server's bound.** Client spread is shown on the crosshair and sent with shots; the server checks pellet dirs against `maxSpread()` in `shared/weapons.js`. Compute the movement factor once per update and use it for both crosshair and shots.
- **Gate input routing on intent, not derived timers.** The bolt-action cycle clears `adsSince` for a frame; the mouse wheel must check "aim held", or it switches weapons mid-scope.
- **Bunny-hop speed must stay aligned with the server movement limit**, and remote players must be interpolated on server timestamps (Wi-Fi delivers in bursts).
- **Adaptive quality loops need hysteresis**; test them against a plant model (frame time as a function of render scale).
- **Shared caches (texture atlas, unlit materials) must never be disposed** with per-object resources.
- **Model/viewmodel tests run in Node** with a canvas stub on `globalThis.document`.

## Viewmodel GPU memory
Viewmodel children share cached geometry (module-level / weapon-model cache) and textures (pixel-art cache). Only the per-arm Lambert materials are owned by the viewmodel and are disposed in `setArmColor`. Never create geometry or materials per weapon switch.

## Map changes need a physics check, not just a grid
The walk-graph test is a grid approximation; when changing stairs, hatches or parapets also simulate with `moveBody` + `validateMove`. Bots walk in straight lines, so any upstairs area needs a descent route in `map.descents`.
