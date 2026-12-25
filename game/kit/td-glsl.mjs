// The shaders of topdown-gl.mjs (MIT, no dependencies). World: x right, y down the screen, z up; normals the same way.
// Frame: heights (how high the sun's ray passes over each point of the ground), soft (that, blurred by how high it is), lamps
// (the lights alone, halved), then the city and the sprites, two programs that share LIGHT.
import { SEEN_HIGH } from "./td-math.mjs";
import { FACING, FRONT, FRONT_EAST, FRONT_SIDE, FRONT_WEST, UP } from "./td-mesh.mjs";

// The facing the renderer gives the trees, posts and other single pictures that stand up from the ground (markStanding): lit as
// what is flat, never moved off their foot.
export const STANDS = 9;
/** The facing of a business's sign on its front (shops.mjs): before every floor of the wall, always in the light. */
export const SIGN = 13;

export const HIGH = 320; // the height that the maps' 1.0 stands for
export const UNDER_W = 1.6, UNDER_L = 1.28; // the soft shadow under a car, in its own widths and lengths
export const TURNS = 256; // the steps of a turn that a vehicle's shade tells
export const LAMP_RANGE = 4; // the lamps' map holds their light divided by this: from 0 to it
export const DYE_ROWS = 256; // of the people's colour table, four colours a row
export const PAINT_SLOTS = 32; // of the vehicles' colours, none among them
const GABLE = 0.8; // rise over run of a sloped roof, for its normal: the vertices do not carry it

const HEAD = `precision mediump float;
#ifdef GL_FRAGMENT_PRECISION_HIGH
#define P highp
#else
#define P mediump
#endif
`;

// What the city and the sprites share: the hour's sun and sky, the shadows' map, the lamps' map.
const LIGHT = `const vec3 LUM = vec3(0.3, 0.6, 0.1);
uniform sampler2D uSoft; // R: covered from the sun by what stands, G: by what moves, B: how shut in, A: the height of what stands
uniform sampler2D uLamps;
uniform vec3 uTo, uSun, uSky;
uniform P vec4 uMap; // the shadows' map over the ground: its corner, one over its size
uniform P vec2 uShift; // the sun's shift over the ground per unit of height
uniform float uCast; // how much of a cast shadow there is
uniform P vec2 uScreen; // one over the canvas
vec4 softAt(P vec2 g) { // outside the map everything is lit
  P vec2 at = (g - uMap.xy) * uMap.zw;
  vec2 in_ = step(vec2(0.0), at) * step(at, vec2(1.0));
  return texture2D(uSoft, at) * (in_.x * in_.y);
}
vec3 light(vec3 n, float sunlit, float open, vec3 lamps) {
  float d = min(max(dot(n, uTo), 0.0) / max(uTo.z, 0.3), 2.2);
  // the last: what the sunlit street gives back to what stands
  return uSky * open * (0.74 + 0.26 * n.z) + uSun * (d * sunlit + 0.12 * (1.0 - n.z)) + lamps;
}
vec3 soften(vec3 l) { return l / (1.0 + 0.35 * max(l.r, max(l.g, l.b))); } // or lamps together burn the ground white
// The glow of the air round a lamp, never so bright that its hue is lost.
vec3 air(vec3 l) { vec3 g = 0.10 * l * l; return g * min(1.0, 0.55 / max(max(g.r, max(g.g, g.b)), 0.001)); }
vec3 graded(vec3 c) { return mix(c, 1.0 - 0.25 * exp(-4.0 * (c - 0.75)), step(0.75, c)); }
`;

