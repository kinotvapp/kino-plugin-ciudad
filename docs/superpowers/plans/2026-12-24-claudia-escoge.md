# ClaudIA Chooses Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ClaudIA picks, by number and ahead of time, which of our lines a neighbour answers with and which questions Kino can ask next.

**Architecture:** A new small module, `game/talk-pick.mjs`, owns everything about asking her: the prompt, reading the numbers, limits and errors. `game/talk.mjs` hands it
numbered lists after each turn and uses what is back when the player presses. `game/talking.mjs` only passes the picker on, `game/main.js` creates it.

**Tech Stack:** plain ES modules, no dependencies, `node --test`.

**Spec:** docs/superpowers/specs/2026-12-24-claudia-escoge-design.md

## Global Constraints

- She never writes to the player: nothing of her answer but integers in range is used.
- Nobody waits for her: no turn is ever "thinking" because of her.
- Not asked when they are angry, scared, wary or in mourning, nor by missions.
- Two requests pending at most; after an error the next 5 picks are not asked; after `provider_missing` or `not_declared`, never again in this session.
- `MAX_LINE` 160, `MAX_OPTION` 60, `EVENTS` untouched. Without a picker every conversation is, word for word, what it was.
- Code, comments and commits in English; dense lines as the surrounding code; comments only for the why; files LF; no new dependencies.
- Commits: author already configured (kinotvapp). NEVER a `Co-Authored-By` line. Last line of each: `Claude-Session: https://claude.ai/code/session_01T8wUGvhPpuBPY4LkuNU7tv`
- Do not run `test/main-smoke.test.mjs` (8 GB, 15 minutes): the leader does. Run `test/talk.test.mjs` only in parts with
  `node C:/Users/User/AppData/Local/Temp/claude/s/752184501487/scratchpad/shard.mjs <your worktree> 16 test/talk.test.mjs` (about 2 minutes; whole it is over 3).

## Review Focus

- The stage of trust goes up between her answer and the press: her line and questions are still allowed, and what the new stage opens can still be offered.
- She answers for the turn before (the player was quicker): it is dropped, not used on the wrong buttons.
- She repeats a question already asked or shown just now, or gives the same number twice: never two equal buttons.
- A quiet person keeps to the shorter half of the lines, and the lines heard lately stay last, also with her.
- A tap on somebody and walking off, many times: requests do not pile up, and nothing is kept.

## Interface between the two tasks (fixed)

```js
// createPicker({ plugins = globalThis.kino?.plugins, lang = globalThis.kino?.device?.lang }) -> { pick(q) }
// pick({ facts, said, asks, questions }) -> Promise<null | [{ answer, next }]>     never rejects
//   facts: string (describe()'s, may be "")      said: [{ kino: boolean, text }]  the conversation so far, oldest first
//   asks: [{ says, answers: [text] }]            what Kino can say, each with the lines there are for it, our own choice first
//   questions: [text]                            what he could ask afterwards
//   answer: 0-based index into that ask's answers, or null     next: up to 3 different 0-based indexes into questions, best first
//   the array has one entry per ask, in the same order; null when there is nothing of use
```

---

### Task 1: the picker, and handing it to the talk

**Files:**
- Create: `game/talk-pick.mjs`, `test/talk-pick.test.mjs`
- Modify: `game/talking.mjs` (parameter and `prepare`), `game/main.js:303` (createTalking call), `kino-plugin.json` (`consumes.claudia.calls`), `test/talking.test.mjs`,
  `test/main-smoke.test.mjs:858`
- Do not touch: `game/talk.mjs`, `game/talk-check.mjs`, `test/talk.test.mjs` (Task 2), `kino-files.json`, the version and signature in `kino-plugin.json` (made at release).

**Interfaces:** Produces `createPicker` as above. `createTalking({ …, picker = null })` passes `picker` to `make({ …, picker })`.

