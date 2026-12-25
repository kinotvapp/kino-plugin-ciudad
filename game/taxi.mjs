// The ride of a taxi (no GL): while he works one, somebody on the pavement holds out an arm, gets in, is taken somewhere
// against the clock and pays by how he drove. main.js says the words and plays the sounds its events carry. Times in ms,
// distances in units; nothing is allocated from one frame to the next.
import { KIND, POSE, hash, random, walked } from "./citizens.mjs";
import { PACE as DRIVE } from "./driving.mjs";
import { toView } from "./fight-hud.mjs";
import { CORNER } from "./health-hud.mjs";
import { t } from "./kit/text.mjs";
import { pesos } from "./prices.mjs";
import { arrowTo, offMini } from "./story-hud.mjs";
import { BODY } from "./stance.mjs";
import { GOLD, HEART, INK, PANEL_END, SOFT, TEXT, font, glassButton, goldButton, round } from "./ui-look.mjs";
import { dirIndex } from "./walker.mjs";

const OURS = "taxi";
const FIRST_CALL = 1500, FIRST_MORE = 2501, NEXT_CALL = 3000, NEXT_MORE = 3001; // the first comes soon, or he thinks nobody wants one
const AGAIN_MS = 500, PATIENCE_MS = 20000, BOARD_MS = 3000, PASSED_MS = 1500; // AGAIN_MS: nobody to call, look again
const NEAREST = 3, FARTHEST = 9, GIVEN_UP = 12, LEFT_BEHIND = 3, PASSED = 6, AIM_NEAR = 4, AIM_FAR = 8, REACH = 2; // cells; AIM: room to brake; REACH: from the road
const STILL = 8, BESIDE = 96, PACE = 70, DOOR = 9, AT_DOOR = 6, ARRIVED = 96;
const SHORT = 40, LONG = 110, HARD = 70, APART_MS = 1000, MOST_KNOCKS = 5;
const HURRY_MS = 10000, PANEL_W = 228, PANEL_H = 50, TOP = 6, MISSION = 206, PAST_IT = 13, ARROW_R = 14; // MISSION: kept free top right, for the minimap and its box; PAST_IT: it hangs so much lower than the corner

export const WORK = [{ es: "Trabajar", en: "Work" }, { es: "Trabajando", en: "Working" }]; // the button's word, off and on
const CALLING = { es: "¡Taxi!", en: "Taxi!" }, KNOCKS = { es: "Golpes", en: "Knocks" };

const round500 = (n) => Math.round(n / 500) * 500;
export const fareOf = (cells) => round500(4000 + 120 * cells);
const MEAN_SPEED = 80 * DRIVE; // u/s a ride is timed at
const timeFor = (units) => 15000 + units / MEAN_SPEED * 1000;
export const timeOf = (cells) => timeFor(cells * 32);

