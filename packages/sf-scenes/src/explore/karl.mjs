/**
 * Karl, the fog.
 *
 * San Francisco's fog is not weather that falls evenly on the city. It is a layer of cloud
 * a couple of hundred metres deep that the wind pushes in off the cold ocean. It pours
 * through the Golden Gate, fills the low ground of the Sunset and the Richmond, laps
 * round Twin Peaks, and reaches downtown last or not at all. Hills and towers taller than
 * the layer stand out of it.
 *
 * That behaviour comes from one map, made here when the game starts: for every point of
 * the city, how hard it is for air from the ocean to get there, keeping to low ground.
 * The fog covers everything easier to reach than the `front`, and the front comes in
 * with the evening and goes out with the midday sun. The pass that draws the fog
 * (`fog.mjs`) and the sums done here on the processor read the same map and the
 * same numbers.
 */
import * as THREE from 'three';
const clamp01 = v => Math.min(1, Math.max(0, v));
const smoothstep = (a, b, v) => {
    const t = clamp01((v - a) / (b - a));
    return t * t * (3 - 2 * t);
};
/** Moves `from` toward `to`, closing the gap at `rate` per second. */
const damp = (from, to, rate, dt) => to + (from - to) * Math.exp(-rate * dt);
const G = 256;
/** The cost of the hardest place the fog ever reaches; reach is stored as a fraction of this. */
const FAR = 320;
/** Land higher than this stops the fog altogether. */
const WALL = 330;
/** How deep the layer is over the sea, in metres, and how thick it is at its thickest, per metre. */
const TOP = 172, DENSITY = 0.022;
/** How soft the front is, as a fraction of reach. */
const EDGE = 0.07;
/** Declares the fog's uniforms and `float karlDensity(vec3 p, float stride, out vec2 lay)`. Needs `tNoise` from the sky. */
export const KARL_GLSL = /* glsl */ `
uniform sampler2D tKarl;
uniform highp sampler3D tSolid;
uniform vec4 uKarl;
uniform vec2 uKarlWind;
/**
 * How thick the fog is at a point, per metre. \`stride\` is how far apart it is being sampled: detail finer than that is
 * left out. \`lay\` comes back as the height of the top of the layer there and the height of the ground under it.
 */
float karlDensity(vec3 p, float stride, out vec2 lay) {
  vec4 k = texture2D(tKarl, worldUv(p.xz));
  // The noise is a lattice that repeats. Turned away from the compass and laid over itself at sizes that share no
  // multiple, it shows no rows, even looking due west along it from a hill.
  vec2 w = mat2(0.829, 0.559, -0.559, 0.829) * (p.xz + uKarlWind);
  vec4 broad = textureLod(tNoise, w / 6100.0, 0.0);
  // The front is ragged, and the raggedness drifts with the wind.
  float reach = k.r + (broad.r - 0.5) * 0.17;
  float cover = 1.0 - smoothstep(uKarl.x - ${EDGE.toFixed(3)}, uKarl.x + ${EDGE.toFixed(3)}, reach);
  // The layer is shallower at its leading edge, rides up a little over high ground, and is quilted into cells a kilometre across.
  float top = uKarl.y * (0.6 + 0.4 * cover) * (0.8 + 0.34 * broad.g) + max(0.0, k.g * 400.0 - 120.0) * 0.3;
  lay = vec2(top, k.g * 400.0);
  if (cover < 0.002 || p.y > top * 1.25 || p.y < -2.0) return 0.0;
  float h = p.y / top, keep = clamp(70.0 / stride, 0.0, 1.0);
  vec3 q = vec3(w.x, p.y * 1.4, w.y) / 1150.0;
  float n = mix(0.5, texture(tSolid, q).r * 0.58 + texture(tSolid, q.zxy * 3.37 + 0.37).g * 0.42, keep);
  // A billowing lid, thin air near the ground, and torn edges where the bank ends.
  float lid = 1.0 - smoothstep(0.7, 1.0, h + (n - 0.5) * 0.6);
  float body = mix(0.22, 1.0, smoothstep(0.3, 0.8, h));
  float torn = smoothstep(0.22, 0.58, n + cover * 0.5 - 0.22);
  return uKarl.z * cover * lid * body * torn;
}
`;
/**
 * Where the front stands at each hour of a summer day, as hour and reach in turn. The fog is gone from the land, beach
 * and all, from one to four in the afternoon. It comes through the Golden Gate and over the western avenues before
 * sunset, lies over most of the city by night, and is burned back from the east late in the morning. On this scale Ocean
 * Beach is 0.04, the Golden Gate 0.19, the Sunset 0.28, the Marina 0.39, Alcatraz 0.45, downtown 0.61 and the Mission
 * 0.75. A place is clear once the front is 0.07 short of it, so the beach needs the front below zero.
 */
