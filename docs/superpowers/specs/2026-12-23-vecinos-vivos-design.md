# Neighbours who live: what they do where they are

Asked by the owner on 2026-12-23: the neighbours feel odd, "they stay in one place and move a little, no more"; he approved stages 1 and 2 ("as robust as possible").
Base: main 8b0d754. Branch `feat/vecinos-vivos`.

**Why.** Their day is rich (jobs, 22 hobbies, buses), but whoever is AT a place does one thing: a step to any cell beside, then 3 to 9 s still (`citizens.keep`, `rest`). Chess, dancing,
running and waiting for the bus look the same. Measured with 16 people about: still 21 to 48 % of the time in view; at 20:00 three of four never left 5 cells in 30 s.

**Approaches.** (a) other numbers for `range` and `rest`: cheap, still aimless; (b) a habit for each kind of stay, on top of the same `keep` (picked: one place in the code, days and ways untouched); (c) a behaviour
tree for everybody: more than this needs, and dear on a phone.

## Stage 1: a purpose
A **habit** says what somebody who stays does next: go to a spot, for how long to stand there, and what to look at.

| Habit | Who (stage) | What is seen |
|---|---|---|
| `tour` | park, plaza, lake, outings, walks, whoever is only about | from one thing worth seeing to another within their range (bench, statue, fountain, pigeons, stall, swing, court, goal, easel, lake shore, church), 5 to 15 s facing it; never the last two again |
| `laps` | running, cycling | round and round their park or lake through 6 to 10 waypoints, running twice as fast as they walk (cycling three times), 5 to 10 s to get their breath every second lap |
| `walkies` | dog, stroll near home | along the pavement round the block, further than today (up to 10 cells), 2 to 4 s at a tree, a post or a corner |
| `wait` | bus stop, station, queue | stand in their own cell, look where the bus comes from, now and then at a clock's pace (4 to 9 s) somewhere else; a step aside every 30 to 60 s at most |
| `post` | sellers, guards, reception, whoever works at a spot | stand, face the street; look at who comes near; sellers face buyers |
| `beat` | police at ease, sweepers, work about a place | from corner to corner of their beat, looking about 3 to 6 s at each |
| `porch` | near home: door, sun, radio, reading, watching, breaks | their spot by the wall, facing the street; every 20 to 40 s a few steps to the kerb or a neighbour's door and back |
| `dance` | dancing | on the spot: steps in place and turns to one common beat, facing the middle of those who dance |
| `game` | chess, parques, tejo, cards, football watchers | round one spot, facing its middle, one of them a step nearer from time to time |

- Whoever stands is alive: they shift their weight (a slow sway of a pixel or two, each at their own pace), and turn their head's way (their direction) for 1 to 2 s to who passes within 48 u, to Kino more often, then back.
- They walk to a spot by a real way inside their ground (no bumping along walls), at a stroll; on arriving they face the thing at once.
- What must stay: days, times and ways; one to a cell; nobody stands in a doorway, a seller's place, a crosswalk's mouth or the street; nobody crosses a street for a habit; holds, fights, fear, buses, talks, the mission's
  people and the police's chases go first and a habit goes on after; leaving on time; no popping.

## Stage 2: with others
- **Chats:** two who stay at the same place, or neighbours who meet on the way (one meeting in four, if neither is late), stand face to face in neighbouring cells 10 to 30 s and talk by turns: the murmur of `voice.mjs`, now and
  then a bubble with a phrase of the hour, the weather or the place. At most one bubble every 8 s and one chat heard at once.
- **Greetings:** who passes somebody they know (`neighbours`, spouse, workmates) near Kino turns to them for a moment: "¡Buenas!", without stopping. At most one every 12 s.
- **Circles:** dancers, players and those who watch them stand round a middle, not anywhere.
- **Talk of the town:** those near a fight, a crash or a goal look, and one of them says so.
- Never during a talk with Kino, the police box or a film; nobody says anything about Kino's looks, nor swears.

## Limits
- No new drawings. No allocation per frame; a choice may look at 400 cells at most, one person's choice an update. On the Redmi: no change that can be measured.
- `?` everything seeded: the same city gives the same behaviour.

## How it is measured (before and after, same script)
Share of those in view who are still, by habit; how many different spots they visit in 60 s; how many turn round and round between two cells; how long the longest stand is; steps of a person that end where they began.
