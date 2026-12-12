/**
 * Buildings, drawn as Fly for Fog draws them, from DataSF's footprints and their heights.
 *
 * Each footprint is pushed up into a block whose walls know, per vertex, how far along the
 * wall they are, how long it is, how high above the building's foot and how tall the whole
 * building is (`wall`). The facade shader draws everything on a wall from those numbers:
 * storeys, windows and their glass, shop fronts at street level, the rooms lit behind the
 * windows after dark and the pools of the street lamps. A flat roof sits half a metre below
 * the top of its walls, which casts the line of shadow round every roof.
 *
 * The same blocks serve near and far: the streamed tiles near the camera, and the ring of
 * far cells round them (`far.mjs`), which is what draws the city out to the horizon.
 */
import * as THREE from 'three';
import { LAMP_GLSL } from './lamps.mjs';
import { hash2 } from './math.mjs';
import { WORLD_GLSL } from './world-map.mjs';

/** The paints of flat roofs, of which each building takes one. */
const ROOFS = [0x8c8a86, 0xa09d98, 0x77756f, 0xb3ada4, 0x5f5d59, 0x9a958c, 0xc2bdb3];
/** Walls: the pastels of the houses, the stucco and brick of the middle sized, and the stone and glass of the towers. */
const HOUSES = [0xe8dcc8, 0xd8e4e8, 0xf0e2b8, 0xcfe0cf, 0xead0c8, 0xf4f1ea, 0xc8d2dc, 0xe6d6b4, 0xd4c4dc, 0xb8cfd8, 0xf0d8b0, 0xdde3d0, 0xf2ece0, 0xc9b8a8];
const MIDDLE = [0xd9d0c0, 0xc8c0b0, 0xe0dad0, 0xb8b0a4, 0xcfc6b5, 0xa89a8a, 0xb07a62, 0xe4ddd0];
const TOWERS = [0xb4b8bc, 0xc8c4bc, 0x9ea4a8, 0xd2ccc0, 0x8f989e, 0xa8aeb2];

