# Kino Ciudad Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A private phone-only Kino game plugin where Kino walks a top-down 3D-looking city drawn by our own WebGL 1 renderer, with a camera that rises when he runs.

**Architecture:** A scaffolded game plugin (`sdk/init.mjs --kind game`) reusing the kit for loop, input, map loading (`loadTiled`), collision (`world`), sprites, scenes, menu, text and the fps meter. New kit-style modules: `td-math.mjs` (matrices, camera), `td-mesh.mjs` (map to static chunk meshes) and `topdown-gl.mjs` (WebGL 1 renderer). Game files: city atlas painter, walker logic, main. Pure logic is unit-tested in Node; the renderer is tested against a fake GL.

**Tech Stack:** plain ES modules in the Android WebView (WebGL 1, 2D canvas overlay), Node >= 20 `node --test`, Python 3 + Pillow + numpy for the sprite tool.

**Spec:** `C:/dev/kino-ciudad/docs/2026-12-21-kino-ciudad-design.md` (approved 2026-12-21). Read it before any task.

## Global Constraints

- Project root `C:/dev/kino-ciudad`; local git only, no remote. Author `kinotvapp <332969319+kinotvapp@users.noreply.github.com>` (set with `git config user.name/user.email` in the repo), no `Co-Authored-By` footer. Stage only files you touched.
- Phone only, landscape, offline, `discoverable: false`. Not published, not signed.
- WebGL 1 only. No three.js or any 3D library. No new npm dependencies.
- Do not edit the copied kit files in `game/kit/` (new modules may be added there). Work around kit bugs in game code.
- Reuse the SDK first (owner): new code only for what the kit lacks.
- No allocations in the frame loop (no `new`, array/object literals, closures, `.map/.filter` per frame in update/draw paths).
- Code, comments, commits in English. Every user-visible string goes through the kit's `t({ es, en })`.
- Never mirror Kino's sprite (the logo would read backwards).
- Fixed numbers: tile = 32 world units; floor height = 16 (0.5 tile); buildings 1-8 floors (max roof 128); map 64x64 tiles; chunk 16x16 tiles; fovY 60°; zWalk 333 (a tile ≈ 1/12 of screen height); zRun 533 (≈1.6x the walking view); height ease time constant 300 ms; walk 80 u/s, run 160 u/s; run after 2000 ms in the same 8-way sector with strength > 0.5; Kino quad 32x32 at z = 12; collider box 14x14; `world({ cell: 1024 })`.
- Before `adb`/device work: no `~/.claude/kino-deploy.lock`, and hold `~/.claude/redmi-985cd717.lock` (create with a line naming this session; delete when done). adb = the Android SDK's `platform-tools/adb`. Never leave `push --watch` running when handing the phone to the owner.

## Review Focus

1. Kino pushing diagonally into a building corner or along a wall: he slides along it, never sticks or passes through (test in Task 7).
2. The app goes to background and back (WebGL context lost/restored): the city renders again without a reload (test in Task 5).
3. Kino at the map edge: he cannot leave the map; the generated map's outer ring is solid (test in Task 3).
4. The phone changes size/orientation (`kino.device.onChange`): viewport and projection aspect follow, no stretched city (test in Task 5).
5. Releasing the joystick while running: run state resets at once and the camera eases down instead of jumping (tests in Tasks 4 and 7).

---

### Task 1: Scaffold the game plugin

**Files:**
- Create (by the scaffolder): `kino-plugin.json`, `plugin.js`, `README.md`, `package.json`, `game/index.html`, `game/main.js`, `game/kit/*`, `game/sprites/*`, `sdk/*`, `test/*`, `.gitignore`
- Modify: `kino-plugin.json` (orientation, discoverable)

