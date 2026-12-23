// What somebody shouts when Kino hits them: a bubble over their head (fight.mjs says who and what kind of words). No DOM, no GL
// (draw takes the #ui context); nothing is allocated after createFightTalk.
import { createBubbles } from "./bubbles.mjs";
import { KINO_SIZE } from "./camera.mjs";
import { DOORWAY, POSE, hash, random } from "./citizens.mjs";
import { toView } from "./fight-hud.mjs";

export const MOST = 2; // bubbles at once
const SHOWN_MS = 1800, QUIET_MS = 2500, EVERY = 3; // QUIET_MS, EVERY: of a foe's replies
const TOP = 6; // the highest a bubble goes: its hop stays on screen

export const PHRASES = {
  help: [
    { es: "¡Auxilio!", en: "Help!" },
    { es: "¡Ayuda, por favor!", en: "Somebody help me!" },
    { es: "¡Policía, policía!", en: "Police! Police!" },
    { es: "¡Me están pegando!", en: "I'm being attacked!" },
    { es: "¡Ay, no, yo me voy!", en: "Oh no, I'm off!" },
    { es: "¡Suélteme, que yo no hice nada!", en: "Leave me alone, I did nothing!" },
    { es: "¡Alguien que me ayude!", en: "Won't anybody help?" },
    { es: "¡Está loco, corran!", en: "He's crazy, run!" },
    { es: "¡Ay, mi cara!", en: "Ow, my face!" },
    { es: "¡No me pegue más!", en: "Stop hitting me!" },
    { es: "¡Auxilio, vecinos!", en: "Neighbours, help!" },
    { es: "¡Yo no quiero problemas!", en: "I don't want any trouble!" },
  ],
  dare: [
    { es: "¿Ah, sí? ¡Venga, pues!", en: "Oh yeah? Come on, then!" },
    { es: "¿Qué le pasa, hermano?", en: "What's your problem, pal?" },
    { es: "¡Ahora sí se metió en un lío!", en: "Now you're in trouble!" },
    { es: "¿Quiere pelear? ¡Hágale!", en: "You want a fight? Let's go!" },
    { es: "¡Eso no se queda así!", en: "You won't get away with that!" },
    { es: "¡A mí me respeta!", en: "Show me some respect!" },
    { es: "¡Se equivocó de persona!", en: "You picked the wrong one!" },
    { es: "¡Le voy a enseñar modales!", en: "I'll teach you some manners!" },
    { es: "¡Ay, no, esto sí que no!", en: "Oh no, not to me you don't!" },
    { es: "¡Póngase en guardia!", en: "Put your fists up!" },
    { es: "¿Y a usted quién lo invitó?", en: "And who invited you?" },
    { es: "¡Conmigo no se meta!", en: "Don't mess with me!" },
  ],
  reply: [
    { es: "¿Eso es todo?", en: "Is that all?" },
    { es: "¡Ni me dolió!", en: "Didn't even hurt!" },
    { es: "¡Pega como un pollito!", en: "You hit like a chick!" },
    { es: "¡Venga por más!", en: "Come and get some more!" },
    { es: "¡Uy, esa sí la sentí!", en: "Ooh, I felt that one!" },
    { es: "¡Ya me hizo enojar!", en: "Now you've made me angry!" },
    { es: "¡Aquí lo espero!", en: "I'm right here!" },
    { es: "¡No me va a ganar!", en: "You won't beat me!" },
    { es: "¡Todavía estoy de pie!", en: "Still standing!" },
    { es: "¡Mi abuela pega más duro!", en: "My grandma hits harder!" },
  ],
  give_up: [
    { es: "¡Ya, ya, usted gana!", en: "All right, you win!" },
    { es: "¡Me rindo, me rindo!", en: "I give up, I give up!" },
    { es: "¡No más, por favor!", en: "No more, please!" },
    { es: "¡Está bien, me voy!", en: "Fine, I'm leaving!" },
    { es: "¡Suficiente por hoy!", en: "Enough for today!" },
    { es: "¡Tranquilo, ya me voy!", en: "Easy, I'm going!" },
  ],
};

