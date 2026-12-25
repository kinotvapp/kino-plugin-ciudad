# Stealing a car with its driver in it: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** a button that floats over the nearest vehicle he can take, "Robar" or "Subir"; one with a driver in it is taken by having them out, who run or fight by their nerve.

**Architecture:** `carhits.mjs` already gets a driver out of a car he has hit and sends them running or fighting; it learns to do so at once, by hand. `taking.mjs` offers such a car too and waits at its door. A small `car-button.mjs` draws the button and hears it; `main.js` wires it.

**Tech stack:** plain JavaScript modules, `node:test`. No dependencies.

**Spec:** `docs/superpowers/specs/2026-12-24-robar-carros-design.md`

## Global constraints

- A car with a driver is offered only while slower than `SLOW_MOST = 25` u/s, and only if `driverOf` knows who drives it (ambulances, busetas and the TransmiKino are never offered; police cars: Task 3).
- The driver decides as today: `energy <= limitOf(id, seed)` runs, else fights. No new dice.
- "stole_car", the alarm of a parked one and the offence are told as today, once, when he drives off.
- One button at a time, over the nearest. Its words: es "Robar" / "Subir", en "Steal" / "Get in".
- Beside a car the round button by the corner stays the fist. At the wheel it is "getout", as today.
- No allocation per frame; comments in English, only for the why, in the voice of the file.
- Commits as `kinotvapp` (this repo's config), no co-author line, no push. Do not run `test/main-smoke.test.mjs` unless the task says so.

## Review focus

- The light goes green as he walks to the door: the car waits, and drives on if he thinks better of it (Task 1).
- The driver has no room to get out, or somebody hits Kino at the door: nobody is left halted, held or half out (Task 1).
- A brave driver out, he loses or walks off: they get back in and drive on (Task 1).
- The button near the edge of the screen, under the health bar or over the fist: it stays where it can be touched, and takes only its own finger (Task 2).
- A talk, a panel, a chase, a fight or the dark: no button (Task 2).

---

### Task 1: The driver is had out

**Files:** modify `game/carhits.mjs`, `game/taking.mjs`, `test/carhits.test.mjs`, `test/taking.test.mjs`. Touch nothing else.

**Interfaces — produces**
```js
// carhits.mjs
robbable(car): boolean  // in the traffic, placed, not fading nor lifted, under 25 u/s, its driver known and in it, not a wreck
rob(car): boolean       // he goes for its door: it is told to stop, and its driver does not get out by themselves; false when it cannot be stopped
haul(car): "fled" | "fights" | null   // he is at the door: the driver is out, now; null: not at rest yet, or no room for them
unrob(car)              // he has thought better of it: it drives on
// taking.mjs
can                     // as today, now also a robbable car
kind: "rob" | "own" | null   // of `can`: "own" is one he has driven before (its uid)
update(...) -> also "fight": the driver is out and wants to fight; his hands are free for it
```

**Rules**
- `press()` on a robbable car: `rob()`, then to its door as to any other. There, `haul()` at each update until it says something; after 2000 ms without, `unrob()` and it is over.
- "fled": on into it as into an empty one (400 ms), and off. "fights": over for now; the car stays open and is offered again once he has nobody in front of him, as an empty one is today.
- Whatever ends it before the driver is out (the stick, a blow, `stop()`, too long on the way): `unrob()`.
- Their energy and nerve are those `getOut()` uses. `haul()` does not wait for the traffic beside the door, and `MOST` cars stopped at once does not count for it.

- [ ] Tests first, in the way of each file's own:
  - `taking`: "one with its driver in, standing: offered as `rob`; faster than 25 u/s, or a patrol car, not"; "to its door and the driver out: who runs leaves it to him, and he drives off"; "who fights: his hands are free, and the car is offered again"; "he thinks better of it, is hit, or takes too long: it drives on, nobody is left halted"; "one he has driven before is `own`". The test at `test/taking.test.mjs:39` changes for "with its driver in".
  - `carhits`: "robbed: the driver does not get out until he is at the door, then at once, running or fighting by their nerve"; "no room by the doors: null, and `unrob` sends it on"; "beaten, it can be taken; he loses or goes away, they get back in and drive on"; "stole_car is told once, when he drives off".
- [ ] They fail; implement; `node --test test/carhits.test.mjs test/carhits-sim.test.mjs test/taking.test.mjs test/standing.test.mjs test/shove.test.mjs` passes.
- [ ] Commit: `feat: a driver can be had out of the car`

### Task 2: The button over the car

**Depends on 1, and on the fight with the police being wired.**

**Files:** create `game/car-button.mjs`, `test/car-button.test.mjs`; modify `game/main.js`, `test/main-smoke.test.mjs`.

**Interfaces — produces**
```js
/** onPress fires once per touch, at touch down; visible(): false hides it and ignores touches. */
export function createCarButton({ pointers, onPress, visible, label })  // label(): what it says
// -> { place(x, y, viewW, viewH), draw(ctx), at: { x, y }, held, dispose }
```

**Rules**
- A pill 30 high, its words in bold 13 px, dark with a yellow edge as the card's button; what a finger hits is at least 44 x 44. Its middle 8 px over the vehicle's drawing (`toView` with `rise`), kept whole on the screen, clear of the top 40 px (health, money, stars), and of the fist button's circle.
- `visible`: he could punch, is not at the wheel, `taking.can`, not on his way to a door, no foe nor officer fighting him, no panel, talk or card open.
- `buttonNow()` is "getout" or "fist". `press()` of the round button beside a car is a punch. E is for the car button when there is no other (`moment()`), and its key is shown on a computer (`pc.tag`).
- The driver out and fighting is told as today; "fight" from `taking.update` needs nothing more.

- [ ] Tests first: `car-button`: "it is where it is put, whole, and off the corners"; "a finger on it presses once and is claimed; beside it, not"; "hidden it hears nothing". Smoke: the tests that look for "wheel" beside a car look for the words; new: "a car waiting at a light: Robar over it, the fist still a fist; its driver out, and off with it".
- [ ] Run `node --test test/car-button.test.mjs`, then the smoke once (`--max-old-space-size=8192`, 9 GB free).
- [ ] Commit: `feat: Robar, over the car he can take`

### Task 3: Patrol cars

**Depends on 1 and 2, and on the police's last changes being merged.**

**Files:** modify `game/patrol.mjs`, `game/police.mjs`, `game/taking.mjs`, `game/main.js`, `test/patrol.test.mjs`, `test/police.test.mjs`, `test/taking.test.mjs`, `test/main-smoke.test.mjs`. `carhits.mjs` only if `take()` needs it.

**Interfaces — produces**
```js
// patrol.mjs
empty(car): boolean   // a police car, at rest, whose officers have got out of it: nobody is in it
raid(car): boolean    // he is at its door and they are in it: both get out, now (police.dismount); false when none can
taken(car)            // Kino drives it from now on: its unit, or its place among those resting, is given up; the siren stops
// police.mjs
report({ what: "patrol_car", p })   // he has driven off in one: MOST of 4 stars and what he had, and a chase at once, seen or not
```

**Rules**
- `taking` offers a police car as `rob` in two cases: `patrol.empty(car)`, as an empty one; or one of the traffic with its officers in it, standing (under 25 u/s, `traffic.halt` it), as one with a driver. Never while an officer is at him (his hands are not free, as today).
- With officers in it: at the door `raid()`; it answers "fight", and the police know: a blow to an officer's worth (3 stars), a chase at once.
- Driving it: `carhits.take`, `traffic.take`, `patrol.taken`. No driver of a neighbour's, no "stole_car" in anybody's memory.
- At the wheel of one, a second button, "Sirena" / "Siren", in the glass of `ui-look.mjs` (gold while it is on), over the way out; on a computer, E. On: `driving.siren` true (its `lit` drawing blinks as a patrol's in a chase) and `sfx.siren.set` with a name of its own, at his ears; off when he gets out, is caught, faints or the car sinks. The traffic makes way for it if `emergency`'s clearing can be given his car as it is given an ambulance; if that takes more than a line or two, it does not, and the report says so.
- The unit whose car is gone is free again for the next call, as one that left the street.

- [ ] Tests first, one per rule, in each file's own way; in the smoke: "a patrol car whose officers are after him: Robar over it, off with it, four stars, and it does not drive itself any more"; "its siren: on and off by the button, silent once he is out of it".
- [ ] Commit: `feat: patrol cars can be stolen`

### Task 4: Why he cannot get on a TransmiKino in the street (asked for by the owner, 2026-12-24)

**Depends on 3 being merged (both change `main.js`).** **Files:** `game/main.js`, `test/main-smoke.test.mjs`; `game/ride.mjs` or `game/company.mjs` only if the bubble needs it. No new file.

- On foot, with his hands free, within 40 u of the body of a TransmiKino bus and not on a station's platform: Kino says it himself, in his voice (`kinoSays`) and in a bubble over his head, one of these, never the last one again (`{price}`: `pesos()` of `transit.transmikino` in `prices.mjs`, 3.500 today; never written by hand):

| es | en |
|---|---|
| Para subirme tengo que ir a una estación. | I have to go to a station to get on. |
| ¿{price} el pasaje? ¡Está muy caro! | {price} a ride? That's so expensive! |
| Aquí no para. Toca ir hasta la estación. | It doesn't stop here. I have to go to the station. |
| {price}... con eso me como una empanada. | {price}... I could get an empanada for that. |
| ¡Uy, {price}! Cada año lo suben más. | Ouch, {price}! It goes up every year. |
| Si quiero montar, es por la estación. | If I want a ride, it's through the station. |
| Por {price} mejor me voy caminando. | For {price} I'd rather walk. |
| Ni modo de colarme: a la estación y a pagar. | No sneaking in: to the station, and pay. |

The first time in a game it is the first one: it says what to do
- Once for each time he comes up to one (again after he has been 120 u from all of them), and never twice in 20 s. Not in a chase, a fight, a talk, a panel, at the wheel or on a bus.
- [ ] Smoke: "beside a TransmiKino in the street he says that he has to go to a station; once; on a platform, not". Commit: `feat: Kino says where a TransmiKino is boarded`

### Task 5: The patrol cars parked at the stations (asked for by the owner, 2026-12-24)

**Depends on the taxi being merged.** **Files:** `game/parked.mjs`, `test/parked.test.mjs`, `test/main-smoke.test.mjs`; `game/main.js` only if a police car of a lot is told apart somewhere.

- Today they are props of the map (`patrol`): scenery. As the `car` and `moto` of the lots (`DRAWN`, `fromLots`), each becomes a real vehicle, the traffic's `police`, where it stands: "Robar" over it, locked and with its alarm as any parked one, the siren at its wheel, `patrol_car` when he drives off (four stars, a chase at once). One that has no room at its vehicle's own size, or no way out to a road, stays a prop.
- Taken, it is back the next day, as any of the lots.
- `patrol-moto` stays scenery: there is no drawing of Kino on one.
- [ ] Tests: as `test/parked.test.mjs` has for the lots (each has a way out, none on something solid, the grid people walk on does not change); smoke: "a patrol car at the station: alarm, off in it, four stars, siren". Commit: `feat: the patrol cars at the station can be stolen`
