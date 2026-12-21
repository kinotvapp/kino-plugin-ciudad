// Kino Ciudad: Kino walks a top-down city drawn with WebGL (#city); menus, joystick and HUD go on a 2D canvas above (#ui).
// Everything the page needs is inside this folder (the page has no network): the kit lives in ./kit.
import { fitScreen, loadAssets, loadTiled, loop, pointers, joystick, scenes, menu, button, label, t, kinoTheme, fpsMeter } from "./kit/index.mjs";
import { buildChunks } from "./kit/td-mesh.mjs";
import { createTopdown } from "./kit/topdown-gl.mjs";
import { easeTo, clampCamera } from "./kit/td-math.mjs";
import { paintAtlas } from "./city-art.mjs";
import { createWalker } from "./walker.mjs";
import { solidGrid, moveBox } from "./collide.mjs";
import { createScaler } from "./res-scale.mjs";

// Desktop-preview stand-in: Kino's WebView always provides `kino`; plain Chrome does not. Taps come from DOM clicks.
globalThis.kino ??= {
  device: {
    get width() { return innerWidth; }, get height() { return innerHeight; }, dpr: devicePixelRatio, orientation: "landscape",
    onChange(f) { addEventListener("resize", () => f(kino.device)); },
  },
  app: { exit() {}, onPause() {}, onResume() {}, ready() {} },
  input: { on(cb) { addEventListener("click", (e) => cb({ type: "tap", x: e.clientX, y: e.clientY })); } },
};

const TILE = 32, FLOOR_H = 32, KINO_SIZE = 22, KINO_BOX = 8, FOV = Math.PI / 3, Z_WALK = 420, Z_RUN = 650;
const uiCanvas = document.getElementById("ui"), ctx = uiCanvas.getContext("2d");
const view = fitScreen(uiCanvas, { landscape: { w: 640, h: 360 }, portrait: { w: 360, h: 640 }, mode: "fill" });
const dpr = () => kino.device.dpr || 1;
const P = pointers({ target: uiCanvas, toLogical: (cx, cy) => ({ x: (cx * dpr() - view.offsetX) / view.scale, y: (cy * dpr() - view.offsetY) / view.scale }) });
const assets = await loadAssets({ images: { sheet: "sprites/sheet.png" } });
const manager = scenes({ size: () => view });
const FADE = { type: "fade", duration: 250 };
// Preview only: ?autostart skips the title, ?hud starts with the HUD on (the app never opens the page with a query).
const PREVIEW = new URLSearchParams(location.search);

// --- Title: Walk / Exit ---
const title = (() => {
  const m = menu({ fit: view, style: kinoTheme(), onBack: () => kino.app.exit() });
  m.add(label(t({ es: "Kino Ciudad", en: "Kino Ciudad" })));
  m.add(button(t({ es: "Caminar", en: "Walk" }), () => manager.switch("play", null, FADE)));
  m.add(button(t({ es: "Salir", en: "Exit" }), () => kino.app.exit()));
  return {
    update: (dt) => m.update(dt),
    draw() { ctx.fillStyle = "#10131c"; ctx.fillRect(0, 0, view.viewW, view.viewH); m.draw(ctx, view.viewW, view.viewH);
      ctx.save(); ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.font = "10px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "bottom";
      ctx.fillText(t({ es: "Mapa © OpenStreetMap contributors", en: "Map © OpenStreetMap contributors" }), view.viewW / 2, view.viewH - 6); ctx.restore(); },
    input: (e) => m.handle(e),
  };
})();