// Points spread evenly over a disc of radius 1 (a golden-angle spiral), written out: no arrays nor trigonometry per pixel.
const disc = (n, turn, line) => Array.from({ length: n }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / n), a = i * 2.39996 + turn;
  return line(`vec2(${(r * Math.cos(a)).toFixed(4)}, ${(r * Math.sin(a)).toFixed(4)})`);
}).join("\n");
export const CITY_VERT = `attribute vec3 aPos;
attribute vec2 aUv;
attribute float aShade;
uniform mat4 uVP;
uniform float uGround; // not 0: a u over 1 is the ground's texture, at u - 1. 1: its surfaces, 2: the marks on them
varying vec4 vUv; // uv, the piece's own shade, uGround
varying vec3 vWorld; // the true place, whatever is drawn
varying vec3 vN, vT, vB; // the facing's normal, and which way its picture's x and y run (td-mesh.mjs's flat, side and slope)
varying vec3 vTrue; // and where that place would be on the screen (x, y, w): the lamps' map is made of true places
varying vec2 vAt; // where it is drawn on the ground's plane
uniform vec2 uTurn; // the picture turned: its sine and 1 - its cosine; (0, 0): not
void main() {
  float up = floor(aShade / ${UP}.0) / 4.0, sh = aShade - ${4 * UP}.0 * up; // how far up the screen it is drawn (td-mesh.mjs)
  float facing = max(0.0, floor(sh / ${FACING}.0)), ground = uGround > 0.5 ? step(1.0, aUv.x) : 0.0;
  vUv = vec4(aUv.x - ground, aUv.y, sh - ${FACING}.0 * facing, uGround * ground);
  bool sign = abs(facing - ${SIGN}.0) < 0.5, front = !sign && facing > ${FRONT}.0 - 0.5;
  // a front's depth: under the people's heads, its boxes over its wall; so is the ground floor of an east side (seen when the
  // picture is turned), and a west side, seen from behind, lies under both
  bool east = abs(facing - ${FRONT_EAST}.0) < 0.5, west = abs(facing - ${FRONT_WEST}.0) < 0.5;
  float deep = west ? 0.9 + 0.001 * aPos.z : front ? 1.2 + 0.06 * aPos.z + (facing > ${FRONT}.0 + 0.5 && !east ? 0.15 : 0.0) : aPos.z;
  bool stands = abs(facing - ${STANDS}.0) < 0.5;
  if (front) facing = east ? 6.0 : west ? 8.0 : abs(facing - ${FRONT_SIDE}.0) < 0.5 ? 0.0 : 7.0; // lit as its own wall, or as what is flat
  if (sign || stands) facing = 0.0;
  if (sign) { vUv.w = -1.0; deep = aPos.z + 10.0; }
  float side = mod(facing - 1.0, 4.0); // n, e, s, w
  vec2 d = side < 0.5 ? vec2(0.0, -1.0) : side < 1.5 ? vec2(1.0, 0.0) : side < 2.5 ? vec2(0.0, 1.0) : vec2(-1.0, 0.0);
  if (facing < 0.5) { vN = vec3(0.0, 0.0, 1.0); vT = vec3(1.0, 0.0, 0.0); vB = vec3(0.0, 1.0, 0.0); }
  else if (facing > 4.5) { vN = vec3(d, 0.0); vT = vec3(-d.y, d.x, 0.0); vB = vec3(0.0, 0.0, -1.0); }
  else {
    vN = normalize(vec3(d * ${GABLE}, 1.0)); vT = vec3(abs(d.y), abs(d.x), 0.0);
    vB = normalize(vec3(abs(d.x), abs(d.y), -(d.x + d.y) * ${GABLE}));
  }
  vWorld = aPos;
  // What is built rises up the screen, which the turned picture has a little to the west of north. Of what stands, up is how high
  // over its foot the vertex is drawn: that is turned back, and the foot goes with the ground.
  vec3 p = stands ? vec3(aPos.x - up * uTurn.x, aPos.y + up * uTurn.y, aPos.z) : vec3(aPos.x - up * uTurn.x, aPos.y - up * (1.0 - uTurn.y), min(aPos.z, ${SEEN_HIGH}.0));
  vTrue = (uVP * vec4(stands ? vec3(p.xy, aPos.z) : aPos, 1.0)).xyw; // the lamps are where a post is drawn
  vAt = p.xy;
  gl_Position = uVP * vec4(p, 1.0);
  if (!stands) {
    vec4 d = uVP * vec4(p.xy, deep, 1.0);
    gl_Position.z = d.z / d.w * gl_Position.w;
  }
}`;

