# Day and night, and lamps that light up

Date: 2026-12-22. The owner: the picture must show the hour (dawn, midday, evening, night), the lamps must give light, and there
must be many more lamps. The hour comes from game/clock.mjs (session "Habitantes de la ciudad"): a day is 24 minutes of
play; a new game starts at 7:00.

## Look

| Hours | Light |
|---|---|
| 5:30-7:00 | dawn: from blue to pale rose; lamps go off one by one from 6:00 |
| 7:00-16:00 | day: as today, whitest at midday |
| 16:00-18:00 | warm, golden |
| 18:00-19:00 | dusk: orange to violet; lamps come on one by one from 17:45 |
| 19:00-5:30 | night: dark blue, about 35-40 % of the day's brightness, never so dark that Kino or people get lost |

Kino's screen face glows a little at night. Rain or cloud are for later.

## Lights at night

- Lamps of every kind (`lamp`, `lantern` with a warmer light, the light on San Cristóbal's `pole`), with a soft pool on the ground.
- Headlights and tail lights of cars, buses and motorbikes; shop signs and awnings; the police beacon, blinking blue and red;
  windows of some buildings and houses, on and off by the hour (few after midnight); traffic lights keep their colours;
  the runway's edge lights; the TransmiKino's stations.

## Many more lamps

- A street lamp every 7-8 cells along every street, on alternating sides, at the kerb: new prop variant that is NOT solid and leaves
  the sidewalk to the people. Avenues: double lamps on the median. Parks, plazas and footpaths: as today, closer together.
- La Candelaria: black lanterns on the façades every 4-5 cells. San Cristóbal: fewer lamps, some of them out, more light from windows and
  shops. Chicó: many, white. About 700-900 lamps in all; 15-30 on screen.

## How (cost first)

- topdown-gl.mjs draws the city as now. At night one more step: a small light map (a quarter of the screen's size) starts with the hour's
  colour, each light on screen is added as a soft round quad (one batch, one draw call), and the map is multiplied over the
  finished picture. By day the step is skipped, so the day costs nothing.
- Lights come from a grid by chunk; at most about 60 per frame, nearest first; no allocation per frame.
- Budget on the Redmi: 60 fps kept; the step under 1.5 ms. Measured before anything else is built on it.
- Traffic lights, the joystick and the HUD are drawn over it at full brightness.

## Who

This session: renderer, light list, lamps on the map. "Habitantes de la ciudad": the clock, what people do at night, windows by who is
at home, if they like.

## Measured on the Redmi (2026-12-22, feat/noche 1407592 with a fast clock)

| Hour | fps | p95 | draw | calls |
|---|---|---|---|---|
| day, walking | 60 | 19.5 ms | 0.4 ms | 10 |
| about 17:45 | 60 | 18.6 ms | 1.3 ms | 12 |
| night, plaza and busy corner | 60 | 18.4-18.9 ms | 1.2-1.3 ms | 12-14 |

No drop in resolution (scale 1). Not measured: hundreds of new lamps, La Candelaria, the avenues.
