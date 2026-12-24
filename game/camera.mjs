// Camera constants: a narrow lens from high up. The fronts are drawn whole, so perspective only has to hint at a height: AWAY times
// as far with a lens that much narrower shows the same ground, and walls and doors stand straight. 1: as before the fronts.
// To zoom, change LENS: a narrower one at the same height makes all bigger and leans the walls no more.
const AWAY = 3.5, LENS = Math.tan(10.5 * Math.PI / 180);
export const FOV = 2 * Math.atan(LENS / AWAY);
export const FOV_DEG = FOV * 180 / Math.PI;
const WIDE = Math.tan(14 * Math.PI / 180); // of the lens it had when the traffic was tuned
export const Z_WALK = AWAY * 292 * Math.tan(Math.PI / 6) / WIDE, Z_RUN = AWAY * 900, Z_DRIVE = AWAY * 1300; // at the wheel he sees as far as before the lens was narrowed
/** The camera rests a little turned, the picture clockwise on screen (rad): corners and sides of the buildings show. What stands up
 *  stays upright on screen; the ground, the cars and the streets are seen turned (topdown-gl.mjs setCamera). */
export const TURNED = 7 * Math.PI / 180;
/** The city lives as far round as it would be seen from here: on foot further than the camera shows, or the same cars and people
 *  would crowd into the little that is seen. */
export const liveZ = (z) => Math.min(Z_DRIVE, z * WIDE / LENS);
/** At the wheel the camera goes ahead of the car by what it drives in so many seconds. */
export const LEAD_S = 0.35;
export const KINO_SIZE = 28.8; // his picture and everybody's, also when the camera goes up: else they grow beside the houses as he runs (owner)
/** No building is drawn with more floors (owner). Only drawn: the map keeps its own, on which the homes were settled. */
export const MOST_FLOORS = 2;
/** Traffic ring radii from the visible half-diagonal: cars are placed past the screen corner (body + shake + margin), kept 160 u beyond. */
export const placeRadius = (halfDiag) => halfDiag + 64;
export const keepRadius = (halfDiag) => placeRadius(halfDiag) + 160;