- [ ] **Step 1:** Run `node C:/dev/kino-app/plugins/sdk/init.mjs C:/dev/kino-ciudad --kind game --id kino-ciudad --name "Kino Ciudad" --devices phone` (the folder already holds `docs/`; init never overwrites). Check that `sdk/` and `game/kit/` were copied (compare with `C:/dev/kino-salta`'s layout; if `sdk/` is not copied, copy `C:/dev/kino-app/plugins/sdk` the way kino-salta has it).
- [ ] **Step 2:** In `kino-plugin.json` set `"discoverable": false` and `screen.web.orientation: "landscape"`; the description in Spanish: "Experimento: Kino pasea por una ciudad vista desde arriba."
- [ ] **Step 3:** `git init` and set the repo's user.name/user.email (Global Constraints).
- [ ] **Step 4:** Run `npm test` and `npm run validate`. Expected: both exit 0 (the starter's own tests).
- [ ] **Step 5:** Commit: `chore: scaffold kino-ciudad game plugin`.

### Task 2: Kino sprite sheet tool

**Files:**
- Create: `tools/cut_kino.py`, `tools/kino/kino-<dir>.png` (8 copies), `game/sprites/kino.png`

**Interfaces:**
- Produces: `game/sprites/kino.png`, 5 columns x 8 rows of 64x64 cells (320x512 RGBA). Rows in this order: `s, se, e, ne, n, no, o, so` (row index = direction index used by Task 7). Columns: idle, walk1..walk4. Body centre at cell x = 32; feet line at y = 60.

- [ ] **Step 1:** Copy the eight source sheets from `C:/Users/User/Downloads/` to `tools/kino/kino-<dir>.png` using the mapping in the spec (§ Kino).
- [ ] **Step 2:** Write `tools/cut_kino.py` (`python tools/cut_kino.py [--check]`): per sheet, split the 5 figures by empty alpha columns, crop each to its alpha bbox, scale all 40 frames by ONE common factor (the tallest frame fits 60 px), paste each centred horizontally on its bbox centre with the bottom on y = 60, Lanczos resampling, write `game/sprites/kino.png`. `--check` asserts: output is 320x512; every cell has alpha > 0; every cell's alpha bbox centre x is within 32 ± 3 and bottom within 60 ± 1; exactly 5 figures found per sheet (fail loudly otherwise).
- [ ] **Step 3:** Run `python tools/cut_kino.py && python tools/cut_kino.py --check`. Expected: exit 0. Open `game/sprites/kino.png` and look at it (no mirrored logo, rows in order).
- [ ] **Step 4:** Commit: `feat(art): Kino 8-direction walk sheet and its cutting tool`.

### Task 3: City map generator

**Files:**
- Create: `tools/make_city.mjs`, `game/assets/city.tmj`, `game/assets/city.tsj`, `tools/city-tiles.png`, `test/city-map.test.mjs`

**Interfaces:**
- Produces: `makeCity(seed: number) -> { tmj: object, tsj: object }` (exported, pure) and the written files. Map 64x64, tilewidth/tileheight 32, orthogonal, CSV-array data. Layers `ground` and `buildings`. Tileset `city` (8 columns): ids 0 asphalt, 1 sidewalk, 2 grass, 3 crosswalk; ids 8-15 = building tiles with properties `floors` (int 1-8 = id-7), `style` (int 0-3, wall/roof look) and `solid: true`. Map properties `spawnCol`, `spawnRow` (int).

- [ ] **Step 1: failing tests** in `test/city-map.test.mjs`: `makeCity(7)` deep-equals a second `makeCity(7)`; layers are named `ground` and `buildings`, 64*64 entries each; the outer ring (row/col 0 and 63) of `buildings` is all building tiles (Review Focus 3); every building gid maps to floors 1-8 and at least 3 tiles have floors >= 6; every non-ring street is at least 2 tiles wide (streets every 10-12 tiles both ways); the spawn tile is empty in `buildings` and its 4 neighbours too; the tileset's building tiles carry `solid: true`.
- [ ] **Step 2:** Run `node --test test/city-map.test.mjs`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement with a seeded PRNG (mulberry32), blocks between streets filled with buildings of varied floors and a few grass plots; sidewalk ring around blocks. The script, run directly, writes the two JSON files and `tools/city-tiles.png` (a flat-colour 256x64 editor image, one colour per tile id, encoded with `node:zlib` deflateSync; the `.tsj` `image` points to `../../tools/city-tiles.png` so Tiled opens it). The game never loads that PNG.
- [ ] **Step 4:** Run the tests, then `node tools/make_city.mjs`. Expected: PASS; files written.
- [ ] **Step 5:** Commit: `feat(map): generated 64x64 city for Tiled`.

### Task 4: Top-down math

**Files:**
- Create: `game/kit/td-math.mjs`, `test/td-math.test.mjs`

**Interfaces:**
- Produces:
  - `perspective(out: Float32Array(16), fovYRad, aspect, near, far) -> out` (column-major, WebGL convention)
  - `lookDown(out: Float32Array(16), x, y, z) -> out`: camera at (x, y, z) looking at (x, y, 0); world x right, world y down the screen, z up. A ground point (x+1, y, 0) projects right of centre and (x, y+1, 0) below centre.
  - `mul(out, a, b) -> out`
  - `groundRect(out: {x,y,w,h}, camX, camY, camZ, fovYRad, aspect) -> out`: the ground (z = 0) rectangle in view.
  - `easeTo(current, target, dtMs, tauMs) -> number`: `current + (target - current) * (1 - exp(-dt/tau))`.

- [ ] **Step 1: failing tests:** projecting (x, y, 0) through `perspective * lookDown` lands at NDC (0, 0); (x+1, y, 0) has NDC x > 0; (x, y+1, 0) has NDC y < 0 (down the screen); a roof point (x+10, y, 128) lands further from centre than (x+10, y, 0) (the outward lean); `groundRect` at z = 333, fov 60°, aspect 16/9 has h ≈ 384.5 (± 0.5) and w = h*16/9, centred on the camera; `easeTo(333, 533, 300, 300)` ≈ 333 + 200*(1-1/e) (± 0.01) and never overshoots for dt up to 5000 (Review Focus 5); none of the functions allocate (they return `out`).
- [ ] **Step 2:** Run `node --test test/td-math.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(kit): top-down camera math`.

### Task 5: City mesh builder and WebGL renderer

**Files:**
- Create: `game/kit/td-mesh.mjs`, `game/kit/topdown-gl.mjs`, `test/td-mesh.test.mjs`, `test/topdown-gl.test.mjs`, `test/fake-gl.mjs`

**Interfaces:**
- Consumes: Task 4's `perspective`, `lookDown`, `mul`, `groundRect`.
- Produces:
  - `buildChunks({ cols, rows, tile, floorH, chunk, groundAt(c, r) -> uvRect|null, buildingAt(c, r) -> { floors, roof: uvRect, wall: uvRect } | null }) -> Chunk[]`, where `uvRect = { u0, v0, u1, v1 }` and `Chunk = { x0, y0, x1, y1, maxZ, vertices: Float32Array, indices: Uint16Array, tris }`. Vertex = 6 floats: x, y, z, u, v, shade. Shade: roof 1.0, south-facing wall 0.85, east/west 0.7, north 0.55. Wall uv repeats vertically once per floor (v spans floors; the atlas wall cell holds one floor).
  - `visibleChunks(chunks, rect, out: Chunk[]) -> count` (fills `out`, no allocation).
  - `createTopdown(canvas, { kino }) -> { available, setAtlas(img), setSprites(img, cols, rows), upload(chunks), resize(cssW, cssH, scale), setCamera(x, y, z, fovYRad), sprite(x, y, z, w, h, col, row), draw(), stats: { drawCalls, tris }, destroy() }`. One shader program for both city and sprites (sprites use alpha test `discard` below 0.5). Depth test on; `sprite()` queues into a preallocated batch (max 64) flushed by `draw()`. `resize` sets canvas size = css * scale and the viewport. Atlas: mipmapped, LINEAR_MIPMAP_LINEAR; sprites: NEAREST, no mipmaps. Context loss: `available` false while lost; on restore recreate program, textures and chunk buffers from what was last passed in.
- [ ] **Step 1: failing mesh tests:** 3x3 map, one 2-floor building in the centre, ground everywhere else: 8 ground quads + 1 roof + 4 walls = 13 quads = 26 tris, roof z = 32; two adjacent equal-height buildings emit 6 walls, not 8; a 1-floor building next to a 3-floor one keeps its wall on that side only on the taller one; a 64x64 map with chunk 16 yields 16 chunks whose bounds tile the map; every index < 65536; `visibleChunks` with a rect covering one chunk corner returns exactly the chunks it touches.
- [ ] **Step 2: failing renderer tests** with `test/fake-gl.mjs` (records calls, implements only what the renderer uses, can fire `webglcontextlost`/`restored` on the canvas): `draw()` issues one `drawElements` per visible chunk plus one for the sprite batch, and `stats` matches; off-screen chunks issue none; after lost then restored, `draw()` works again and re-creates buffers (Review Focus 2); `resize(800, 400, 1)` sets the viewport to 800x400 and the next projection uses aspect 2 (Review Focus 4); `draw()` makes no new typed arrays (spy on `Float32Array` construction during 100 draws).
- [ ] **Step 3:** Run both test files. Expected: FAIL.
- [ ] **Step 4:** Implement both modules (WebGL 1 context creation/loss handling as in `game/kit/postfx.mjs`).
- [ ] **Step 5:** Run. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(kit): chunked city meshes and the top-down WebGL renderer`.

### Task 6: City atlas painter

**Files:**
- Create: `game/city-art.mjs`, `test/city-art.test.mjs`

**Interfaces:**
- Produces: `paintAtlas(ctx, size = 1024) -> { ground: uvRect[4] (tile ids 0-3), roof: uvRect[4], wall: uvRect[4] (by style 0-3) }`. Draws our own textures with 2D canvas calls only: asphalt with lane marks, sidewalk slabs, grass, crosswalk stripes; four roof looks (edge rim, vents); four wall looks with one floor of windows each. Each cell 128x128 with a 4 px gutter (edge pixels repeated) so mipmaps do not bleed.

- [ ] **Step 1: failing test** with a recording fake 2D context: returns 4+4+4 rects, all inside 0..1, pairwise non-overlapping, each 128/1024 wide minus the gutter.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(art): city texture atlas painted in code`.

### Task 7: Walker logic and collision

**Files:**
- Create: `game/walker.mjs`, `test/walker.test.mjs`

**Interfaces:**
- Produces: `DIRS = ["s","se","e","ne","n","no","o","so"]`; `dirIndex(dx, dy) -> 0..7` (screen y down: (0,1) → 0 "s", (1,0) → 2 "e", (0,-1) → 4 "n"); `createWalker({ walkSpeed = 80, runSpeed = 160, runAfterMs = 2000, minStrength = 0.5 }) -> { update(dx, dy, strength, dtMs) -> state }` with `state = { vx, vy, dir, moving, running, frame }` (one reused object). `frame`: 0 idle, 1-4 walk cycle at 8 fps walking, 14 fps running. `dir` keeps its last value when idle.
- [ ] **Step 1: failing tests:** `dirIndex` for the 8 unit directions; holding (1,0) strength 1 for 1999 ms → not running, 2000 ms → running and speed 160; switching to another sector resets the timer; strength 0.4 never runs; release (0,0) → running false and speed 0 at once (Review Focus 5); diagonal speed equals straight speed. Collision with the real kit (`world({ cell: 1024 })` + `tiles` + `box` from `game/kit/index.mjs`): a 14x14 body moving diagonally into an L-shaped corner for 2 s ends outside every solid tile and has slid along the free axis (Review Focus 1).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: Kino walker with 8 directions and run-after-hold`.

### Task 8: The game: main.js

**Files:**
- Modify: `game/main.js` (replace the starter), `game/index.html` (two stacked canvases: `#city` WebGL below, `#ui` 2D above)
- Delete: the starter's placeholder sprites and tests that cover only the starter

**Interfaces:**
- Consumes: everything above; kit `loop`, `fitScreen` (mode "fill", on `#ui`), `pointers`, `joystick` (side "left", floating), `loadTiled(url, { loadImage: async () => null, world })`, `world`, `box`, `scenes`, `menu`, `button`, `t`, `kinoTheme`, `fpsMeter`.
- [ ] **Step 1:** Title scene: menu with `t({ es: "Caminar", en: "Walk" })` and `t({ es: "Salir", en: "Exit" })`; back exits via `kino.app.exit()`. Pass a non-null transition spec everywhere (kit bug: `scenes` throws on `null`).
- [ ] **Step 2:** Play scene: load the map and the atlas; build chunks from `map.tileAt` (ground layer → ground uv by tile id, buildings layer → floors/style properties); upload; Kino entity `{ x, y, w: 14, h: 14, collider: box({ w: 14, h: 14 }), group: "player", collidesWith: ["solid"] }` at the spawn tile; each update: walker → `vx, vy` → `world.step(dt)`; camera x/y = Kino centre, z = `easeTo(z, running ? 533 : 333, dt, 300)`; `gl.sprite(x, y, 12, 32, 32, frame, dir)`; `gl.draw()`.
- [ ] **Step 3:** Overlay: redraw `#ui` only when the joystick is active or the HUD is on, or on the frame it changes. HUD toggles with a tap in the top-left 48x48 CSS px corner; shows the `fpsMeter` line plus `draw calls` and `tris` from `gl.stats` and the current resolution scale.
- [ ] **Step 4:** Resolution: GL canvas at CSS size x `scale`, start 1.0; if the meter's p95 stays over 18 ms for 2 s, lower scale by 0.25 down to 0.5. Follow `kino.device.onChange` with `gl.resize`.
- [ ] **Step 5:** Run `npm test`, `npm run build`, `npm run validate`. Expected: all exit 0.
- [ ] **Step 6:** Commit: `feat: walk the city`.

### Task 9: On the Redmi and the performance report

**Files:**
- Create: `docs/2026-12-21-perf.md`

- [ ] **Step 1:** Check locks (Global Constraints), take the Redmi lock. Developer mode must be on in Kino (Ajustes de todos los perfiles > Plugins); if it is off, stop and ask the owner.
- [ ] **Step 2:** `ADB=<sdk adb> npm run push -- --device 985cd717` (no `--watch`). Open the game.
- [ ] **Step 3:** Check: title shows in the phone's language; walking in all 8 directions shows the right row; holding 2 s runs and the camera rises smoothly; release eases it down; no walking through buildings or off the map; walls lean outward from the screen centre. Take screenshots (`adb exec-out screencap -p`) of walking and running into `docs/shots/`.
- [ ] **Step 4:** With the HUD on, run in the densest area for 30 s; write fps, p50, p95, draw calls, tris and the resolution scale into `docs/2026-12-21-perf.md`. If p95 > 16.7 ms, add what costs the time (toggle sprites, chunks, overlay to isolate). Below a stable 30 fps the PoC is reported as failed.
- [ ] **Step 5:** Release the Redmi lock. Commit: `docs: device check and performance numbers`.
