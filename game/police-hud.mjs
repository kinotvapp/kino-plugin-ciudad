// What the police put on the screen: the shout over the officer; while they are out of view, a mark at the edge they come from; the box
// of a catch, and the black of the night at the station.
import { BODY } from "./stance.mjs";
import { toView } from "./fight-hud.mjs";
import { measure, t } from "./kit/text.mjs";
import { pesos } from "./prices.mjs";
import { bandOf, BOTTOM, font, glassButton, goldButton, GOLD, INK, portrait, round, shade, stars, STARS, TEXT, title } from "./ui-look.mjs";

const SAY_MS = 1200, EDGE = 14, FADE_MS = 500, NIGHT_MS = 2200, MORE_MS = 1500; // NIGHT_MS: black, the fade included, with the line read; MORE_MS: and what was given back
// What he did at the wheel (offences.mjs), as it is told to him.
export const WRONGS = {
  red: { es: "Se pasó el semáforo en rojo.", en: "You ran a red light." },
  wrong_way: { es: "Va en contravía.", en: "You are driving against the traffic." },
  pavement: { es: "Por el andén no se anda en carro.", en: "Cars do not go on the pavement." },
  bus_lane: { es: "Ese carril es solo de los buses.", en: "That lane is for buses only." },
};
const NOTICE_MS = 2500, NOTICE_Y = 72;
const GAP = 8, MARGIN = 6, OPTION_H = 48, MIDDLE = 10, LINE_H = 19, STAR = 10, BLINK_MS = 500; // BLINK_MS: the two colours of the ring change sides
const LINE = font(17), SAID = font(14, true), SMALL = font(11), CASH = font(12, true), SHOUT = font(15, true);
const RED = "#ff2b3d", BLUE = "#2b7bff", RINGS = [[RED, BLUE], [BLUE, RED]];

/**
 * choose(key): "pay", "go" or "offer" (and "warn" or "run" at a fine), for police.answer. onSay(text, officer's id | "kino", mood): somebody says what the screen
 * shows: the officer's line when the box comes up, the answer Kino picks, the offended officer at night.
 * face(officer's id): their picture, or null. cash(): what he has, as it is written. still(): no motion that says nothing.
 */
