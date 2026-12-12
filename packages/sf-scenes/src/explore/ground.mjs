/**
 * The ground material: Fly for Fog's, fed from the cover map (`cover.mjs`) instead of the
 * game's baked map. Per pixel it mixes the game's close-up textures (`textures.mjs`) of
 * lawn, woodland floor, dry grass, sand, rock and paving by the weights the cover map gives,
 * turns steep ground to rock, darkens sand where the sea wets it, and lets low sun shine
 * through grass blades.
 */
import * as THREE from 'three';
import { GROUND_TILE, buildGroundTextures } from './textures.mjs';
import { WORLD_GLSL } from './world-map.mjs';

const PARS = /* glsl */ `
#ifdef CULL
uniform sampler2D localCoverage;
uniform vec4 localBounds;
uniform vec4 localGrid;
#endif
uniform sampler2D tCover;
uniform highp sampler2DArray tAlbedo;
uniform highp sampler2DArray tDetail;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
${WORLD_GLSL}
float gHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

const SURFACE = /* glsl */ `
vec3 wp = vWorldPos;
vec4 cover = texture2D(tCover, worldUv(wp.xz));
vec2 guv = wp.xz / ${GROUND_TILE.toFixed(1)};
float macro = gNoise(wp.xz * 0.017) * 0.6 + gNoise(wp.xz * 0.13 + 7.0) * 0.4;
float fine = 1.0 - smoothstep(0.25, 1.4, length(fwidth(wp.xz)));
float close = 1.0 - smoothstep(550.0, 950.0, distance(cameraPosition, wp));

// Woodland and paving win over lawn; sand gives way to paving, as a beach does to the road behind it.
float built = cover.a, wood = cover.b * (1.0 - built), sandy = cover.g * (1.0 - built);
float lawn = cover.r * (1.0 - wood) * (1.0 - built) * (1.0 - sandy);
// High in a park, above the fog's reach, the grass is the gold of a dry California hill.
float dry = lawn * smoothstep(70.0, 120.0, wp.y + (macro - 0.5) * 30.0);
lawn -= dry;
float yard = max(0.0, 1.0 - built - wood - sandy - lawn - dry);
#ifdef FAR_GROUND
// Past the city, on the hills of Marin and the East Bay, unwatered grass is gold all summer.
float wild = yard * smoothstep(40.0, 140.0, wp.y + (macro - 0.5) * 50.0);
dry += wild; yard -= wild;
#endif
float slope = 1.0 - normalize(vWorldNormal).y;
float wRock = (1.0 - built) * smoothstep(0.32, 0.52, slope + (macro - 0.5) * 0.12);
float wSand = sandy * (1.0 - wRock);
float wDirt = (wood * 0.6 + yard * 0.3) * (1.0 - wRock);
float wGrass = (lawn + yard * 0.7 + dry + wood * 0.4) * (1.0 - wRock);
float wPaved = built * (1.0 - wRock);

// A four-metre tile of grass laid over a lawn shows as wallpaper from across the park. A second copy, six times the size
// and turned, takes over as the tiles get small on the screen, and the two never line up.
vec4 aGrass = texture(tAlbedo, vec3(guv, 0.0)), aDirt = texture(tAlbedo, vec3(guv, 1.0)), aRock = texture(tAlbedo, vec3(guv * 0.5, 2.0));
vec2 guvWide = mat2(0.7986, 0.6018, -0.6018, 0.7986) * guv / 6.3;
aGrass.rgb = mix(aGrass.rgb, texture(tAlbedo, vec3(guvWide, 0.0)).rgb, 0.3 + 0.5 * smoothstep(0.015, 0.11, length(fwidth(guv))));
vec4 aSand = texture(tAlbedo, vec3(guv, 3.0)), aConcrete = texture(tAlbedo, vec3(guv, 5.0));
aSand.rgb = mix(aSand.rgb, texture(tAlbedo, vec3(guvWide.yx * 1.37 + 0.31, 3.0)).rgb, 0.3 + 0.5 * smoothstep(0.015, 0.11, length(fwidth(guv)))) * mix(0.9, 1.06, macro);
// Heights make one layer end raggedly in the next instead of fading through it.
wGrass *= 0.3 + aGrass.a; wDirt *= 0.3 + aDirt.a; wRock *= 0.4 + aRock.a; wSand *= 0.3 + aSand.a;
float wSum = wGrass + wDirt + wRock + wSand + wPaved + 1e-4;
wGrass /= wSum; wDirt /= wSum; wRock /= wSum; wSand /= wSum; wPaved /= wSum;

