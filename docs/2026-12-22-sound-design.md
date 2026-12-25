# Kino Ciudad: sound, short design

Date: 2026-12-22. Status: approved in chat (owner chose the mix: TV sounds made in code, street sounds from files the
owner generated with an AI tool; owner liked "the car sounds when it passes next to Kino"; owner asked to watch the
size).

## Sounds

| Sound | Source | When |
|---|---|---|
| City ambience | file `latin_city_ambience_loop.mp3` | always while walking; volume follows how many cars are near |
| Car / bus / moto pass-by | files (`car_passby`, `diesel_bus_passby`, the motorbike: the car's, 1.45 times as high) | a car passes within ~3 tiles of Kino; panned left/right by side, louder when closer; playback rate slightly up while approaching and down while leaving (Doppler feel) |
| Horns (car, bus, moto) | files | a car blocked by Kino for > 1.5 s, or waiting in a queue > 8 s; at most one horn every 2 s overall, panned |
| Hard brake | `car_tires_hard_brake.mp3` | a car brakes hard near Kino (deceleration above normal braking, within ~4 tiles) |
| Kino footsteps | two single steps cut from `cartoon_concrete_footsteps.mp3` | on the walk cycle frames, alternating, quieter and faster when running |
| Hit "bzzt" | code | Kino is hit |
| TV static + CRT switch-off | code | Kino switches off |
| CRT switch-on | code | Kino reappears |
| Health blip | code | health refills to full |

## Size and memory (owner: "mira bien el tamaño")

- The originals stay in `tools/sounds/` (not shipped). A tool (ffmpeg) writes the files to `tools/sounds/made/`, and `tools/pack_sounds.mjs` joins them into the one shipped file, `game/sounds/pack.bin` (Kino takes 200 files a game at most):
  mono, 22.05 kHz, ~48 kbps; pass-bys trimmed to ~3 s around the loudest moment; horns and brake trimmed of silence
  (bus horn ~1.5 s); footsteps two single steps of ~0.3 s.
- The ambience is a seamless ~12 s mono loop (the end crossfaded into the start), 22.05 kHz, ~48 kbps, decoded into the
  bank like the effects and played as a looping buffer source with its own gain (see Ruling). No media element.
- Budget: shipped sound files <= 350 KB in total; decoded total (effects, ambience, the code-made TV sounds and a park's leaves) <= 4 MB
  (sum of duration x 22 050 x 4 bytes; the AudioContext is created at 22.05 kHz).
- At most 8 effects at once; the quietest/oldest is dropped.

## Reuse

The kit's `sound()` (engine.mjs) for the bank (effects and ambience), mute persisted in kino.storage, pause/resume with
the app. Code-made sounds are written straight into the bank's buffers. `game/sfx.mjs` handles audio focus itself. A "Sonido: sí / no" toggle on the title screen (t({es, en})).

## Ruling (2026-12-22): no media element for the ambience

On the Redmi the first build was silent: `ctx:running`, every buffer decoded, the ambience element paused, focus `loss`,
and Android showed no active audio track. Kino requests GAME audio focus when the screen starts
(`WebScreenHost.kt` `syncAudioFocus`, `WebAudioFocus.kt`). The page's own `<audio>` makes Chromium request media focus,
which takes the focus from Kino's request (AUDIOFOCUS_LOSS, permanent). Kino forwards `loss`, and the kit's `audio()`
pauses the music until a `gain` that never comes. So the ambience no longer uses a media element: it is a decoded loop
(~12 s, 22.05 kHz), and the decoded budget goes from 1.5 MB to 2.5 MB. `sfx.mjs` follows Kino's focus events:
`loss`/`transient` suspend the AudioContext until `gain` or the next touch, `duck` lowers the master gain to 0.3.

## Approaches

(a) Mix (picked by the owner): code for TV sounds, files for street sounds. (b) All in code: street sounds sound like
toys. (c) All files: depends on more AI generations for the TV sounds, which code does well.
