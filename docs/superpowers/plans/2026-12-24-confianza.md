# Neighbours open up little by little: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A neighbour tells Kino private things only once they know him, over several days, up to being his friend; and the button to talk is there from the tap, with a hello that gives ClaudIA time.

**Architecture:** A pure module, `trust.mjs`, turns what `memory.mjs` already saves (on how many days they have talked) into a stage from 0 to 3. `talk.mjs` offers and answers by that stage;
`describe.mjs` shows on the card, and gives ClaudIA, only what belongs to it.

**Tech stack:** plain ES modules, `node --test`. No dependencies.

**Spec:** `docs/superpowers/specs/2026-12-24-confianza-design.md`

## Global constraints

- Stages: 0 stranger, 1 known, 2 trusted, 3 friend. A game day is `DAY` = 1 440 000 ms of `clock.ms`.
- Every text is a pair, Spanish and English, in the notation at the top of `talk-data.mjs` (`[usted/tú]`, `{o|a}`, a condition third). A line is at most `MAX_LINE` (160), an option `MAX_OPTION` (60).
- `EVENTS` is saved by position: only append. The format of `ciudad.memory` does not change.
- The angry, the scared and the written conversations of the missions stay as they are.
- Follow the style of each file: dense lines, comments only for the why, in English. No new options or exports besides those named here.
- Files end lines in LF. Do not touch `kino-files.json`, `kino-plugin.json` or versions: that is for the release.
- Commits as `kinotvapp` (already set in the repository), with no co-author line. No push.
- `card` (the lines over somebody's head) is what Kino has learnt: a blow does not make him forget a name. What they answer is `trust` in the conversation: 0 while `closed` or `wary`.

## Review focus

1. A save from before this change, with somebody he has talked with on six days: a friend at once (Task 1).
2. The stage goes up in the middle of a conversation: nothing asked twice, and 3 or 4 options all along (Task 2).
3. Talking to the same stranger all day until nothing is left: it ends without "I've told you my whole life" (Task 2).
4. A friend whom Kino hits: closes up, but the card still has their name; a week later a friend again (Tasks 2 and 3).
5. A clock that starts over (`now` before what is saved): no crash, and the stage stays (Task 1).

6. He taps somebody and never presses, or taps three in a row: no talk is left open and nobody stays held (Task 4).
7. Somebody across a wall, a fence or the street: they do not walk through it to come to him (Task 4).

## Waves

Task 1 first. Tasks 2, 3 and 4 at the same time, each in its own worktree: they share no file but `test/main-smoke.test.mjs`, where 3 changes what reads a name on a card and 4 adds a test at the end.

---

### Task 1: The stage, and a memory that keeps friends

**Files:** create `game/trust.mjs`, `test/trust.test.mjs`; modify `game/memory.mjs`, `test/memory.test.mjs`.

**Produces:**

```js
export const STRANGER = 0, KNOWN = 1, TRUSTED = 2, FRIEND = 3;
export function reserveOf(who)                                  // "open" | "usual" | "reserved"
export function trustOf(who, { memory, ms, answers = 0 })       // 0 to 3; answers: the good ones of the conversation going on
export const NEEDS                                              // { topic key: stage }, every key of TOPICS
export const PRIVATE                                            // Set of the topic keys Kino may ask about too soon
```

`reserveOf`: open with the trait (`traits[].en`) "talkative" or "fond of gossip"; reserved with `nerve === "shy"` or "quiet", "wary", "serious"; both or neither: usual.

`trustOf`: n = `n` of their record `talked` by "kino" (0 without it); d = n when that record is of the same game day as `ms`, else n + 1.

| | known | trusted | friend |
|---|---|---|---|
| usual | n >= 1 or answers >= 2 | d >= 3 | d >= 5 |
| open | n >= 1 or answers >= 1 | d >= 2 | d >= 4 |
| reserved | n >= 1 and d >= 2 | d >= 4 | d >= 7 |

It knows nothing of anger: that is `talk.mjs`'s. Without a memory: 0 days.

`NEEDS`:
- 0: errand visit barrio hit robbed run_over stole_car car fight bumped won saw_fight saw_robbery spouse_by_kino others_fight saw_accident arrested bribed took_bribe accident cheer prices film cinema food hunger animal colour tv birthday_today time rain
- 1: like trait pet nopet job study seeking retired homemaker neighbour drowned payday broke hobby birthday
- 2: spouse alone children grown grand family home tenants gossip spouse_hurt low money oddjobs birthday_mate
- 3: story worry wish fought loss

`PRIVATE`: like trait pet nopet job study seeking retired homemaker neighbour hobby birthday · spouse alone children grown grand family home low money oddjobs · story worry wish

`memory.mjs`:
- `EVENTS` gets `"pried"` at the end; `FEELINGS.pried = [-1, 4]` (below 0 for two days); it joins `TALK` (once a day, no place, forgotten first).
- `weightOf`: 5 with `talked` by Kino on 4 days or more, 4 on 2 or more; else as now. `trim` and `serialise` let go of 0, 1, 2, 3, 4, 5 in that order; who has only talked (0) still makes room for nobody but who only saw something.
- `fit`: the record `talked` is never the one dropped while there is another.

- [ ] **Step 1: tests of `trust.mjs`** in `test/trust.test.mjs`, with a real `createMemory` and a clock:
  - "every topic has its stage, and no other": `Object.keys(NEEDS).sort()` equals `Object.keys(TOPICS).sort()`; every key of `PRIVATE` has a stage above 0.
  - "who opens soon and who does not": talkative → open; wary → reserved; shy → reserved; talkative and shy → usual; none → usual.
  - "the days of each": noting `talked` once a day, the stage at the start of days 1, 2, 3, 4, 5, 6, 7 is usual `[0,1,2,2,3,3,3]`, open `[0,2,2,3,3,3,3]`, reserved `[0,1,1,2,2,2,3]`.
  - "a good chat makes them known the same day": answers 0, 1, 2 on day 1 give usual `[0,0,1]`, open `[0,1,1]`, reserved `[0,0,0]`; twenty answers never give more than 1.
  - "talking three times in a day is one day".
  - "it does not fade": a friend is a friend 60 days later, when `memory.feels` is 0.
  - "a clock that starts over": `ms` 100 days before the record: the same stage as after it, no throw.
- [ ] **Step 2: tests of the memory** in `test/memory.test.mjs`:
  - "a friend outlives 130 others": `talked` on 6 days, then 130 people `bumped`, then 130 `hit`, `max: 120`: the friend's `talked` is still there with n 6; the same after `save(true)` and a new `createMemory` that loads.
  - "friends go after the trusted, and those after the rest": `max: 3`.
  - "of one person the talks stay": `talked` and then nine other events with `each: 8`: `talked` is among those kept.
  - "a save from before": the text `{"v":1,"p":[[7,[[9,5760000,6,null]]]]}` loads with `talked` n 6.
  - "pried": feels -1 just after and 1.9 days later, 0 after 2 days; twice on a day counts once; `EVENTS.at(-1) === "pried"`. Bring the tests that pin the end of `EVENTS` up to date.
- [ ] **Step 3:** run `node --test test/trust.test.mjs test/memory.test.mjs`: the new ones fail.
- [ ] **Step 4:** implement both. Run again: all pass. Then `node --test test/moods.test.mjs test/describe.test.mjs test/talk.test.mjs`: all pass.
- [ ] **Step 5:** commit `feat: how well a neighbour knows Kino, and a memory that keeps his friends`.

---

### Task 2: What they say at each stage

**Files:** modify `game/talk.mjs`, `game/talk-data.mjs`, `test/talk.test.mjs`. Not `talking.mjs`, `describe.mjs` or `people.mjs`.

**Consumes:** Task 1's exports; the event `pried`.
**Produces:** `createTalk(...).trust` (getter, 0 to 3, of now); `createTalk(...).prepare(hello)`; `ctx.about(lang, trust)`; `promptOf({ ..., trust })`; an option of kind `"pry"` with its `topic`.

**How it goes:**
- `c.reserve = reserveOf(who)`; `c.trust` = 0 while `closed` or `wary`, else `trustOf(who, { memory, ms: c.ms, answers: good })`, brought up to date in `look()`. `good`: answers of this conversation to `topic`, `more` and `free`.
- A topic may be offered when `NEEDS[key] <= c.trust`. `job` needs 0 of who is seen at work (`c.doing.what === "work" && c.doing.way === false`). In mourning with trust >= 2, all of `GRIEF` may.
- One option more may be of kind `pry`, never more: a topic of `PRIVATE` with `NEEDS[key] === c.trust + 1`, from those not said yet, by the same order as the rest. It takes the third place, never one of the first two, so there is always something to
  talk about. None while `closed`, `wary`, in mourning, or after two. `topicsOf` goes on giving every topic.
- Answer to the first `pry`: a line of `EVADE`; the thread ends there; the topic does not go into `today`. The second: a line of `PRIED`, state "over", `after` null, `memory.note(id, "pried")`, and `finish()` keeps nothing of that conversation.
  ClaudIA is not asked for either.
- In mourning with trust < 2 (and not `closed`): a line of `OPEN.private` and the conversation is over at once.
- `first()`: `wary` only because he pried (a `pried` by Kino, and no `c.harm`) begins with `OPEN.pried`. `OPEN.friend` is for trust 3 instead of `feels >= 2`, and half the days (`roll(id, c.day, 284) < 0.5`) comes before what they talked about last time.
  `temper()` is "warm" with trust 3 too.
- `SYSTEM` gets a last rule by `trust` (without it, that of 3). `known` and `facts` for ClaudIA come from `city.about(language, c.trust)`.

**The greeting:** `prepare(hello)`, once, before `open()`: our own first turn is made, `hello` counts as said by Kino, and ClaudIA is asked for the first line as for any other (`ask`, `check`, `withHers`; our line is the idea).
She is not asked when that turn is over, or they are `closed`. `open()` then settles at once if she is not there, was not asked or has answered; else it gives `{ state: "thinking", said: hello, line: null, after: null, options: [], mood, reply }`
and settles with hers, or with ours after `GREET = 2500` ms. That alone does not set `down`. `leave()` in between ends it, and her answer goes nowhere. `open()` without `prepare()` is as now.

**The words**, exactly these, in `talk-data.mjs`. Conditions: `NEW = (c) => c.trust < 2`, `CLOSER = (c) => c.trust >= 1`, `OPENLY = (c) => c.reserve === "open"`, `SHUT = (c) => c.reserve === "reserved"`.

```js
// ---- What they do not tell yet, by what he asked about
export const EVADE = {
  heart: [
    ["Uy, eso es largo de contar, y apenas nos estamos conociendo.", "Oh, that's a long story, and we've only just met.", NEW],
    ["Eso me lo guardo, Kino. Por ahora.", "I'll keep that to myself, Kino. For now."],
    ["Mm... [Pregúnteme/Pregúntame] algo más facilito.", "Hm... Ask me something easier."],
    ["Cosas mías. Nada grave.", "Just my own things. Nothing serious."],
    ["Casi [se lo/te lo] cuento. Casi. Otro día.", "I nearly told you. Nearly. Another day.", CLOSER],
    ["¡Ja! Eso no se cuenta en el primer tinto.", "Ha! You don't tell that over the first coffee.", (c) => OPENLY(c) && NEW(c)],
    ["Eso no lo cuento.", "I don't tell people that.", SHUT],
  ],
  kin: [
    ["De mi familia hablo cuando hay más confianza.", "I talk about my family once I know people better."],
    ["Todos bien por la casa, gracias. Y hasta ahí [le/te] cuento.", "Everybody's fine at home, thanks. And that's as far as I'll go.", (c) => c.married],
    ["¿Y esa pregunta? Eso es de puertas para adentro.", "What kind of question is that? That stays behind closed doors."],
    ["De eso hablamos otro día, ¿sí?", "We'll talk about that another day, all right?"],
    ["¡Qué rápido [va/vas]! Primero hablemos del clima.", "You're going fast! Let's talk about the weather first.", OPENLY],
    ["Eso es cosa mía.", "That's my business.", SHUT],
  ],
  home: [
    ["Por aquí cerquita, por allá lejitos... Más o menos así.", "Nearby, far away... Something like that."],
    ["Uno no anda dando la dirección por ahí, [usted/tú] me [entiende/entiendes].", "You don't go handing out your address, you understand."],
    ["Vivo donde me coge la noche. No, mentiras. Pero no [le/te] digo.", "I live wherever night finds me. No, I'm joking. But I'm not telling."],
    ["En un lugar con puerta y ventana. Con eso basta por hoy.", "In a place with a door and a window. That'll do for today."],
    ["¡Uy, no! Después me [cae/caes] de visita sin avisar.", "Oh, no! Next you'll be turning up without warning.", OPENLY],
    ["¿Y para qué [quiere/quieres] saber?", "And why do you want to know?", SHUT],
  ],
  money: [
    ["De plata no se habla con cualquiera. Sin ofender.", "You don't talk about money with just anybody. No offence."],
    ["La plata va y viene. Más va que viene. Y ya.", "Money comes and goes. Mostly it goes. That's all."],
    ["¿Me [va/vas] a prestar? ¿No? Entonces otro tema.", "Are you going to lend me some? No? Then let's change the subject."],
    ["Ahí, como todo el mundo.", "Oh, the same as everybody."],
    ["¡Ja! Si [le/te] cuento, lloramos los dos.", "Ha! If I told you, we'd both cry.", OPENLY],
    ["Eso no se pregunta.", "That's not something you ask.", SHUT],
  ],
  work: [
    ["En mis cosas. Un poco de todo.", "This and that. A little of everything."],
    ["Ahí, en la lucha, como todos.", "Getting by, like everybody."],
    ["¿Y esta entrevista? A mí no me avisaron.", "Is this an interview? Nobody told me."],
    ["Por lo visto, a contestar preguntas.", "Answering questions, by the look of it."],
    ["¡[Adivine/Adivina]! Y si [acierta/aciertas], otro día [le/te] cuento.", "Guess! And if you're right, I'll tell you another day.", OPENLY],
    ["Nada que [le/te] interese.", "Nothing that would interest you.", SHUT],
  ],
  small: [ // tastes, pets, neighbours, birthdays
    ["Ah, eso después. Primero nos vamos conociendo.", "Oh, later. Let's get to know each other first."],
    ["¡Cuánta pregunta! Vamos despacio.", "So many questions! Let's take it slowly."],
    ["Eso [se lo/te lo] cuento cuando nos conozcamos mejor.", "I'll tell you when we know each other better."],
    ["Eso todavía no, Kino.", "Not yet, Kino."],
    ["¡Ja! [Gánese/Gánate] la respuesta: [vuelva/vuelve] otro día.", "Ha! Earn the answer: come back another day.", OPENLY],
    ["[Usted pregunta/Tú preguntas] mucho, ¿no?", "You ask a lot, don't you?", SHUT],
  ],
};
export const PRIED = [ // the second time: they go
  ["Bueno, ya son muchas preguntas. Me voy.", "Right, that's a lot of questions. I'm off."],
  ["No, Kino. Así no. Chao.", "No, Kino. Not like this. Bye."],
  ["Yo a [usted/ti] casi no [lo/te] conozco. Hasta luego.", "I hardly know you. Goodbye.", NEW],
  ["Eso ya es meterse mucho. Que [esté/estés] bien.", "Now you're prying. Take care."],
  ["¿Otra vez con lo mismo? Mejor me voy.", "That again? I'd better go."],
  ["Hay cosas que no se preguntan, Kino. Hablamos otro día.", "There are things you don't ask, Kino. We'll talk another day."],
  ["Hasta aquí. Permiso.", "That's enough. Excuse me.", SHUT],
];
// in OPEN:
  pried: [
    ["Ah, el de las preguntas. {hello}.", "Oh, the one with the questions. {hello}."],
    ["{hello}. Hoy, si [quiere/quieres], hablamos del clima.", "{hello}. Today, if you like, we can talk about the weather."],
    ["Mm. {hello}, Kino. Pero hoy sin interrogatorio.", "Hm. {hello}, Kino. But no interrogation today."],
    ["{hello}. Preguntas facilitas, por favor.", "{hello}. Easy questions, please."],
    ["Kino. {hello}. Vamos despacio esta vez, ¿sí?", "Kino. {hello}. Let's go slowly this time, all right?"],
    ["{hello}. ¿[Viene/Vienes] a conversar o a averiguar?", "{hello}. Have you come to chat or to find things out?"],
  ],
  private: [ // in mourning, to who is not close
    ["{hello}. Perdón, no es un buen momento.", "{hello}. Sorry, it isn't a good moment."],
    ["Hoy no tengo palabras. Gracias por saludar.", "I have no words today. Thanks for saying hello."],
    ["{hello}... Otro día, ¿sí? Estos días no.", "{hello}... Another day, all right? Not these days."],
    ["Gracias por parar. Pero quiero estar en silencio.", "Thanks for stopping. But I want to be quiet."],
    ["{hello}. Ando pasando un mal rato. [Discúlpeme/Discúlpame].", "{hello}. I'm having a hard time. Forgive me."],
  ],
```

`EVADE` by topic: heart: trait story worry wish; kin: spouse alone children grown grand family; home: home; money: money low oddjobs; work: job study seeking retired homemaker; small: the rest of `PRIVATE`.
`ENOUGH`: its first line only with `(c) => c.trust >= 2`; one more line: `["Por hoy ya está bien de preguntas, Kino.", "That's enough questions for today, Kino."]`.

The rule for ClaudIA, by stage:

| | es | en |
|---|---|---|
| 0 | - No conoces a Kino: sé amable, pero a lo personal contesta con una evasiva. | - You do not know Kino: be kind, but dodge anything personal. |
| 1 | - Apenas conoces a Kino: de tu familia, tu casa o tu plata, solo evasivas. | - You hardly know Kino: dodge questions about your family, home or money. |
| 2 | - Le tienes confianza a Kino, pero tus penas y tus sueños te los guardas. | - You trust Kino, but you keep your sorrows and your dreams to yourself. |
| 3 | - Kino es tu amigo: háblale con confianza y cariño. | - Kino is your friend: talk to him with trust and affection. |

The limits of the test "the question to her" stay as they are (1900 with the schema, 1800 the rules); shorten another rule without losing what it says if it does not fit.

- [ ] **Step 1: a helper for the tests**, `befriend(c, p)`: notes `talked` on seven days that ended 30 days before `c.clock.ms` (moving `c.clock.ms` and bringing it back). Tests about what is said in depth (stories, family, grief, money, gossip, second questions of
  private topics) take a friend with it; those about first meetings, anger and fear do not. No assertion is loosened to make it pass: if one no longer holds because the spec changed it, say which and why in the report.
- [ ] **Step 2: new tests:**
  - "a stranger tells nothing private": for everybody in the city, on three hours, a whole conversation taking topics: every `topic` option has `NEEDS <= ` the stage at that moment, and no line of a stage 0 or 1 contains their story, worry, wish, their partner's or children's first names, or their address.
  - "a stranger always has something to talk about": for everybody, 3 or 4 options every turn, the first two not `pry`, at most one `pry`.
  - "the first question too soon is evaded, the second ends it": the line is one of `EVADE` for that topic; then one of `PRIED`, "over", `after` null, `pried` noted, `talked` not noted.
  - "two hours later they are wary of the questions; three days later not": `OPEN.pried`, no `pry` option; then none of it.
  - "by the days": with `talked` on n days, story, worry and wish are offered to nobody usual before the 5th day, and partner, home and money before the 3rd.
  - "the stage goes up in the middle": an usual one after two good answers has `talk.trust === 1`, and nothing said is offered again.
  - "a friend is greeted as one after a month"; "a friend he has hit closes up (`trust` 0) and is a friend again when it has passed".
  - "all day with a stranger": conversations until nothing is left end without the first line of `ENOUGH`.
  - "in mourning, to a stranger": one line of `OPEN.private`, over; to a friend, as before.
  - "ClaudIA": `about` is called with the stage; a `pry` never asks her; the rule of each stage is in `system`.
  - "the greeting": with ClaudIA there, `prepare` asks her once, with `hello` as what Kino says; answered before `open()`, the first turn is hers at once; not answered, "thinking", then hers; at 2500 ms ours, and the next question is still put to her; angry,
    in mourning to a stranger, or without her: ours at once and nobody is asked; `leave()` while she thinks.
  - `EVADE`, `PRIED`, `OPEN.pried` and `OPEN.private` join the test that reads every way to begin and to part. For each of the three characters every list of `EVADE` has at least 3 lines that fit.
- [ ] **Step 3:** run `node --test test/talk.test.mjs`: the new ones fail.
- [ ] **Step 4:** implement. Bring the header comment of `talk.mjs` up to date (options, `trust`, `about`).
- [ ] **Step 5:** `node --test test/talk.test.mjs test/talk-check.test.mjs test/talking.test.mjs test/trust.test.mjs`: all pass.
- [ ] **Step 6:** commit `feat: neighbours keep private things to themselves until they know Kino`.

---

### Task 3: The card and the facts

**Files:** modify `game/describe.mjs`, `game/people.mjs`, `test/describe.test.mjs`, `test/people-runtime.test.mjs`, `test/main-smoke.test.mjs`. Not `talk.mjs`, `talk-data.mjs`, `talking.mjs`, `card.mjs` or `main.js`.

**Consumes:** Task 1's `trustOf`; the event `pried`.
**Produces:** `describe(person, { ..., trust = null, named = false }, lang)`; `people.card(id, named = false)`; `people.facts(id, language, trust = null)`.

`trust` null: everything, as now; the tests of `describe` that do not give it do not change.

| Card | 0 | 1 | 2 and 3 |
|---|---|---|---|
| first line | "Mujer de unos 30 años" / "Woman, about 30" (the age to the nearest ten) | name and age | name and age |
| birthday, robbed, job | - | yes | yes |
| married, single or widowed | - | - | yes |
| home | - | the neighbourhood | the address |
| what they are at | what is seen (`doingNow`, place, hour), not the errand | all | all |
| mood | yes; the partner without a name | the same | all |
| tastes | - | - | yes |
| "Con Kino" | as now | conocida, conocido | de confianza; amiga, amigo |

- `named`: the first line has name and age whatever the stage.
- "Con Kino" has the word of the stage when `feels >= 0` and they are not `sore`; else as now. English: "knows him", "trusts him", "friend".
- Who lost their partner, below stage 2: `W.mood.loss` instead of the line that names them.
- Facts below each stage leave out: 1: job, pet, birthday (unless it is today), likes, neighbours. 2: civil state, partner's and children's names, address and stratum (the neighbourhood stays), family, what others did to them. 3: story, worry, wish, whom they lost.
  Name, look, character, way of speaking, favourites, where they are, what they are at and what Kino did are always there.
- `W.events.pried`: "Kino le preguntó más de la cuenta" / ["Kino asked her too many questions", "Kino asked him too many questions"].
- `people.card` uses `trustOf(who(id), { memory, ms: clock.ms })`, without looking at anger.

- [ ] **Step 1: tests:**
  - describe: the card of the same person at 0, 1, 2 and 3, line by line, in both languages, for one married with a birthday and one widowed; `named` at 0; for stage 0 and 1 neither `facts` nor `card` contains the partner's name, the children's, the plate, the story, the worry
    or the wish; at 3 `facts` equals `facts` without `trust`.
  - people-runtime: a stranger, then `talked` on one, two and four days before: the card goes up; hit after that, the name is still there; `named`.
- [ ] **Step 2:** run them: the new ones fail.
- [ ] **Step 3:** implement. The existing tests that read a name or an errand on `people.card(...)` of a stranger use `named` or a neighbour he has talked with, whichever keeps what they check.
- [ ] **Step 4:** `node --test test/describe.test.mjs test/people-runtime.test.mjs test/people.test.mjs test/card.test.mjs test/police.test.mjs test/main-smoke.test.mjs`: all pass.
- [ ] **Step 5:** commit `feat: the card shows of a neighbour what Kino has learnt`.

---

### Task 4: The button at once, "¡Hola!", and the name on the box

**Files:** modify `game/talking.mjs`, `game/card.mjs`, `game/main.js`, `test/talking.test.mjs`, `test/card.test.mjs`, `test/main-smoke.test.mjs` (a new test at the end). Not `talk.mjs`, `talk-data.mjs`, `describe.mjs` or `people.mjs`.

**Consumes:** `trustOf` (Task 1); by interface only: `talk.trust` (undefined in a script), `talk.prepare?.(hello)`, `ctx.about(lang, trust)`, `people.facts(id, lang, trust)`, `people.card(id, named)`.
**Produces:** `export const HELLO = { es: "¡Hola!", en: "Hello!" }` in `talking.mjs`.

- `can(who)`: within `CALL = 120` instead of `NEAR`; the rest of its conditions stay. `call(who)` as now: they stop and look at him for `WAIT_MS`.
- `card.mjs`: when the button appears on an open card (`able` turns true in `update`), `onOpen` is called too, so that whoever was crossing stops as soon as they can be talked to.
- `call(who)` makes the talk ahead: `make(...)`, `prepare(hello)`, kept as the one that is ready. `start(who)` uses it if it is theirs and no older than 8000 ms (counted in `update`, also while nobody talks); else it makes one, prepares it and opens it. Tapping somebody
  else, or its age, throws it away (`leave()`). Not for a script, nor before the words are loaded.
- `start`: `onSay(hello, "kino")` first, also with a script. The label of the button in `main.js` is `HELLO`.
- Further than `NEAR` when it starts, they come up to him: `back` is the point 40 units from Kino on the line between them, if `citizens.room` holds there and every 16 units of the way; else they stay. While they come, and for whoever stayed, the talk does not break
  by distance: the limit is `Math.max(APART, distance at the start + 25)`.
- `main.js`: `lines: (id) => city.people.card(id, story.isCast(id))`.
- `talking.mjs`: `about: (language, trust) => c.people.facts(id, language, trust)`. The name on the box: "Desconocida" / "Desconocido" ("Stranger") while `talk.trust === 0` and no line of theirs has had their first name, and they are not the story's; once seen it stays.
  Whoever Kino already knows by the card (`trustOf` >= 1) has their name from the start, also angry. A script always shows it.

- [ ] **Step 1: tests:**
  - talking: `can` at 45, 60 and 119, not at 121; `call` stops them and prepares one talk, asked once; `start` opens that same one; another tapped, or 8 s, and it is left and a new one made; `onSay` has "¡Hola!" by Kino before their line; from 100 units they walk to 40 of him and
    the talk goes on; with no room on the way they stay and it goes on; walking away still ends it.
  - talking: a stranger is "Desconocida" until a line has "Maritza"; `trust` 1 shows it at once; a script shows it; `about("es", 2)` hands the 2 on.
  - card: the button that appears later calls `onOpen` once more, and only once.
  - main-smoke, at the end: Kino 90 units from somebody walking on the pavement, a tap: the button is painted in the next two frames, they have stopped within a cell, and pressing it begins the talk.
- [ ] **Step 2:** run them: the new ones fail. Tests that pin 45 as the reach change to 120.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `node --test test/talking.test.mjs test/card.test.mjs` and `node --test test/main-smoke.test.mjs`, at the same time: all pass.
- [ ] **Step 5:** commit `feat: the button to talk is there from the tap, and Kino says hello first`.

---

### Together

- [ ] Merge the three lanes into `feat/confianza` (`--no-ff`), run the whole suite (`npm test`) and `npm run validate`.
- [ ] Play it in the browser: a stranger, prying twice, coming back on other days up to a friend, hitting them; portrait and landscape.
- [ ] Review of the whole branch; then a trycloudflare link for the owner. No release and no push until the owner says so.
