# Kino Ciudad: top-down city PoC on our own WebGL renderer

Date: 2026-12-21. Status: approved by the owner on 2026-12-21.

## Intent

A private experiment, never published: see how far our game engine can go. Kino (the mascot) walks around a city
seen from straight above, with the camera behaviour of the classic top-down city games: buildings look like 3D blocks
whose walls lean outward from the screen centre, and the camera rises when Kino goes faster and comes down when he
slows. The owner chose to build the 3D part as **our own WebGL renderer inside the engine**, not three.js and not a
2D-canvas fake, because the point is to grow and measure our engine.

**Performance is a first-class requirement (owner, 2026-12-21).** A smooth frame on the test phone matters more
than visual richness; every visual feature must earn its frame time.

## Goals

1. A WebGL renderer module for top-down 3D scenes, living in the game's `game/kit/` copy of the engine:
   - perspective camera looking straight down (no rotation, no tilt) at height `z` over `(x, y)`;
   - static city geometry: textured ground and extruded textured boxes (buildings) built from a map;
   - flat sprites lying on the ground plane (Kino), drawn on top of the city (depth test off: the camera centres on Kino and buildings lean outward, so nothing can legitimately cover him; ruling 2026-12-21);
   - camera height eased toward a target that depends on the player's speed.
2. A small city map made in Tiled (`.tmj`): a ground layer and a building-height layer.
3. Kino walking with 8-direction sprites (idle + 4 walk frames per direction), driven by an on-screen joystick.
   Holding a direction for over 2 s makes him run (faster walk cycle, higher speed, camera climbs).
4. Kino cannot walk through buildings.
5. A performance HUD (toggle) showing fps, frame ms, draw calls and triangles, and a measured result on the Redmi.

## Non-goals (for this PoC)

Cars, pedestrians, missions, combat, audio, menus beyond a bare start, TV / D-pad, publishing, signing, porting the
renderer to `plugins/sdk/game` in kino-app (later, only if the owner asks), camera rotation, lighting and shadows,
post-processing.

## Anti-goals

- Copying any existing game: no names, maps, art, sounds or look taken from GTA 2 or anything else. We take the
  genre and the camera idea only; city, textures and name are ours.
- Pulling in three.js or any 3D library.
- A renderer that looks good but drops frames on the phone.

## Constraints

- Runs as a Kino game plugin (`screen.web`, landscape, offline), phone only, like Kinoverse
  (`C:/dev/kino-salta`): same layout (`kino-plugin.json`, `plugin.js`, `game/index.html`, `game/main.js`,
  `game/kit/`, `sdk/`, `test/`), same scripts (`npm test`, `npm run build`, `npm run validate`,
  `npm run push`). Scaffold it the same way Kinoverse was scaffolded, from the kit of kino-app `origin/main`.
- **WebGL 1** only (what `kit/postfx.mjs` already targets; safe on Android WebView). Handle context loss
  (`webglcontextlost` / `restored`) by rebuilding GPU resources, as postfx does.
- Device: the Redmi (serial 985cd717), shared between sessions: take `~/.claude/redmi-985cd717.lock` before adb,
  release it after. Developer mode must be on in Kino for `npm run push`. Respect `~/.claude/kino-deploy.lock`.
- Do not leave `push --watch` running while the owner plays (each save reloads the game).
- Local git only, author `kinotvapp` <332969319+kinotvapp@users.noreply.github.com>, no Co-Authored-By footer.
  No remote.
- Code, comments and commits in English. Any user-visible text (manifest labels, start screen) in Spanish and English.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | Canvas 2D with our own projection (roofs scaled by height, walls as quads, textures drawn in strips) | Fits the current 2D engine, but textured walls in perspective are costly and slow on a phone |
| B | three.js | Looks right fastest, but tests three.js instead of our engine; ~600 KB |
| **C (chosen)** | **Own WebGL 1 renderer in the engine** | Most work, but real 3D with a depth buffer, best performance ceiling, and it stays ours |

## Decided design

### Rendering (performance-driven)

- **One shader program, one texture atlas.** Unlit; each face gets a baked brightness (roof brightest, walls by
  facing direction) in the vertex data. No per-pixel lighting.
- **Static geometry baked once into chunks** (e.g. 16x16 tiles each) as static VBOs, indexed, interleaved
  (position, uv, shade). One draw call per visible chunk; chunks outside the camera's ground rectangle are skipped.
- **Hidden faces removed at build time:** a wall is not emitted where the neighbour tile is a building at least as
  tall; ground under buildings is not emitted.
- **Atlas is power-of-two with mipmaps** so zoomed-out views do not shimmer or waste bandwidth.
- **Sprites in one dynamic batch** (a reused typed array, `bufferSubData`), drawn after the city with depth test off.
- **No allocations in the frame loop.** Matrices and buffers are reused typed arrays.
- **Resolution scale:** render the WebGL canvas below device pixel ratio (start at 1.0 CSS px, i.e. not DPR) and
  allow a lower scale if the measured frame time stays over budget. Nearest filtering on sprites.
- **Budget:** 60 fps on the Redmi with the camera at its highest; report the measured worst case. If it cannot be
  reached, report what costs the time before adding anything else.

### Camera

- Looks straight down. Ground-plane units = map pixels (tile size from the Tiled map).
- Height eases toward `zWalk` when idle/walking and `zRun` when running (exponential ease, a few hundred ms).
  The field of view and the two heights are tuning values.
- Centred on Kino, no look-ahead for the PoC.

### City map