const FACADE_PARS = /* glsl */ `
varying vec4 vWall;
varying float vSeed;
varying float vWallWho;
varying vec3 vFacadePos;
varying vec3 vFacadeFacing;
uniform float uNight;
uniform vec3 uSunDir;
uniform vec3 uHorizon;
uniform sampler2D tNoise;
${WORLD_GLSL}
${LAMP_GLSL}
float fHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
/** 1 inside a rectangle, 0 outside, with an edge \`aa\` wide. */
float fBox(vec2 p, vec2 lo, vec2 hi, vec2 aa) { vec2 a = smoothstep(lo - aa, lo + aa, p) * (1.0 - smoothstep(hi - aa, hi + aa, p)); return a.x * a.y; }
/** Colours for doors, awnings and shop signs. */
vec3 fAccent(float k) {
  k = fract(k) * 6.0;
  return k < 1.0 ? vec3(0.4, 0.06, 0.05) : k < 2.0 ? vec3(0.05, 0.19, 0.12) : k < 3.0 ? vec3(0.05, 0.1, 0.25) : k < 4.0 ? vec3(0.45, 0.3, 0.08) : k < 5.0 ? vec3(0.04, 0.22, 0.24) : vec3(0.07, 0.07, 0.08);
}
`;
const FACADE_SURFACE = /* glsl */ `
diffuseColor.rgb *= vColor.rgb;
float open = step(vWall.w, -0.001), roof = step(vWall.y, 0.01), len = max(vWall.y, 0.5), tall = max(abs(vWall.w), 2.5), tower = smoothstep(38.0, 60.0, tall) * (1.0 - open);
// A building of any height has a ground floor that is not like the floors above it.
float street = step(7.0, tall) * (1.0 - open), G = street * mix(3.7, 5.4, tower), upper = max(tall - G, 2.5);
float bays = max(1.0, floor(len / mix(mix(2.8, 3.5, vSeed), 4.4, open) + 0.5)), floors = mix(max(1.0, floor(upper / mix(3.2, 3.9, tower) + 0.5)), 1.0, open);
vec2 grid = vec2(vWall.x / len * bays, (vWall.z - G) / upper * floors), fc = fract(grid), id = floor(grid), aa = fwidth(grid) * 1.1 + 0.002;
float blur = clamp(max(aa.x, aa.y) * 1.7, 0.0, 1.0), above = step(G, vWall.z) * (1.0 - roof), below = (1.0 - step(G, vWall.z)) * step(0.0, vWall.z) * street * (1.0 - roof);
// How many metres of wall one pixel covers. Each kind of detail is dropped once it is finer than that.
float px = max(fwidth(vWall.z), fwidth(vWall.x)), close = 1.0 - smoothstep(0.03, 0.1, px), mid = 1.0 - smoothstep(0.1, 0.4, px);

// The view in the wall's own terms: along it, up it and into it. It is what lets a flat wall have depth.
vec3 fN = normalize(vFacadeFacing), fT = vec3(fN.z, 0.0, -fN.x);
fT *= sign(dot(dFdx(vFacadePos), fT) * dFdx(vWall.x) + dot(dFdy(vFacadePos), fT) * dFdy(vWall.x) + 1e-9);
vec3 fV = normalize(vFacadePos - cameraPosition), look = vec3(dot(fV, fT), fV.y, max(-dot(fV, fN), 0.06));
float bayWide = len / bays, storey = upper / floors;
vec2 relief = vec2(0.0);

// ---- the wall itself: boards, brick or plaster, each a little uneven and a little dirty
vec3 paint = diffuseColor.rgb, trim = mix(paint, vec3(0.82, 0.8, 0.74), 0.7);
float kind = fract(vSeed * 7.13), boards = step(kind, 0.46) * (1.0 - tower) * step(tall, 17.0), bricks = step(0.66, kind) * (1.0 - tower);
float mottle = texture2D(tNoise, (vec2(vWall.x, vWall.z) + vSeed * 40.0) * 0.045).r, streak = texture2D(tNoise, vec2(vWall.x * 0.6 + vSeed * 9.0, vWall.z * 0.045)).r;
vec3 wall = paint * (0.88 + 0.24 * mottle) * (1.0 - 0.2 * smoothstep(0.52, 0.8, streak) * mid * (1.0 - tower));
// Lapped boards: each casts a line of shade on the one below.
wall *= 1.0 - boards * close * 0.26 * (1.0 - smoothstep(0.0, 0.16, fract(vWall.z / 0.17)));
relief.y -= boards * close * 0.5 * (1.0 - smoothstep(0.0, 0.16, fract(vWall.z / 0.17)));
// Brick: each a tone of its own, with pale mortar between.
vec2 bq = vec2(vWall.x / 0.23, vWall.z / 0.078); bq.x += 0.5 * floor(bq.y);
vec2 bf = fract(bq);
float mortar = 1.0 - smoothstep(0.003, 0.009, min(min(bf.x, 1.0 - bf.x) * 0.23, min(bf.y, 1.0 - bf.y) * 0.078)), fine = (1.0 - smoothstep(0.012, 0.04, px)) * bricks;
// A brick is not a flat tile: each is a shade and a tint of its own, worn darker toward its edges, and the joint between
// two courses is a groove whose upper half lies in the shadow of the brick above it.
float brick = fHash(floor(bq)), worn = smoothstep(0.0, 0.016, min(min(bf.x, 1.0 - bf.x) * 0.23, min(bf.y, 1.0 - bf.y) * 0.078));
wall = mix(wall, wall * (0.86 + 0.26 * brick) * mix(vec3(1.06, 0.98, 0.93), vec3(0.95, 1.0, 1.05), fHash(floor(bq) + 7.3)) * (0.9 + 0.1 * worn), fine);
wall = mix(wall, mix(wall, vec3(0.6, 0.58, 0.54), 0.6) * (1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.115, bf.y))), mortar * fine);
// A brick's edges round over into the joint, and the light knows it.
relief += vec2(smoothstep(0.94, 1.0, bf.x) - (1.0 - smoothstep(0.0, 0.06, bf.x)), smoothstep(0.87, 1.0, bf.y) - (1.0 - smoothstep(0.0, 0.13, bf.y))) * 0.45 * fine;
// Every wall has a grain, whatever it is made of. It shows from a few metres and is gone by the end of the block.
wall *= 1.0 + (textureLod(tNoise, (vec2(vWall.x, vWall.z) + vSeed * 13.0) * 2.3, clamp(log2(px / 0.0017), 1.0, 7.0)).a - 0.5) * 0.2 * close * (1.0 - tower);

// ---- the floors above: windows
vec2 lo = mix(mix(vec2(0.24, 0.3), vec2(0.06, 0.16), tower), vec2(0.17, 0.03), open), hi = mix(mix(vec2(0.76, 0.82), vec2(0.94, 0.93), tower), vec2(0.83, 0.8), open);
// The glass sits back from the face of the wall. From any angle but square on, a strip of the opening shows its side, its
// sill or the underside of its lintel where the glass would be.
float setBack = mix(0.14, 0.05, tower) * (1.0 - open);
vec2 gc = fc + look.xy / look.z * setBack / vec2(bayWide, storey);
float hole = fBox(fc, lo, hi, aa), glass = hole * fBox(gc, lo, hi, aa), reveal = (hole - glass) * (1.0 - open);
vec3 revealed = trim * (step(gc.y, lo.y) + step(hi.y, gc.y) > 0.5 ? (look.y > 0.0 ? 0.42 : 1.0) : 0.66);
vec2 flo = lo - vec2(0.05, 0.035), fhi = hi + vec2(0.05, 0.045);
float frame = fBox(fc, flo, fhi, aa) * (1.0 - hole) * (1.0 - open), plain = (1.0 - tower) * (1.0 - open) * (1.0 - blur);
// A ledge under each window, the shade beneath the ledge, and the rail where the two sashes meet.
float sill = fBox(fc, vec2(flo.x - 0.03, flo.y - 0.05), vec2(fhi.x + 0.03, flo.y), aa) * plain;
float sillShade = fBox(fc, vec2(flo.x - 0.02, flo.y - 0.12), vec2(fhi.x + 0.02, flo.y - 0.05), aa) * plain;
float rail = (1.0 - smoothstep(0.012, 0.014 + aa.y, abs(gc.y - mix(lo.y, hi.y, 0.5)))) * glass * plain;
// Far off a window is smaller than a pixel, and the wall settles to the average of wall and glass.
float pane = mix(glass * (1.0 - rail), (hi.x - lo.x) * (hi.y - lo.y), blur) * above, shiny = pane * (1.0 - open);
float belt = (1.0 - smoothstep(0.0, 0.05, fc.y)) * 0.6, cornice = smoothstep(tall - 0.7, tall - 0.55, vWall.z), foot = 1.0 - smoothstep(0.45, 0.6, vWall.z);
// Under the cornice, a row of small blocks.
float dentil = step(tall - 1.0, vWall.z) * (1.0 - cornice) * step(0.5, fract(vWall.x / 0.36)) * close * (1.0 - tower) * (1.0 - open);
vec3 face = mix(wall * (1.0 - foot * 0.28) * (1.0 - sillShade * 0.3) * (1.0 - dentil * 0.25), trim, max(max(frame, sill), max(belt, cornice)) * (1.0 - tower) * (1.0 - blur) * above * (1.0 - open));
face = mix(face, revealed, reveal * (1.0 - blur) * above);
// Each window is its own: some with a blind part-way down, some with curtains drawn back.
float who = fHash(id + vSeed * 91.0 + vWallWho * 7.0);
vec3 inside = mix(vec3(0.04, 0.062, 0.085), paint * 0.22, 0.3);
float drop = mix(hi.y, lo.y, 0.15 + 0.75 * fract(who * 5.3)), blind = step(0.58, fract(who * 3.1)) * step(drop, gc.y) * (1.0 - tower);
float curtain = step(0.78, fract(who * 11.0)) * (1.0 - smoothstep(0.03, 0.13, min(gc.x - lo.x, hi.x - gc.x))) * (1.0 - tower);
vec3 cloth = mix(vec3(0.5, 0.48, 0.43), mix(vec3(0.45, 0.47, 0.5), paint * 0.6 + 0.12, step(0.5, fract(who * 23.0))), step(0.5, fract(who * 17.0)));
cloth *= mix(1.0, 0.84 + 0.16 * step(0.35, fract(gc.y * storey / 0.05)), blind * close);
float covered = max(blind, curtain) * (1.0 - blur * 0.6) * (1.0 - open);
// Behind every window there is a room: a floor, a ceiling, two side walls and a back wall, each room its own. The line
// of sight is followed in to whichever of them it meets first, so the room shifts behind the glass as the eye moves.
float roomDeep = 3.2 + 2.6 * fract(who * 29.0);
vec3 from = vec3(gc.x * bayWide, gc.y * storey, 0.0);
vec3 toWall = vec3(look.x > 0.0 ? (bayWide - from.x) / max(look.x, 1e-4) : from.x / max(-look.x, 1e-4), look.y > 0.0 ? (storey - from.y) / max(look.y, 1e-4) : from.y / max(-look.y, 1e-4), roomDeep / look.z);
float toRoom = min(toWall.x, min(toWall.y, toWall.z));
vec3 met = from + look * toRoom;
vec3 paper = mix(vec3(0.62, 0.56, 0.48), mix(vec3(0.5, 0.56, 0.6), vec3(0.66, 0.62, 0.52), fract(who * 41.0)), fract(who * 13.0)), chamber = paper * 0.78;
if (toRoom == toWall.z) {
  // The back wall, with a doorway in it and something standing against it.
  vec2 back = met.xy / vec2(bayWide, storey);
  chamber = paper * (1.0 - 0.55 * fBox(back, vec2(0.56, -1.0), vec2(0.8, 0.74), vec2(0.012)) * step(0.4, fract(who * 7.0))) * (1.0 - 0.5 * fBox(back, vec2(0.08, -1.0), vec2(0.46, 0.34), vec2(0.012)));
} else if (toRoom == toWall.y) chamber = look.y > 0.0 ? vec3(0.8, 0.79, 0.76) : vec3(0.3, 0.22, 0.16) * (0.8 + 0.4 * fract(who * 3.0));
chamber *= mix(1.0, 0.5, clamp(met.z / roomDeep, 0.0, 1.0));
// By day a room is far dimmer than the street. At night about one in four is lit, some warm and some cold, offices by the floor.
float litRoom = step(mix(0.74, 0.5, tower), mix(who, fHash(vec2(id.y, 5.0) + vSeed * 31.0) * 0.6 + who * 0.4, tower)) * (0.45 + fract(who * 13.7));
vec3 lamp = mix(vec3(1.0, 0.72, 0.42), vec3(0.78, 0.88, 1.0), step(mix(0.6, 0.35, tower), fract(who * 7.3)));
vec3 behind = chamber * (uHorizon * 0.3 + 0.004) * (1.0 - covered) + (chamber * (1.0 - covered) * 1.5 + cloth * covered * 0.55) * lamp * litRoom * uNight;
behind = mix(behind, lamp * litRoom * 0.62 * uNight, blur) * (1.0 - open);
inside = mix(mix(vec3(0.012), cloth, covered), paint * vec3(0.2, 0.17, 0.15), open);
inside = mix(inside, trim * 0.9, rail);
face = mix(face, inside, max(pane, rail * above));

// ---- the ground floor: shops on some streets, garages and front doors on the rest, a glass lobby under a tower
vec2 gq = vec2(fract(vWall.x / len * bays), vWall.z), gaa = vec2(aa.x, fwidth(vWall.z) * 1.1 + 0.002);
float gid = floor(vWall.x / len * bays), wallWho = vWallWho, gwho = fHash(vec2(gid, 7.0) + vSeed * 57.0 + wallWho * 13.0);
float shop = step(0.5, fract(vSeed * 3.71 + wallWho)) * step(7.0, len) * (1.0 - tower), home = (1.0 - shop) * (1.0 - tower);
// A shop: plate glass between piers, a door in some bays, a painted board over it and perhaps a striped awning.
float isDoor = step(gwho, 0.24);
float shopGlass = mix(fBox(gq, vec2(0.07, 0.55), vec2(0.93, 2.8), gaa), fBox(gq, vec2(0.3, 0.07), vec2(0.7, 2.8), gaa), isDoor);
float shopFrame = mix(fBox(gq, vec2(0.045, 0.45), vec2(0.955, 2.9), gaa), fBox(gq, vec2(0.27, 0.0), vec2(0.73, 2.9), gaa), isDoor) * (1.0 - shopGlass);
vec3 accent = fAccent(vSeed * 5.3 + floor(wallWho * 3.0) * 0.17);
float board = fBox(gq, vec2(-1.0, 3.0), vec2(2.0, 3.55), gaa), awning = step(0.5, fract(vSeed * 9.1 + wallWho)) * fBox(gq, vec2(-1.0, 2.5), vec2(2.0, 3.05), gaa);
vec3 stripe = mix(accent * 1.6 + 0.02, vec3(0.78, 0.74, 0.64), step(0.5, fract(vWall.x / 0.44)) * step(0.5, fract(vSeed * 13.7)));
vec3 shopFace = mix(mix(wall * (1.0 - foot * 0.3), accent * 1.25 + 0.015, board), stripe * (0.75 + 0.25 * smoothstep(2.5, 3.05, gq.y)), awning);
shopFace = mix(shopFace, vec3(0.06, 0.06, 0.065), shopFrame * (1.0 - awning));
// A house: a garage door with a row of small panes, or a front door with a light over it, or one more window.
float isGarage = step(gwho, 0.36) * step(2.5, bayWide), isEntry = step(0.36, gwho) * step(gwho, 0.5) * step(1.6, bayWide);
float garage = fBox(gq, vec2(0.1, -1.0), vec2(0.9, 2.3), gaa), garagePanes = fBox(gq, vec2(0.14, 1.72), vec2(0.86, 2.08), gaa) * step(0.14, fract(gq.x * 4.0 + 0.07)) * mid;
float entry = fBox(gq, vec2(0.5 - 0.52 / bayWide, -1.0), vec2(0.5 + 0.52 / bayWide, 2.2), gaa), transom = fBox(gq, vec2(0.5 - 0.52 / bayWide, 2.3), vec2(0.5 + 0.52 / bayWide, 2.68), gaa);
float surround = fBox(gq, vec2(0.5 - 0.72 / bayWide, -1.0), vec2(0.5 + 0.72 / bayWide, 2.85), gaa) * (1.0 - entry) * (1.0 - transom);
float lower = fBox(gq, vec2(0.24, 1.05), vec2(0.76, 2.6), gaa), lowerFrame = fBox(gq, vec2(0.19, 0.95), vec2(0.81, 2.7), gaa) * (1.0 - lower);
vec3 garageCol = mix(trim, paint, 0.45) * (0.78 + 0.1 * step(0.07, fract(gq.y / 0.57)) * mid);
vec3 homeFace = wall * (1.0 - foot * 0.28);
homeFace = mix(homeFace, garageCol, garage * isGarage);
homeFace = mix(homeFace, trim, surround * isEntry * mid);
homeFace = mix(homeFace, fAccent(gwho * 9.7 + vSeed) * 0.85 + 0.012, entry * isEntry);
homeFace = mix(homeFace, trim, lowerFrame * (1.0 - isGarage) * (1.0 - isEntry));
float homeGlass = max(max(garagePanes * isGarage, transom * isEntry), lower * (1.0 - isGarage) * (1.0 - isEntry));
// A lobby: glass from the pavement to the first floor, in tall panels.
float lobbyGlass = fBox(gq, vec2(0.03, 0.25), vec2(0.97, G - 0.5), gaa);
vec3 lobbyFace = mix(wall * 0.8, vec3(0.05, 0.055, 0.06), 1.0 - lobbyGlass);
float lowGlass = mix(mix(homeGlass, shopGlass, shop), lobbyGlass, tower) * below, lowBlur = clamp(gaa.x * 2.5, 0.0, 1.0);
vec3 lowFace = mix(mix(homeFace, shopFace, shop), lobbyFace, tower);
// Through shop glass there is a lit room; through a house's there is not much.
vec3 room = mix(inside, mix(vec3(0.16, 0.13, 0.1), vec3(0.1, 0.11, 0.12), tower), max(shop, tower)) * (0.7 + 0.5 * fHash(vec2(gid, 3.0) + vSeed));
lowFace = mix(lowFace, room, lowGlass);
// Seen from far enough, a ground floor is a darker band and no more.
face = mix(face, mix(wall * 0.72, lowFace, 1.0 - lowBlur), below);
shiny = max(shiny, lowGlass * (1.0 - lowBlur * 0.6));

// ---- the roof: weathered, with the boxes and vents every roof collects, each casting a shadow away from the sun
vec2 rc = vFacadePos.xz / 3.4, rid = floor(rc), rf = fract(rc), raa = fwidth(rc) * 1.2 + 0.003;
float rwho = fHash(rid + vSeed * 3.0), has = step(0.7, rwho) * (1.0 - smoothstep(0.08, 0.3, raa.x));
vec2 rlo = vec2(0.18, 0.2) + 0.22 * vec2(fHash(rid + 1.3), fHash(rid + 2.9)), rhi = rlo + vec2(0.2, 0.18) + 0.2 * vec2(fHash(rid + 4.1), fHash(rid + 5.7));
vec2 thrown = normalize(uSunDir.xz + 1e-4) * 0.085 * clamp(0.5 / max(uSunDir.y, 0.12), 1.0, 3.2);
float unit = has * fBox(rf, rlo, rhi, raa), shade = has * fBox(rf + thrown, rlo - abs(thrown) * 0.3, rhi + abs(thrown) * 0.3, raa) * (1.0 - unit) * step(0.02, uSunDir.y);
vec3 top = paint * (0.86 + 0.28 * texture2D(tNoise, vFacadePos.xz * 0.031).r) * (1.0 - 0.45 * shade);
top = mix(top, mix(vec3(0.6, 0.61, 0.62), vec3(0.22, 0.24, 0.27), step(0.9, rwho)), unit);

// ---- what shines at night: about a window in four, whole floors of an office, shop fronts, a light over a front door,
// and a line of light along the top of a tower.
float porchAt = length(vec2((gq.x - 0.5) * bayWide, gq.y - 2.55));
vec3 glow = vec3(1.0, 0.8, 0.55) * lowGlass * shop * (1.0 - tower) * (0.22 + 0.4 * fHash(vec2(gid, 11.0) + vSeed)) * step(0.25, fHash(vec2(floor(wallWho * 5.0), 2.0) + vSeed))
    // Brighter under the ceiling, with the dark shapes of whatever stands in the window.
    * (0.45 + 0.75 * smoothstep(0.6, 2.8, gq.y)) * mix(1.0, 0.35 + 0.65 * step(0.42, fHash(vec2(floor(gq.x * 5.0), gid) + vSeed)) , (1.0 - smoothstep(1.2, 1.9, gq.y)) * mid)
  + vec3(0.95, 0.9, 0.8) * lowGlass * tower * 0.4
  + vec3(1.0, 0.78, 0.5) * exp(-porchAt * porchAt * 5.0) * isEntry * home * below * mid * 1.4
  + vec3(1.0, 0.9, 0.75) * step(tall - 1.3, vWall.z) * (1.0 - cornice) * tower * step(0.4, fract(vSeed * 4.3)) * (1.0 - roof) * 0.9;
diffuseColor.rgb = mix(face, top, roof);
// A street lamp lights the wall beside it.
if (uNight > 0.002) glow += diffuseColor.rgb * lampLight(vFacadePos, normalize(vFacadeFacing)) * (1.0 - shiny * 0.8) * 0.8;
`;
/**
 * `cull`, for the far city, is the coverage of the streamed tiles (`midground.mjs`): a building whose `tile` attribute names
 * a square whose tile has loaded is folded away in the vertex shader, because the tile draws it itself. That lets the far
 * city be one mesh to a 960 m cell instead of one to every 320 m square.
 */
