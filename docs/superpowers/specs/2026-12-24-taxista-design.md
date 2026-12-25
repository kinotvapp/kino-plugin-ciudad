# Working as a taxi driver

Asked for and approved by the owner in chat on 2026-12-24. Built after the stealing of cars, on the same branch.

**Why:** a stolen taxi is only one more car. He wants to work with it: people hail him, he takes them where they are going against the clock, and is paid by how well he drove.

**What the player gets**
0. Only if he wants to (his words: "not compulsory"): at the wheel of a taxi a button, "Trabajar" / "Work", off when he gets in. Off, it is a car like any other; put off with somebody in it, that ride is finished and nobody else calls.
1. With it on and nobody in the taxi, now and then somebody on the pavement ahead holds out an arm and calls "¡Taxi!", with a gold mark over them: that is whom to pick up. Driving on costs nothing.
2. He stops beside them; they get in, say where they are going, an arrow leads there and the clock starts. The time goes by the distance.
3. There, stopped, they pay and get out: on time the whole fare and a tip; late, half; a tenth less for each hard knock; at the fifth they get out frightened and pay nothing.
4. The taxi he drives takes three times the knocks of another car (the owner: first "not so easily", then "three times").
5. They are real neighbours, and remember it: a good ride or a bad one moves how they feel about him.
6. With the police after him nobody hails him, and whoever is in the car gets out as soon as it stops, without paying.

**Approaches:** (A) one module for the whole ride (`taxi.mjs`: who hails, the ride, the money, its drawing), wired by `main.js`: **picked**; (B) as missions of `story.mjs`: they are written one by one and kept in the saved game, and a ride is neither; (C) a job at a taxi rank with a boss and hours: more than he asked for.

**Numbers (mine, for him to correct):** fare 4.000 and 1.200 more for each 10 cells, to the nearest 500; tip a quarter of it; time 15 s and what the way takes at 80 u/s; rides of 40 to 110 cells; a call every 8 to 14 s.

**Not now:** taxi ranks, two passengers, night rates, a licence, being told it is a stolen one. When the map of `feat/mapa` has its guide to a place, the arrow gives way to it.