- [ ] **Step 1: failing tests** in `test/talk-pick.test.mjs`, with a stand-in `plugins = { calls: [], call: async (alias, call, arg) => … }`:
  - "she is asked once, with numbered lists": alias `"claudia"`, call `"askJson"`; `arg.language` is `"es"`/`"en"` by `lang` (anything not Spanish: `"en"`, with `t()` as talk.mjs
    does); `arg.maxTokens <= 200`; the prompt has every answer and question with its number, counted from 1, and the conversation (the last 6 things said); `JSON.stringify(arg).length < 64000` with
    3 asks of 8 answers of 160 characters, 25 questions of 60 and facts of 1400.
  - "her numbers": reply `{ json: '{"picks":[{"answer":2,"next":[3,1]},{"answer":1,"next":[]}]}' }` gives `[{ answer: 1, next: [2, 0] }, { answer: 0, next: [] }]`.
  - "what is no use is left out, part by part": answers 0, 9, -1, 1.5, "2", null, {} give `answer: null`; next `[2, 2, 99, "1", 1, 3, 4]` with 4 questions gives `[1, 0, 2]`; fewer picks than asks
    fill up with `{ answer: null, next: [] }`; more are ignored; `json` that is not a string, not JSON, `"[]"`, `"5"`, `"null"`, `{"picks":5}`, or every part useless, gives `null`; and no text of
    hers is anywhere in the result.
  - "nothing to choose: not asked": no plugins, plugins without `call`, or every ask with one answer and no questions → `null`, 0 calls.
  - "two at a time": with two pending the third gives `null` with no call; when one is back the next is asked.
  - "after an error": a plain error → `null`, the next 5 picks are not asked, the 6th is; `{ code: "provider_missing" }` and `{ code: "not_declared" }` → never again; an answer of no use is no error.
  - "a door that throws at once, not as a promise" → `null`, not an exception.
- [ ] **Step 2:** `node --test test/talk-pick.test.mjs` fails: module not found.
- [ ] **Step 3: implement `game/talk-pick.mjs`** (about 60 lines). Constants `BUSY = 2, REST = 5, SAID = 6, NEXT = 3`. No timer of its own: Kino cuts a call at 10 s and nobody waits. `r.json` is a text to
  parse. Schema `'{"picks":[{"answer":"number","next":["number"]}]}'`. System prompt, Spanish (write the English one alike):
  > Ayudas a que una conversación de un juego para toda la familia siga el hilo. Hablan Kino, un muchacho curioso, y un vecino de Bogotá. No escribes frases: escoges de las listas y respondes solo con sus números.
  > - Por cada cosa que Kino puede decir, en el mismo orden, un objeto en "picks".
  > - "answer": el número de la respuesta que mejor contesta eso, encaja con lo que ya se dijo y con cómo es el vecino, y no repite una idea.
  > - "next": los números de hasta tres PREGUNTAS que Kino haría justo después de oír esa respuesta, la más natural primero. Prefiere las que siguen el hilo; no repitas lo que ya se habló.

  Prompt sections in this order, empty ones left out: `EL VECINO` (facts), `CONVERSACIÓN` (`Kino: …` / `Vecino: …`), `PREGUNTAS` (numbered), then per ask `KINO DICE 1: "…"` with its numbered `Respuestas`.
