// Where Kino is out of the sight of everybody, in one place (pure): police.mjs, patrol.mjs and the drawing ask here. A film hides him; a shop only
// while somebody wants him, and only one with an inside, a door to go in by (shopping.inside): never a stall, a cart, a pump nor the outdoor gym.

/** Does anybody want him: stars, or somebody on the way or after him? police: { heat, state }. */
export const wanted = (police) => police.heat > 0 || police.state !== "calm";
/** Is he gone into a building? movies: { away }; shopping: { inside }, the place of the panel he is at, or null. */
export const indoors = (movies, shopping, police) => movies.away || (!!shopping.inside && wanted(police));
/** Does nobody see him: indoors, or on the TransmiKino (ride: { away }). */
export const hidden = (ride, movies, shopping, police) => ride.away || indoors(movies, shopping, police);
/** May he go in to lose them? Not under the eyes of those who chase him. officer: one on foot right by him; patrol: a police car near that sees him. */
export const mayEnter = (police, officer, patrol) => police.state !== "chase" || !(officer || patrol);
/** What is said when he may not. */
export const SEEN = Object.freeze({ es: "Lo están viendo: piérdalos primero", en: "They can see you: lose them first" });
/** So near, in cells, an officer on foot or a police car keeps him out. */
export const NEAR = Object.freeze({ officer: 3, patrol: 4 });