// --- Play: walk the city ---
const play = (() => {
  let city = null, problem = null;
  // A context restore that fails leaves the renderer dead: show the same message as a failed start.
  const gl = createTopdown(document.getElementById("city"), { kino, onError: (e) => { problem = e; } });
  const walker = createWalker({ walkSpeed: 60, runSpeed: 120 }), scaler = createScaler(), cam = { x: 0, y: 0, w: 0, h: 0 };
  let camZ = Z_WALK, state = walker.update(0, 0, 0, 0);
  let hud = PREVIEW.has("hud"), uiDirty = true, meter = fpsMeter(), lastDraw = 0;
  kino.app.onResume?.(() => scaler.hold());

  // The joystick (left half, floating) and the HUD corner both listen to #ui; the corner registers first and claims its finger.
  P.onDown((q) => {
    if (manager.current !== "play") { q.claimed = true; return; } // menus take taps through kino.input; no joystick there
    if ((q.x * view.scale + view.offsetX) / dpr() < 48 && (q.y * view.scale + view.offsetY) / dpr() < 48) { hud = !hud; uiDirty = true; q.claimed = true; }
  });
  const stick = joystick({ pointers: P, side: "left", viewW: () => view.viewW, radius: 48 });

  const resize = () => gl.resize(kino.device.width, kino.device.height, scaler.scale);
  kino.device.onChange?.(() => { resize(); uiDirty = true; });

  async function load() {
    if (!gl.available) throw new Error("webgl " + (gl.error || ""));
    const map = await loadTiled("assets/bogota_centro.tmj", { loadImage: async () => null });
    const atlasCanvas = document.createElement("canvas"); atlasCanvas.width = atlasCanvas.height = 1024;
    const atlas = paintAtlas(atlasCanvas.getContext("2d"), 1024);
    gl.setAtlas(atlasCanvas); gl.setSprites(assets.images.sheet, 16, 8);
    gl.upload(buildChunks({
      cols: map.cols, rows: map.rows, tile: TILE, floorH: FLOOR_H, chunk: 16, props: atlas.props,
      groundAt: (c, r) => { const g = map.tileAt("ground", c, r); return g ? atlas.ground[g.id] : null; },
      buildingAt: (c, r) => { const b = map.tileAt("buildings", c, r); if (!b) return null; const p = b.properties; return { floors: p.floors, roof: atlas.roof[p.style], wall: atlas.wall[p.style], trim: atlas.trim[p.style] }; },
    }));
    resize();
    // A cell blocks Kino when its tile in any tile layer has the property solid (every building tile; water if a map
    // marks it so).
    const tileLayers = map.layers.filter((L) => L.type === "tilelayer");
    const grid = solidGrid(map.cols, map.rows, TILE, (c, r) => tileLayers.some((L) => map.tileAt(L.name, c, r)?.properties.solid === true));
    const me = { x: map.properties.spawnCol * TILE + TILE / 2 - KINO_BOX / 2, y: map.properties.spawnRow * TILE + TILE / 2 - KINO_BOX / 2, w: KINO_BOX, h: KINO_BOX };
    city = { grid, me, mapW: map.cols * TILE, mapH: map.rows * TILE };
  }

  return {
    enter() { uiDirty = true; scaler.hold(); if (!city && !problem) load().catch((e) => { problem = e; console.error(e); }); },
    update(dt) {
      if (!city) return;
      state = walker.update(stick.dx, stick.dy, stick.strength, dt);
      moveBox(city.me, state.vx * dt / 1000, state.vy * dt / 1000, city.grid);
      camZ = easeTo(camZ, state.running ? Z_RUN : Z_WALK, dt, 300);
    },
    draw() {
      const now = performance.now();
      if (lastDraw) frameTiming(now - lastDraw);
      lastDraw = now;
      if (problem) { overlayMessage(t({ es: "No se pudo dibujar la ciudad en este aparato.", en: "The city could not be drawn on this device." })); return; }
      if (!city) { ctx.clearRect(0, 0, view.viewW, view.viewH); return; } // no leftover title frame while the city loads
      const x = city.me.x + KINO_BOX / 2, y = city.me.y + KINO_BOX / 2;
      meter.drawStart();
      // The camera stops at the map edge (no void beyond it); Kino keeps walking up to the edge.
      clampCamera(cam, x, y, camZ, FOV, kino.device.width / kino.device.height, city.mapW, city.mapH);
      gl.setCamera(cam.x, cam.y, camZ, FOV);
      gl.sprite(x, y, 12, KINO_SIZE, KINO_SIZE, state.frame, state.dir);
      gl.draw();
      meter.drawEnd();
      // #ui is only repainted while something shows on it, plus once to clear it when that stops.
      const show = stick.active || hud;
      if (show || uiDirty) {
        ctx.clearRect(0, 0, view.viewW, view.viewH);
        uiDirty = show;
        if (stick.active) stick.draw(ctx);
        if (hud) drawHud();
      }
    },
    input(e) { if (e.type === "down" && e.key === "b") manager.switch("title", null, FADE); },
    exit() { uiDirty = true; lastDraw = 0; },
    markDirty() { uiDirty = true; },
  };

  // Real frame time feeds the HUD meter and the resolution governor (res-scale.mjs: steps of 0.25 between 0.5 and 1).
  function frameTiming(ms) {
    if (ms <= 500) meter.frame(ms); // a load or pause gap is not render load
    if (scaler.frame(ms)) resize();
  }
  function drawHud() {
    meter.draw(ctx, 4, 4);
    const s = gl.stats;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(4, 19, 170, 14);
    ctx.fillStyle = "#fff"; ctx.font = "10px monospace"; ctx.textBaseline = "top";
    ctx.fillText(`${t({ es: "llamadas", en: "draw calls" })} ${s.drawCalls}  ${t({ es: "triáng.", en: "tris" })} ${s.tris}  ${t({ es: "escala", en: "scale" })} ${scaler.scale}`, 6, 21);
    ctx.restore();
  }
  function overlayMessage(text) {
    ctx.fillStyle = "#10131c"; ctx.fillRect(0, 0, view.viewW, view.viewH);
    ctx.fillStyle = "#fff"; ctx.font = "14px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, view.viewW / 2, view.viewH / 2);
  }
})();

manager.add("title", title); manager.add("play", play);
manager.switch(PREVIEW.has("autostart") ? "play" : "title", null, {});
kino.input.on((e) => manager.input(e));
// The kit's loop pauses itself when Kino pauses the page and resumes it after.
loop({
  update: (dt) => manager.update(dt),
  draw: () => { if (manager.busy) play.markDirty(); manager.draw(ctx); },
});
