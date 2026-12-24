// Camera constants: a narrow lens from high up, so that the walls lean little.
// To zoom, change the lens: a narrower one at the same height makes all bigger and leans the walls no more.
export const FOV_DEG = 21;
export const FOV = FOV_DEG * Math.PI / 180;
const WIDE = Math.tan(14 * Math.PI / 180); // of the lens it had when the traffic was tuned
export const Z_WALK = 292 * Math.tan(Math.PI / 6) / WIDE, Z_RUN = 900, Z_DRIVE = 1300; // at the wheel he sees as far as before the lens was narrowed
/** The city lives as far round as it would be seen from here: on foot further than the camera shows, or the same cars and people
 *  would crowd into the little that is seen. */
export const liveZ = (z) => Math.min(Z_DRIVE, z * WIDE / Math.tan(FOV / 2));
/** At the wheel the camera goes ahead of the car by what it drives in so many seconds. */
export const LEAD_S = 0.35;
export const KINO_SIZE = 28.8; // his picture and everybody's, also when the camera goes up: else they grow beside the houses as he runs (owner)
/** Traffic ring radii from the visible half-diagonal: cars are placed past the screen corner (body + shake + margin), kept 160 u beyond. */
export const placeRadius = (halfDiag) => halfDiag + 64;
export const keepRadius = (halfDiag) => placeRadius(halfDiag) + 160;
