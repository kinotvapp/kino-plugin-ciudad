// Kino Ciudad: Kino walks a top-down city drawn with WebGL (#city); menus, joystick and HUD go on a 2D canvas above (#ui).
// Everything the page needs is inside this folder (the page has no network): the kit lives in ./kit.
import { fitScreen, loadAssets, loadTiled, loop, pointers, joystick, world, box, scenes, menu, button, label, t, kinoTheme, fpsMeter } from "./kit/index.mjs";
import { buildChunks } from "./kit/td-mesh.mjs";
import { createTopdown } from "./kit/topdown-gl.mjs";
import { easeTo, groundRect } from "./kit/td-math.mjs";
import { paintAtlas, isVerticalStreet } from "./city-art.mjs";
import { createWalker } from "./walker.mjs";
import { cityKinds, createCitizens, cellOf, mirrored } from "./citizens.mjs";

// Desktop-preview stand-in: Kino's WebView always provides `kino`; plain Chrome does not. Taps come from DOM clicks.
globalThis.kino ??= {
  device: {
    get width() { return innerWidth; }, get height() { return innerHeight; }, dpr: devicePixelRatio, orientation: "landscape",
    onChange(f) { addEventListener("resize", () => f(kino.device)); },
  },
  app: { exit() {}, onPause() {}, onResume() {}, ready() {} },
  input: { on(cb) { addEventListener("click", (e) => cb({ type: "tap", x: e.clientX, y: e.clientY })); } },
};

const TILE = 32, FOV = Math.PI / 3, Z_WALK = 333, Z_RUN = 533;
const uiCanvas = document.getElementById("ui"), ctx = uiCanvas.getContext("2d");
const view = fitScreen(uiCanvas, { landscape: { w: 640, h: 360 }, portrait: { w: 360, h: 640 }, mode: "fill" });
const dpr = () => kino.device.dpr || 1;
const P = pointers({ target: uiCanvas, toLogical: (cx, cy) => ({ x: (cx * dpr() - view.offsetX) / view.scale, y: (cy * dpr() - view.offsetY) / view.scale }) });
const assets = await loadAssets({ images: { people: "sprites/people.png" } });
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
    draw() { ctx.fillStyle = "#10131c"; ctx.fillRect(0, 0, view.viewW, view.viewH); m.draw(ctx, view.viewW, view.viewH); },
    input: (e) => m.handle(e),
  };
})();

