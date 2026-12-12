/**
 * The last step of a frame: from the scene's light to the colours on the screen.
 *
 * The scene is drawn in light, where the sun can be five hundred times brighter than a
 * shadow. This pass does what a camera and a colourist do with that: it sets the
 * exposure, rolls the brightest light off the way film does, sharpens a little, deepens
 * the colours that are dull more than the ones already vivid, warms the highlights and
 * cools the shadows when the sun is low, darkens the corners, and breaks up the bands a
 * smooth sky would otherwise show in eight bits.
 *
 * The exposure has two parts. The stage gives the one that goes with the hour, and the
 * light meter (`meter.mjs`) corrects it for what is actually in view.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
/** The exposure is worked out once, at the corners, from what the meter read. */
const VERTEX = /* glsl */ `
varying vec2 vUv;
varying float vExposure;
uniform sampler2D tMeter;
uniform float uExposure, uKey, uOpen;
void main() {
  vUv = uv;
  // The hour sets the exposure a photographer would start from. The meter moves it part of the way toward making this
  // particular view a middle grey: enough to open up a shaded street and close down into the sun. How far it may open
  // is \`uOpen\`, which the stage lowers after dark so that night does not come out looking like day.
  float seen = exp(texelFetch(tMeter, ivec2(0, 0), 0).r);
  vExposure = uExposure * clamp(pow(uKey / (seen * uExposure), 0.62), 0.6, uOpen);
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;
const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying float vExposure;
uniform sampler2D tHdr;
uniform sampler2D tRays;
uniform vec2 uTexel;
uniform float uGolden, uTime, uRays;
// The ACES film curve, as three.js fits it.
vec3 aces(vec3 c) {
  const mat3 ACES_IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 ACES_OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  c = ACES_IN * c;
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  return clamp(ACES_OUT * c, 0.0, 1.0);
}
vec3 film(vec3 c) {
  c *= vExposure / 0.6;
  // The curve run on each colour by itself bleaches whatever is bright: a red sky goes yellow and then white. Run on the
  // brightest of the three and scaled back, it keeps the colour. Half of each keeps a sunset red and still lets the sun burn out.
  float peak = max(c.r, max(c.g, c.b));
  vec3 kept = c / max(peak, 1e-5) * aces(vec3(peak)).g;
  return mix(aces(c), kept, 0.5);
}
vec3 develop(vec2 uv) { return film(texture2D(tHdr, uv).rgb + texture2D(tRays, uv).rgb * uRays); }
void main() {
  vec3 c = develop(vUv);
  // Sharpen: push each pixel away from the mean of its four neighbours.
  vec3 around = (develop(vUv + vec2(uTexel.x, 0.0)) + develop(vUv - vec2(uTexel.x, 0.0)) + develop(vUv + vec2(0.0, uTexel.y)) + develop(vUv - vec2(0.0, uTexel.y))) * 0.25;
  c = max(c + (c - around) * 0.4, 0.0);
  // Dull colours gain more than vivid ones, so nothing turns to paint.
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), vivid = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, 1.0 + 0.32 * (1.0 - vivid));
  // Low sun: warm where it is bright, cool where it is not.
  c += (vec3(0.034, 0.008, -0.022) * smoothstep(0.3, 0.9, l) + vec3(-0.014, 0.002, 0.024) * (1.0 - smoothstep(0.0, 0.32, l))) * uGolden;
  c = clamp(c, 0.0, 1.0);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
  vec2 q = vUv - 0.5;
  c *= 1.0 - dot(q, q) * 0.4;
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uTime * 61.0, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(c + (grain - 0.5) / 255.0, 1.0);
}
`;
export class Grade {
    uniforms = { tHdr: { value: null }, tRays: { value: null }, uTexel: { value: new THREE.Vector2() }, tMeter: { value: null }, uExposure: { value: 0.7 }, uKey: { value: 0.3 }, uOpen: { value: 1.75 }, uGolden: { value: 0 }, uTime: { value: 0 }, uRays: { value: 0 } };
    quad;
    black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    constructor() {
        this.black.needsUpdate = true;
        const material = new THREE.ShaderMaterial({ uniforms: this.uniforms, depthTest: false, depthWrite: false, vertexShader: VERTEX, fragmentShader: FRAGMENT });
        material.name = 'grade';
        this.quad = new FullScreenQuad(material);
    }
    setSize(width, height) { this.uniforms.uTexel.value.set(1 / width, 1 / height); }
    /** Draws `hdr` to the screen. `rays` is the light in the air round the sun, if there is any to add, and `meter` is what the light meter read. */
    render(renderer, hdr, rays, meter, time) {
        const u = this.uniforms;
        u.tHdr.value = hdr;
        u.tMeter.value = meter;
        u.tRays.value = rays ?? this.black;
        u.uRays.value = rays ? 1 : 0;
        u.uTime.value = time % 97;
        renderer.setRenderTarget(null);
        this.quad.render(renderer);
    }
}