export function createFacadeMaterial(sky, lamps, world, { cull } = {}) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    if (cull) material.defines = { FAR_CULL: '' };
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, lamps.uniforms, { uWorld: world, uNight: sky.uniforms.uLamps, uSunDir: sky.uniforms.uSunDir, uHorizon: sky.uniforms.uHorizon, tNoise: sky.uniforms.tNoise }, cull ?? {});
        if (cull) {
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec2 tile;\nuniform sampler2D localCoverage;\nuniform vec4 localGrid;')
                .replace('#include <project_vertex>', `{
                  vec2 square = tile - localGrid.xy;
                  if (all(greaterThanEqual(square, vec2(0.0))) && all(lessThan(square, localGrid.zw))
                    && texture2D(localCoverage, (square + 0.5) / localGrid.zw).r > 0.5) transformed = vec3(0.0);
                }
                #include <project_vertex>`);
        }
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec4 wall;\nattribute float wallWho;\nvarying vec4 vWall;\nvarying float vSeed;\nvarying float vWallWho;\nvarying vec3 vFacadePos;\nvarying vec3 vFacadeFacing;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = wall;\nvWallWho = wallWho;\nvSeed = fract(dot(color.rgb, vec3(12.9898, 78.233, 37.719)) * 43.7);\nvFacadePos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvFacadeFacing = normal;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\n' + FACADE_PARS)
            .replace('#include <color_fragment>', FACADE_SURFACE)
            .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(roughness, 0.6, unit), 0.1, shiny * (1.0 - blur * 0.5));')
            // Glass mirrors a little of the sky head on and most of it at a glance, and lets the room behind it show through.
            .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.0;')
            // No two panes of glass in an old wall lie quite flat, so each one mirrors a slightly different piece of sky.
            .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + vec3(fHash(id + 3.1 + vSeed) - 0.5, fHash(id + 9.7 + vSeed) - 0.5, 0.0) * 0.09 * shiny * (1.0 - blur) * above + mat3(viewMatrix) * (fT * relief.x + vec3(0.0, relief.y, 0.0)) * (1.0 - roof));')
            .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow * uNight + behind * pane * (1.0 - roof);');
    };
    material.customProgramCacheKey = () => cull ? 'facade10-far' : 'facade10';
    return material;
}

