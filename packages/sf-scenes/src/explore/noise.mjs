/**
 * Noise, as textures. Clouds, fog and water all want many layers of noise for every pixel,
 * and computing it in the shader each time costs more than looking it up, so it is worked
 * out once at start-up into two small textures that repeat without a seam.
 *
 * `flat` is 256 by 256. Red is billowy cloud noise, green is a soft cellular pattern,
 * blue is the same pattern three times finer, and alpha is fine grain.
 * `solid` is 64 cells cubed. Red is billowy noise and green is cellular, for fog you can
 * fly through.
 */
import * as THREE from 'three';
function hash(i, j, k, seed) {
    let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647) + Math.imul(seed, 1013904223)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const wrap = (i, p) => ((i % p) + p) % p;
const ease = (t) => t * t * (3 - 2 * t);
/** Smooth noise that repeats every `p` cells. x, y and z are in cells. */
function value(x, y, z, p, seed) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = ease(x - xi), v = ease(y - yi), w = ease(z - zi);
    const x0 = wrap(xi, p), x1 = wrap(xi + 1, p), y0 = wrap(yi, p), y1 = wrap(yi + 1, p), z0 = wrap(zi, p), z1 = wrap(zi + 1, p);
    const a = hash(x0, y0, z0, seed), b = hash(x1, y0, z0, seed), c = hash(x0, y1, z0, seed), d = hash(x1, y1, z0, seed);
    const e = hash(x0, y0, z1, seed), f = hash(x1, y0, z1, seed), g = hash(x0, y1, z1, seed), h = hash(x1, y1, z1, seed);
    const lo = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v, hi = e + (f - e) * u + (g - e) * v + (e - f - g + h) * u * v;
    return lo + (hi - lo) * w;
}
/** Several layers of `value`, each twice as fine and half as strong. t is 0 to 1 across the texture. */
function billow(tx, ty, tz, p, octaves, seed) {
    let sum = 0, amp = 0.5, norm = 0;
    for (let o = 0; o < octaves; o++) {
        sum += value(tx * p, ty * p, tz * p, p, seed + o) * amp;
        norm += amp;
        amp *= 0.5;
        p *= 2;
    }
    return sum / norm;
}
/** Cells: 1 at the middle of each cell's seed point, falling to 0 between them. Repeats every `p` cells. */
function cells(x, y, z, p, seed, flat) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    let best = 9;
    for (let c = flat ? 0 : -1; c <= (flat ? 0 : 1); c++)
        for (let b = -1; b <= 1; b++)
            for (let a = -1; a <= 1; a++) {
                const i = xi + a, j = yi + b, k = zi + c, wi = wrap(i, p), wj = wrap(j, p), wk = flat ? 0 : wrap(k, p);
                const dx = i + hash(wi, wj, wk, seed) - x, dy = j + hash(wi, wj, wk, seed + 7) - y, dz = flat ? 0 : k + hash(wi, wj, wk, seed + 13) - z, d = dx * dx + dy * dy + dz * dz;
                if (d < best)
                    best = d;
            }
    return Math.max(0, 1 - Math.sqrt(best));
}
export function buildNoise() {
    const S = 256, a = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
            const u = (x + 0.5) / S, v = (y + 0.5) / S, o = (y * S + x) * 4;
            a[o] = billow(u, v, 0.37, 4, 6, 11) * 255;
            a[o + 1] = cells(u * 6, v * 6, 0, 6, 21, true) * 255;
            a[o + 2] = cells(u * 18, v * 18, 0, 18, 31, true) * 255;
            a[o + 3] = hash(x, y, 5, 41) * 255;
        }
    const flat = new THREE.DataTexture(a, S, S, THREE.RGBAFormat);
    flat.wrapS = flat.wrapT = THREE.RepeatWrapping;
    flat.minFilter = THREE.LinearMipmapLinearFilter;
    flat.magFilter = THREE.LinearFilter;
    flat.generateMipmaps = true;
    flat.needsUpdate = true;
    const D = 64, b = new Uint8Array(D * D * D * 4);
    for (let z = 0; z < D; z++)
        for (let y = 0; y < D; y++)
            for (let x = 0; x < D; x++) {
                const u = (x + 0.5) / D, v = (y + 0.5) / D, w = (z + 0.5) / D, o = ((z * D + y) * D + x) * 4;
                b[o] = billow(u, v, w, 4, 4, 51) * 255;
                b[o + 1] = cells(u * 5, v * 5, w * 5, 5, 61, false) * 255;
                b[o + 2] = cells(u * 11, v * 11, w * 11, 11, 71, false) * 255;
                b[o + 3] = 255;
            }
    const solid = new THREE.Data3DTexture(b, D, D, D);
    solid.format = THREE.RGBAFormat;
    solid.type = THREE.UnsignedByteType;
    solid.wrapS = solid.wrapT = solid.wrapR = THREE.RepeatWrapping;
    solid.minFilter = solid.magFilter = THREE.LinearFilter;
    solid.needsUpdate = true;
    return { flat, solid };
}
