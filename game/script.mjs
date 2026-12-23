// A conversation written beforehand (no DOM, no GL): talking.mjs plays it as it plays talk.mjs's createTalk.
//
// createScript({ lines, options = null, lang, onEnd }), lines: [{ es, en }], at least one; options: [{ text: { es, en }, reply: { es, en } }] or null
//   open()       the first line
//   choose(i)    takes an option: the next line, or after the last one the reply to i. No such option, nothing happens
//   leave()      at any moment; nothing more happens
//   turn         null before open(), then a new object each time: { state: "open"|"over", line, after: null, options: [{ text, kind }], mood: null }.
//                kind: "next" (go on) or "answer". When it is over there are no options
//   onEnd(i)     once, on reaching the "over" turn: the option answered, or -1 when there were none
import { t } from "./kit/text.mjs";

const GO_ON = { es: "Seguir", en: "Go on" };

export function createScript({ lines, options = null, lang, onEnd = () => {} }) {
  let turn = null, at = 0, left = false;

  function say(line, choices) {
    turn = { state: choices.length ? "open" : "over", line: t(line, lang), after: null, options: choices, mood: null };
  }
  function show() {
    const last = at === lines.length - 1;
    say(lines[at], !last ? [{ text: t(GO_ON, lang), kind: "next" }] : (options ?? []).map((o) => ({ text: t(o.text, lang), kind: "answer" })));
    if (turn.state === "over") onEnd(-1);
  }

  return {
    get turn() { return turn; },
    open() { show(); },
    choose(i) {
      if (left || !turn?.options[i]) return;
      if (at < lines.length - 1) { at++; show(); return; }
      say(options[i].reply, []);
      onEnd(i);
    },
    leave() { left = true; },
  };
}
