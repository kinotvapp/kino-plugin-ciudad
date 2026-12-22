# Street stalls

Date: 2026-12-22. The owner (told to the session "Habitantes de la ciudad"): several street stalls where citizens work, mostly in the
Centro; ice cream sellers in the parks; people working in the restaurants. After the avenues and La Candelaria.

- 35-45 stalls: about half in the Centro (Plaza de Bolívar, the plaza of Lourdes, busy corners of Caracas and El Dorado, by
  TransmiKino stations), ice cream, wafers and sweets in the parks and by Chicó's lake, some in Restrepo, Chapinero, San Cristóbal
  (empanadas, arepas) and later at the airport's door. None on a one-cell sidewalk.
- Prop type "stall": `sells` ("ice-cream", "arepas", "wafers", "fruit", "coffee", "empanadas", "sweets", "flowers"), `seller` "n" | "s" | "e" | "w" =
  side of the free cell where the seller stands; one free cell for buyers on the other side; both walkable or beside a walkable
  cell as the citizens' side needs. Fixed for good, like homes: people work there.
- Prices: PRICES.stall in game/prices.mjs. Kino buys there too (a little battery back).
- Art: tools/props/stalls-sheet.png from the owner, 4 x 2 in the order above.
- Room: props.png and the atlas are full. Before cutting this sheet, repack: a prop up to about 34 units wide needs only 60 px, a
  quarter of a cell, and still has the sharpness of a tree (120 px for 64 units). That frees about 50 cells without a larger
  texture. props.mjs is generated, so nothing else changes.
