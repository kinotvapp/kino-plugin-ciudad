// ClaudIA chooses, by number, among the game's own lines (no DOM, no GL). Nothing of her answer but integers in range is used.
//
// createPicker({ plugins = kino.plugins, lang }) -> { pick(q) }, which never rejects: null, or per ask of q { answer, next }
//   q: { facts, said: [{ kino, text }], asks: [{ says, answers }], questions }
//   answer: index into that ask's answers, or null    next: up to 3 indexes into questions, best first
import { t } from "./kit/text.mjs";

const MODEL = "Gemini 2.0"; // of hers, the one that went on best with a thread, and as quick as any (tried on the owner's phone, 2026-12-24)
const BUSY = 2, REST = 5, SAID = 6, NEXT = 3;
const schema = (asks) => JSON.stringify({ picks: asks.map(() => ({ answer: "number", next: ["number"] })) }); // all of them written out: shown one, she answers for one
const WORDS = {
  es: { who: "EL VECINO", talk: "CONVERSACIÓN", them: "Vecino", questions: "PREGUNTAS", says: "KINO DICE", answers: "Respuestas",
    system: `Ayudas a que una conversación de un juego para toda la familia siga el hilo. Hablan Kino, un muchacho curioso, y un vecino de Bogotá. No escribes frases: escoges de las listas y respondes solo con sus números.
- Por cada cosa que Kino puede decir, en el mismo orden, un objeto en "picks".
- "answer": el número de la respuesta que mejor contesta eso, encaja con lo que ya se dijo y con cómo es el vecino, y no repite una idea.
- "next": los números de hasta tres PREGUNTAS que Kino haría justo después de oír esa respuesta, la más natural primero. Prefiere las que siguen el hilo; no repitas lo que ya se habló.` },
  en: { who: "THE NEIGHBOUR", talk: "CONVERSATION", them: "Neighbour", questions: "QUESTIONS", says: "KINO SAYS", answers: "Answers",
    system: `You help a conversation of a family video game keep its thread. Kino, a curious young man, and a neighbour of Bogotá are talking. You write no sentences: you choose from the lists and answer only with their numbers.
- For each thing Kino can say, in the same order, one object in "picks".
- "answer": the number of the answer that best replies to it, fits what has been said and what the neighbour is like, and repeats no idea.
- "next": the numbers of up to three QUESTIONS Kino would ask right after hearing that answer, the most natural first. Prefer those that follow the thread; do not repeat what has been talked of.` },
};

const numbered = (list) => list.map((text, i) => `${i + 1}. ${text}`).join("\n");
const index = (n, list) => (/^\d+$/.test(n) && !Array.isArray(n) && +n >= 1 && +n <= list.length ? n - 1 : null); // 3 or "3": she gives them as text

function chosen(json, asks, questions) {
  let picks;
  try { picks = JSON.parse(json)?.picks; } catch { return null; }
  if (!Array.isArray(picks)) return null;
  const out = asks.map(({ answers }, k) => ({ answer: index(picks[k]?.answer, answers),
    next: Array.isArray(picks[k]?.next) ? [...new Set(picks[k].next.map((n) => index(n, questions)).filter((n) => n !== null))].slice(0, NEXT) : [] }));
  return out.some((p) => p.answer !== null || p.next.length) ? out : null;
}

export function createPicker({ plugins = globalThis.kino?.plugins, lang = globalThis.kino?.device?.lang } = {}) {
  const language = t({ es: "es", en: "en" }, lang), W = WORDS[language];
  let busy = 0, rest = 0; // rest: picks still not asked after an error
  return {
    async pick({ facts, said, asks, questions }) {
      if (!plugins?.call || (!questions.length && asks.every((a) => a.answers.length < 2))) return null;
      if (rest > 0) { rest--; return null; }
      if (busy >= BUSY) return null;
      busy++;
      try {
        const prompt = [
          facts && `${W.who}\n${facts}`,
          said.length && `${W.talk}\n${said.slice(-SAID).map((x) => `${x.kino ? "Kino" : W.them}: ${x.text}`).join("\n")}`,
          questions.length && `${W.questions}\n${numbered(questions)}`,
          ...asks.map((a, k) => `${W.says} ${k + 1}: "${a.says}"\n${W.answers}:\n${numbered(a.answers)}`),
        ].filter(Boolean).join("\n\n");
        // No timer: Kino cuts a call at 10 s, and nobody waits for this one.
        const r = await plugins.call("claudia", "askJson", { model: MODEL, system: W.system, prompt, schema: schema(asks), language, maxTokens: 200 });
        return chosen(r?.json, asks, questions);
      } catch (e) { // without her installed or declared, not asked again
        rest = Math.max(rest, e?.code === "provider_missing" || e?.code === "not_declared" ? Infinity : REST);
        return null;
      } finally { busy--; }
    },
  };
}