- Tiled `.tmj` with a tileset (`.tsj`): layer `ground` (asphalt, sidewalk, grass, ...) and layer `buildings`
  where a tile's custom property gives floors (height) and which wall/roof textures it uses.
- City around 64x64 tiles, with streets, blocks of mixed heights and a few tall towers, so the camera's lean is
  visible. Textures are painted by our own code into the atlas (as Kinoverse does with `level-art.mjs`), no
  third-party art.

### Kino

- 8 directions (s, n, e, o, se, so, ne, no), 5 frames each (idle, walk 1-4). Direction picked from the joystick
  angle. The owner is getting the sheets from ChatGPT: one PNG per direction, 5 frames in a row, transparent or
  magenta (#FF00FF) background, files `kino-<dir>.png`. **Never mirror** (the logo would read backwards).
- A tool `tools/cut_kino.py` (Pillow, like Kinoverse's tools) cuts the frames, removes the background, aligns them
  on the body centre, scales them to one cell size and packs `game/sprites/kino.png` (+ frame data).
- The sheets are in (2026-12-21), in `C:/Users/User/Downloads/`, each 2172x724 RGBA with a transparent background,
  5 frames in a row. Mapping (read from which side of the box shows; if NE/NW look reversed in game, swap them):
  s = "Sprite de caminata del personaje Kino TV.png", se = "Sprite de animación_ Mascota Kino TV.png",
  so = "Sprite animado de Kino TV en marcha.png", e = "Sprite de animación caminando de Kino TV.png",
  o = "Sprite de animación del televisor Kino TV.png", n = "Sprite de TV caricaturesca en ciclo de caminata.png",
  ne = "Sprite de Kino caminando.png", no = "Hoja de sprites_ mascota TV caminando.png". Unused near-duplicates:
  "Sprite de Kino TV en movimiento.png" (s), "Sprite de animación del televisor Kino TV andando.png" (se).
  Copy them into `tools/kino/` as `kino-<dir>.png`. The art is three-quarter view (seen slightly from above),
  not pure top-down; that is accepted.
- Run: joystick held in one direction for over 2 s.

### Collision

- A per-axis grid sweep in game code (`game/collide.mjs`): move x, stop flush at the first solid building cell, then y.
  It replaced the kit's `world()` (ruling 2026-12-21): the kit resolves overlaps along the shortest axis in ascending
  cell order, so Kino stuck at tile seams sliding up or left. Cells outside the map count as solid.

### Testing

- Node tests (`node --test`) for the pure parts: map -> mesh (vertex/index counts, hidden-face culling), camera
  matrices and height easing, chunk visibility, 8-direction choice, grid collision.
- On the Redmi: start screen, walk, run, camera climb, no clipping through buildings, HUD numbers at the highest
  camera. Screenshots for the owner.

## Settled after the builder check (designer's calls, the owner may override)

- **Camera range:** the highest (running) camera shows about 1.6x the width of the walking view. Walking height is
  set so a tile is about 1/12 of the screen height. Tuning stays free inside that.
- **Building scale:** one floor = 0.5 tile; buildings 1-8 floors. The walking camera always stays well above the
  tallest roof (z >= 2x the tallest roof), so it never clips into a tower; near plane fixed accordingly.
- **Kino sprite geometry:** a flat quad parallel to the ground, lifted to about half of Kino's height, always
  screen-aligned (the camera never rotates, so a ground-parallel quad shows the art undistorted, only scaled by
  perspective). Walls leaning over him near a building hide him, as in the genre.
- **Overlays:** the joystick, the HUD and the start screen go on a 2D canvas stacked over the WebGL canvas, at CSS
  resolution, redrawn only when something on it changes. Its compositing cost shows up in the HUD numbers; if it
  costs too much, move the joystick into GL.
- **Engine integration:** the renderer is a new, additive `game/kit/` module (no edits to existing kit files) that
  the game drives from its own `loop({ update, draw })` of `engine.mjs`.
- **Budget:** 60 fps is the target. A miss is not a blocker: report the measured numbers and what costs the time,
  and do not add features until it is understood. Below a stable 30 fps the PoC is considered failed.
- **Run rule:** the joystick stays in the same 8-way sector with strength over 0.5 for 2 s; leaving the sector or
  releasing resets the timer.
- **Map:** generated by a script (`tools/`) into a `.tmj` + `.tsj` that still opens and edits in Tiled.

### Reuse the SDK first (owner, 2026-12-21)

Use as much of our SDK as possible; write new code only for what the kit lacks (the WebGL renderer). Expected reuse:
`loop`, `fitScreen`, `input`, `loadAssets` (`engine.mjs`); `loadTiled` (`tiled.mjs`) for the map;
`joystick` / `pointers` (`touch.mjs`); `Sheet` /
`AnimPlayer` / `gridFrames` (`sprites.mjs`) for Kino's frames; `scenes.mjs` for the start screen; `text.mjs` /
`ui.mjs` for overlay text; `debug.mjs` for the HUD if it fits; the SDK's `build-files`, `validate` and
`dev.mjs push` tooling. The renderer itself follows `postfx.mjs`'s WebGL 1 patterns (context creation, loss and
restore). When the kit has a bug in the way (the six known ones from Kinoverse), note it in the docs and work around
it in the game; do not edit kit files in this PoC.

## Left to the builder

File split and names inside `game/` and `game/kit/`, chunk size, exact tuning numbers (FOV, heights, speeds,
ease), atlas layout, placeholder art, the start screen's look, plugin id (proposal: `kino-ciudad`) and display
name (proposal: "Kino Ciudad").