export const CITY_FRAG = `${HEAD}
varying P vec4 vUv;
varying P vec3 vWorld;
varying vec3 vN, vT, vB;
varying P vec3 vTrue;
uniform sampler2D uTex, uGroundTex, uNormals, uGroundNormals; // a normal sheet: R, G the normal along the picture, B how it mirrors
${LIGHT}
uniform vec3 uZenith, uHorizon;
uniform P vec3 uEye;
uniform P vec2 uPx; // 6 pixels of the canvas
uniform P float uTime;
uniform float uLit;
uniform sampler2D uRipple; // td-water.mjs
vec2 ripple(P vec2 at) { return (texture2D(uRipple, at).rg * 255.0 - 128.0) / 127.0; }
uniform P float uDown; // the lamps' map up the screen, per world unit of ground
varying P vec2 vAt;
uniform P vec2 uSide; // and its west and east ends: past them stand buildings with no street behind
uniform P vec4 uSee; // the window round Kino: x, y of his feet, how far south it opens, its scale (0: shut)
float two(vec2 p) { return 2.0 * abs(p.x - p.y) + p.y; } // a 2x2 ordered dither, 0 to 3
// the lamps' light comes from where their map brightens
vec3 lampsOn(vec3 n, vec2 at, float z, out vec3 glow) { // glow: unsoftened, for the air round a bulb
  vec4 l = texture2D(uLamps, at); float c = dot(l.rgb, LUM);
  vec2 to = vec2(dot(texture2D(uLamps, at + vec2(uPx.x, 0.0)).rgb, LUM) - c, c - dot(texture2D(uLamps, at + vec2(0.0, uPx.y)).rgb, LUM));
  // a pool brightens gently: a steeper rise is a shadow's edge, which would speckle with the ground's grain
  float k = clamp(1.0 + 9.0 * dot(n.xy, clamp(to / (c + 0.02), -0.06, 0.06)), 0.35, 1.9), up = smoothstep(24.0, 56.0, z);
  k *= mix(1.0, clamp(l.a / (c + 0.002), 0.0, 1.0), up);
  glow = ${LAMP_RANGE}.0 * l.rgb * k;
  return soften(${LAMP_RANGE}.0 * l.rgb) * k;
}
float over(float h, float t) { return smoothstep(t, t + ${5 / HIGH}, h); }
void main() {
  bool mark = vUv.w > 1.5, onGround = vUv.w > 0.5;
  // what is lifted from south of him is cut open round him, dithered at its rim
  if (uSee.w > 0.0 && !onGround && vWorld.y - vAt.y > 0.5 && vWorld.y > uSee.y && vAt.y < uSee.z && vAt.x > uSide.x && vAt.x < uSide.y) {
    float k = length((vAt - vec2(uSee.x, uSee.y - 14.0)) / (vec2(150.0, 70.0) * uSee.w));
    vec2 f = floor(gl_FragCoord.xy);
    if (k < 0.97 + 0.03 * (4.0 * two(mod(f, 2.0)) + two(mod(floor(f / 2.0), 2.0)) + 0.5) / 16.0) discard;
  }
  vec4 c, m;
  if (onGround) { c = texture2D(uGroundTex, vUv.xy); m = texture2D(uGroundNormals, vUv.xy); }
  else { c = texture2D(uTex, vUv.xy); m = texture2D(uNormals, vUv.xy); }
  if (!mark && c.a < 0.5) discard;
  // a mark is premultiplied, and its shade is how much of it shows
  vec3 base = mark ? c.rgb / max(c.a, 0.004) : c.rgb * vUv.z;
  vec2 xy = (m.rg * 255.0 - 128.0) / 127.0;
  float gloss = m.b;
  vec3 n = normalize(vT * xy.x + vB * xy.y + vN * sqrt(max(0.0, 1.0 - dot(xy, xy))));
  bool water = gloss > 0.97;
  float still = onGround && !water ? smoothstep(0.75, 0.87, gloss) : 0.0; // a puddle
  base *= 1.0 - 0.4 * still;
  vec2 slope = vec2(0.0); // of the ripples: a lake's, and a puddle's much flatter
  if (water || still > 0.0) {
    P vec2 p = vWorld.xy;
    slope = 0.6 * ripple(p / 96.0 + uTime * vec2(0.010, 0.006)) + 0.4 * ripple(p / 41.0 + uTime * vec2(-0.013, 0.009));
    slope *= water ? 0.30 : 0.06 * still;
    n = water ? normalize(vec3(-slope, 1.0)) : normalize(n - vec3(slope, 0.0));
  }
  // walls and slopes look a little out of themselves, or they would shade themselves in stripes
  P vec2 g = vWorld.xy + vN.xy * 1.5 + vWorld.z * uShift;
  vec4 s = softAt(g);
  float cover;
  if (vWorld.z < 2.0) cover = max(s.r, s.g);
  else { // the soft map is of the ground: up here the height of what stands is compared with the pixel's own
    float t = (vWorld.z + 2.0) / ${HIGH}.0;
    cover = 0.0;
    // four readings, not eight: a phone makes them for every pixel of the city, whatever the branch, and they were a third of its frame
${disc(4, 0, (at) => `    cover += over(softAt(g + ${at} * 3.0).a, t);`)}
    cover /= 4.0;
  }
  bool sign = vUv.w < -0.5, faced = vN.y > 0.5 && vN.z < 0.5; // faced: a front, which is drawn as seen from the south
  float sunlit = sign ? 1.0 : 1.0 - uCast * cover;
  float open = 1.0 - 0.55 * softAt(vWorld.xy).b * clamp(1.0 - vWorld.z / 14.0, 0.0, 1.0);
  P vec2 at = vTrue.xy / vTrue.z * 0.5 + 0.5; // where the lamps' map has this place, however far north it is drawn
  vec3 glow, lamps;
  if (faced) { // all of a front stands on one line of the lamps' map, which would streak it up to the roof: the higher, the further out
    // on the pavement its light is read, blurred along the wall and fainter
    at.y -= uDown * (3.0 + 0.4 * min(vWorld.z, 64.0));
    vec3 l = vec3(0.0);
${[-3, -2, -1, 0, 1, 2, 3].map((i) => `    l += texture2D(uLamps, at + vec2(${(1.5 * i).toFixed(1)} * uPx.x, 0.0)).rgb;`).join("\n")}
    float fall = 1.0 - 0.6 * smoothstep(8.0, 72.0, vWorld.z);
    glow = ${LAMP_RANGE}.0 / 7.0 * l * fall;
    lamps = soften(${LAMP_RANGE}.0 / 7.0 * l) * fall;
  } else lamps = lampsOn(n, at, vWorld.z, glow);
  // The sun is always north of the fronts: the sunlit street before them gives back enough to tell their colours.
  vec3 col = base * (light(n, sunlit, open, lamps) + (faced ? 0.42 * uSun : vec3(0.0))) + air(glow);
  if (sign) col = max(col, 0.7 * base); // lit from inside at night
  // A window's number comes from its cell and its floor, a little inside its wall.
  P vec3 w = (vWorld - vec3(vN.xy * 4.0, 0.0)) / 32.0;
  P vec3 p = fract(floor(w) * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  float k = fract((p.x + p.y) * p.z), warm = fract((p.y + p.z) * p.x);
  if (gloss > 0.01) {
    P vec3 v = normalize(uEye - vWorld);
    if (faced) v = normalize(v + vec3(0.0, 1.0, 0.0)); // or from straight above every pane and bar would be a mirror
    if (dot(n, uTo) > 0.0) {
      float at_ = max(dot(n, normalize(uTo + v)), 0.0);
      col += uSun * sunlit * (water ? 0.8 * pow(at_, 400.0) : gloss * 1.5 * pow(at_, mix(12.0, 160.0, gloss)));
    }
    if (gloss > 0.5) {
      float z = reflect(-v, n).z, fresnel = pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 5.0);
      vec3 sky = mix(uHorizon, uZenith, clamp(z, 0.0, 1.0));
      vec2 bent = at + n.xy * vec2(4.0, -4.0) * uPx;
      if (water || still > 0.0) { // a flat mirror sees only high sky
        float f = water ? 0.30 : mix(smoothstep(0.5, 0.8, gloss) * 0.08, 0.34, still);
        float high = water ? smoothstep(0.72, 1.0, z) : clamp(5.0 * z - 4.0, 0.0, 1.0);
        col = mix(col, mix(uHorizon, uZenith, high), f + (1.0 - f) * fresnel);
      } else if (!onGround && vN.z < 0.5 && gloss > 0.75 && gloss < 0.85) { // a window: darker to its sill, no two alike
        col = mix(col, sky * mix(0.45, 1.0, fract(w.z)) * (0.6 + 0.4 * k), 0.5);
      } else col = mix(col, sky, smoothstep(0.5, 0.8, gloss) * (0.08 + 0.92 * fresnel));
      if (water) { // a shore lamp leaves a broken streak below it: what is under it on the screen looks up the map at it
        // uDown is per unit down the screen; across, the same unit is as much by the screen's shape
        vec2 broken = at + slope * vec2(7.0 * uDown * uScreen.x / uScreen.y, -7.0 * uDown);
        vec3 l = texture2D(uLamps, broken).rgb + texture2D(uLamps, broken + vec2(0.0, 12.0 * uDown)).rgb + texture2D(uLamps, broken + vec2(0.0, 26.0 * uDown)).rgb;
        col += 1.3 * ${LAMP_RANGE}.0 / 3.0 * l;
      } else {
        vec3 l = ${LAMP_RANGE}.0 * texture2D(uLamps, bent).rgb;
        col += mix(0.5 * gloss, 0.35, still) * l * l;
      }
    }
  }
  // Lit windows, from the second floor up: the glass of the atlas has alpha 0.8.
  if (uLit > 0.0 && !onGround && vN.z < 0.5 && vWorld.z >= 32.0 && c.a > 0.7 && c.a < 0.9) {
    if (k < uLit) { // a room, not a patch: some dimmer, the lamp by the ceiling, curtains in folds, and what the glass itself shows
      float room = 0.55 + 0.5 * fract(37.0 * warm + k), lamp = mix(0.45, 1.05, smoothstep(0.15, 0.85, fract(w.z)));
      float folds = 0.84 + 0.16 * sin(6.2832 * (5.0 * (w.x + w.y) + warm)), seen = clamp(0.45 + 4.0 * dot(c.rgb, LUM), 0.55, 1.2);
      col += mix(vec3(0.85, 0.52, 0.2), vec3(0.8, 0.68, 0.46), warm) * room * lamp * folds * seen * smoothstep(0.7, 0.75, c.a) * smoothstep(0.9, 0.85, c.a);
    }
  }
  float a = mark ? c.a * vUv.z : 1.0;
  gl_FragColor = vec4(graded(col) * a, a);
}`;

