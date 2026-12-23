# Voices that say nothing: the people babble as in The Sims

Asked by the owner on 2026-12-23: when characters talk it should sound as if they were talking, without real words.

- Made in code as the other sounds (no files, no downloads, no recordings): a bank of short syllables, played one after the other.
- **Who:** each person has always the same voice: men lower, women higher, the old lower and slower, a little different for each id. Kino has his own, for later.
- **How:** the text sets the length (about one syllable for each vowel group, 3 to 14), `?` ends rising, `!` is louder, higher and quicker, a comma or a full stop is a short breath.
  Moods: calm, angry (rough, quick, falling), scared (high, trembling, quick).
- **When:** while the line of somebody Kino talks to appears, and with each bubble of a fight. It stops when the talk is closed or the line is skipped. Two voices at most at once.
- **Where from:** panned and quieter with distance as the other street sounds; a talk is at the person. Under the punches, never over them. Off with the game's sound switch.
- Not now: Kino's own lines, goals, passers-by murmuring, the police's shout.

Parts: `game/voice.mjs` (the syllables' samples, the plan of a phrase and who speaks when; no DOM), its buffers in `game/sfx.mjs`; `main.js` says who talks.