// --- Play: walk the city ---
const play = (() => {
  const gl = createTopdown(document.getElementById("city"), { kino });
  const walker = createWalker();
  let city = null, problem = null, camZ = Z_WALK, state = walker.update(0, 0, 0, 0);
  let scale = 1, hud = PREVIEW.has("hud"), uiDirty = true, meter = fpsMeter(), lastDraw = 0, overMs = 0, checkMs = 0;

  // The joystick (left half, floating) and the HUD corner both listen to #ui; the corner registers first and claims its finger.
  P.onDown((q) => {
    if (manager.current !== "play") { q.claimed = true; return; } // menus take taps through kino.input; no joystick there
    if ((q.x * view.scale + view.offsetX) / dpr() < 48 && (q.y * view.scale + view.offsetY) / dpr() < 48) { hud = !hud; uiDirty = true; q.claimed = true; }
  });
  const stick = joystick({ pointers: P, side: "left", viewW: () => view.viewW, radius: 48 });

  // Mutated in place every update: Kino at his centre, what the camera shows and where people live.
  const kinoState = { x: 0, y: 0, vx: 0, vy: 0, running: false };
  const seen = { x: 0, y: 0, w: 0, h: 0 }, area = { x: 0, y: 0, w: 0, h: 0 };
  function around(out, z, margin) {
    groundRect(out, kinoState.x, kinoState.y, z, FOV, kino.device.width / kino.device.height);
    out.x -= margin; out.y -= margin; out.w += 2 * margin; out.h += 2 * margin;
  }
  function refresh(me) {
    kinoState.x = me.x + 7; kinoState.y = me.y + 7; kinoState.vx = me.vx; kinoState.vy = me.vy; kinoState.running = state.running;
    around(seen, camZ, 32);
    around(area, Z_RUN, 128);
  }

  const resize = () => gl.resize(kino.device.width, kino.device.height, scale);
  kino.device.onChange?.(() => { resize(); uiDirty = true; });

  async function load() {
    if (!gl.available) throw new Error("webgl " + (gl.error || ""));
    const w = world({ cell: 1024 });
    const map = await loadTiled("assets/city.tmj", { loadImage: async () => null, world: w });
    const atlasCanvas = document.createElement("canvas"); atlasCanvas.width = atlasCanvas.height = 1024;
    const atlas = paintAtlas(atlasCanvas.getContext("2d"), 1024);
    gl.setAtlas(atlasCanvas); gl.setSprites(assets.images.people, 32, 20);
    const idAt = (c, r) => map.tileAt("ground", c, r)?.id;
    gl.upload(buildChunks({
      cols: map.cols, rows: map.rows, tile: TILE, floorH: 16, chunk: 16,
      groundAt: (c, r) => { const g = map.tileAt("ground", c, r); return g ? (g.id === 3 && isVerticalStreet(idAt, c, r) ? atlas.crossV : atlas.ground[g.id]) : null; },
      buildingAt: (c, r) => { const b = map.tileAt("buildings", c, r); if (!b) return null; const p = b.properties; return { floors: p.floors, roof: atlas.roof[p.style], wall: atlas.wall[p.style] }; },
    }));
    resize();
    const me = { x: map.properties.spawnCol * TILE + TILE / 2 - 7, y: map.properties.spawnRow * TILE + TILE / 2 - 7, w: 14, h: 14, vx: 0, vy: 0,
      collider: box({ w: 14, h: 14 }), solid: true, group: "player", collidesWith: ["solid"] };
    w.add(me);
    const citizens = createCitizens({ cols: map.cols, rows: map.rows, kinds: cityKinds(map) });
    refresh(me);
    citizens.fill(area);
    city = { w, me, citizens };
  }

  return {
    enter() { uiDirty = true; if (!city && !problem) load().catch((e) => { problem = e; console.error(e); }); },
    update(dt) {
      if (!city) return;
      state = walker.update(stick.dx, stick.dy, stick.strength, dt);
      city.me.vx = state.vx; city.me.vy = state.vy;
      city.w.step(dt);
      camZ = easeTo(camZ, state.running ? Z_RUN : Z_WALK, dt, 300);
      refresh(city.me);
      city.citizens.update(dt, kinoState, area, seen);
    },
    draw() {
      const now = performance.now();
      if (city && lastDraw) frameTiming(now - lastDraw);
      lastDraw = now;
      if (problem) { overlayMessage(t({ es: "No se pudo dibujar la ciudad en este aparato.", en: "The city could not be drawn on this device." })); return; }
      if (!city) { ctx.clearRect(0, 0, view.viewW, view.viewH); return; } // no leftover title frame while the city loads
      meter.drawStart();
      gl.setCamera(kinoState.x, kinoState.y, camZ, FOV);
      const order = city.citizens.order(kinoState);
      for (let i = 0; i < order.length; i++) {
        const p = order[i];
        if (p === kinoState) { const cell = state.dir * 5 + state.frame; gl.sprite(p.x, p.y, 12, 32, 32, cell % 32, cell / 32 | 0); }
        else { const cell = cellOf(p); gl.sprite(p.x, p.y, p.z, 36, 36, cell % 32, cell / 32 | 0, mirrored(p)); }
      }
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

  // Real frame time feeds the meter; p95 over 22 ms for 2 s lowers the GL resolution
  // by 0.25 (down to 0.5) and the people limit by a quarter (down to 16).
  function frameTiming(ms) {
    if (ms > 500) return; // a load or pause gap, not render load: it must not count as 2 s of slow frames
    meter.frame(ms);
    if ((checkMs += ms) < 250) return;
    if ((scale > 0.5 || city.citizens.limit > 16) && meter.stats().p95 > 22) overMs += checkMs; else overMs = 0;
    checkMs = 0;
    if (overMs >= 2000) { scale = Math.max(0.5, scale - 0.25); city.citizens.limit = Math.floor(city.citizens.limit * 0.75); overMs = 0; meter = fpsMeter(); resize(); }
  }
  function drawHud() {
    meter.draw(ctx, 4, 4);
    const s = gl.stats;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(4, 19, 304, 14);
    ctx.fillStyle = "#fff"; ctx.font = "10px monospace"; ctx.textBaseline = "top";
    ctx.fillText(`${t({ es: "llamadas", en: "draw calls" })} ${s.drawCalls}  ${t({ es: "triáng.", en: "tris" })} ${s.tris}  ${t({ es: "escala", en: "scale" })} ${scale}  ${t({ es: "gente", en: "people" })} ${city.citizens.count}`, 6, 21);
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