// One grass texture in four moods: lawn, yard, woodland floor, and dry hillside.
float mood = lawn + yard + dry + wood + 1e-4;
vec3 lush = aGrass.rgb * vec3(0.8, 1.18, 0.62), gold = vec3(dot(aGrass.rgb, vec3(0.5))) * vec3(1.85, 1.5, 0.74);
vec3 grass = (lush * lawn + aGrass.rgb * vec3(0.78, 0.92, 0.66) * yard + gold * dry * (0.6 + 0.4 * macro) + aGrass.rgb * vec3(0.6, 0.78, 0.55) * wood) / mood;
grass *= mix(0.88, 1.08, macro);
vec3 paved = aConcrete.rgb * mix(0.85, 1.05, macro);
vec3 gAlbedo = grass * wGrass + aDirt.rgb * wDirt + aRock.rgb * mix(0.8, 1.15, macro) * wRock + aSand.rgb * wSand + paved * wPaved;
vec4 dt = texture(tDetail, vec3(guv, 0.0)) * wGrass + texture(tDetail, vec3(guv, 1.0)) * wDirt + texture(tDetail, vec3(guv * 0.5, 2.0)) * wRock + texture(tDetail, vec3(guv, 3.0)) * wSand + texture(tDetail, vec3(guv, 5.0)) * wPaved;

float gRough = mix(0.92, dt.b, close);
float gBlades = wGrass;
gAlbedo *= mix(1.0, dt.a, (0.6 * fine + 0.2) * close);
vec3 gBump = vec3(dt.r - 0.5, 0.0, dt.g - 0.5) * 2.2 * fine * close;
// Wet at the water's edge.
float wet = (1.0 - smoothstep(0.05, 0.7, wp.y)) * wSand;
gAlbedo *= 1.0 - wet * 0.42; gRough = mix(gRough, 0.35, wet);
diffuseColor.rgb = gAlbedo;
`;

/**
 * `textures` are the game's ground textures (`buildGroundTextures`), shared by every ground material. `far` makes the
 * material for ground past the streamed tiles, whose hills are dry: with `cull`, the streamed tiles' coverage
 * (`midground.mjs`), it gives way wherever a tile has loaded; with `outside`, as on city drive's horizon shell, it leaves
 * the sea world's square to the finer midground.
 */
export function createGroundMaterial({ cover, world, anisotropy = 8, textures = buildGroundTextures(anisotropy), far }) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.name = far ? 'explore-far-ground' : 'explore-ground';
  if (far) material.defines = { FAR_GROUND: '', ...(far.cull && { CULL: '' }), ...(far.outside && { OUTSIDE: '' }) };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { tCover: { value: cover }, tAlbedo: { value: textures.albedo }, tDetail: { value: textures.detail }, uWorld: world }, far?.cull ?? {});
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos;\nvarying vec3 vWorldNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWorldNormal = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <map_fragment>', SURFACE)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        #ifdef OUTSIDE
        vec2 squareUv = worldUv(vWorldPos.xz);
        if (all(greaterThan(squareUv, vec2(0.0))) && all(lessThan(squareUv, vec2(1.0)))) discard;
        #endif
        #ifdef CULL
        // Ground past the tiles gives way to the streamed tiles wherever they have loaded.
        if (all(greaterThanEqual(vWorldPos.xz, localBounds.xy)) && all(lessThan(vWorldPos.xz, localBounds.zw))) {
          vec2 tileCell = floor(vWorldPos.xz / 320.0) - localGrid.xy;
          if (texture2D(localCoverage, (tileCell + 0.5) / localGrid.zw).r > 0.5) discard;
        }
        #endif`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + mat3(viewMatrix) * gBump);')
      // Grass is blades standing on end. Light comes through them from behind, and their sides catch it when they are seen
      // from low down. The light used is the sun as it reaches this spot, shadows and all.
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        #if NUM_DIR_LIGHTS > 0
        {
          float gBack = pow(saturate(dot(geometryViewDir, -directionalLights[0].direction)), 2.0), gLow = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 2.0);
          reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.45, 1.3, 0.5) * (RECIPROCAL_PI * gBlades * (gBack * (0.35 + 0.9 * gLow) + gLow * 0.12));
        }
        #endif`);
  };
  material.customProgramCacheKey = () => `explore-ground2${far?.cull ? '-cull' : ''}${far?.outside ? '-outside' : ''}${far ? '-far' : ''}`;
  return material;
}
