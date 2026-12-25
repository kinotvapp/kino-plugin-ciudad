# Bogotá City (Kino Ciudad)

A game for [Kino](https://kinotvapp.github.io/kino-plugins/): a local HTML/canvas page (`game/`) that runs offline.

## Develop

```
# once: copy sdk/ (without sdk/test/) and contract.json into this folder
npm run build      # lists game/ and packs/ into kino-files.json (screen.web.index) with sizes and hashes
node sdk/validate.mjs .
npm run sign       # build + sign (v2): needs kino-author-key.pem (node sdk/seal.mjs --keygen) and your repo in package.json
npm run push       # install it on a device in plugin developer mode (adb); npm run push -- --watch re-pushes on every save
```

- `game/main.js` is the game, `game/kit/` the game kit (copied: the page has no network), `game/sprites/` your art. The neighbours and the police (of no real force) are drawn in parts (`tools/citizens/alto/`), each piece once into `people.png` and `people-dye.png` (the renderer dyes each look) by `python tools/make_citizens.py`.
- Every text goes through `t({ es, en })` so it shows in Spanish and English.

## Map data

The files of the centre of Bogotá in `tools/maps/` (`bogota_centro*`, `centro_bogota_osm.json`) come from OpenStreetMap: © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). They are for the map tools and are not part of the plugin.
