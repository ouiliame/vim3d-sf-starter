/**
 * Draws Karl. For every pixel a ray is walked through the layer of fog, from the eye to
 * whatever the scene has there, adding up how much light the fog sends toward the eye and
 * how much of what is behind it still shows.
 *
 * The fog is lit the way cloud is. Sunlight reaches a little way in from the top, so the
 * lid of the layer is bright and takes the colour of the sun, the inside is lit only by
 * the sky, and two extra samples toward the sun let each billow shade the next. Seen from
 * above at sunset that is a red sea with the hills and towers standing in it. After dark
 * the city lights it amber from below.
 *
 * The walk is done at half the screen's width and height, which is a quarter of the work.
 * A second small pass takes the grain out of it, and `air.mjs` scales the result up, taking
 * care at edges.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { KARL_GLSL } from './karl.mjs';
import { WORLD_GLSL } from './world-map.mjs';
import { DEPTH_GLSL, QUAD_VERTEX } from './depth.mjs';
import { SKY_GLSL } from './sky.mjs';
const FRAGMENT = /* glsl */ `
varying vec2 vUv;
${DEPTH_GLSL}
${SKY_GLSL}
${WORLD_GLSL}
${KARL_GLSL}
void main() {
  float z = depthAt(vUv);
  vec3 ray = rayAt(vUv), dir = normalize(ray);
  float reach = z > 1e6 ? 40000.0 : min(z * length(ray), 40000.0), lid = uKarl.y * 1.45 + 90.0;
  // The stretch of the line of sight that lies between the sea and the top of the layer.
  float t0 = 0.0, t1 = reach;
  if (abs(dir.y) > 1e-5) { float a = -uCamPos.y / dir.y, b = (lid - uCamPos.y) / dir.y; t0 = max(0.0, min(a, b)); t1 = min(reach, max(a, b)); }
  else if (uCamPos.y < 0.0 || uCamPos.y > lid) t1 = -1.0;
  vec3 lightOut = vec3(0.0); float through = 1.0;
  if (t1 > t0 + 0.5 && uKarl.x > -0.1) {
    float span = t1 - t0, mu = dot(dir, uSunDir);
    // Each pixel starts its steps at a different place, and a different one every frame, so the steps show as fine grain and not as bands.
    float jitter = grain(gl_FragCoord.xy + mod(uSkyTime * 60.0, 64.0) * 5.588238);
    // Fog throws light forward, so it glows round the sun and is duller with the sun behind.
    float forward = mix(1.0, min(skyForward(mu, 0.62), 6.0), 0.5);
    vec3 skyLight = uZenith * 1.25 + uHorizon * 0.55;
    // Fog a long way off fades into the air like everything else.
    vec3 far = skyColor(normalize(vec3(dir.x, 0.035 + max(dir.y, 0.0) * 0.25, dir.z)));
    // Steps grow by a constant ratio: a few metres long at the eye, kilometres long at the horizon.
    float grow = log(1.0 + span / 400.0), ta = t0;
    const int N = 40;
    for (int i = 0; i < N; i++) {
      float tb = t0 + 400.0 * (exp(grow * float(i + 1) / float(N)) - 1.0), dt = tb - ta, t = ta + dt * jitter;
      ta = tb;
      vec3 p = uCamPos + dir * t; vec2 lay, other;
      float rho = karlDensity(p, dt, lay);
      if (rho < 1e-5) continue;
      float below = max(lay.x - p.y, 0.0);
      // How much sun gets down to here: through the fog overhead, and past the billows that stand toward the sun.
      float sunDepth = uKarl.z * 0.5 * below / max(uSunDir.y, 0.1);
      if (sunDepth < 7.0 && uSunColor.r > 0.004) sunDepth += karlDensity(p + uSunDir * 55.0, 110.0, other) * 65.0 + karlDensity(p + uSunDir * 230.0, 230.0, other) * 140.0;
      sunDepth = min(sunDepth, 12.0);
      // Sunlight that comes straight through, and a share of it that has bounced about inside and reaches deeper.
      vec3 light = uSunColor * (exp(-sunDepth) * forward * 0.4 + exp(-sunDepth * 0.22) * 0.09) + skyLight * (0.24 + 0.5 * exp(-below * uKarl.z * 0.8));
      // After dark the streets light the fog from underneath. There are no streets under the fog at sea.
      light += vec3(0.115, 0.07, 0.033) * uLamps * smoothstep(0.5, 6.0, lay.y) * exp(-max(p.y - lay.y, 0.0) / 120.0);
      light = mix(light, far, hazeTo(dir, t));
      float taken = 1.0 - exp(-rho * dt);
      lightOut += through * taken * light; through *= 1.0 - taken;
      if (through < 0.012) { through = 0.0; break; }
    }
  }
  gl_FragColor = vec4(lightOut, through);
}
`;
/**
 * Starting every pixel's steps at a different place trades bands for grain. The grain is of a kind that the mean of a
 * pixel and its eight neighbours has almost none of, so that mean is taken here, leaving out neighbours that belong to
 * something nearer or further.
 */
const SMOOTH = /* glsl */ `
varying vec2 vUv;
${DEPTH_GLSL}
uniform sampler2D tRaw;
uniform vec2 uRawTexel;
void main() {
  float z = depthAt(vUv); vec4 sum = vec4(0.0); float total = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 uv = vUv + vec2(float(i), float(j)) * uRawTexel;
    float zc = depthAt(uv), w = 1.0 / (0.03 + abs(zc - z) / min(zc, z) * 30.0);
    sum += texture2D(tRaw, uv) * w; total += w;
  }
  gl_FragColor = sum / total;
}
`;
export class FogPass {
    /** The fog as the other passes read it: light it sends to the eye, and in alpha how much of what is behind still shows. */
    target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    raw = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    quad;
    smooth;
    rawTexel = { value: new THREE.Vector2() };
    constructor(view, sky, karl, reversed, world) {
        const defines = reversed ? { REVERSED: 1 } : {};
        const material = new THREE.ShaderMaterial({ uniforms: { ...view, ...sky.uniforms, ...karl.uniforms, uWorld: world }, defines, depthTest: false, depthWrite: false, vertexShader: QUAD_VERTEX, fragmentShader: FRAGMENT });
        material.name = 'fog';
        this.quad = new FullScreenQuad(material);
        const smooth = new THREE.ShaderMaterial({ uniforms: { ...view, tRaw: { value: this.raw.texture }, uRawTexel: this.rawTexel }, defines, depthTest: false, depthWrite: false, vertexShader: QUAD_VERTEX, fragmentShader: SMOOTH });
        smooth.name = 'fog-smooth';
        this.smooth = new FullScreenQuad(smooth);
    }
    /** Sized for a scene `width` by `height`: half of each. */
    setSize(width, height) {
        const w = Math.max(2, Math.ceil(width / 2)), h = Math.max(2, Math.ceil(height / 2));
        this.raw.setSize(w, h);
        this.target.setSize(w, h);
        this.rawTexel.value.set(1 / w, 1 / h);
    }
    render(renderer) {
        renderer.setRenderTarget(this.raw);
        this.quad.render(renderer);
        renderer.setRenderTarget(this.target);
        this.smooth.render(renderer);
    }
}
