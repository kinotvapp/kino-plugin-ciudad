// Camera constants: narrow lens, raised so the ground shown at walking height matches a 60 degree view at 292.
// To zoom, change both: a narrower lens at the same height makes all bigger and leans the walls no more.
export const FOV_DEG = 28;
export const FOV = FOV_DEG * Math.PI / 180;
const raise = (z) => z * Math.tan(Math.PI / 6) / Math.tan(FOV / 2);
export const Z_WALK = raise(292), Z_RUN = 900, Z_DRIVE = 1000;
/** At the wheel the camera goes ahead of the car by what it drives in so many seconds. */
export const LEAD_S = 0.35;
export const KINO_SIZE = 32;
/** Sprite size that keeps Kino the same on screen as the camera rises. */
export const kinoDrawSize = (camZ) => KINO_SIZE * camZ / Z_WALK;
/** Traffic ring radii from the visible half-diagonal: cars are placed past the screen corner (body + shake + margin), kept 160 u beyond. */
export const placeRadius = (halfDiag) => halfDiag + 64;
export const keepRadius = (halfDiag) => placeRadius(halfDiag) + 160;