const lines = (...pairs) => pairs.map(([es, en]) => ({ es, en }));
export const LINES = {
  hail: lines(["¿Me lleva, vecino?", "Can you take me, neighbour?"], ["¡Taxi! ¡Aquí, aquí!", "Taxi! Over here!"], ["Voy de afán, hágame el favor", "I'm in a rush, do me a favour"],
    ["¡Pare, que se me hace tarde!", "Stop, I'm running late!"], ["¿Está libre, sumercé?", "Are you free?"], ["¡Menos mal pasó usted!", "Lucky you came by!"], ["Lléveme, que va a llover", "Take me, it's going to rain"]),
  // "a el" is "al"; a capital El is part of a proper name
  to: (name) => lines([`${name.es.startsWith("el ") ? `Al ${name.es.slice(3)}` : `A ${name.es}`}, por favor`, `To ${name.en}, please`], [`Voy de afán para ${name.es}`, `I'm in a hurry to get to ${name.en}`], [`Déjeme en ${name.es}, si es tan amable`, `Drop me at ${name.en}, if you'd be so kind`],
    [`Para ${name.es}, y sin darle la vuelta a la ciudad`, `To ${name.en}, and not the long way round`], [`¿Conoce ${name.es}? Para allá vamos`, `Do you know ${name.en}? That's where we're going`], [`Hágale para ${name.es}, vecino`, `Off to ${name.en}, neighbour`]),
  paid: lines(["¡Qué nota de viaje! Tenga", "Great ride! Here you go"], ["Quédese con el cambio", "Keep the change"], ["Llegamos volando, gracias", "We flew here, thanks"],
    ["Muy amable, que le rinda", "Very kind, have a good shift"], ["Usted sí sabe manejar", "You really can drive"], ["¡Chévere! Dios le pague", "Lovely! Bless you"]),
  late: lines(["Llegamos para el otro año", "We got here for next year"], ["Le pago la mitad, me dejó el tiempo", "Half for you, time left me behind"], ["A pie llegaba primero", "I'd have been faster on foot"],
    ["Ni el trancón se demora tanto", "Not even a jam takes that long"], ["Ya para qué, vecino. Tenga", "What's the point now. Here"], ["Se nos fue el día, sumercé", "There went the whole day"]),
  scared: lines(["¡Uy, qué manejo! Me bajo", "What driving! I'm getting out"], ["¡Pare, que me quiero bajar!", "Stop, I want out!"], ["¿Usted compró el pase o qué?", "Did you buy your licence or what?"],
    ["¡Voy con el credo en la boca!", "I'm saying my prayers back here!"], ["¡No soy bulto de papa!", "I'm not a sack of potatoes!"], ["¡Así no se puede, me bajo!", "This won't do, I'm off!"]),
  police: lines(["¿La policía? ¡A mí déjeme aquí!", "The police? Leave me here!"], ["Yo no voy con usted, pare", "I'm not with you, pull over"], ["¡Uy no, en esas no me meto!", "Oh no, not getting into that!"],
    ["¿Lo vienen siguiendo? Me bajo", "Are they after you? I'm out"], ["Yo no vi nada, pero me bajo", "I saw nothing, but I'm getting out"], ["¡Qué pena, yo soy gente decente!", "Sorry, I'm a decent person!"]),
  left: lines(["¿Y ahora quién me lleva?", "And who's taking me now?"], ["¡Me dejó botado!", "You've left me stranded!"], ["¡Oiga, que yo no he llegado!", "Hey, I'm not there yet!"],
    ["Hasta aquí llegamos, y no pago", "This is as far as we go, and I'm not paying"], ["¡Qué tal la gracia! Me tocó a pie", "Very funny! Walking it is"], ["Así no hay quien llegue, vecino", "Nobody gets anywhere like this, neighbour"]),
};

// A "road" here is a car's lane, isLane(c, r): the ground nobody walks on is grass and earth too, where no ride can end.

/** Which of the city's places a cab can be told to go to: those with a lane within 3 cells of their door, and where to stop there. */
export function stopsOf(workplaces, isLane, tile = 32) {
  const out = [];
  for (const { key, name, x, y } of workplaces) {
    if (!name) continue;
    const c = Math.floor(x / tile), r = Math.floor(y / tile);
    let best = null, least = Infinity;
    for (let j = r - 3; j <= r + 3; j++) for (let i = c - 3; i <= c + 3; i++) {
      const sx = (i + 0.5) * tile, sy = (j + 0.5) * tile, d = Math.hypot(sx - x, sy - y);
      if (d < least && isLane(i, j)) { least = d; best = { key, name, x: sx, y: sy }; }
    }
    if (best) out.push(best);
  }
  return out;
}

/** May one hail from there: on the pavement, a lane a step or two away in a straight line. */
export function atKerb(p, kindAt, isLane, tile = 32) {
  if (kindAt(p.x, p.y) !== KIND.WALK) return false;
  const c = Math.floor(p.x / tile), r = Math.floor(p.y / tile);
  for (let d = 1; d <= REACH; d++) if (isLane(c + d, r) || isLane(c - d, r) || isLane(c, r + d) || isLane(c, r - d)) return true;
  return false;
}

