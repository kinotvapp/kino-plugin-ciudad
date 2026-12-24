# Neighbours open up little by little

Asked by the owner on 2026-12-24: a neighbour who does not know Kino should answer as in real life, with evasions, until they know him or like him; today they tell
their whole life at once. And: "if I know that somebody is in a neighbourhood because they live near, I can go and talk to them, they remember me, and after talking so much they
may even become my friend".

## Goals

- A stranger does not tell private things. Trust is won by talking well and by coming back on other days.
- Whoever knows Kino remembers him, and a friend does not forget him.
- Not goals: new places or routines (they already live their day around their home), giving presents, friends who call or follow Kino, romance.
- It would be a failure if a first conversation were only refusals: a stranger is reserved, not rude, and always has something to talk about.

## Approaches

1. By days only: simple, but how Kino behaves makes no difference.
2. By the conversation only: feels alive, but somebody can be won over in one chat.
3. **Both (picked by the owner):** a good chat softens them, private things wait for another day.

## The four stages

A stage follows from what `memory.mjs` already keeps (`talked`.n: on how many game days they have talked), so whoever has already talked with Kino keeps what was won.

| Stage | They talk of | Usual | Open | Reserved |
|---|---|---|---|---|
| Stranger | the weather, the hour, prices, the neighbourhood, food, films, animals, colours, what they are at, what Kino did or what was seen in the street | at first | at first | at first |
| Known | job or studies, hobbies, likes, pet, birthday, character, neighbours | after 2 good answers | after 1 | on the 2nd day |
| Trusted | partner, children, family, home, money, gossip | 3rd day | 2nd day | 4th day |
| Friend | their story, what worries them, their dream, whom they lost, their fights | 5th day | 4th day | 7th day |

- Open: talkative, fond of gossip. Reserved: quiet, wary, serious (not the shy of a fight, who are half the city). Both at once: usual.
- A game day is 24 minutes. The days need not be in a row.
- While they are angry with Kino, afraid of him or hold something against him (`feels` < 0) they answer as a stranger at most. It comes back when that passes.
- The angry and the scared, and the missions' written conversations, stay as they are.

## Prying

- Of Kino's three questions one at most may be of the next stage. Asked too soon it gets an evasion, by subject (family, money, home, heart) and by character.
- The first does no harm. A second in the same conversation ends it, that day does not count, and for two days they are a little wary (a new event `pried`, appended to `EVENTS`).
- Somebody in mourning whom he does not know says only that it is not a good moment.

## Remembering

- Stages do not fade: only the liking (`feels`) does. Friends are greeted as friends (`OPEN.friend`) however long it has been.
- `memory.mjs` drops who has only talked first, over 120 people: from now on the friends go last, then the trusted, and the `talked` record of one person is not the one dropped over 8.

## The card and the box

- Stranger: what can be seen (woman or man, about how old, what they are at, their mood). Known: name, age, job, neighbourhood. Trusted: married or not, address, tastes.
- The line "Con Kino" says it: conocida, de confianza, amiga.
- The box shows their name once they are known, or have just said it. Whoever a mission needs always shows their name.

## The greeting

Asked by the owner the same day: the button to talk takes long to appear; it should be there from the tap when he is near, and the first thing should be "hola", so that the AI has time to think.

- Measured on the real city, 82 taps: at 35 units the button is there at once (19 of 20); at 60 never at once, and in 13 of 22 not in 6 s either; at 90 and 110 almost never. It asks for 45 units, and whoever is further off is not even stopped.
- Tapped within 120 units, a neighbour stops, turns to Kino and the button is there at once. When he presses it from further than 45 they come up to him, if the way is free; else they talk from where they are.
- The button says "¡Hola!". ClaudIA is asked for their first line at the tap; he says hello, and it appears when it is there, or ours 2.5 s after at most. Without her, at once.
- Whoever is angry, scared or in mourning begins with our own lines, as now.

## ClaudIA

- She is given only the facts of that stage, and one rule of how far to go. What she was not told, `talk-check.mjs` already stops.

## To the builder

- Every new text in Spanish (usted and tú) and English, within `MAX_LINE`, checked by the tests that read every line.
- Tests: what each stage may say, for everybody in the city; the days for the three kinds; prying twice; a friend after 130 others and after a month; the card; the facts for ClaudIA.

## Before ClaudIA is connected to the conversations

- She is not today: `talking.mjs` passes no `plugins` and the manifest allows only `discover`, by the decision of 2026-12-22 that she chooses among true lines and does not write.
- Then somebody who holds something against Kino needs a rule of their own instead of the stranger's.
- And the requests by tap need a limit.
