/**
 * Trees: Fly for Fog's Monterey cypress, eucalyptus, broad street trees and Canary Island
 * palms, planted where DataSF says trees are. Each streamed tile brings its part of the Urban
 * Tree Canopy, which is painted into the cover map as woodland (`cover.mjs`), and its street
 * trees from the Street Tree Inventory. Woodland is planted on a jittered grid; a patch of
 * canopy too small to show on the cover map gets one tree in its middle; a park lawn gets a
 * tree now and then; and every street tree is planted where it is listed, as a palm if it is
 * one.
 *
 * Near the camera a tree is drawn whole; further off it is one soft ball of leaves, which
 * keeps the Presidio and Golden Gate Park looking like forest from the air.
 */
import * as THREE from 'three';
import { createFoliageMaterial } from './foliage.mjs';
import { Kit } from './kit.mjs';
import { hash2 } from './math.mjs';

/**
 * Trees are planted every `STEP` metres in a wood; within `NEAR` metres they are drawn whole, out to `FAR` as balls of
 * leaves, and they cast shadows within `SHADE`. Groves are `CELL` metres across, one draw call each. The city's canopy is
 * denser than the game's woods, so whole trees stop sooner than in the game: they are most of what a frame draws.
 */
const STEP = 9, NEAR = 170, FAR = 2600, CELL = 160, SHADE = 110;
const BARK = { color: 0x5a4636, rough: 0.95 }, PALE = { color: 0xa89a86, rough: 0.9 };
const leaf = (color) => ({ color, rough: 0.92 });
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const CYPRESS = 0, EUCALYPTUS = 1, ROUND = 2, PALM = 3;
const PALMS = /phoenix|washingtonia|syagrus|trachycarpus|archontophoenix|butia|palm/i;

const smooth = new THREE.IcosahedronGeometry(1, 0);
{
    const p = smooth.attributes.position;
    smooth.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.array), 3));
}
/** The same ball with four times the faces and its surface pushed in and out, for the crowns of trees seen close. */
const lumpy = new THREE.IcosahedronGeometry(1, 1);
{
    const p = lumpy.attributes.position, n = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.86 + 0.3 * hash2(Math.round(x * 51 + z * 17), Math.round(y * 43 - z * 29));
        p.setXYZ(i, x * k, y * k, z * k);
        n[i * 3] = x;
        n[i * 3 + 1] = y;
        n[i * 3 + 2] = z;
    }
    lumpy.setAttribute('normal', new THREE.BufferAttribute(n, 3));
}
/**
 * Builds a tree and tells each leaf where it sits in its crown. `mass` points out from the middle of the crown, and is
 * shorter the deeper in the leaf is. Lit by that and not by the lump it belongs to, a crown is one body of leaves with a
 * bright side and a dark one, and what shows through its gaps is in shade.
 */
