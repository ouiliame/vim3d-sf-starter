/**
 * The light meter. A camera, or an eye, sets its exposure by how bright the scene in
 * front of it is: it opens up in a shaded street and closes down facing the sun. This
 * measures the picture the way a camera's meter does and keeps a running answer that
 * follows the scene over a second or so, the way eyes adjust.
 *
 * It is done in two small steps and nothing comes back to the processor. The picture is
 * first reduced to 32 by 20 values, each the mean of the logarithm of the brightness over
 * its part of the screen: the mean of logarithms is what stops one bright sun from
 * outweighing a whole dark street. Those are then averaged, the middle of the screen
 * counting for more than the corners, into a single pixel that `grade.mjs` reads.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { QUAD_VERTEX } from './depth.mjs';
const W = 32, H = 20;
const REDUCE = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tHdr;
void main() {
  float sum = 0.0;
  // Sixteen samples spread over this value's share of the screen.
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    vec3 c = texture2D(tHdr, vUv + (vec2(float(i), float(j)) - 1.5) / vec2(${(W * 4).toFixed(1)}, ${(H * 4).toFixed(1)})).rgb;
    sum += log(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4));
  }
  gl_FragColor = vec4(sum / 16.0, 0.0, 0.0, 1.0);
}
`;
const ADAPT = /* glsl */ `
uniform sampler2D tSmall;
uniform sampler2D tBefore;
uniform float uStep;
void main() {
  float sum = 0.0, total = 0.0;
  for (int j = 0; j < ${H}; j++) for (int i = 0; i < ${W}; i++) {
    vec2 q = (vec2(float(i), float(j)) + 0.5) / vec2(${W.toFixed(1)}, ${H.toFixed(1)}) - 0.5;
    float w = 1.0 - 0.75 * smoothstep(0.1, 0.5, length(q));
    sum += texelFetch(tSmall, ivec2(i, j), 0).r * w; total += w;
  }
  float now = sum / total, before = texelFetch(tBefore, ivec2(0, 0), 0).r;
  // Eyes close down faster than they open up.
  float rate = now > before ? 3.2 : 1.4;
  gl_FragColor = vec4(uStep < 0.0 ? now : mix(before, now, 1.0 - exp(-uStep * rate)), 0.0, 0.0, 1.0);
}
`;
export class Meter {
    small = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    pair = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    reduce;
    adapt;
    uniforms = { tHdr: { value: null }, tSmall: { value: this.small.texture }, tBefore: { value: null }, uStep: { value: -1 } };
    started = false;
    constructor() {
        const make = (name, fragmentShader) => { const m = new THREE.ShaderMaterial({ uniforms: this.uniforms, depthTest: false, depthWrite: false, vertexShader: QUAD_VERTEX, fragmentShader }); m.name = name; return new FullScreenQuad(m); };
        this.reduce = make('meter', REDUCE);
        this.adapt = make('meter-adapt', ADAPT);
    }
    /** One pixel holding the logarithm of the scene's brightness, as the eye has so far adjusted to it. */
    get texture() { return this.pair[0].texture; }
    /** Measures `hdr`, `dt` seconds after the last time. */
    render(renderer, hdr, dt) {
        const u = this.uniforms;
        u.tHdr.value = hdr;
        renderer.setRenderTarget(this.small);
        this.reduce.render(renderer);
        u.tBefore.value = this.pair[0].texture;
        u.uStep.value = this.started ? dt : -1;
        renderer.setRenderTarget(this.pair[1]);
        this.adapt.render(renderer);
        this.pair.reverse();
        this.started = true;
    }
}
