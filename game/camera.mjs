// Camera constants: narrow lens, raised so the ground shown matches the old 60 degree view at heights 380/600.
export const FOV_DEG = 36;
export const FOV = FOV_DEG * Math.PI / 180;
const raise = (z) => z * Math.tan(Math.PI / 6) / Math.tan(FOV / 2);
export const Z_WALK = raise(380), Z_RUN = raise(600);