/** citizens: createCitizens'; stops: [{ key, name: { es, en }, x, y }], doors that can be driven to; earn(n): into his pocket;
 *  fits(p): may this one hail a cab (not an officer, nor who the story needs); see(a, b): nothing built between; seed: of its luck. */
export function createTaxi({ citizens, stops, isLane, earn, tell, fits = () => true, see = () => true, seed = 1, tile = 32 }) {
  const rng = { rng: hash(seed, 0, 41) || 1 }, said = {};
  const client = { id: -1, p: null }, ride = { to: null, left: 0, total: 0, fare: 0, knocks: 0 };
  const events = [], later = []; // later: told between two updates, by knock() and end()
  const seat = { x: 0, y: 0, hx: 0, hy: -1, width: 31, length: 57.5 }; // the car as it was last, for who gets out when he has left it
  const door = { x: 0, y: 0 }, at = { x: 0, y: 0, angle: 0, on: false };
  let state = "off", last = -1, timed = false, count = 0, queued = 0, updating = false, wait = 0, ms = 0, apart = 0, past = 0, was = 0; // past: how long he has been driving away from who calls, was: how far they were

  const below = (n) => random(rng) % n;
  function line(kind, list) { // never the one before
    const last = said[kind] ?? -1;
    let i = below(last < 0 ? list.length : list.length - 1);
    if (last >= 0 && i >= last) i++;
    said[kind] = i;
    return list[i];
  }
  function emit(type, x, y, say = null, n = 0) {
    const e = updating ? (events[count++] ??= {}) : (later[queued++] ??= {});
    e.type = type; e.x = x; e.y = y; e.id = client.id; e.n = n; e.say = say;
  }
  const nextCall = () => { wait = NEXT_CALL + below(NEXT_MORE); };
  function done() { last = client.id; client.id = -1; client.p = null; state = "free"; nextCall(); } // update() makes it "off" if he is not working
  const mine = () => client.p.id === client.id && citizens.held(client.p) && client.p.by === OURS;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function letGo() {
    if (mine()) citizens.release(client.p);
    emit("gone", client.p.x, client.p.y);
    done();
  }
  function hails(cab) {
    const p = client.p;
    p.pose = POSE.PUNCH; p.blowMs = -1; p.jab = 0; p.dir = dirIndex(cab.x - p.x, cab.y - p.y);
  }
  function call(cab, view) {
    let best = null, top = -Infinity, n = 0;
    const still = Math.abs(cab.speed) < STILL; // standing, he sees all around; driving, what is ahead
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i), dx = p.x - cab.x, dy = p.y - cab.y, d = Math.hypot(dx, dy);
      if (d < NEAREST * tile || d > FARTHEST * tile || (!still && dx * cab.hx + dy * cab.hy < 0)) continue;
      if (p.x < view.x || p.x > view.x + view.w || p.y < view.y || p.y > view.y + view.h) continue;
      if (p.id === last || p.yard || p.out > 0 || !citizens.atEase(p) || !atKerb(p, citizens.kindAt, isLane, tile) || !fits(p) || !see(cab, p)) continue;
      const ahead = dx * cab.hx + dy * cab.hy, score = still ? -d : ahead >= AIM_NEAR * tile && ahead <= AIM_FAR * tile ? 1 : 0;
      if (score < top) continue;
      if (score > top) { top = score; n = 0; }
      if (below(++n) === 0) best = p;
    }
    if (!best) return false;
    citizens.hold(best, OURS);
    client.id = best.id; client.p = best; state = "hailing"; ms = past = 0; was = dist(cab, best);
    if (!mine()) { done(); return false; }
    hails(cab);
    emit("hail", best.x, best.y, line("hail", LINES.hail));
    return true;
  }
  // The point by the door of that side into `door`; false where it cannot be stood on.
  function beside(side) {
    const off = seat.width / 2 + DOOR, on = -0.2 * seat.length; // as a driver's (carhits.mjs)
    door.x = seat.x + side * seat.hy * off + seat.hx * on; door.y = seat.y - side * seat.hx * off + seat.hy * on;
    const k = citizens.kindAt(door.x, door.y);
    return k !== KIND.SOLID && k !== KIND.WATER;
  }

  function board(cab, dt) {
    const p = client.p;
    let tx = 0, ty = 0, near = Infinity;
    for (let side = 1; side >= -1; side -= 2) {
      if (!beside(side)) continue;
      const d = dist(door, p);
      if (d < near) { near = d; tx = door.x; ty = door.y; }
    }
    const held = ms > BOARD_MS; // a lamp post or another car in between: in all the same, or the ride never begins
    if (near === Infinity && !held) { p.pose = POSE.NONE; return; }
    if (near > AT_DOOR && !held) {
      const x = p.x, y = p.y, step = Math.min(near, PACE * dt / 1000);
      p.pose = POSE.NONE; p.dir = dirIndex(tx - x, ty - y);
      citizens.move(p, (tx - x) / near * step, (ty - y) / near * step, true);
      walked(p, Math.hypot(p.x - x, p.y - y), dt);
    } else if (Math.abs(cab.speed) < STILL) getIn(cab);
  }
  // 40 to 110 cells away; with none there, the farthest there is.
  function getIn(cab) {
    const c = Math.floor(cab.x / tile), r = Math.floor(cab.y / tile);
    let to = null, far = null, most = -1, cells = 0, n = 0;
    for (const s of stops) {
      const d = Math.abs(Math.floor(s.x / tile) - c) + Math.abs(Math.floor(s.y / tile) - r);
      if (d > most) { most = d; far = s; }
      if (d >= SHORT && d <= LONG && below(++n) === 0) { to = s; cells = d; }
    }
    if (!to) { to = far; cells = most; }
    citizens.dismiss(client.p, Infinity);
    citizens.absent(client.id, true);
    emit("door", cab.x, cab.y);
    client.p = null; state = "riding"; apart = 0;
    ride.to = to; ride.fare = fareOf(cells); ride.total = ride.left = timeOf(cells); ride.knocks = 0; timed = false;
    emit("board", cab.x, cab.y, line("to", LINES.to(to.name)));
  }

  // Back into the streets: by the door onto the pavement, else the right one and then the left, which gives onto the other lane.
  // With no room at all they are still nobody's prisoner.
  function getOut() {
    citizens.absent(client.id, false);
    let p = null;
    for (let any = 0; any < 2 && !p; any++) for (let side = -1; side <= 1 && !p; side += 2) { // -1: the right one
      if (beside(side) && (any || citizens.kindAt(door.x, door.y) === KIND.WALK)) p = citizens.arrive(client.id, door.x, door.y);
    }
    emit("door", p?.x ?? seat.x, p?.y ?? seat.y);
    return p;
  }
  function pay() {
    const late = ride.left === 0, n = (late ? ride.fare / 2 : ride.fare + round500(ride.fare / 4)) - ride.knocks * ride.fare / 10;
    const p = getOut(), x = p?.x ?? seat.x, y = p?.y ?? seat.y;
    earn(n);
    emit(late ? "late" : "paid", x, y, late ? line("late", LINES.late) : line("paid", LINES.paid), n);
    if (!late && ride.knocks < 2) tell("good_ride", { id: client.id, x, y });
    done();
  }
  function frighten(kind) {
    state = "leaving";
    emit("scared", seat.x, seat.y, line(kind, LINES[kind]));
  }
  const inside = () => state === "riding" || state === "leaving";

  return {
    update(dt, { cab, working, calm, chased, view }) { // calm: somebody new may call; chased: they are after him, which a fine is not
      updating = true;
      count = 0;
      for (let i = 0; i < queued; i++) Object.assign(events[count++] ??= {}, later[i]);
      queued = 0;
      if (cab) { seat.x = cab.x; seat.y = cab.y; seat.hx = cab.hx; seat.hy = cab.hy; seat.width = cab.vehicle.width; seat.length = cab.vehicle.length; }
      apart -= dt;
      if (inside()) {
        const halted = cab && Math.abs(cab.speed) < STILL;
        if (!cab || (cab.dead && halted)) { // he has left them, or it will not go on
          const p = getOut();
          if (state === "riding") emit("left", p?.x ?? seat.x, p?.y ?? seat.y, line("left", LINES.left));
          done();
        } else {
          if (state === "riding") {
            ride.left = Math.max(0, ride.left - dt);
            if (chased) frighten("police");
            else if (halted && dist(cab, ride.to) <= ARRIVED) pay();
          }
          if (state === "leaving" && halted) { getOut(); done(); }
        }
      } else if (client.p) {
        const p = client.p;
        ms += dt;
        const d = cab ? dist(cab, p) : 0;
        past = cab && Math.abs(cab.speed) >= STILL && d > was && d > PASSED * tile ? past + dt : 0; was = d;
        if (!mine() || !cab || !working || chased || ms >= PATIENCE_MS || past >= PASSED_MS || d >= GIVEN_UP * tile) letGo();
        else if (state === "hailing") {
          if (Math.abs(cab.speed) < STILL && d <= BESIDE) { state = "boarding"; ms = 0; }
          else hails(cab);
        } else if (d > LEFT_BEHIND * tile) { state = "hailing"; ms = 0; hails(cab); }
        if (state === "boarding") board(cab, dt);
      }
      if (!client.p && !inside()) {
        if (!cab || !working) state = "off";
        else {
          if (state === "off") { state = "free"; wait = FIRST_CALL + below(FIRST_MORE); }
          if (calm && !cab.dead && stops.length && (wait -= dt) <= 0 && !call(cab, view)) wait = AGAIN_MS;
        }
      }
      updating = false;
    },
    knock(blow) {
      if (state !== "riding" || blow < HARD || apart > 0) return;
      apart = APART_MS;
      if (++ride.knocks < MOST_KNOCKS) return;
      frighten("scared");
      tell("bad_ride", { id: client.id, x: seat.x, y: seat.y });
    },
    /** The way found to where they go is so long: the time of the ride is for no less, once. */
    reach(length) {
      if (state !== "riding" || timed) return;
      timed = true;
      const more = Math.max(0, timeFor(length) - ride.total);
      ride.total += more; ride.left += more;
    },
    end() {
      if (inside()) { getOut(); done(); } else if (client.p) letGo();
    },
    get state() { return state; },
    get client() { return client.id < 0 ? null : client; },
    get ride() { return state === "riding" ? ride : null; },
    events,
    get count() { return count; },
    /** Does draw() point somewhere with an arrow of its own: in a ride, or at who calls from out of the screen? */
    points: (cam, viewW, viewH) => state === "riding" || (state === "hailing" && !shows(client.p, cam, viewW, viewH)),
    /** guided: there is a way on the ground to where they go, so no arrow on the edge. */
    draw(ctx, cam, viewW, viewH, guided = false) {
      if (client.p) drawMark(ctx, client.p, cam, viewW, viewH);
      else if (state === "riding") drawRide(ctx, cam, viewW, viewH, guided);
    },
  };

  // Is the place of their mark on the screen? It is left in `at`.
  function shows(p, cam, viewW, viewH) {
    toView(p.x, p.y, cam, viewW, viewH, at, 26 * BODY);
    return at.x >= 0 && at.x <= viewW && at.y >= 0 && at.y <= viewH;
  }
  function calling(ctx, x, y) {
    goldButton(ctx, x - 28, y - 10, 56, 20, 10);
    ctx.font = font(13, true); ctx.fillStyle = INK; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(t(CALLING), x, y);
  }
  function arrow(ctx) {
    ctx.save();
    ctx.translate(at.x, at.y); ctx.rotate(at.angle);
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-10, -9); ctx.lineTo(-5, 0); ctx.lineTo(-10, 9); ctx.closePath();
    ctx.stroke(); ctx.fill();
    ctx.restore();
  }

  function drawMark(ctx, p, cam, viewW, viewH) {
    const seen = shows(p, cam, viewW, viewH);
    if (!seen && state !== "hailing") return;
    ctx.save();
    if (!seen) { // driven past: at the edge, pointing at them
      arrowTo(p, cam, viewW, viewH, at);
      offMini(at, viewW);
      ctx.fillStyle = GOLD; ctx.strokeStyle = INK; ctx.lineWidth = 3;
      arrow(ctx);
      calling(ctx, Math.max(30, Math.min(viewW - 30, at.x - 36 * Math.cos(at.angle))), Math.max(12, Math.min(viewH - 12, at.y - 28 * Math.sin(at.angle))));
      return ctx.restore();
    }
    ctx.beginPath(); ctx.moveTo(at.x, at.y); ctx.lineTo(at.x - 6, at.y - 9); ctx.lineTo(at.x + 6, at.y - 9); ctx.closePath();
    ctx.fillStyle = GOLD; ctx.fill();
    if (state === "hailing") calling(ctx, at.x, at.y - 20);
    ctx.restore();
  }

  function drawRide(ctx, cam, viewW, viewH, guided) {
    const w = Math.min(PANEL_W, viewW - 2 * TOP), x = (viewW - w) / 2, y = x < CORNER.w || x + w > viewW - MISSION ? CORNER.h + PAST_IT : TOP; // under both where it would meet one
    ctx.save();
    ctx.textBaseline = "middle"; ctx.textAlign = "center";
    arrowTo(ride.to, cam, viewW, viewH, at);
    ctx.fillStyle = GOLD; ctx.strokeStyle = INK; ctx.lineWidth = 3;
    if (at.on) { // ringed and pinned, both edged in ink: gold alone is lost on a pale pavement
      ctx.beginPath(); ctx.arc(at.x, at.y, 16, 0, 2 * Math.PI); ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(at.x, at.y - 18); ctx.lineTo(at.x - 9, at.y - 33); ctx.lineTo(at.x + 9, at.y - 33); ctx.closePath();
      ctx.strokeStyle = INK; ctx.stroke(); ctx.fill();
    } else if (!guided) {
      offMini(at, viewW);
      if (at.x > x - ARROW_R && at.x < x + w + ARROW_R) at.y = Math.max(at.y, y + PANEL_H + ARROW_R);
      arrow(ctx);
    }
    round(ctx, x, y, w, PANEL_H, 10); ctx.fillStyle = PANEL_END; ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.18)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.font = font(13, true); ctx.fillStyle = GOLD;
    ctx.fillText(t(ride.to.name), x + w / 2, y + 13, w - 16);
    const s = Math.ceil(ride.left / 1000), late = ride.left < HURRY_MS;
    (late ? glassButton : goldButton)(ctx, x + 8, y + 24, 52, 19, 9);
    ctx.font = font(13, true); ctx.fillStyle = late ? HEART : INK;
    ctx.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, x + 34, y + 34);
    ctx.fillStyle = TEXT;
    ctx.fillText(pesos((ride.left ? ride.fare : ride.fare / 2) - ride.knocks * ride.fare / 10), x + w / 2 + 4, y + 34);
    ctx.font = font(11); ctx.fillStyle = ride.knocks ? HEART : SOFT; ctx.textAlign = "right";
    ctx.fillText(`${t(KNOCKS)} ${ride.knocks}/${MOST_KNOCKS}`, x + w - 8, y + 34);
    ctx.restore();
  }
}
