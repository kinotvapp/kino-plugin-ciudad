# Final fix report
Changes: tools/make_city.mjs gidOf now returns tile id + 1 (comment line 2 fixed); game/main.js comment rewritten as safety net; new test in test/city-map.test.mjs (ring floors===2, max floors 8, no 1-floor building) via loadTiled; city.tmj regenerated; npm run build (kino-files.json, kino-plugin.json).
RED: `node --test test/city-map.test.mjs` before fix -> "✖ building floors match the design" (1 fail).
GREEN: same command after fix -> 11 pass, 0 fail. npm test -> 147 pass, 0 fail. npm run build -> 42 files listed.
New floors histogram: {"2":2472,"3":1874,"4":521,"5":329,"6":249,"7":127,"8":9}