- [ ] **Step 4:** the same command passes.
- [ ] **Step 5: wire it.** Failing test first in `test/talking.test.mjs`: "the picker is handed to every talk": `setup` with a `picker` object, start a talk, `s.given.picker` is that same object; without it, `null`. Then
  `talking.mjs` (parameter `picker = null`, documented in its comment, passed in `prepare`), `main.js` (`picker: createPicker({ lang: … })` the way `films` gets its language; read how `lang` is given there),
  `kino-plugin.json` (`"calls": ["discover", "askJson"]`, keep the file's formatting). In `test/main-smoke.test.mjs:808-859` the test's name and last assertion change: with the door failing the talk is ours to the end, and only
  `claudia discover` and `claudia askJson` are asked (`asked.every(…)`), `askJson` at least once. Do not run that file; say so in the report.
- [ ] **Step 6:** `node --test test/talk-pick.test.mjs test/talking.test.mjs test/films.test.mjs` and the manifest and line-endings tests (find them in `test/`) pass.
- [ ] **Step 7:** commit `feat: ClaudIA can be asked to choose by number, and every talk has her at hand`.

### Task 2: the conversation uses what she chose; what she wrote goes

**Files:**
- Modify: `game/talk.mjs`, `game/talk-check.mjs`, `test/talk.test.mjs`, `test/talk-check.test.mjs`
- Delete: `test/talk-answers.mjs` (only if nothing left uses it; the lists for `decent` that its test needs stay in the test)
- Do not touch: `game/talking.mjs`, `game/main.js`, `kino-plugin.json`, `game/talk-pick.mjs` (Task 1). Use a stand-in picker `{ pick: async (q) => … }` in the tests.

**Interfaces:** Consumes a `picker` as in the fixed interface. `createTalk({ who, ctx, picker = null, memory, lang, now, onTurn })`: `plugins` goes. `prepare`, `open`, `choose`, `say`, `leave`, `turn`, `trust` keep their
signatures; `open()` never gives "thinking".

- [ ] **Step 1: failing tests** (replace those on ClaudIA writing: lines 897-1063 but for what they check of `say` and `leave` without her, 1186-1203, 1360-1450, the prompt part of 573-584, 1545-1557):
  - "she picks what they answer and what can be asked next": a picker that for every ask gives `answer: answers.length - 1` and `next` the last two questions. After choosing a `topic`: the line contains the
    picked answer (an expression of theirs may be added round it: compare as the test "a thread" does); the options are, in order, `more` when there is one, then her questions in her order, then the goodbye last;
    a `pry`, when offered, stays third.
  - "late, for the turn before, null, or thrown away: the same conversation as without her": for ten people, a twin without picker and one whose picks never resolve, one `null`, one that resolves only after the
    press: `[state, line, after, options' texts]` equal turn by turn to the end; and `choose()` settles without a timer.
  - "only what may be said is put to her": for 60 strangers and 60 friends, at every turn of a whole conversation: every `answers[k]` is among `fitting` lines of that topic at that stage, not heard lately unless all
    were; no question whose topic `NEEDS` more than the stage; no question shown now or asked before; below the third stage the partner's name is nowhere in `JSON.stringify(q)`.
  - "never asked": angry, scared, wary (`PASTS` has them), in mourning, once it is over, and for the kinds `sorry`, `why`, `calm`, `pry`, `bye` (never among `asks`).
  - "at the tap": `prepare("Hola")` twice asks once, with `asks: [{ says: "Hola", answers: [first line] }]`; back before `open()`: the first options follow her order, after what just happened to them (robbed: that question stays first);
    not back: `open()` gives at once the same turn as without her.
  - "leaving": a pick that comes after `leave()`, before or after `open()`, changes nothing and nothing is kept in the memory.
  - "the stage goes up between her pick and the press": two good answers make a stranger known; her pick is used, and nothing above the new stage is offered.
  - "everybody has whole conversations" (line 201) runs also with a picker that picks at random but the same every run (`hash`), for a third of the people, under the same demands. Keep the file's total time about where it is.
- [ ] **Step 2:** run those tests by name; they fail for the right reason.
- [ ] **Step 3: implement.** Shape:
  - `choose(lines, own, fixed, wish)`: split out the ordering (`order(lines, own, fixed)`: what fits, best first, with whether it was heard lately and, for who says little, the longer half last). `wish` is the Spanish text of
    a line (`line[0]`); it wins if it is among what fits. `latest` and `heard` are kept as today for whichever is said.
  - `options(wished = [])`: `wished` are topic keys. The list of questions there are now (today's `rest`, `may`) is one helper, shared with what is put to her. After `more`, her questions go in by her order whatever their group,
    up to two; `pry`; then hers and the rest fill up as today. On the first turn, a question about what just happened to them (`fresh` and not `EVERYDAY`) keeps the first place.
  - `ahead()` (name it as the file would): after an open turn, unless closed, wary or in mourning: `asks` from the options of kind `topic` and `more` with their lines in `order` (those not heard lately, or all; at most 8; for a
    `fixed` second question only the one), `questions` from the helper less what is shown now, `facts` from `ctx.about(language, c.trust)`. What comes back is kept by option as `{ line, topics }` and used by `own(o)`; a counter drops the answers of earlier turns.
  - `prepare(hello)` makes the first line and asks for the first questions; `open()` makes the options with what is there. `start()` is split for it; its order of side effects otherwise stays.
  - Goes: `promptOf`, `SYSTEM`, `RULE`, `PARTS`, `wordsOf`, `withHers`, `ask`, `greet`, `PATIENCE`, `GREET`, `down`, the `mood` of hers, and in `talk-check.mjs` all but `alike`, `decent` with what it needs, `MAX_LINE`, `MAX_OPTION`. `say()` stays, answered by our dodge.
    Rewrite the header comments of both files for what is there now, short.
- [ ] **Step 4:** the new tests pass, then the whole file in parts with `shard.mjs`, `node --test test/talk-check.test.mjs test/trust.test.mjs`, and "nothing in a frame" still under its limits.
- [ ] **Step 5:** `grep -rn "promptOf\|RULE\|talk-answers\|check(" game/talk* test/talk*` shows no leftovers. Commit `feat: neighbours answer and are asked along the thread, by ClaudIA's choice among our own lines`.

### Task 3 (leader): together

- [ ] Merge both into `feat/claudia-escoge`; whole suite in parts; `main-smoke` once with 14 GB free.
- [ ] In the browser with a stand-in ClaudIA of 1.5 s: a conversation followed in Spanish; the buttons follow her; no dots; with the door failing, the same as today.
- [ ] A page or script for the phone (scratchpad, not the repo) that measures time and choices with the real ClaudIA. Only with the owner's yes.
