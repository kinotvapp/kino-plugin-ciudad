# Kino Ciudad: sound, short design

Date: 2026-12-22. Status: approved in chat (owner chose the mix: TV sounds made in code, street sounds from files the
owner generated with an AI tool; owner liked "the car sounds when it passes next to Kino"; owner asked to watch the
size).

## Sounds

| Sound | Source | When |
|---|---|---|
| City ambience | file `latin_city_ambience_loop.mp3` | always while walking; volume follows how many cars are near |
| Car / bus / moto pass-by | files (`car_passby`, `diesel_bus_passby`, `motorcycle_125cc_passby`) | a car passes within ~3 tiles of Kino; panned left/right by side, louder when closer; playback rate slightly up while approaching and down while leaving (Doppler feel) |
| Horns (car, bus, moto) | files | a car blocked by Kino for > 1.5 s, or waiting in a queue > 8 s; at most one horn every 2 s overall, panned |
| Hard brake | `car_tires_hard_brake.mp3` | a car brakes hard near Kino (deceleration above normal braking, within ~4 tiles) |
| Kino footsteps | two single steps cut from `cartoon_concrete_footsteps.mp3` | on the walk cycle frames, alternating, quieter and faster when running |
| Hit "bzzt" | code | Kino is hit |
| TV static + CRT switch-off | code | Kino switches off |
| CRT switch-on | code | Kino reappears |
| Health blip | code | health refills to full |

## Size and memory (owner: "mira bien el tamaño")

- The originals stay in `tools/sounds/` (not shipped). A tool (ffmpeg) writes the shipped files to `game/sounds/`:
  mono, 22.05 kHz, ~48 kbps; pass-bys trimmed to ~3 s around the loudest moment; horns and brake trimmed of silence
  (bus horn ~1.5 s); footsteps two single steps of ~0.3 s.
- The ambience is NOT decoded into memory: it streams through the kit's music channel (`audio()` in
  `game/kit/audio.mjs`, a media element). Mono, ~32 kbps.
- Budget: shipped sound files <= 350 KB in total; decoded effects <= 1.5 MB (sum of duration x 22 050 x 4 bytes).
- At most 8 effects at once; the quietest/oldest is dropped.

## Reuse

The kit's `sound()` (engine.mjs) for the effect bank, mute persisted in kino.storage, pause/resume with the app;
`audio()` (audio.mjs) for the ambience stream, audio focus and volumes. Code-made sounds are written straight into the
bank's buffers. A "Sonido: sí / no" toggle on the title screen (t({es, en})).

## Approaches

(a) Mix (picked by the owner): code for TV sounds, files for street sounds. (b) All in code: street sounds sound like
toys. (c) All files: depends on more AI generations for the TV sounds, which code does well.
