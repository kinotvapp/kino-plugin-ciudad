# ClaudIA chooses (design)

Approved by the owner on 2026-12-24 ("sí, que escoja", "por ahora solo botones", then "sí" to the design below).

## Intent

Talking with a neighbour should follow a thread, as in real life. Today both what they answer and what Kino may ask next are drawn by luck: of 10 (stranger) to 25
(friend) questions somebody could be asked, two or three are shown, and `options()` on purpose takes them from another subject. ClaudIA reads the conversation and
chooses. She never writes: whatever she does, the player reads our own words.

## What she chooses

1. For each thing Kino can say now, which of the lines this person has for it (median 8 for a stranger, 4 for a friend) suits best.
2. After that line, which questions Kino could ask next, up to three, the most natural first.

## How

- **Nobody waits.** She is asked while the player reads: one request per turn, for every button at once, and one at the tap for the first questions. What is not
  there when he presses is ours, as today. No dots for her.
- **By numbers.** She gets numbered lists and answers numbers. A number out of range, a broken answer or none: ours, for that part alone.
- **Only what is allowed.** The lists are made by the engine with the rules it already has: what they can truthfully say, the stage of trust, not said lately, no
  partner's name before the third stage, but for who has just said it because the partner walks beside them. Her choice is checked again when it is used, since the stage may have changed.
- **What stays of today's rules:** the second question of a topic (`more`) first; the question too soon (`pry`) in its place; what just happened to them comes before
  her questions on the first turn; the goodbye.
- **Not with her:** who is angry, scared, wary of him or in mourning, and the lines of missions.
- **What leaves the device:** lines of the game, and the facts of the person as far as they trust Kino. Nothing the player writes: there is no field to write.
- **Limits:** two requests at a time at most, so tapping many people does not pile them up. After an error the next five turns are ours; without ClaudIA installed she is not
  asked again until the game is opened anew.

## What goes

What she used to write and all that watched over it: the prompts that had her write, `check()` and its vocabulary, the wait for her greeting. None of it was ever
connected in a published version. `decent()` stays with its lists for the day the player can write, and so does `say()`, answered by our own dodge.

## Approaches considered

- Ask her when the button is pressed: simpler, but every turn waits for her. No.
- Only the answer, not the questions: hardly noticed, all the answers to a question suit it. No.
- **Both, ahead of time.** Chosen.

## Non-goals

A field to write; offering to install ClaudIA with the game (`recommends`, `bundles`); her voice in missions; keeping what she chose between conversations.

## Proving it

First with stand-ins. Then, with the owner's yes, on their phone with the real ClaudIA: how often she is there before the press, and whether her choices beat luck.
If they do not, it is not published.

## After the trial with the real one (2026-12-24, on the owner's phone)

She is in time (half in 1.5 s, one request at a time) but hardly beats luck: blind grades 0 to 3 of the questions, two judges, 97 cases: luck 1.24, GPT-4o mini 1.28, GPT-4o 1.32,
Gemini 2.0 1.38, DeepSeek 1.39. Kilo takes 8 s. The judges' complaint was the same for all: the questions there are to choose from come out of the blue, or ask what has just been told.
The owner approved ("sí") to mend that in the game, for everybody, and then to try her on top, with Gemini 2.0.

### The thread, ours

- What follows from what is written down once (`talk-thread.mjs`): for each topic, those a person would go on to; and words that lead to a topic when they are in the line just said
  ("perro" -> their pet). The buttons are taken from the words first, then from the topic, then from small talk; within each, by the weight and luck there are today.
- What is dear or private (partner, children, money, worries, dreams) is not asked out of the blue: only when it follows, or when there is nothing else.
- What they have just told is not asked. If somebody says their dog's name, the button is the second question about the dog ("¿Y Sombra muerde?"), not "¿Tiene mascota?".
- Unchanged: the lines, the stages of trust, the second question first, the question too soon third, the goodbye last.
- ClaudIA gets the same questions, those that follow first, without what would come out of the blue.

Proof: the same blind judges on today's game, the thread alone, and the thread with Gemini. She stays only if she adds.

### Verdict (2026-12-24)

Whole talks, two blind judges. 33 people: of 15 buttons, those that go on with the talk were 3.4 in 0.9.0, 4.2 with the thread, 3.6 with the thread and Gemini on top: she adds nothing.
33 other people: the thread as it is now against 0.9.0, better in 26 talks, worse in 3; buttons out of place 0.4 against 1.5. The owner decided: she leaves the talks and stays for the
films. What asked her (`talk-pick.mjs`, `ahead()` in `talk.mjs`) is in the history at a60a9ba, for the day the player can write to a neighbour: there somebody has to understand.