const stand = { foot: 0, top: 0, from: 0 };
/** Where a building's walls start and stop: `foot` and `top` in metres, and `from`, the height its storeys are counted from. */
function standing(b, heightAt) {
  const r = b.ring, n = r.length / 2;
  let lo = Infinity, hi = -Infinity, sum = 0;
  for (let i = 0; i < n; i++) { const g = heightAt(r[i * 2], r[i * 2 + 1]) ?? 0; if (g < lo) lo = g; if (g > hi) hi = g; sum += g; }
  const base = sum / n;
  stand.foot = lo - 1.5;
  stand.top = Math.max(base + b.h, hi + 2.4);
  stand.from = base;
  return stand;
}

const tint = new THREE.Color(), wallTint = new THREE.Color();
/**
 * Pushes outlines up into blocks one at a time, so that a big batch can be built a few hundred buildings a frame
 * (`far.mjs`): walls that know their length and height, for the shader, and a flat roof. `geometry()` gives the result.
 */
export class BlockBuilder {
  constructor(heightAt, { rims = true, tileOf } = {}) {
    Object.assign(this, { heightAt, rims, tileOf, pos: [], nor: [], col: [], wall: [], who: [], idx: [], tiles: [] });
  }

  add(b) {
    const { heightAt, rims, tileOf, pos, nor, col, wall, who, idx, tiles } = this;
    const firstVertex = pos.length / 3;
    const r = b.ring, n = r.length / 2, s = standing(b, heightAt), foot = s.foot, top = s.top, from = s.from, tall = Math.max(2.5, top - from);
    let twice = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; twice += r[i * 2] * r[j * 2 + 1] - r[j * 2] * r[i * 2 + 1]; }
    wallTint.setRGB(b.r / 255, b.g / 255, b.b / 255, THREE.SRGBColorSpace);
    const wr = wallTint.r * 255, wg = wallTint.g * 255, wb = wallTint.b * 255, out = twice > 0 ? 1 : -1;
    tint.setHex(ROOFS[Math.floor(hash2(Math.round(r[0] * 3), Math.round(r[1] * 3)) * ROOFS.length)]);
    if (b.h < 14) tint.lerp(wallTint, 0.35);
    // A flat roof lies half a metre below the top of its walls. The rim that leaves is what casts a line of shadow round every roof.
    const tr = tint.r * 255, tg = tint.g * 255, tb = tint.b * 255, rim = rims && top - foot > 4.5 ? 0.5 : 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1], ex = bx - ax, ez = bz - az, len = Math.hypot(ex, ez);
      if (len < 0.05) continue;
      const nx = (ez / len) * out * 127, nz = (-ex / len) * out * 127, v = pos.length / 3;
      pos.push(ax, foot, az, bx, foot, bz, bx, top, bz, ax, top, az);
      // One random number to a wall, so that two walls of a building do not make the same choices.
      const mine = Math.floor(hash2(Math.round(ax * 7 + bz * 3), Math.round(az * 5 - bx * 11)) * 256);
      for (let k = 0; k < 4; k++) { nor.push(nx, 0, nz); col.push(wr, wg, wb); who.push(mine); }
      wall.push(0, len, foot - from, tall, len, len, foot - from, tall, len, len, top - from, tall, 0, len, top - from, tall);
      if (out > 0) idx.push(v, v + 2, v + 1, v, v + 3, v + 2); else idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      if (rim) {
        // The inside of the rim, facing in over the roof, in the roof's colour.
        const w = pos.length / 3;
        pos.push(ax, top - rim, az, bx, top - rim, bz, bx, top, bz, ax, top, az);
        for (let k = 0; k < 4; k++) { nor.push(-nx, 0, -nz); col.push(tr, tg, tb); wall.push(0, 0, 0, 0); who.push(0); }
        if (out > 0) idx.push(w, w + 1, w + 2, w, w + 2, w + 3); else idx.push(w, w + 2, w + 1, w, w + 3, w + 2);
      }
    }
    const v0 = pos.length / 3, contour = [];
    for (let i = 0; i < n; i++) {
      pos.push(r[i * 2], top - rim, r[i * 2 + 1]);
      nor.push(0, 127, 0); col.push(tr, tg, tb); wall.push(0, 0, 0, 0); who.push(0);
      contour.push(new THREE.Vector2(r[i * 2], r[i * 2 + 1]));
    }
    for (const [a, c, d] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      // Whichever way the outline runs, the roof faces up.
      const up = (r[c * 2 + 1] - r[a * 2 + 1]) * (r[d * 2] - r[a * 2]) - (r[c * 2] - r[a * 2]) * (r[d * 2 + 1] - r[a * 2 + 1]);
      if (up > 0) idx.push(v0 + a, v0 + c, v0 + d); else idx.push(v0 + a, v0 + d, v0 + c);
    }
    // Every vertex of a building names the one square the building belongs to, so it folds away whole.
    if (tileOf) {
      const [tileCol, tileRow] = tileOf(b);
      for (let v = firstVertex; v < pos.length / 3; v++) tiles.push(tileCol, tileRow);
    }
  }

  /** The blocks as typed arrays, which a worker can hand over without copying (see `geometryFromArrays`). */
  arrays() {
    const { pos, nor, col, wall, who, idx, tiles, tileOf } = this;
    return {
      position: Float32Array.from(pos), normal: Int8Array.from(nor), color: Uint8Array.from(col), wall: Float32Array.from(wall),
      wallWho: Uint8Array.from(who), index: pos.length / 3 > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx),
      ...(tileOf && { tile: Float32Array.from(tiles) }),
    };
  }

  geometry() {
    return geometryFromArrays(this.arrays());
  }
}

