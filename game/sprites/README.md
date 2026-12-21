# Your sprites

Drop your own art here and load it in `game/main.js` with `loadAssets({ images: { name: "sprites/name.png" } })`.

- Formats that work: `png`, `webp`, `jpg`, `jpeg`, `gif`, `svg`. Audio: `ogg`, `mp3`, `wav`, `m4a`. Data: `json` (atlases).
- `kino.png` is the walk sheet: 5 columns (frame) x 8 rows (direction), 64 px cells.
- Use only letters, digits, `.`, `_` and `-` in file names. Each file up to 64 MB, 128 MB in total, 200 files.
- After adding or changing a file run `npm run build` so Kino learns its size and hash (never write them by hand).