function grown(k, crowns) {
    const g = k.build(false, 'leaf'), P = g.attributes.position, mass = new Float32Array(g.attributes.normal.array);
    for (const c of crowns)
        for (let i = c.from; i < c.to; i++) {
            const x = (P.getX(i) - c.at[0]) / c.radii[0], y = (P.getY(i) - c.at[1]) / c.radii[1], z = (P.getZ(i) - c.at[2]) / c.radii[2];
            const nx = x / c.radii[0], ny = y / c.radii[1], nz = z / c.radii[2], len = Math.hypot(nx, ny, nz) || 1, t = Math.min(1, Math.max(0, (Math.hypot(x, y, z) - 0.3) / 0.6));
            const out = 0.25 + 0.75 * t * t * (3 - 2 * t);
            mass[i * 3] = (nx / len) * out;
            mass[i * 3 + 1] = (ny / len) * out;
            mass[i * 3 + 2] = (nz / len) * out;
        }
    g.setAttribute('mass', new THREE.BufferAttribute(mass, 3));
    return g;
}
function kinds() {
    /**
     * A crown: `n` lumpy balls scattered through an ellipsoid, the same way every time for the same `seed`. Every kind is
     * built trunk first, so the mark that says "leaves" is set here once and stays.
     */
    const crown = (k, at, spread, n, radius, squash, colors, seed) => {
        const from = k.size;
        k.tag = 1;
        for (let i = 0; i < n; i++) {
            // Points spread evenly over a ball, pulled a little toward its middle, with the largest lumps in the middle.
            const u = (i + 0.5) / n, polar = Math.acos(1 - 2 * u), turn = i * 2.39996 + seed, far = 0.55 + 0.45 * hash2(i * 7 + seed, 3), r = radius * (1.2 - 0.4 * far + 0.25 * hash2(i, seed + 11));
            const x = at[0] + Math.sin(polar) * Math.cos(turn) * spread[0] * far, y = at[1] + Math.cos(polar) * spread[1] * far, z = at[2] + Math.sin(polar) * Math.sin(turn) * spread[2] * far;
            k.add(lumpy, new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(i * 1.7 + seed, i * 2.3, i * 0.9)), V(r, r * squash, r)), leaf(colors[i % colors.length]));
        }
        return { from, to: k.size, at, radii: [spread[0] + radius, spread[1] + radius * squash, spread[2] + radius] };
    };
    const out = [];
    { // Monterey cypress: a leaning trunk and a canopy combed flat by the wind off the ocean.
        const k = new Kit();
        k.bar(V(0, -0.5, 0), V(0.6, 4.2, 0.2), 0.34, BARK, 5).bar(V(0.6, 4.2, 0.2), V(1.8, 6.8, 0.5), 0.22, BARK, 4).bar(V(0.6, 4.2, 0.2), V(-0.9, 6.4, -0.6), 0.18, BARK, 4).bar(V(1.8, 6.8, 0.5), V(3.4, 7.2, 0.9), 0.12, BARK, 3);
        const top = crown(k, [1.5, 7.5, 0.2], [3.5, 0.75, 2.5], 15, 1.5, 0.5, [0x2f5a3c, 0x2a5236, 0x38664a, 0x35603f], 1);
        out.push({ geometry: grown(k, [top]), trunk: 0.4, height: 8.5, crown: [7.4, 3.9, 0.45, 0x2f5a3c] });
    }
    { // Eucalyptus: tall, pale-barked, with its leaves high up in loose bunches.
        const k = new Kit();
        k.bar(V(0, -0.5, 0), V(0.2, 9, 0.1), 0.3, PALE, 5).bar(V(0.2, 9, 0.1), V(-0.4, 15, 0.3), 0.18, PALE, 4).bar(V(0.15, 7, 0.1), V(2.2, 11, 0.8), 0.13, PALE, 3).bar(V(0.15, 8, 0.1), V(-1.8, 12.4, -1), 0.12, PALE, 3);
        const tops = [crown(k, [-0.4, 15.2, 0.3], [1.6, 2.0, 1.6], 7, 1.2, 1.15, [0x56785a, 0x4f7054, 0x5e8262], 2), crown(k, [2.3, 11.6, 0.9], [1.2, 1.4, 1.2], 5, 1.0, 1.1, [0x4f7054, 0x5e8262], 5), crown(k, [-1.9, 12.9, -1.1], [1.2, 1.4, 1.2], 5, 0.95, 1.1, [0x5e8262, 0x527458], 8)];
        out.push({ geometry: grown(k, tops), trunk: 0.36, height: 17, crown: [12.6, 3.4, 1.35, 0x56785a] });
    }
    { // A broad street tree, the kind that fills a park.
        const k = new Kit();
        k.bar(V(0, -0.5, 0), V(0, 3.2, 0), 0.26, BARK, 5).bar(V(0, 3.0, 0), V(1.2, 4.6, 0.5), 0.13, BARK, 4).bar(V(0, 3.0, 0), V(-1.1, 4.7, -0.5), 0.13, BARK, 4);
        const top = crown(k, [0.1, 5.4, 0], [2.4, 1.7, 2.4], 17, 1.35, 0.9, [0x4a8a44, 0x55964c, 0x427c3e, 0x5a9c50], 3);
        out.push({ geometry: grown(k, [top]), trunk: 0.32, height: 7.5, crown: [5.2, 3.2, 0.85, 0x4a8a44] });
    }
    { // A Canary Island palm: a stout ringed trunk and a ball of arching fronds.
        const k = new Kit(), frond = leaf(0x4a7a3c);
        k.bar(V(0, -0.5, 0), V(0, 8.5, 0), 0.38, { color: 0x7a6a56, rough: 0.95 }, 6).ball(0, 8.7, 0, 0.75, { color: 0x8a6a3e, rough: 0.9 }, 1, 6);
        // Fronds are thin, and are left whole: the ragged edge the shader gives a crown would eat them. Half a mark says so.
        k.tag = 0.5;
        for (let f = 0; f < 13; f++) {
            const a = (f / 13) * Math.PI * 2, droop = f % 2 ? 0.5 : 0.15;
            k.box(Math.cos(a) * 1.6, 9.2 - droop * 0.6, Math.sin(a) * 1.6, 3.4, 0.07, 0.7, frond, -a, 0, -0.35 - droop * 0.4);
            k.box(Math.cos(a) * 3.6, 8.2 - droop * 1.6, Math.sin(a) * 3.6, 1.8, 0.06, 0.5, frond, -a, 0, -1.0 - droop * 0.3);
        }
        out.push({ geometry: grown(k, []), trunk: 0.45, height: 10, crown: [8.8, 3.0, 0.4, 0x4a7a3c] });
    }
    return out;
}
/** Six numbers to a tree: x, y, z, size, turn, kind. */