/** The buffers of a typed-array building batch, as `BlockBuilder.arrays()` gives them. */
export function transferables(arrays) {
  return Object.values(arrays).map(array => array.buffer);
}

/** A geometry from `BlockBuilder.arrays()`, made where it is drawn. */
export function geometryFromArrays({ position, normal, color, wall, wallWho, index, tile }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3, true));
  g.setAttribute('wall', new THREE.BufferAttribute(wall, 4));
  g.setAttribute('wallWho', new THREE.BufferAttribute(wallWho, 1, true));
  if (tile) g.setAttribute('tile', new THREE.BufferAttribute(tile, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

/** Pushes each outline up into a block: walls that know their length and height, for the shader, and a flat roof. */
export function extrude(list, heightAt, options) {
  const builder = new BlockBuilder(heightAt, options);
  for (const b of list) builder.add(b);
  return builder.geometry();
}

/**
 * The buildings of DataSF footprints whose first corner lies in `bounds`, so that a building that crosses into the next
 * tile is drawn once. `toScene` turns a longitude and latitude into scene metres; `skip(feature, id)` leaves one out;
 * `minArea` leaves out sheds too small to see.
 */
export function buildingData(features, { bounds: [minX, minZ, maxX, maxZ], toScene, skip, minArea = 0 }) {
  const list = [];
  for (const feature of features) {
    const polygons = feature.geometry?.type === 'Polygon' ? [feature.geometry.coordinates]
      : feature.geometry?.type === 'MultiPolygon' ? feature.geometry.coordinates : [];
    const id = String(feature.properties?.sf16_bldgid ?? '');
    if (skip?.(feature, id)) continue;
    for (const rings of polygons) {
      const outline = rings[0];
      if (!outline || outline.length < 4) continue;
      const points = outline.slice(0, -1).map(toScene);
      const [fx, fz] = points[0];
      if (fx < minX || fx >= maxX || fz < minZ || fz >= maxZ) continue;
      let twice = 0;
      for (let i = 0; i < points.length; i++) { const [ax, az] = points[i], [bx, bz] = points[(i + 1) % points.length]; twice += ax * bz - bx * az; }
      if (Math.abs(twice) / 2 < minArea) continue;
      const h = Math.max(3, Number(feature.properties?.hgt_median_m) || 8), r = hash2(Math.round(fx * 1.3), Math.round(fz * 1.7));
      const paints = h < 14 ? HOUSES : h < 40 ? MIDDLE : TOWERS, paint = paints[Math.floor(r * paints.length)];
      // The paints are sRGB, as `extrude` reads them.
      list.push({ ring: points.flat(), h, r: (paint >> 16) & 255, g: (paint >> 8) & 255, b: paint & 255 });
    }
  }
  return list;
}
