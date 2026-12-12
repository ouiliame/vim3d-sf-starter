/**
 * The pass that adds what the scene itself does not draw, from the depth of each pixel.
 *
 *  - Shade. Where walls meet the ground and each other, less of the sky reaches, so
 *    corners and alleys are darkened a little.
 *  - Water. There is no water mesh. For each pixel the line of sight is followed until it
 *    goes under the sea's surface or reaches whatever the scene has there. The surface is
 *    the swell that `surf.mjs` works out from the sea bed, with the wind waves of
 *    `ocean.mjs` on top, so on the ocean side it has real height: a crest hides the trough
 *    behind it and stands against the sky. The bay and the lakes are flat and rippled.
 *    What is under the surface is seen through it, bent, dimmed and tinted. What is over
 *    it is mirrored. A wave about to break leans forward past upright and throws spray,
 *    where it has broken there is foam, and where it has run up a beach the sand is left
 *    wet enough to mirror the sky.
 *  - Air. Distance fades into the colour of the sky behind it.
 *  - Fog. Karl, drawn by `fog.mjs` at half size, is laid over the result.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SURF_GLSL } from './surf.mjs';
import { WORLD_GLSL } from './world-map.mjs';
import { DEPTH_GLSL, QUAD_VERTEX } from './depth.mjs';
import { OCEAN_GLSL } from './ocean.mjs';
import { SKY_GLSL } from './sky.mjs';
const WATER = /* glsl */ `
/** No wave stands higher than this above still water, or lies lower than this beneath it. */
const float CREST = 4.0, TROUGH = 3.0;

/** Height of the sea's surface above still water: the swell, and the two longest layers of wind waves where the ocean's weather reaches. */
float seaHeight(vec2 xz, float along, float open, float wind, out Swell sw) {
  sw = swellAt(xz, uTime, along);
  float h = sw.h;
  if (open > 0.02) h += (waveLayer(xz, uTime, 0).x * 0.5 + waveLayer(xz, uTime, 1).x * 0.8) * open * wind * smoothstep(0.0, 2.5, sw.depth);
  // Broken water is not smooth. It heaves, most where it has just broken.
  if (sw.foam > 0.05) h += (waveLayer(xz, uTime * 1.7, 2).x * 2.4 + waveLayer(xz, uTime * 1.7, 3).x * 3.2) * sw.foam * min(1.0, sw.depth * 1.5);
  return h;
}

/**
 * A breaking wave leans past upright, which a surface with one height at each point cannot do. So the surface is sheared:
 * the higher a point of a pitching wave, the further forward it has been carried. This gives the place on the unsheared
 * sea that a point in the air or the water came from, which is where to ask how high the sea is.
 */
vec2 unpitch(vec3 p, Swell sw) {
  float carried = sw.pitch * 2.2 * max(0.0, p.y - 0.2 * sw.tall);
  return carried > 0.001 ? p.xz + normalize(sw.count) * carried : p.xz;
}

/** Foam for a patch of water that is \`cover\` foam, 0 to 1: how white it is. A little foam is a lace of bubble walls; a lot is solid. */
float foamAt(vec2 xz, float cover, float foot) {
  float l1 = log2(max(foot * 81.0, 1.0)), l2 = log2(max(foot * 270.0, 1.0));
  vec4 a = textureLod(tFoam, mat2(0.8, 0.6, -0.6, 0.8) * xz / 6.3 + uTime * 0.004, l1), b = textureLod(tFoam, mat2(0.94, -0.34, 0.34, 0.94) * xz / 1.9 - uTime * 0.006, l2);
  float walls = a.r * 0.6 + b.r * 0.55, lace = smoothstep(1.15 - cover * 1.1, 1.4 - cover * 1.1, walls * 0.7 + a.g * 0.5), solid = smoothstep(0.7, 1.0, cover);
  return clamp(max(lace * (0.5 + 0.5 * cover), solid * (0.78 + 0.22 * walls)) + b.b * cover * 0.4, 0.0, 1.0);
}
`;
const FRAGMENT = /* glsl */ `
varying vec2 vUv;
${DEPTH_GLSL}
${SKY_GLSL}
${OCEAN_GLSL}
${WORLD_GLSL}
${SURF_GLSL}
uniform sampler2D tLevel;
uniform sampler2D tFog;
uniform float uTime;
uniform vec3 uLevelMap;
uniform vec4 uRiver;
uniform vec2 uFogTexel;
${WATER}

/** The water level over a point: the sea beyond the map, and far below ground where it is dry. */
float levelAt(vec2 xz) {
  vec2 g = worldUv(xz);
  if (uLevelMap.z < 0.5 || g.x < 0.0 || g.y < 0.0 || g.x > 1.0 || g.y > 1.0) return 0.0;
  return texture2D(tLevel, (g * (uLevelMap.y - 1.0) + 0.5) / uLevelMap.y).r;
}

/** How much of the sky is hidden from a point by what stands round it: 1 in the open, less in a corner. */
float openness(vec3 P, float z) {
  // The surface's facing, from whichever neighbours lie on the same surface.
  float zl = depthAt(vUv - vec2(uTexel.x, 0.0)), zr = depthAt(vUv + vec2(uTexel.x, 0.0)), zd = depthAt(vUv - vec2(0.0, uTexel.y)), zu = depthAt(vUv + vec2(0.0, uTexel.y));
  vec3 dx = abs(zl - z) < abs(zr - z) ? P - viewAt(vUv - vec2(uTexel.x, 0.0), zl) : viewAt(vUv + vec2(uTexel.x, 0.0), zr) - P;
  vec3 dy = abs(zd - z) < abs(zu - z) ? P - viewAt(vUv - vec2(0.0, uTexel.y), zd) : viewAt(vUv + vec2(0.0, uTexel.y), zu) - P;
  vec3 n = normalize(cross(dx, dy));
  float R = clamp(z * 0.03, 0.9, 16.0), spin = 6.2831853 * grain(gl_FragCoord.xy), shut = 0.0;
  vec2 reach = R / (z * uTan * 2.0);
  for (int i = 0; i < 10; i++) {
    float k = (float(i) + 0.5) / 10.0, a = spin + float(i) * 2.399963;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * reach * sqrt(k);
    vec3 v = viewAt(uv, depthAt(uv)) - P;
    float d = length(v);
    shut += max(0.0, dot(n, v) / (d + 1e-4) - 0.12) * (1.0 - smoothstep(R * 0.6, R * 1.6, d));
  }
  return clamp(1.0 - shut * 0.21, 0.0, 1.0);
}

/**
 * The fog as drawn at half size, for a full-size pixel at depth z. Each of the four fog
 * pixels round it counts for more the closer the depth it was worked out at is to this
 * pixel's own, so a near wall does not wear the fog that belongs to the hill behind it.
 */
vec4 fogOver(float z) {
  vec2 f = vUv / uFogTexel - 0.5, base = floor(f), fr = f - base;
  vec4 sum = vec4(0.0); float total = 0.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec2 c = (base + vec2(float(i), float(j)) + 0.5) * uFogTexel;
    float zc = depthAt(c), w = (i == 0 ? 1.0 - fr.x : fr.x) * (j == 0 ? 1.0 - fr.y : fr.y) / (0.03 + abs(zc - z) / min(zc, z) * 30.0);
    sum += texture2D(tFog, c) * w; total += w;
  }
  return sum / max(total, 1e-5);
}

/** The sky and its clouds in a direction, for a mirror. */
vec3 skyMirror(vec3 r) { vec3 c = skyColor(r); vec4 cloud = skyClouds(r); return mix(c, cloud.rgb, cloud.a); }

void main() {
  vec3 color = texture2D(tColor, vUv).rgb;
  // One pixel that is not a number becomes a black screen once bloom has spread it.
  if (!(color.r + color.g + color.b < 1e6)) color = vec3(0.0);
  float z = depthAt(vUv);
  bool sky = z > 1e6;
  vec3 ray = rayAt(vUv), dir = normalize(ray);
  float dist = sky ? 60000.0 : z * length(ray);
  vec3 P = uCamPos + dir * dist;
  vec3 light = uSunColor * max(uSunDir.y, 0.0) * 0.3 + uZenith * 1.1 + uHorizon * 0.35;

  if (!sky) color *= mix(1.0, openness(viewAt(vUv, z), z), 0.8);

  // ---- water. First, is this pixel water, and how far off is its surface?
  float level = sky ? 0.0 : levelAt(P.xz), eyeLevel = levelAt(uCamPos.xz);
  bool lake = level > 0.5, down = dir.y < -1e-4, sunk = uCamPos.y < eyeLevel - 0.05;
  float far = -1.0, along = 0.5, open = 0.0, wind = 1.0, reach = 0.0, mist = 0.0;
  Swell sw = Swell(0.0, vec2(0.0), 0.0, 0.0, 0.0, 30.0, 0.0, 0.0, vec2(0.0), 0.0, 0.0);
  if (sunk) {
    // Eyes under water: everything is seen through it.
    color = mix(color * vec3(0.4, 0.74, 0.78), vec3(0.015, 0.07, 0.085) * light, 1.0 - exp(-min(dist, 400.0) * 0.16));
    dist = min(dist, 80.0);
  } else if (lake) {
    if (P.y < level - 0.02 && uCamPos.y > level) { far = (uCamPos.y - level) / max(-dir.y, 1e-4); sw.depth = level - P.y; }
  } else if (sky ? (down || uCamPos.y < CREST) : P.y < CREST) {
    // The sea. Where the line of sight meets still water is the answer in the bay, and the place to ask how rough it is anywhere.
    float still = down ? uCamPos.y / -dir.y : 1e9;
    vec3 ask = still < dist ? uCamPos + dir * still : (sky ? uCamPos + dir * 400.0 : P);
    reach = textureLod(tSwell, clamp(worldUv(ask.xz), 0.0, 1.0), 0.0).a;
    along = textureLod(tNoise, ask.xz * 0.0011, 0.0).r;
    open = smoothstep(0.08, 0.6, reach);
    // The wind falls on water in patches. On the bay some of those patches are slicks with no ripple on them at all.
    float gust = textureLod(tNoise, ask.xz * 0.0017 - uTime * 0.0009, 0.0).r;
    wind = mix(0.12 + 1.1 * smoothstep(0.3, 0.75, gust), 0.6 + 0.7 * gust, open);
    if (reach < 0.04 || min(still, dist) > 1800.0) {
      if (sky ? down : P.y < -0.02 && level > -500.0) far = still;
    } else {
      // Waves with height. Follow the line of sight from where it comes down to the level of the highest crest. A wave can
      // only hide what is behind it at its crest, so the walk goes from crest to crest, asking at each whether the line has
      // gone under. Evenly spaced steps would stride over whole waves when the eye is low, and the sea would look flat.
      float t0 = down ? max(0.0, (uCamPos.y - CREST) / -dir.y) : 0.0, t1 = min(dist, down ? (uCamPos.y + TROUGH) / -dir.y : 900.0);
      if (dir.y > 1e-4) t1 = uCamPos.y < CREST ? min(t1, (CREST - uCamPos.y) / dir.y) : -1.0;
      if (t1 > t0) {
        // Far off, a wave's height no longer moves it a pixel, and it is flattened.
        float flatten = 1.0 - smoothstep(700.0, 1500.0, t0), ta = t0, tb = t1, gb = 1.0;
        float ga = uCamPos.y + dir.y * t0 - seaHeight(unpitch(uCamPos + dir * t0, sw), along, open, wind, sw) * flatten;
        if (ga < 0.0) far = max(t0, 0.05);
        else {
          for (int i = 0; i < 12; i++) {
            float rate = dot(dir.xz, sw.count), gap = rate > 0.0 ? 1.0 - sw.part : sw.part;
            if (gap < 0.08) gap += 1.0;
            float t = ta + clamp(abs(rate) > 1e-5 ? gap / abs(rate) : 1e9, 1.0, 12.0 + ta * 0.3);
            if (t >= t1) break;
            float g = uCamPos.y + dir.y * t - seaHeight(unpitch(uCamPos + dir * t, sw), along, open, wind, sw) * flatten;
            // Spray hangs over a crest that is breaking, thickest just above it. It is thrown highest at the moment the wave
            // goes over, and never evenly: it is thick along one stretch of the crest and torn open along the next.
            float thrown = max(sw.pitch, sw.broke * 0.5) * (1.0 - smoothstep(0.0, 0.1, min(sw.part, 1.0 - sw.part)));
            if (thrown > 0.01) {
              float crestward = dot(uCamPos.xz + dir.xz * t, vec2(-SW_HEADING.y, SW_HEADING.x)), above = uCamPos.y + dir.y * t;
              float rag = textureLod(tNoise, vec2(crestward * 0.047, uTime * 0.09), 0.0).r, streak = textureLod(tNoise, vec2(crestward * 0.29, above * 0.13 - uTime * 0.22), 0.0).g;
              float high = 0.5 + 0.9 * sw.pitch * sw.broke * sw.tall * (0.4 + rag);
              mist += thrown * exp(-max(g, 0.0) / high) * (0.3 + 1.1 * rag * (0.75 + 0.5 * streak)) * (1.0 - smoothstep(CREST - 1.6, CREST - 0.2, above));
            }
            if (g < 0.0) { tb = t; gb = g; break; }
            ta = t; ga = g;
          }
          if (gb > 0.0) { tb = t1; gb = uCamPos.y + dir.y * t1 - seaHeight(unpitch(uCamPos + dir * t1, sw), along, open, wind, sw) * flatten; }
          if (gb < 0.0) {
            // Close in on the crossing.
            for (int k = 0; k < 6; k++) {
              float m = ta + (tb - ta) * clamp(ga / (ga - gb), 0.1, 0.9), gm = uCamPos.y + dir.y * m - seaHeight(unpitch(uCamPos + dir * m, sw), along, open, wind, sw) * flatten;
              if (gm < 0.0) { tb = m; gb = gm; } else { ta = m; ga = gm; }
            }
            far = tb;
          }
        }
        if (far > 0.0) seaHeight(unpitch(uCamPos + dir * far, sw), along, open, wind, sw);
      }
    }
  }

  if (far > 0.0) {
    vec3 S = uCamPos + dir * far;
    // How many metres of water one pixel covers along the line of sight. Waves smaller than that are not drawn; they roughen the mirror instead.
    float foot = far * uTexel.y * 2.0 * uTan.y / max(abs(dir.y), 0.02), calm = lake ? 0.5 : smoothstep(0.0, 1.2, sw.depth) * 0.85 + 0.15;
    if (lake) { float gust = textureLod(tNoise, S.xz * 0.0031 - uTime * 0.0011, 0.0).r; wind = 0.1 + 0.9 * smoothstep(0.3, 0.75, gust); }
    // Six layers of wind waves, longest first. The ocean has all of them. The bay and the lakes have only the short ones, and gently.
    vec2 slope = sw.slope, broad = sw.slope; float rough2 = 0.0, caps = 0.0;
    for (int j = 0; j < WAVE_LAYERS; j++) {
      float side = WAVE_SIDE[j], g = (j == 0 ? 0.5 * open : j == 1 ? mix(0.03, 0.8, open) : j == 2 ? mix(0.12, 1.0, open) : j == 3 ? mix(0.3, 1.0, open) : j == 4 ? mix(0.42, 1.0, open) : mix(0.45, 0.9, open)) * wind * calm;
      if (g < 0.004) continue;
      float seen = 1.0 - smoothstep(side / 48.0, side / 20.0, foot);
      if (seen > 0.003) { vec4 w = waveLayer(S.xz, uTime, j); slope += w.yz * g * seen * (j > 1 ? 1.0 + 3.0 * sw.foam : 1.0); broad += w.yz * g * seen * (j < 2 ? 1.0 : 0.2); if (j < 3) caps += smoothstep(0.3, 0.46, w.a) * g * seen * open * 0.7; }
      rough2 += (1.0 - seen) * g * g * 0.0072;
    }
    float rough = clamp(sqrt(rough2) * 5.0, 0.0, 1.0);
    // Sheared, the surface no longer faces the way its slope alone says. Above the lip of a pitching wave it faces down.
    float tip = sw.pitch * 2.2 * step(0.2 * sw.tall, S.y), top = sw.tall > 0.05 ? clamp((S.y - 0.2 * sw.tall) / (0.55 * sw.tall), 0.0, 1.0) : 0.0;
    vec3 n = normalize(vec3(-slope.x, 1.0 - tip * dot(slope, normalize(sw.count + 1e-9)), -slope.y));
    float roofed = step(n.y, 0.0);

    // Through the surface: the bed, bent a little by the waves, dimmed and tinted by the water over it.
    float thick = sky ? 80.0 : max(dist - far, 0.0);
    vec2 bent = vUv + slope * 0.035 * min(1.0, thick * 0.3) / (1.0 + far * 0.03);
    float zb = depthAt(bent);
    vec3 Pb = uCamPos + rayAt(bent) * zb;
    vec3 bed = color; float through = thick;
    if (zb < 1e6 && Pb.y < S.y) { bed = texture2D(tColor, bent).rgb; through = distance(Pb, S); } else Pb = P;
    // Sunlight focused by the ripples nets the bed with moving light where the water is shallow.
    vec2 cu = Pb.xz * 0.11;
    float net = pow(max(0.0, 1.0 - abs(textureLod(tNoise, cu + vec2(uTime * 0.021, uTime * 0.013), 1.0).r - textureLod(tNoise, cu * 1.31 - vec2(uTime * 0.017, uTime * 0.023) + 0.5, 1.0).r) * 7.0), 3.0);
    bed *= 1.0 + net * 0.9 * exp(-max(S.y - Pb.y, 0.0) * 0.5) * clamp(uSunDir.y * 4.0, 0.0, 1.0) * (sky ? 0.0 : 1.0);
    // Bay water is green and cloudy, ocean water bluer; neither lets red through far.
    // Surf is full of sand and air, so on the ocean side the water hides its bed sooner.
    // A river or a harbour has its own colour, and silt enough to hide its bed in a metre or two.
    vec3 body = (lake ? vec3(0.02, 0.05, 0.034) : mix(uRiver.a > 0.0 ? uRiver.rgb : vec3(0.014, 0.05, 0.05), vec3(0.03, 0.068, 0.062), open)) * light;
    // A park lake is cloudier still, and hides its bed within a metre.
    float cloud = lake ? 1.0 : open;
    vec3 below = bed * exp(-(vec3(0.5, 0.14, 0.11) * mix(1.5, 2.2, cloud) + (lake ? 4.5 : 0.8 * open + uRiver.a)) * through) + body * (1.0 - exp(-through * (mix(0.5, 1.6, cloud) + (lake ? 0.0 : uRiver.a))));
    // A crest is thin, and light comes through it: green where the sun is behind the wave, most of all in the face of one about to break.
    // It is strongest where the wave is thinnest, near the top of the face, and it is gone by the time the wave is too far off to see a face on.
    float lift = clamp(sw.h / 1.6, 0.0, 1.0), toSun = pow(max(dot(dir, uSunDir), 0.0), 2.0), thinness = (sw.face * lift * sqrt(lift) + sw.pitch * top * 0.8) * (1.0 - smoothstep(0.3, 1.5, foot));
    below += vec3(0.05, 0.25, 0.2) * uSunColor * (lift * 0.03 + thinness * 0.42) * (0.25 + 0.75 * toSun) + body * (lift * 0.4 + thinness) * 0.9;

    // The mirror: the sky and its clouds, and whatever on the screen stands over the water.
    vec3 r = reflect(dir, n); r.y = abs(r.y) + 0.015 + rough * 0.1; r = normalize(r);
    vec3 mirror = skyMirror(r);
    // The shore and the ships are mirrored by the broad shape of the water only. Following every ripple, their image
    // breaks into specks, where the eye sees a smear.
    vec3 rb = reflect(dir, normalize(vec3(-broad.x, 1.0, -broad.y))); rb.y = abs(rb.y) + 0.015; rb = normalize(rb);
    vec3 sv = (uView * vec4(S, 1.0)).xyz, rv = mat3(uView) * rb;
    float stride = max(1.2, far * 0.03);
    vec3 at = sv + rv * stride * grain(gl_FragCoord.xy) * 0.5, was = at;
    for (int i = 0; i < 24; i++) {
      was = at; at += rv * stride;
      if (at.z > -uNear) break;
      vec4 clip = uProj * vec4(at, 1.0); vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
      float zs = depthAt(uv);
      if (zs < -at.z && -at.z - zs < stride * 2.0 + 3.0) {
        // Close in on where the ray went behind something, so the mirrored edge is clean.
        for (int k = 0; k < 5; k++) { vec3 mid = (was + at) * 0.5; clip = uProj * vec4(mid, 1.0); vec2 um = clip.xy / clip.w * 0.5 + 0.5; if (depthAt(um) < -mid.z) at = mid; else was = mid; }
        clip = uProj * vec4(at, 1.0); uv = clip.xy / clip.w * 0.5 + 0.5; zs = depthAt(uv);
        vec3 hit = uCamPos + mat3(uCamWorld) * viewAt(uv, zs);
        if (hit.y > S.y + 0.1) { vec2 e = min(uv, 1.0 - uv); mirror = mix(mirror, texture2D(tColor, uv).rgb, smoothstep(0.0, 0.08, min(e.x, e.y)) * (1.0 - 0.6 * rough)); }
        break;
      }
      stride *= 1.2;
    }
    // The sun on the water: hard points of light where the surface is drawn, a broad path where it is too far off to draw.
    // The underside of a lip mirrors the water beneath it, which is dark.
    mirror = mix(mirror, body * 0.6, roofed);
    float glint = max(dot(r, uSunDir), 0.0) * (1.0 - roofed);
    mirror += uSunColor * (pow(glint, mix(1600.0, 70.0, rough)) * mix(26.0, 1.4, rough) + pow(glint, 110.0) * 0.5 * (1.0 - rough));
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(n, -dir), 0.0), 5.0);
    color = mix(below, mirror, fresnel);

    // Foam: where a wave is breaking or has just broken, on the sharpest crests out at sea, and where water meets land.
    float thin = lake ? sw.depth : max(S.y - bedAt(S.xz), 0.0), lap = 0.5 + 0.5 * sin(uTime * 0.9 + S.x * 0.07 + S.z * 0.05);
    float edge = (sky ? 0.0 : 1.0) * (1.0 - smoothstep(0.0, 0.2 + 0.3 * lap, thin)) * (lake ? 0.25 : mix(0.4, 1.0, open));
    // A line of broken water is never even along its length: it is thick in one place and torn open in the next.
    float torn = sw.foam > 0.01 ? mix(0.5, 1.3, textureLod(tNoise, S.xz * 0.023 + uTime * 0.003, 0.0).r) : 1.0;
    float cover = clamp(max(max(sw.foam * torn, caps), max(edge, sw.pitch * smoothstep(0.7, 1.0, top))), 0.0, 1.0);
    if (cover > 0.004) {
      // Foam is not flat white. It is brightest on top of the pile and on the side the light comes from, and greyer where
      // it lies thin in the trough behind. The sky is brighter toward the sun, so foam leans toward that light as well.
      float pile = clamp(sw.h / max(0.6 * sw.tall, 0.05), 0.0, 1.0), lean = dot(n, normalize(vec3(uSunDir.x, 0.3, uSunDir.z)));
      vec3 foamLight = uSunColor * (0.1 * max(uSunDir.y, 0.0) + 0.75 * max(dot(n, uSunDir), 0.0)) + (uZenith * 1.25 + uHorizon * 0.45) * (0.66 + 0.34 * n.y) * (1.0 + 0.4 * lean);
      foamLight *= mix(0.74, 1.14, max(pile, sw.broke * sw.face));
      color = mix(color, foamLight, foamAt(S.xz + sw.slope * 0.8, cover, foot));
    }
    dist = far; P = S; sky = false;
  } else if (!sky && !sunk && !lake && reach > 0.04 && P.y > -0.4 && P.y < 2.4 && abs(P.y - bedAt(P.xz)) < 0.3) {
    // The beach. A broken wave sends a sheet of water up the sand and drains back, and the sand it has covered stays wet.
    vec3 wash = swashAt(P, uTime, along);
    if (wash.z > 0.003) {
      float glance = 0.02 + 0.98 * pow(1.0 - max(-dir.y, 0.0), 5.0), foot = dist * uTexel.y * 2.0 * uTan.y / max(abs(dir.y), 0.02);
      // Wet sand is darker than dry, and at a low angle it is a mirror.
      vec3 mirror = skyMirror(normalize(vec3(dir.x, abs(dir.y) + 0.02, dir.z)));
      color = mix(color, color * vec3(0.5, 0.52, 0.56), wash.z * 0.85);
      color = mix(color, mirror, glance * wash.z * mix(0.55, 0.95, wash.x));
      // The leading edge of the sheet is foam, and it leaves lace behind it as it drains.
      float cover = max(wash.y, wash.x * 0.35);
      if (cover > 0.004) color = mix(color, (uSunColor * 0.4 * max(uSunDir.y, 0.0) + uZenith * 1.35 + uHorizon * 0.5) * 0.92, foamAt(P.xz, cover, foot));
    }
  }

  // Spray is a veil in front of whatever else the pixel shows, lit by the sky and, looking toward the sun, by the sun through it.
  if (mist > 0.003) color = mix(color, (uSunColor * (0.2 * max(uSunDir.y, 0.0) + 0.5 * pow(max(dot(dir, uSunDir), 0.0), 4.0)) + uZenith * 1.3 + uHorizon * 0.6) * 0.9, min(mist, 0.8));

  // ---- air. What haze adds is the sky at the horizon that way, so far things melt into what is behind them.
  if (!sky) color = mix(color, skyColor(normalize(vec3(dir.x, 0.035 + max(dir.y, 0.0) * 0.25, dir.z))), hazeTo(dir, dist));

  // ---- fog
  vec4 fog = fogOver(z);
  gl_FragColor = vec4(color * fog.a + fog.rgb, 1.0);
}
`;
export class AirPass {
    uniforms;
    quad;
    constructor(view, sky, fog, time, reversed, world) {
        this.uniforms = {
            ...view, ...sky.uniforms, tLevel: { value: null }, tFog: { value: fog }, uTime: time, uLevelMap: { value: new THREE.Vector3(1, 1, 0) }, uRiver: { value: new THREE.Vector4(0, 0, 0, 0) }, uFogTexel: { value: new THREE.Vector2(1, 1) },
            tBed: { value: null }, tSwell: { value: null }, uSwell: { value: new THREE.Vector2() }, uBedSize: { value: 1 }, uWorld: world, tWaves: { value: null }, tFoam: { value: null }, uWave: { value: new THREE.Vector3(0.02, 0.9, 0.08) },
        };
        const material = new THREE.ShaderMaterial({ uniforms: this.uniforms, defines: reversed ? { REVERSED: 1 } : {}, depthTest: false, depthWrite: false, vertexShader: QUAD_VERTEX, fragmentShader: FRAGMENT });
        material.name = 'air';
        this.quad = new FullScreenQuad(material);
    }
    render(renderer, target) { renderer.setRenderTarget(target); this.quad.render(renderer); }
}