const DAY = [0, 0.56, 4, 0.6, 7, 0.58, 9.5, 0.46, 11.5, 0.2, 13, -0.08, 16, -0.06, 17, 0.08, 18.2, 0.36, 19, 0.46, 21, 0.51, 24, 0.56];
/**
 * On every other evening the fog is this many hours late, which keeps the bank out at sea until after the sun has set.
 * Those are the evenings the ocean has a sunset; the others are the evenings the bridge stands out of the fog.
 */
const LATE = 2.6;
/** The front at an hour, from the table above. */
export function frontAt(hour) {
    const h = ((hour % 24) + 24) % 24;
    for (let i = 0; i + 3 < DAY.length; i += 2)
        if (h <= DAY[i + 2])
            return DAY[i + 1] + (DAY[i + 3] - DAY[i + 1]) * smoothstep(DAY[i], DAY[i + 2], h);
    return DAY[1];
}
export class Karl {
    uniforms = {
        tKarl: { value: null },
        tSolid: { value: null },
        /** The front as a fraction of reach, the depth of the layer in metres, and its density per metre. */
        uKarl: { value: new THREE.Vector4(0.5, TOP, DENSITY, 0) },
        /** How far the wind has carried the fog's detail, in metres east and south. */
        uKarlWind: { value: new THREE.Vector2() },
    };
    /** Null lets the fog follow the hour. A number holds the front there: 0 is a clear city, 1 is fog everywhere. */
    hold = null;
    /** The front now, 0 to about 1. */
    front = 0.5;
    /** Days since the game began. Even days have clear evenings. */
    day = 0;
    lastHour = -1;
    reach = new Float32Array(G * G);
    ground = new Float32Array(G * G);
    /** `heightAt(x, z)` is the ground, or the sea bed, in scene metres; `world` is the square the fog's map covers. */
    constructor(heightAt, world, solid) {
        const [cx, cz] = world.centre, HALF = world.side / 2, STEP = world.side / G;
        this.grid = { cx, cz, HALF, STEP };
        // Costs are kept at full precision. Rounded to 32 bits, a cost no longer equals the sum it was stored from, every equal
        // offer looks like an improvement, and over the open sea, where every way in costs the same, the search never ends.
        const reach = this.reach, ground = this.ground, cost = new Float64Array(G * G).fill(Infinity), done = new Uint8Array(G * G);
        for (let j = 0; j < G; j++)
            for (let i = 0; i < G; i++)
                ground[j * G + i] = Math.max(0, heightAt(cx - HALF + (i + 0.5) * STEP, cz - HALF + (j + 0.5) * STEP));
        // Air comes in over the western edge and spreads. Each step costs more the higher the ground it crosses, so the cheap
        // ways in are the sea, the Golden Gate and the low passes. This is Dijkstra's search with a heap.
        const heap = [], key = [];
        const push = (node, k) => { let c = heap.length; heap.push(node); key.push(k); while (c > 0) {
            const p = (c - 1) >> 1;
            if (key[p] <= k)
                break;
            heap[c] = heap[p];
            key[c] = key[p];
            heap[p] = node;
            key[p] = k;
            c = p;
        } };
        const pop = () => {
            const node = heap[0], last = heap.pop(), lk = key.pop(), n = heap.length;
            if (n) {
                let c = 0;
                for (;;) {
                    let s = c * 2 + 1;
                    if (s >= n)
                        break;
                    if (s + 1 < n && key[s + 1] < key[s])
                        s++;
                    if (key[s] >= lk)
                        break;
                    heap[c] = heap[s];
                    key[c] = key[s];
                    c = s;
                }
                heap[c] = last;
                key[c] = lk;
            }
            return node;
        };
        for (let j = 0; j < G; j++) {
            cost[j * G] = 0;
            push(j * G, 0);
        }
        while (heap.length) {
            const k0 = key[0], node = pop();
            if (done[node])
                continue;
            done[node] = 1;
            const i = node % G, j = (node - i) / G;
            for (let b = -1; b <= 1; b++)
                for (let a = -1; a <= 1; a++) {
                    if (!a && !b)
                        continue;
                    const ii = i + a, jj = j + b;
                    if (ii < 0 || jj < 0 || ii >= G || jj >= G)
                        continue;
                    const m = jj * G + ii, h = ground[m];
                    if (h > WALL)
                        continue;
                    const next = k0 + (a && b ? 1.414 : 1) * (1 + (h / 55) ** 2);
                    if (next < cost[m]) {
                        cost[m] = next;
                        push(m, next);
                    }
                }
        }
        // The search runs along the grid's eight directions, which shows as corners in the front. Two passes of blur round them off.
        for (let i = 0; i < reach.length; i++)
            reach[i] = Math.min(1, cost[i] / FAR);
        const tmp = new Float32Array(G * G);
        for (let pass = 0; pass < 2; pass++) {
            for (let j = 0; j < G; j++)
                for (let i = 0; i < G; i++) {
                    let s = 0, n = 0;
                    for (let b = -1; b <= 1; b++)
                        for (let a = -1; a <= 1; a++) {
                            const ii = i + a, jj = j + b;
                            if (ii >= 0 && jj >= 0 && ii < G && jj < G) {
                                s += reach[jj * G + ii];
                                n++;
                            }
                        }
                    tmp[j * G + i] = s / n;
                }
            reach.set(tmp);
        }
        const data = new Uint8Array(G * G * 4);
        for (let i = 0; i < G * G; i++) {
            data[i * 4] = Math.round(reach[i] * 255);
            data[i * 4 + 1] = Math.round(clamp01(ground[i] / 400) * 255);
            data[i * 4 + 3] = 255;
        }
        const t = new THREE.DataTexture(data, G, G, THREE.RGBAFormat);
        t.minFilter = t.magFilter = THREE.LinearFilter;
        t.needsUpdate = true;
        this.uniforms.tKarl.value = t;
        this.uniforms.tSolid.value = solid;
    }
    /** Moves the front with the hour and the fog with the wind. */
    update(dt, hour, time) {
        // A new day begins when the clock goes back past midnight. The first evening of a game is a clear one.
        if (this.lastHour >= 0 && hour < this.lastHour - 12)
            this.day++;
        this.lastHour = hour;
        // Only its return is late. It still clears at midday at the usual hour.
        const late = this.day % 2 === 0 ? LATE * smoothstep(15.5, 17, hour) * (1 - smoothstep(21.5, 24, hour)) : 0;
        const byHour = frontAt(hour - late) + 0.03 * Math.sin(time * 0.011) + 0.018 * Math.sin(time * 0.027 + 1.3);
        // A city without a fog bank is clear unless the fog is held there by hand.
        const want = this.hold == null ? byHour : this.hold <= 0 ? -0.2 : this.hold >= 1 ? 1.25 : this.hold;
        this.front = dt > 0 ? damp(this.front, want, this.hold == null ? 0.25 : 0.6, dt) : want;
        this.uniforms.uKarl.value.x = this.front;
        // The pattern is looked up upwind of each point, which is what carries it downwind: east, and a little south.
        this.uniforms.uKarlWind.value.set(-time * 7.5, -time * 2.2);
    }
    sample(field, x, z) {
        const { cx, cz, HALF, STEP } = this.grid, fx = Math.min(G - 1.001, Math.max(0, (x - cx + HALF) / STEP - 0.5)), fz = Math.min(G - 1.001, Math.max(0, (z - cz + HALF) / STEP - 0.5)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * G + i;
        return field[k] * (1 - u) * (1 - v) + field[k + 1] * u * (1 - v) + field[k + G] * (1 - u) * v + field[k + G + 1] * u * v;
    }
    /** How much of the fog covers a point of the map, 0 to 1. */
    cover(x, z) { return 1 - smoothstep(this.front - EDGE, this.front + EDGE, this.sample(this.reach, x, z)); }
    /** The height of the top of the fog over a point, in metres. Zero where there is none. */
    top(x, z) { const c = this.cover(x, z); return c < 0.002 ? 0 : TOP * (0.6 + 0.4 * c) + Math.max(0, this.sample(this.ground, x, z) - 120) * 0.3; }
    /** How much of the sun the fog takes before its light reaches a point: 0 in the clear or above the layer, towards 1 under it. */
    over(p, sunDir) {
        const c = this.cover(p.x, p.z), top = this.top(p.x, p.z);
        if (c < 0.002 || p.y >= top)
            return 0;
        return 1 - Math.exp((-DENSITY * 0.3 * c * (top - p.y)) / Math.max(sunDir.y, 0.14));
    }
    /** Reach at a point, for looking at the map this is built on. */
    reachAt(x, z) { return this.sample(this.reach, x, z); }
}