export const SPRITE_VERT = `attribute vec3 aPos;
attribute vec2 aUv;
attribute float aShade;
uniform mat4 uVP;
uniform vec3 uHalf; // half way between the sun and the eye, which looks straight down
uniform vec4 uPaint[${PAINT_SLOTS}]; // the vehicles' colours; the first: none
varying vec2 vUv;
varying float vShade;
varying vec3 vWorld;
varying vec3 vShine; // of a vehicle, uHalf as its drawing sees it: x to its right, y to its rear. z 0: not one
varying vec4 vPaint; // of a painted one, its colour; a 0: not one
void main() {
  float paint = floor((8.0 - aShade) / 4096.0); // of a painted vehicle: 4096 under its shade for each step of its colour
  float shade = aShade + 4096.0 * paint;
  vPaint = uPaint[int(paint)];
  vShine = vec3(0.0);
  if (shade < -999.0) { // a vehicle: -1000 - 8 * its turn - its shade
    float k = -shade - 1000.0, turn = floor(k / 8.0), a = turn * ${(2 * Math.PI) / TURNS}, c = cos(a), s = sin(a);
    shade = k - 8.0 * turn;
    vShine = vec3(c * uHalf.x + s * uHalf.y, c * uHalf.y - s * uHalf.x, uHalf.z);
  }
  vUv = aUv; vShade = shade; vWorld = aPos;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

export const SPRITE_FRAG = `${HEAD}
varying P vec2 vUv; // 16 bits would tell only half of a 2048 px texture's columns apart
varying float vShade;
varying P vec3 vWorld;
varying vec3 vShine;
varying vec4 vPaint;
uniform sampler2D uTex;
uniform sampler2D uDye; // the people's: how much of each of its four colours a pixel shows
uniform sampler2D uColours; // and the colours, a row each look
uniform sampler2D uShine; // the vehicles': normal across, normal along, gloss
uniform vec3 uGlint; // the sun's light on their paint
uniform vec3 uSheen; // and the sky's
uniform vec3 uZenith, uHorizon; // these and the next, CITY_FRAG's, for a door's pieces (front)
uniform P vec3 uEye;
uniform P vec2 uPx, uTurn;
uniform P float uDown;
uniform sampler2D uNormals; // the atlas's
uniform P float uStand; // not 0: who is drawn now is shaded from the sun no further north than this (somebody in a doorway)
uniform float uRoom; // and the light of a room on them by night, 0 to 1
${LIGHT}
float bayer(vec2 p) { p = mod(floor(p), 2.0); return 2.0 * abs(p.x - p.y) + p.y; } // 0 to 3
vec4 colour(float k, float row) { return texture2D(uColours, vec2(0.125 + 0.25 * k, (row + 0.5) / ${DYE_ROWS}.0)); }
// w of a colour under the pixel's light: a very light one (its alpha) is shaded deeper, to keep its folds.
vec3 lit(float w, vec4 k, float light) { return w * pow(light, 0.8 * k.a) * k.rgb; }
// What the hour, the shade of what stands (never their own) and the lamps give who is here. Never so little that they are lost.
vec3 scene(out float sunlit, out vec3 lamps) {
  sunlit = 1.0 - uCast * softAt(vec2(vWorld.x, max(vWorld.y, uStand)) + vWorld.z * uShift).r;
  lamps = ${LAMP_RANGE}.0 * texture2D(uLamps, gl_FragCoord.xy * uScreen).rgb + uRoom * vec3(0.5, 0.36, 0.2);
  return max(light(vec3(0.0, 0.0, 1.0), sunlit, 1.0, soften(lamps)), vec3(0.44, 0.47, 0.60));
}
// A door's piece of its front (doors.mjs), lit as CITY_FRAG lights a south face, or it would show as a patch on it: its normals,
// shadows, lamps and glass. Its true place: z high (1.6 over it in the vertex), its foot on the wall's line, about 1.4 z up the screen.
vec3 front(vec3 base) {
  vec4 m = texture2D(uNormals, vUv);
  vec2 xy = (m.rg * 255.0 - 128.0) / 127.0;
  float gloss = m.b, z = max(0.0, vWorld.z - 1.6), up = 1.4 * z;
  vec3 n = normalize(vec3(-xy.x, sqrt(max(0.0, 1.0 - dot(xy, xy))), -xy.y));
  P vec3 at3 = vec3(vWorld.x + up * uTurn.x, floor((vWorld.y + up * (1.0 - uTurn.y)) / 32.0 + 0.5) * 32.0, z);
  P vec2 g = at3.xy + vec2(0.0, 1.5) + z * uShift;
  vec4 s = softAt(g);
  float cover = max(s.r, s.g);
  if (z >= 2.0) {
    float t = (z + 2.0) / ${HIGH}.0;
    cover = 0.0;
${disc(4, 0, (at) => `    cover += smoothstep(t, t + ${5 / HIGH}, softAt(g + ${at} * 3.0).a);`)}
    cover /= 4.0;
  }
  float sunlit = 1.0 - uCast * cover, open = 1.0 - 0.55 * softAt(at3.xy).b * clamp(1.0 - z / 14.0, 0.0, 1.0);
  P vec2 at = gl_FragCoord.xy * uScreen;
  at.y -= uDown * (up + 3.0 + 0.4 * z);
  vec3 l = vec3(0.0);
${[-3, -2, -1, 0, 1, 2, 3].map((i) => `  l += texture2D(uLamps, at + vec2(${(1.5 * i).toFixed(1)} * uPx.x, 0.0)).rgb;`).join("\n")}
  float fall = 1.0 - 0.6 * smoothstep(8.0, 72.0, z);
  vec3 glow = ${LAMP_RANGE}.0 / 7.0 * l * fall, lamps = soften(${LAMP_RANGE}.0 / 7.0 * l) * fall;
  vec3 col = base * (light(n, sunlit, open, lamps) + 0.42 * uSun) + air(glow);
  P vec3 w = (at3 - vec3(0.0, 4.0, 0.0)) / 32.0;
  P vec3 p = fract(floor(w) * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  float k = fract((p.x + p.y) * p.z);
  if (gloss > 0.01) {
    P vec3 v = normalize(normalize(uEye - at3) + vec3(0.0, 1.0, 0.0));
    if (dot(n, uTo) > 0.0) col += uSun * sunlit * gloss * 1.5 * pow(max(dot(n, normalize(uTo + v)), 0.0), mix(12.0, 160.0, gloss));
    if (gloss > 0.5) {
      vec3 sky = mix(uHorizon, uZenith, clamp(reflect(-v, n).z, 0.0, 1.0));
      float fresnel = pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 5.0);
      if (gloss > 0.75 && gloss < 0.85) col = mix(col, sky * mix(0.45, 1.0, fract(w.z)) * (0.6 + 0.4 * k), 0.5);
      else col = mix(col, sky, smoothstep(0.5, 0.8, gloss) * (0.08 + 0.92 * fresnel));
      vec3 bent = ${LAMP_RANGE}.0 * texture2D(uLamps, at + n.xy * vec2(4.0, -4.0) * uPx).rgb;
      col += 0.5 * gloss * bent * bent;
    }
  }
  return col;
}
// A vehicle's colour with what its paint and glass give back: the sun where the body turns it to the eye, wider and fainter the
// less it shines, a little of the paint's colour in it; the sky where the body curves away; and the lamps overhead.
vec3 shone(vec3 paint, float sunlit, vec3 lamps) {
  vec3 m = texture2D(uShine, vUv).rgb;
  vec2 xy = (m.rg * 255.0 - 128.0) / 127.0;
  vec3 n = vec3(xy, sqrt(max(0.0, 1.0 - dot(xy, xy))));
  float g = m.b, at = max(dot(n, vShine), 0.0), rim = 1.0 - n.z;
  float spark = pow(at, 8.0 + 130.0 * g * g * g) * g * g * 1.5, broad = pow(at, 12.0) * g * 0.6; // the sun itself, and its light spread by the paint, of its colour
  float deep = max(paint.r, max(paint.g, paint.b)); // a dark paint gives back less
  vec3 glint = uGlint * sunlit;
  vec3 back = spark * (0.6 + 0.4 * deep) * mix(vec3(1.0), paint, 0.35) * glint + broad * paint * glint + min(1.0, 2.0 * rim) * g * (0.4 + 0.6 * deep) * uSheen + lamps * (g * g * pow(n.z, 30.0) * 0.6);
  paint *= 1.0 - 0.38 * g * (1.0 - at * at * at) * glint.g; // metal: darker where it turns from the sun
  return paint + back * max(vec3(0.0), 1.0 - 0.6 * paint);
}
void main() {
  float sunlit;
  vec3 lamps;
  if (vShade < -15.0) { // a neighbour: -16 - their row of colours. uTex holds what is not dyed, premultiplied; uDye the rest
    vec4 d = texture2D(uTex, vUv);
    if (d.a < 0.02) discard; // nothing there: it writes no depth
    vec4 w = texture2D(uDye, vUv); // the fourth amount is in the upper half of alpha (tools/make_citizens.py)
    float row = floor(-vShade - 15.5);
    float low = (1.0 - w.a) * 2.0, k = clamp((1.6 * (w.r + w.g + w.b + low) + min(d.r, min(d.g, d.b))) / d.a, 0.001, 1.0);
    vec3 c = d.rgb + 1.6 * (lit(w.r, colour(0.0, row), k) + lit(w.g, colour(1.0, row), k) + lit(w.b, colour(2.0, row), k) + lit(low, colour(3.0, row), k));
    vec3 l = scene(sunlit, lamps);
    gl_FragColor = vec4(graded(min(c, vec3(d.a)) / d.a * l) * d.a, d.a);
    return;
  }
  if (vShade < -13.5 || (vShade < -9.0 && vShade > -11.5)) { // a mark on the ground (-14 - alpha) or a ghost: a piece of a picture, one reading
    vec4 g = texture2D(uTex, vUv);
    if (vShade < -13.5) { // the sheet's colour as a lamp that is on, whatever the light, soft at its edges and see-through
      gl_FragColor = vec4(graded(g.rgb * vec3(1.15, 1.08, 0.95)), g.a * (-14.0 - vShade));
      return;
    }
    if (g.a < 0.5) discard; // a ghost: the atlas, cut as below, then as see-through as -10 - shade
    gl_FragColor = vec4(graded(g.rgb * scene(sunlit, lamps)), -10.0 - vShade);
    return;
  }
  if (vShade < -11.5) { // a puff of dust: soft to its rim, as see-through as -12 - shade
    vec2 d = vUv * 2.0 - 1.0;
    float in_ = max(0.0, 1.0 - dot(d, d));
    gl_FragColor = vec4(graded(vec3(0.74, 0.68, 0.59) * scene(sunlit, lamps)), (-12.0 - vShade) * in_ * in_);
    return;
  }
  if (vShade < -1.5) { // the hero: premultiplied, soft edges blended; -2 - shade, and 4 less for what is faint of him under a roof
    vec4 k = texture2D(uTex, vUv);
    if (k.a < 0.02) discard; // nothing there: it writes no depth
    float s = -2.0 - vShade, seen = 1.0;
    if (s > 3.5) { s -= 4.0; seen = 0.35; }
    vec3 l = scene(sunlit, lamps);
    gl_FragColor = vec4(graded(min(k.rgb * s, vec3(k.a)) / k.a * l) * k.a, k.a) * seen;
    return;
  }
  if (vShade < 0.0) { // ground shadow: uv runs 0..1 over the quad; dark in the middle, gone at the rim of the inscribed ellipse
    if (vUv.x < -0.5) { // under a car (u -1 to -2 across it): whole as far as its sides, gone at the rim
      vec2 q = max((abs(vec2(-vUv.x - 1.0, vUv.y) * 2.0 - 1.0) - 1.0 / vec2(${UNDER_W}, ${UNDER_L})) / (1.0 - 1.0 / vec2(${UNDER_W}, ${UNDER_L})), 0.0);
      gl_FragColor = vec4(0.0, 0.0, 0.0, -vShade * (1.0 - smoothstep(0.0, 1.0, length(q))));
      return;
    }
    vec2 d = vUv - 0.5;
    float in_ = max(0.0, 1.0 - 4.0 * dot(d, d));
    gl_FragColor = vec4(0.0, 0.0, 0.0, -0.45 * vShade * in_);
    return;
  }
  vec4 c = texture2D(uTex, vUv);
  if (c.a < 0.5) discard;
  float shade = vShade;
  if (vShade > 8.0) { gl_FragColor = vec4(graded(front(c.rgb * (vShade - 10.0))), 1.0); return; } // a door's piece of its front
  if (shade > 3.5) { // 4 to 5: dissolves, pixel by pixel in 16 steps
    vec2 p = gl_FragCoord.xy / 2.0;
    if ((4.0 * bayer(p) + bayer(p / 2.0) + 0.5) / 16.0 < shade - 4.0) discard;
    shade = 1.0;
  }
  // Painted before light and shine: the green of the drawing is taken for the car's colour (paint.mjs).
  c.rgb += max(0.0, c.g - max(c.r, c.b)) * vPaint.a * (1.7 * vPaint.rgb - vec3(0.0, 1.0, 0.0));
  vec3 l = scene(sunlit, lamps);
  vec3 seen = c.rgb * shade * l;
  if (shade > 2.5) seen = c.rgb * vec3(1.15, 1.08, 0.95); // a lamp that is on (a headlamp): its own warm white, whatever the hour
  if (vShine.z > 0.0) seen = shone(seen, sunlit, lamps);
  gl_FragColor = vec4(graded(seen) + air(lamps), 1.0);
}`;

// td-shadow.mjs's vertices: x, y, height, u, v, side. Into the heights' map, moved along the sun by its height.
export const HEIGHT_VERT = `attribute vec3 aPos;
attribute vec2 aUv;
attribute float aSide;
uniform vec4 uShift;
uniform vec4 uMap;
varying vec2 vUv;
varying float vHigh;
void main() {
  vUv = aUv; vHigh = aPos.z;
  vec2 g = aPos.xy + aPos.z * uShift.xy + aSide * uShift.zw;
  gl_Position = vec4((g - uMap.xy) * uMap.zw * 2.0 - 1.0, 0.0, 1.0);
}`;
// u under -1.5: a contact strip, v how shut in; u under 0: solid; else a picture of uTex, cut out. Blended by MAX.
export const HEIGHT_FRAG = `precision mediump float;
uniform sampler2D uTex;
uniform vec4 uChannel; // R: what stands, G: what moves
varying vec2 vUv;
varying float vHigh;
void main() {
  if (vUv.x < -1.5) { gl_FragColor = vec4(0.0, 0.0, vUv.y, 0.0); return; }
  if (vUv.x >= 0.0 && texture2D(uTex, vUv, -1.0).a < 0.4) discard; // sharper: laid short at noon, a lamp's thin post would fade out
  gl_FragColor = uChannel * (vHigh / ${HIGH}.0);
}`;

export const SOFT_VERT = `attribute vec3 aPos;
attribute vec2 aUv;
varying vec2 vUv;
void main() { vUv = aUv; gl_Position = vec4(aPos.xy, 0.0, 1.0); }`;
export const SOLE = 3; // what covers does so wholly from this height on
const LOW = SOLE / 2 / HIGH; // nothing covers under this
const FAINT = 0.5; // of the whole shade, what a car throws: as dark as a building's it looks too strong round something so low (owner)
export const SOFT_FRAG = `${HEAD}
uniform sampler2D uTex; // the heights
uniform vec2 uStep; // a world unit, in the map's uv
uniform float uSunny; // 0: nothing covers, only the contact strips are there
varying P vec2 vUv;
void main() {
  vec3 here = texture2D(uTex, vUv).rgb;
  // What covers about here, and how high it is.
  float h = max(here.r, here.g), sum = h * step(${LOW}, h), n = step(${LOW}, h), moves = here.g;
  if (uSunny > 0.0) {
${disc(8, 0, (at) => `  { vec2 s = texture2D(uTex, vUv + ${at} * 9.0 * uStep).rg; h = max(s.r, s.g); moves = max(moves, s.g); } sum += h * step(${LOW}, h); n += step(${LOW}, h);`)}
  }
  float shut = 0.2 * (here.b
${disc(4, 0.8, (at) => `    + texture2D(uTex, vUv + ${at} * 4.0 * uStep).b`)});
  vec2 cover = vec2(0.0);
  if (n > 0.0) {
    vec2 r = clamp(0.08 * ${HIGH}.0 * sum / n, moves > ${LOW} ? 3.5 : 0.8, 14.0) * uStep; // sharp at the foot, soft far from it; a car's soft all round (owner)
${disc(12, 0.4, (at) => `    cover += smoothstep(0.0, ${2 * LOW}, texture2D(uTex, vUv + ${at} * r).rg);`)}
    cover /= 12.0;
  }
  gl_FragColor = vec4(cover.r, cover.g * ${FAINT}, shut, here.r);
}`;

export const LIGHT_VERT = `attribute vec3 aPos;
attribute vec3 aUv;
attribute vec3 aColor;
uniform mat4 uVP;
varying vec3 vUv;
varying vec3 vColor;
void main() { vUv = aUv; vColor = aColor; gl_Position = uVP * vec4(aPos, 1.0); }`;
// uv.z: 0 a round pool, 1 a cone that leaves the v = 1 edge and widens towards v = 0, 2 a car's beam: such a cone without an
// edge; 4 more: it is on a roof (alpha: that part of the light).
export const LIGHT_FRAG = `precision mediump float;
varying vec3 vUv;
varying vec3 vColor;
void main() {
  vec2 p = vUv.xy * 2.0 - 1.0;
  float high = step(3.5, vUv.z), kind = vUv.z - 4.0 * high;
  float d2 = dot(p, p), w = max(0.0, 1.0 - d2), pool = w * w / (1.0 + 7.0 * d2);
  float side = p.x / mix(1.0, 0.45, vUv.y), s = max(0.0, 1.0 - side * side);
  float cone = 1.25 * s * s * vUv.y * smoothstep(0.0, 0.35, vUv.y) * smoothstep(0.0, 0.06, 1.0 - vUv.y);
  if (kind > 1.5) {
    float far = 1.0 - vUv.y, wide = p.x / mix(0.42, 1.0, far);
    float soft = max(0.0, 1.0 - wide * wide);
    cone = soft * soft * vUv.y * vUv.y * smoothstep(0.0, 0.16, far);
  }
  vec3 c = vColor * mix(pool, cone, min(kind, 1.0)) / ${LAMP_RANGE}.0;
  float grain = (fract(dot(gl_FragCoord.xy, vec2(0.7548, 0.5698))) - 0.5) / 255.0; // or the wide pools show bands
  gl_FragColor = vec4(c + grain * step(0.002, max(c.r, max(c.g, c.b))), high * dot(c, vec3(0.3, 0.6, 0.1)));
}`;

// The shadows a lamp throws, into its map: x, y, z on the ground, u, v, how dark.
export const SHADE_VERT = `attribute vec3 aPos;
attribute vec2 aUv;
attribute float aShade;
uniform mat4 uVP;
varying vec2 vUv;
varying float vShade;
void main() { vUv = aUv; vShade = aShade; gl_Position = uVP * vec4(aPos, 1.0); }`;
export const SHADE_FRAG = `precision mediump float;
uniform sampler2D uTex;
varying vec2 vUv;
varying float vShade;
void main() {
  float a;
  if (vUv.x >= 0.0) a = smoothstep(0.2, 0.6, texture2D(uTex, vUv).a); // a soft edge, not blocks
  else { // a car's: a rounded box that fades over its outer quarter
    vec2 q = max(abs(vec2(-vUv.x - 1.0, vUv.y) * 2.0 - 1.0) - 0.5, 0.0);
    a = 1.0 - smoothstep(0.0, 0.5, length(q));
  }
  if (a <= 0.0) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, vShade * a);
}`;
