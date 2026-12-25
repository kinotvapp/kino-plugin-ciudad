# Inside Kino the game installs in a moment and downloads the city while the story is told

**Asked by the owner (2026-12-25):** "Cuando instala como plugin se demora mucho […] Que sea así como la web: que ingresa y muestra los slides del principio y después aparece el loading para descargar."

## Why it is slow
Kino downloads every file of `kino-files.json` one after another before the game can be opened: 189 files, 14.9 MB. Measured on a fast
line: 158 code files 24.0 s, the other 31 files 9.0 s; all of them eight at a time 4.4 s. It is the number of files, not the weight.

## What it becomes
Kino has downloads of their own for a game (`screen.web.packs`, `kino.packs`; every Kino that accepts this game has them: `.tmj` needs 1.1.0).

| Part | What | When |
|---|---|---|
| installed | `game/index.html`, `game/intro/*.webp` (7 files) | on installing and updating |
| pack `juego` | `main.js`: all the code in one file (esbuild) | right after installing (`prefetch: "always"`), or when the page asks |
| pack `arte` | `sprites/`, `assets/`, `sounds/` as they are in `game/` | the same |

- A pack whose files did not change is kept by Kino over an update: a new version brings one code file, not everything.
- Both together are under 32 MB, so Kino downloads them on any network without asking.
- `game/` stays the source and what the web serves. `packs/` is made from it by `tools/build-kino.mjs` when a version is published; between
  versions it is the last published one, and nothing reads it.

## The page inside Kino
1. The story starts at once (its pictures are installed). Seen before and `arte` at hand: straight to the title, as today.
2. Meanwhile it asks for the packs that are not ready and shows "Descargando la ciudad…" with the bar, by bytes over both.
3. Ready: `globalThis.ciudadArt = "/packs/arte/"`, `/packs/juego/main.js` runs, "Armando la ciudad…" with the bar as today.
4. No network: "Esperando internet…". Failed: a message, and a tap tries again.
5. A copy without packs (a push while developing): `main.js` beside the page, as today. In a browser nothing changes.

## Approaches
- **Packs + one code file** (this one): no change to Kino, works for whoever has it today.
- Kino downloading several files at a time: helps every game, but only with the next Kino, and the game still cannot be opened meanwhile. A later step.
- Only the art in a pack: the code's 158 files are most of the wait.