export function createPoliceHud({ police, pointers, choose, onSay = () => {}, face = () => null, cash = () => "", still = () => !!globalThis.kino?.device?.reducedMotion }) {
  let wrong = "", wrongMs = 0;
  let word = "", ms = 0, night = -1, offended = false, given = 0;
  let heard = null, officer = -1; // the offer whose line was said, and who made it: they may be gone by the night
  let dirty = true, boxed = null, blink = 0; // boxed: the offer of the box, or null; blink: ms of it
  const buttons = [], box = { x: 0, y: 0, w: 0, h: 0 };
  const inside = (q, b) => q.x >= b.x && q.x < b.x + b.w && q.y >= b.y && q.y < b.y + b.h;
  pointers.onDown((q) => {
    if (police.state !== "caught") return;
    q.claimed = true; // nothing else is to be done until he has answered
    pick(buttons.find((o) => inside(q, o)));
  });
  const pick = (b) => { if (!b) return; onSay(b.text, "kino", "calm"); choose(b.key); };
  const offence = () => t({ es: "«¿Plata a mí? Peor para usted.»", en: "«Money, to me? So much the worse for you.»" });
  // What the officer says, and what Kino may answer. then: what comes of it (police.answer), in small; label: the words on
  // the button, where the small line says the rest of them.
  const night0 = () => t({ es: "Pasa la noche allá", en: "You spend the night there" });
  function asked({ crooked, price, canPay, fine, kind }) {
    if (fine) {
      const n = pesos(price), what = WRONGS[kind], run = { key: "run", text: t({ es: "Arrancar", en: "Drive off" }), then: t({ es: "Lo van a perseguir", en: "They will chase you" }) };
      if (canPay) return { line: t({ es: `${what.es} Son ${n} de multa.`, en: `${what.en} The fine is ${n}.` }), options: [{ key: "pay", text: t({ es: `Pagar la multa de ${n}`, en: `Pay the ${n} fine` }), label: t({ es: "Pagar la multa", en: "Pay the fine" }), then: n }, run] };
      return { line: t({ es: `${what.es} Son ${n} de multa. Si no le alcanza, por esta vez es una advertencia.`, en: `${what.en} The fine is ${n}. If you cannot pay, this once it is a warning.` }), options: [{ key: "warn", text: t({ es: "No vuelve a pasar", en: "It won't happen again" }) }, run] };
    }
    const go = { key: "go", text: t({ es: "Vamos a la estación", en: "Take me to the station" }), then: night0() };
    // It does not say whether this one takes money: he finds that out.
    if (!crooked) return { line: t({ es: "Hasta aquí llegó. Me acompaña a la estación.", en: "That is as far as you go. You are coming to the station." }), options: [go, { key: "offer", text: t({ es: "Ofrecerle plata", en: "Offer money" }), then: t({ es: "Puede ofenderse", en: "He may take offence" }) }] };
    const n = pesos(price);
    return {
      line: t({ es: `Esto se puede arreglar: ${n} y yo no vi nada. Si no, para la estación.`, en: `This can be sorted out: ${n} and I saw nothing. If not, to the station.` }),
      options: canPay ? [{ key: "pay", text: t({ es: `Pagar ${n}`, en: `Pay ${n}` }), then: t({ es: "Y queda libre", en: "And you go free" }) }, go] : [{ ...go, text: t({ es: "No me alcanza. Vamos", en: "I can't pay. Let's go" }) }],
    };
  }
  const wrap = (ctx, f, s, maxWidth) => { ctx.font = f; return measure(f, s, { maxWidth, ctx }).lines; };
  // shortcut: measured every time it is drawn, which is when the box is new, the ring changes or the screen is repainted.
  function drawBox(ctx, viewW, viewH) {
    const { line, options } = asked(police.offer), band = bandOf(viewW), said = wrap(ctx, band.line, line, band.textW);
    const top = Math.max(band.faceD + 4, 20 + Math.max(2, said.length) * band.lineH), h = top + MIDDLE + OPTION_H + BOTTOM;
    box.x = band.x; box.y = viewH - h; box.w = band.w; box.h = h;
    shade(ctx, viewW, viewH, box.y);
    const r = band.faceD / 2;
    portrait(ctx, band.x + r + 2, box.y + top - r - 2, r, RINGS[still() ? 0 : Math.floor(blink / BLINK_MS) % 2], face(police.offer.officer), 3);
    const head = box.y + top - 20 - Math.max(2, said.length) * band.lineH + 8;
    const role = t({ es: "Agente de policía", en: "Police officer" });
    title(ctx, role, band.textX, head);
    const wide = ctx.measureText(role.toUpperCase()).width;
    stars(ctx, band.textX + wide + 10, head - STAR / 2 - 0.5, STAR, police.heat ?? 0);
    // His money, at the right of the name; over it where there is no room beside.
    ctx.font = CASH;
    const has = t({ es: `Su plata: ${cash()}`, en: `Your money: ${cash()}` }), cw = ctx.measureText(has).width + 20;
    const cx = band.x + band.w - cw, beside = cx > band.textX + wide + 10 + STARS * (STAR + 2) + 8, cy = beside ? head - 11 : box.y - 26;
    round(ctx, cx, cy, cw, 22, 11); ctx.fillStyle = "rgba(7,11,22,0.8)"; ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.18)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.fillStyle = TEXT; ctx.fillText(has, cx + cw - 10, cy + 11.5);
    ctx.fillStyle = GOLD; ctx.fillText(cash(), cx + cw - 10, cy + 11.5); // the sum again, over itself, in gold
    ctx.fillStyle = TEXT;
    ctx.font = band.line; ctx.textAlign = "left"; ctx.textBaseline = "top";
    said.forEach((s, i) => ctx.fillText(s, band.textX, head + 12 + i * band.lineH));
    const colW = (band.w - GAP * (options.length - 1)) / options.length, by = box.y + top + MIDDLE;
    options.forEach((o, i) => {
      const b = { key: o.key, text: o.text, x: band.x + i * (colW + GAP), y: by, w: colW, h: OPTION_H }, gold = i === 0;
      (gold ? goldButton : glassButton)(ctx, b.x, b.y, b.w, b.h, 9);
      ctx.font = SAID; ctx.fillStyle = gold ? INK : TEXT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(o.label ?? o.text, b.x + b.w / 2, b.y + b.h / 2 - (o.then ? 7 : 0), b.w - 10);
      if (o.then) {
        ctx.font = SMALL; ctx.globalAlpha = 0.75;
        ctx.fillText(o.then, b.x + b.w / 2, b.y + b.h / 2 + 10, b.w - 10);
        ctx.globalAlpha = 1;
      }
      buttons.push(b);
    });
  }
  function drawNight(ctx, viewW, viewH) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, night / FADE_MS);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, viewW, viewH);
    ctx.font = LINE; ctx.fillStyle = TEXT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const lines = [t({ es: "Pasó la noche en la estación.", en: "He spent the night at the station." })];
    if (offended) lines.unshift(offence());
    if (given) lines.push(t({ es: `Le hicieron devolver la plata robada hoy: ${pesos(given)}.`, en: `He had to give back today's stolen money: ${pesos(given)}.` }));
    lines.forEach((s, i) => ctx.fillText(s, viewW / 2, viewH / 2 + (i - (lines.length - 1) / 2) * 2 * LINE_H, viewW - 2 * MARGIN));
    ctx.restore();
  }
  const at = { x: 0, y: 0 };
  // The officer after him nearest to (x, y), or null.
  function nearest(x, y) {
    let best = null, most = Infinity;
    for (const m of police.crew) {
      const d = Math.hypot(m.p.x - x, m.p.y - y);
      if (d < most) { most = d; best = m.p; }
    }
    return best;
  }
  return {
    nearest,
    /** A key: the n-th option of the box. */
    key(n) { if (police.state === "caught") pick(buttons[n]); },
    /** The options as last drawn: { key, x, y, w, h }. */
    buttons,
    /** He is taken to the station: the screen goes black; update() says when he is there. */
    jail(insulted, returned = []) {
      night = 0; offended = !!insulted; given = returned.reduce((sum, r) => sum + r.amount, 0); ms = 0; buttons.length = 0;
      if (offended) onSay(offence(), officer, "angry");
    },
    get jailing() { return night >= 0; },
    /** The box of a catch changed: it is repainted only then. */
    get dirty() { return dirty; },
    /** 0 to 1. */
    get dark() { return night < 0 ? 0 : Math.min(1, night / FADE_MS); },
    /** Something to draw, or to clear. */
    get on() { return ms > 0 || wrongMs > 0 || night >= 0 || police.state === "chase" || police.state === "pull" || police.state === "caught"; },
    /** Something that moves by itself: the screen is repainted each frame. */
    get moving() { return police.state !== "caught" && this.on; },
    /** Somebody has seen him do that: said at the top for a moment. */
    notice(kind) { wrong = t(WRONGS[kind]); wrongMs = NOTICE_MS; },
    /** Every frame, after police.update; "shout" when one begins, "there" when the night at the station has been shown. */
    update(dt) {
      const now = police.state === "caught" ? police.offer : null;
      if (now !== boxed) { boxed = now; blink = 0; dirty = true; }
      else if (now && !still() && Math.floor(blink / BLINK_MS) !== Math.floor((blink += dt) / BLINK_MS)) dirty = true;
      if (police.state === "caught" && police.offer !== heard) {
        heard = police.offer; officer = heard.officer;
        onSay(asked(heard).line, officer, heard.crooked ? "calm" : "angry");
      }
      if (night >= 0 && (night += dt) >= NIGHT_MS + (given ? MORE_MS : 0)) { night = -1; return "there"; }
      ms -= dt; wrongMs -= dt;
      const say = police.say;
      if (!say) return null;
      word = t(say); ms = SAY_MS;
      return "shout";
    },
    /** (x, y): Kino. */
    draw(ctx, x, y, cam, viewW, viewH) {
      buttons.length = 0;
      dirty = false;
      if (night >= 0) return drawNight(ctx, viewW, viewH);
      if (police.state === "caught") { ctx.save(); drawBox(ctx, viewW, viewH); ctx.restore(); return; }
      if (wrongMs > 0) {
        ctx.save();
        ctx.font = SHOUT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.lineWidth = 4; ctx.strokeStyle = "#10131c"; ctx.fillStyle = GOLD;
        ctx.strokeText(wrong, viewW / 2, NOTICE_Y, viewW - 2 * MARGIN); ctx.fillText(wrong, viewW / 2, NOTICE_Y, viewW - 2 * MARGIN);
        ctx.restore();
      }
      const p = nearest(x, y);
      if (!p) return;
      toView(p.x, p.y, cam, viewW, viewH, at, 26 * BODY);
      const seen = at.x >= 0 && at.x <= viewW && at.y >= 0 && at.y <= viewH;
      const ex = Math.max(EDGE, Math.min(viewW - EDGE, at.x)), ey = Math.max(EDGE, Math.min(viewH - EDGE, at.y));
      ctx.save();
      if (!seen && (police.state === "chase" || police.state === "pull")) { // an arrowhead, towards them
        ctx.translate(ex, ey);
        ctx.rotate(Math.atan2(at.y - viewH / 2, at.x - viewW / 2));
        ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-7, 7); ctx.lineTo(-3, 0); ctx.lineTo(-7, -7); ctx.closePath();
        ctx.fillStyle = "#4f8dff"; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.stroke(); ctx.fill();
      }
      ctx.restore();
      if (ms > 0) {
        ctx.save();
        ctx.font = "bold 15px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.lineWidth = 4; ctx.strokeStyle = "#10131c"; ctx.fillStyle = "#ffffff";
        const tx = Math.max(32, Math.min(viewW - 32, at.x)), ty = seen ? at.y : Math.max(EDGE + 18, Math.min(viewH - EDGE - 18, at.y)); // out of view: heard from their side
        ctx.strokeText(word, tx, ty); ctx.fillText(word, tx, ty);
        ctx.restore();
      }
    },
  };
}
