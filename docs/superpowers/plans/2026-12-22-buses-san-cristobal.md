# San Cristóbal: crosswalks and the feeder's stops

Date: 2026-12-22. Found by the citizens' session with its path finder: the ring street has no crosswalk, and the nearest avenue
corner is 76 cells away in the median, 208 at worst.

- Three or four crosswalks on the ring street, one on each side, near the court and the corner shops, both ends on a sidewalk.
  Plates, houses and doors stay as they are. Check that cars stop for people there and nothing jams.
- A feeder bus. Stops near cells (382,179), (390,93), (364,188), (378,120), (361,191), (391,116), (385,68); fewer if two serve the
  same doors. It ends at a TransmiKino station.
- How every stop in the city is marked: a point object of type `stop` in the `transit` layer, at the cell where people wait, with
  `name` and the properties `kind` ("bus" | "transmikino") and `lines` (names joined by "|"). The shelter or sign beside it is a
  prop of its own and only a picture.