/** Six numbers to a tree: x, y, z, size, turn, kind. */
const PER = 6;

export class Trees {
  /**
   * `kindAt(x, z, r)` picks the kind for a tree of the woods at a point, given a random number; `heightAt` is the
   * ground; `cover` the cover map.
   */
  /** `waterAt(x, z)` is the water's surface, or -Infinity where it is dry; no tree is planted in a lake or the sea. */
  constructor({ sky, time, solid, cover, kindAt, waterAt = () => 0 }) {
    this.group = new THREE.Group();
    this.group.name = 'explore-trees';
    this.kinds = kinds();
    this.material = createFoliageMaterial(sky, time, solid);
    this.cover = cover;
    this.kindAt = kindAt;
    this.waterAt = waterAt;
    this.groves = new Map();
    this.count = 0;
    this.waiting = 0;
    /** `hidden(tile)` leaves a tile's groves out, if given. */
    this.hidden = null;
    const n = smooth.attributes.position.count;
    this.ball = smooth.clone();
    this.ball.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    this.ball.setAttribute('matl', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 0 ? 0.92 : 0)), 3));
    this.ball.setAttribute('leaf', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
    // Far off a whole tree is this one ball, which is its own crown.
    this.ball.setAttribute('mass', new THREE.BufferAttribute(new Float32Array(smooth.attributes.normal.array), 3));
  }

  /**
   * Plants one streamed tile. `bounds` is its square in scene metres, `heightAt` its ground, `canopy` its canopy
   * polygons as rings of scene points, and `street` its street trees as `{ x, z, species, size }`.
   */
  addTile(key, bounds, heightAt, canopy, street, { step = STEP, farOnly = false } = {}) {
    const [minX, minZ, maxX, maxZ] = bounds, cover = this.cover, spots = [], STEP = step;
    const plant = (x, z, size, turn, kind) => {
      const y = heightAt(x, z);
      if (y == null || !(y > Math.max(0, this.waterAt(x, z)) + 0.4)) return;
      spots.push(x, y, z, size, turn, kind);
    };
    for (let z = Math.ceil(minZ / STEP) * STEP; z < maxZ; z += STEP) for (let x = Math.ceil(minX / STEP) * STEP; x < maxX; x += STEP) {
      const r = hash2(Math.round(x * 3.1), Math.round(z * 2.7));
      const jx = x + (hash2(Math.round(x), Math.round(z) + 9) - 0.5) * STEP, jz = z + (hash2(Math.round(x) + 5, Math.round(z)) - 0.5) * STEP;
      if (cover.paved(jx, jz) > 0.5) continue;
      const wood = cover.wood(jx, jz), size = 0.8 + ((r * 13) % 1) * 0.7, turn = ((r * 29) % 1) * Math.PI * 2;
      if (wood > 0.5 && r < 0.9) plant(jx, jz, size, turn, this.kindAt(jx, jz, (r * 7) % 1));
      else if (wood < 0.1 && cover.lawn(jx, jz) > 0.5 && r > 0.985) plant(jx, jz, size, turn, (r * 7) % 1 < 0.75 ? ROUND : CYPRESS);
    }
    for (const rings of canopy) {
      const outline = rings[0];
      let area = 0, cx = 0, cz = 0;
      for (let a = 0, b = outline.length - 1; a < outline.length; b = a++) {
        const cross = outline[b][0] * outline[a][1] - outline[a][0] * outline[b][1];
        area += cross; cx += (outline[b][0] + outline[a][0]) * cross; cz += (outline[b][1] + outline[a][1]) * cross;
      }
      area /= 2;
      if (Math.abs(area) < 1 || Math.abs(area) > 260) continue;
      cx /= 6 * area; cz /= 6 * area;
      if (cx < minX || cx >= maxX || cz < minZ || cz >= maxZ || cover.wood(cx, cz) > 0.5) continue;
      const r = hash2(Math.round(cx * 2.3), Math.round(cz * 1.9));
      plant(cx, cz, Math.min(1.3, 0.45 + Math.sqrt(Math.abs(area)) / 14), r * Math.PI * 2, this.kindAt(cx, cz, (r * 7) % 1, true));
    }
    for (const { x, z, species, size } of street) {
      if (x < minX || x >= maxX || z < minZ || z >= maxZ) continue;
      const r = hash2(Math.round(x * 2), Math.round(z * 2));
      plant(x, z, size, r * Math.PI * 2, PALMS.test(species ?? '') ? PALM : ROUND);
    }
    // Groves of a few dozen metres, so the trees near the camera can be drawn whole and the rest as balls.
    const groves = new Map();
    for (let o = 0; o < spots.length; o += PER) {
      const gx = Math.floor(spots[o] / CELL), gz = Math.floor(spots[o + 2] / CELL), id = `${gx},${gz}`;
      if (!groves.has(id)) groves.set(id, []);
      const list = groves.get(id);
      for (let i = 0; i < PER; i++) list.push(spots[o + i]);
    }
    const mine = [];
    for (const [id, list] of groves) {
      const [gx, gz] = id.split(',').map(Number), grove = { key: `${key}:${id}`, x: (gx + 0.5) * CELL, z: (gz + 0.5) * CELL, spots: Float32Array.from(list), near: null, far: null, farOnly };
      mine.push(grove);
    }
    this.groves.set(key, mine);
    return spots.length / PER;
  }

  removeTile(key) {
    for (const g of this.groves.get(key) ?? []) {
      this.thin(g);
      if (g.far) { this.group.remove(g.far); g.far.dispose(); }
    }
    this.groves.delete(key);
  }

  thin(g) {
    for (const m of g.near ?? []) { this.group.remove(m); m.dispose(); }
    if (g.near) this.count -= g.spots.length / PER;
    g.near = null;
  }

  grow(g, whole) {
    const s = g.spots, n = s.length / PER, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), at = new THREE.Vector3(), size = new THREE.Vector3();
    if (!whole) {
      const mesh = g.far = new THREE.InstancedMesh(this.ball, this.material, n);
      for (let i = 0; i < n; i++) {
        const o = i * PER, k = this.kinds[s[o + 5]], crown = k.crown, sz = s[o + 3];
        mesh.setMatrixAt(i, m.compose(at.set(s[o], s[o + 1] + crown[0] * sz, s[o + 2]), q.setFromAxisAngle(up, s[o + 4]), size.set(crown[1] * sz, crown[1] * crown[2] * sz, crown[1] * sz)));
        mesh.setColorAt(i, c.setHex(crown[3]).multiplyScalar(0.8 + ((s[o + 4] * 7.3) % 1) * 0.36));
      }
      // A ball of leaves is far off, where its shadow would be a few texels of the shadow map: it casts none.
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.userData.ownShadows = true;
      mesh.matrixAutoUpdate = false; mesh.computeBoundingSphere(); this.group.add(mesh);
      return;
    }
    g.near = [];
    this.kinds.forEach((k, kind) => {
      const list = [];
      for (let i = 0; i < n; i++) if (s[i * PER + 5] === kind) list.push(i * PER);
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(k.geometry, this.material, list.length);
      list.forEach((o, i) => {
        const sz = s[o + 3];
        mesh.setMatrixAt(i, m.compose(at.set(s[o], s[o + 1], s[o + 2]), q.setFromAxisAngle(up, s[o + 4]), size.set(sz, sz * (0.9 + ((s[o + 4] * 3.7) % 1) * 0.25), sz)));
        mesh.setColorAt(i, c.setScalar(0.82 + ((s[o + 4] * 7.3) % 1) * 0.36));
      });
      mesh.castShadow = mesh.receiveShadow = true; mesh.userData.ownShadows = true; mesh.matrixAutoUpdate = false; mesh.computeBoundingSphere();
      this.group.add(mesh); g.near.push(mesh);
    });
    this.count += n;
  }

  /**
   * Shows each grove as whole trees, as balls of leaves or not at all, by its distance from the camera. A grove of a tile
   * `hidden` names is not shown at all, as when a streamed tile has arrived over the far trees of its square.
   */
  update(camera, budget = 6) {
    let waiting = 0;
    for (const [tile, list] of this.groves) for (const g of list) {
      if (this.hidden?.(tile)) {
        if (g.far) g.far.visible = false;
        continue;
      }
      const d = Math.hypot(g.x - camera.x, g.z - camera.z) - CELL * 0.7, near = !g.farOnly && d < NEAR, far = d < FAR + camera.y * 2;
      if ((near && !g.near) || (!near && far && !g.far && !g.near)) waiting++;
      if (near && !g.near && budget > 0) { budget--; this.grow(g, true); }
      if (!near && g.near && d > NEAR + 70) this.thin(g);
      if (!g.near && far && !g.far && budget > 0) { budget--; this.grow(g, false); }
      if (g.far) g.far.visible = far && !g.near;
      for (const m of g.near ?? []) m.castShadow = d < SHADE;
    }
    this.waiting = waiting;
  }

  /** True while groves near enough to be drawn were still waiting to be built at the last update. */
  get growing() {
    return this.waiting > 0;
  }
}
