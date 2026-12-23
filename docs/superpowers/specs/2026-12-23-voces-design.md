# Voices that say nothing: the people babble as in The Sims

Asked by the owner on 2026-12-23: when characters talk it should sound as if they were talking, without real words. Later that day: everybody who talks, in missions and with each other too; and no prepared sounds, but a text that goes in and its murmur that comes out, with the intonation, pitch, speed and size one wants.

- **Text to babble:** made on the fly from the text (no files, no recordings, no bank). The text is split into syllables (Spanish rules, simplified; what English needs; digits are read out, other signs are ignored).
  Each keeps its vowels, and its consonants become others of the same kind (m n ñ, b d g, p t k, l r, s ch f j), always the same for the same word: the mouth moves as it should and nothing is understood.
  Text in English (told by its words) loses the letters nobody says: "live" is one syllable.
- **As people talk:** short words lean on the next one and go quickly; stresses and the end of a clause are slow, its middle quicker, and no two phrases last or breathe quite alike. The pitch is one smooth line for the whole clause.
  A short word and the next are said in one breath, without a seam (5 syllables at most), and each vowel comes from the sound before and leans to the next. A long vowel trembles gently ("goool").
- **Stresses:** the stressed syllable (the written accent, else the Spanish rule) is longer, higher and louder. `,` `.` `...` are breaths, each longer than the one before; `?` ends rising, `!` is louder, higher and quicker, `...` dies away. The same text and voice: the same sound.
- **A voice is data:** `{ pitch, size, speed, rough, breath, lilt, gain }`, any value within limits; pitch, size and speed are independent. A mood (calm, angry, scared, happy) is a function over a voice, one line each: anger pushes (bright, hard starts, a little rough), fear trembles and breaks up at times, happiness smiles (a slightly smaller mouth).
- **Who:** each person has always the same voice: men lower, women higher and with a smaller mouth, the old lower, slower and breathier, a little different for each id. Kino has his own: a young man, bright, between a man's and a woman's.
- **When:** the line of somebody Kino talks to, the option Kino picks (700 ms at most, then the other answers), each bubble of a fight, goals, the police's shout, and couples who walk together chatting: a murmur without a text, by turns, at a third of the loudness. It stops when the talk is closed or the line is skipped: what is sounding fades out in 60 ms.
- **Who first:** two voices at most at once. A talk with Kino, then a fight, then goals and the police, then murmurs: a murmur takes nobody's place, and stops when somebody else speaks.
- **Where from:** panned and quieter with distance as the other street sounds; a talk is at the person. Under the punches, never over them: with the 8 sounds of the game taken, the babble is what goes. Off with the game's sound switch.
- **Cost:** one syllable a frame at most, made ahead; a breath is played when all of it is made, and on a slow phone who speaks hesitates rather than leave words out. About 0.25 ms a syllable on a desktop. The first ones cost far more, until the browser has compiled the code, so some are made in silence while nobody speaks yet.

Parts: `game/voice.mjs` (text to syllables, the tune, a syllable's samples, who speaks when; `renderPhrase` gives a whole phrase; no DOM), `playSamples` in `game/sfx.mjs`; `main.js` says who talks.