/** words: { help, dare, reply, give_up }, each a list of strings in the player's language. placer: a createBubbles shared with others. */
export function createFightTalk({ words, seed = 1, placer = null }) {
  const dice = { rng: hash(seed, 0, 16) || 1 };
  const rounds = {}; // of each group: the order of this round, how far into it, the last said
  for (const k in words) rounds[k] = { order: words[k].map((_, i) => i), next: words[k].length, last: -1 };
  const said = Array.from({ length: MOST }, () => ({ on: false, id: -1, x: 0, y: 0, t: 0, text: "", w: 0 }));
  const bubbles = placer ?? createBubbles(MOST), at = { x: 0, y: 0 };
  // The foe's last words: whose, how long ago and how many blows since.
  let id = -1, quiet = 0, blows = 0;

  // The next of a shuffled round: none twice until all are said, and a new round does not start with the last of the old one.
  function pick(group) {
    const r = rounds[group], { order } = r, n = order.length;
    if (r.next === n) {
      for (let i = n - 1; i > 0; i--) { const j = random(dice) % (i + 1), v = order[i]; order[i] = order[j]; order[j] = v; }
      if (n > 1 && order[0] === r.last) { const j = 1 + random(dice) % (n - 1); order[0] = order[j]; order[j] = r.last; }
      r.next = 0;
    }
    r.last = order[r.next++];
    return words[group][r.last];
  }

  const slotOf = (who) => { for (let i = 0; i < MOST; i++) if (said[i].on && said[i].id === who) return said[i]; return null; };

  return {
    said,
    /** Of one of fight.mjs's events. The bubble that comes up, { id, text }, or null. */
    hear({ who, says }) {
      if (!says) return null;
      if (says === "reply") {
        if (who.id !== id) { id = who.id; quiet = QUIET_MS; blows = 0; }
        if (++blows < EVERY || quiet < QUIET_MS) return null;
      }
      if (says === "reply" || says === "dare") { id = who.id; quiet = blows = 0; }
      let s = slotOf(who.id);
      if (!s) { s = said[0]; for (let i = 1; i < MOST; i++) if (s.on && (!said[i].on || said[i].t > s.t)) s = said[i]; } // a free one, or the oldest
      s.on = true; s.id = who.id; s.x = who.x; s.y = who.y; s.t = 0; s.text = pick(says); s.w = 0;
      return s;
    },
    /** Once an update. citizens: { count, at(i) }. lost(id): the bubble went because they are down, drowned or gone. */
    update(dt, citizens, lost = null) {
      quiet += dt;
      for (let i = 0; i < MOST; i++) {
        const s = said[i];
        if (!s.on) continue;
        let p = null;
        for (let k = 0; k < citizens.count; k++) if (citizens.at(k).id === s.id) { p = citizens.at(k); break; }
        const gone = !p || p.pose === POSE.DOWN || p.out > 0 || p.sink > 0 || p.move === DOORWAY;
        if (gone) lost?.(s.id);
        if ((s.t += dt) >= SHOWN_MS || gone) s.on = false;
        else { s.x = p.x; s.y = p.y; }
      }
    },
    get showing() {
      for (let i = 0; i < MOST; i++) if (said[i].on) return true;
      return false;
    },
    /** Has that person a bubble up? */
    has: (who) => slotOf(who) !== null,
    clear() {
      for (let i = 0; i < MOST; i++) said[i].on = false;
      id = -1;
    },
    /** On #ui. foe: whoever has the energy bar over their head, or null: theirs goes above it. */
    draw(ctx, cam, viewW, viewH, foe) {
      ctx.save();
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
      ctx.font = "bold 12px sans-serif";
      if (!placer) bubbles.clear(); // a shared one is cleared by who shares it
      for (let i = 0; i < MOST; i++) {
        const s = said[i];
        if (!s.on) continue;
        toView(s.x, s.y, cam, viewW, viewH, at);
        if (at.x < 0 || at.x > viewW || at.y < 0 || at.y > viewH) continue;
        const barred = foe?.id === s.id;
        toView(s.x, s.y - KINO_SIZE / 2 - (barred ? 6 : 0), cam, viewW, viewH, at); // 6: where main.js puts the bar
        s.w ||= ctx.measureText(s.text).width + 14;
        bubbles.draw(ctx, s.text, s.w, at.x, at.y - (barred ? 1 : 0), viewW, s.t, TOP);
      }
      ctx.restore();
    },
  };
}
