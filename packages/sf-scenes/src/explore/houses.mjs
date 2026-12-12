/**
 * Row houses, from Fly for Fog: four kinds of San Francisco house (Italianate, Queen Anne, Edwardian flats and the stucco
 * house of the avenues) on every DataSF footprint plain enough to be one, turned to face the nearest street, stretched to
 * the lot and painted its own colour. The seven on Steiner Street wear the postcard's colours.
 *
 * A house is drawn this way only on tiles near the camera; further off the same lot stays a facade block
 * (`buildings.mjs`), which draws its windows from a few numbers and costs a small fraction as much.
 */
import * as THREE from 'three';
import { hash2 } from './math.mjs';
import { LADIES, createHouseMaterial, housePlans, paintSheet } from './houses-kit.mjs';

/** Tiles whose nearest edge is closer than this to the camera show their houses. */
const DRESS = 380;
/** The seven on Steiner Street, by longitude and latitude. */
const STEINER = { lon0: -122.43325, lon1: -122.43265, lat0: 37.77585, lat1: 37.77665 };
/** West of this the avenues are stucco. */
const AVENUES = -122.4588;

/** The smallest rectangle round a ring of x, z pairs: its middle, half sizes and the angle of its first side. */
export function box(r) {
  let best = { cx: 0, cz: 0, hu: 0, hv: 0, angle: 0, area: Infinity };
  for (let i = 0, n = r.length; i < n; i += 2) {
    const j = (i + 2) % n, ex = r[j] - r[i], ez = r[j + 1] - r[i + 1], len = Math.hypot(ex, ez);
    if (len < 0.5) continue;
    const ux = ex / len, uz = ez / len;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let k = 0; k < n; k += 2) {
      const u = r[k] * ux + r[k + 1] * uz, v = -r[k] * uz + r[k + 1] * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const a = (u1 - u0) * (v1 - v0);
    if (a < best.area) {
      const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
      best = { cx: mu * ux - mv * uz, cz: mu * uz + mv * ux, hu: (u1 - u0) / 2, hv: (v1 - v0) / 2, angle: Math.atan2(uz, ux), area: a };
    }
  }
  return best;
}

/** The nearest point of any street to a point, within 70 m, or null. `lines` are polylines of [x, z] points. */
export function streetFinder(lines) {
  const CELL = 48, grid = new Map(), segs = [];
  for (const points of lines) for (let i = 1; i < points.length; i++) {
    const k = segs.length, [ax, az] = points[i - 1], [bx, bz] = points[i];
    segs.push(ax, az, bx, bz);
    for (let a = Math.floor(Math.min(ax, bx) / CELL); a <= Math.floor(Math.max(ax, bx) / CELL); a++) {
      for (let b = Math.floor(Math.min(az, bz) / CELL); b <= Math.floor(Math.max(az, bz) / CELL); b++) {
        const key = a * 100003 + b, list = grid.get(key);
        if (list) list.push(k); else grid.set(key, [k]);
      }
    }
  }
  return (x, z) => {
    let best = 70 * 70, out = null;
    const a0 = Math.floor(x / CELL), b0 = Math.floor(z / CELL);
    for (let a = a0 - 1; a <= a0 + 1; a++) for (let b = b0 - 1; b <= b0 + 1; b++) for (const k of grid.get(a * 100003 + b) ?? []) {
      const ax = segs[k], az = segs[k + 1], ex = segs[k + 2] - ax, ez = segs[k + 3] - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
      const px = ax + ex * t, pz = az + ez * t, d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < best) { best = d; out = [px, pz]; }
    }
    return out;
  };
}

/** Is this outline plain enough, and the right size, to be a row house? If so, its middle, half width, half depth and facing. */
export function asHouse(ring, h, toStreet) {
  if (ring.length > 40 || h < 4.5 || h > 15.5) return null;
  let twice = 0;
  for (let i = 0, n = ring.length; i < n; i += 2) { const j = (i + 2) % n; twice += ring[i] * ring[j + 1] - ring[j] * ring[i + 1]; }
  const a = Math.abs(twice) / 2;
  if (a < 45 || a > 430) return null;
  const b = box(ring);
  if (a / (4 * b.hu * b.hv) < 0.8) return null;
  const street = toStreet(b.cx, b.cz);
  if (!street) return null;
  const ux = Math.cos(b.angle), uz = Math.sin(b.angle), dx = street[0] - b.cx, dz = street[1] - b.cz, du = dx * ux + dz * uz, dv = -dx * uz + dz * ux;
  // A house much deeper than it is wide shows its narrow end to the street.
  const long = b.hu > b.hv * 1.3 ? 'u' : b.hv > b.hu * 1.3 ? 'v' : Math.abs(du) > Math.abs(dv) ? 'u' : 'v';
  const s = long === 'u' ? Math.sign(du) || 1 : Math.sign(dv) || 1, fx = long === 'u' ? ux * s : -uz * s, fz = long === 'u' ? uz * s : ux * s;
  const hd = long === 'u' ? b.hu : b.hv, hw = long === 'u' ? b.hv : b.hu;
  if (hw < 2 || hw > 7.6 || hd < 3 || hd > 18) return null;
  return { x: b.cx, z: b.cz, hw, hd, yaw: Math.atan2(fx, fz) };
}

export class Houses {
  constructor({ sky, lamps, world, projection }) {
    this.group = new THREE.Group();
    this.group.name = 'explore-houses';
    this.plans = housePlans();
    this.material = createHouseMaterial(paintSheet(), sky, lamps, world);
    this.tiles = new Map();
    const [lx0, lz0] = projection.scene(projection.eastNorth([STEINER.lon0, STEINER.lat1]));
    const [lx1, lz1] = projection.scene(projection.eastNorth([STEINER.lon1, STEINER.lat0]));
    this.ladies = [Math.min(lx0, lx1), Math.min(lz0, lz1), Math.max(lx0, lx1), Math.max(lz0, lz1)];
    [this.avenues] = projection.scene(projection.eastNorth([AVENUES, 37.77]));
  }

  /**
   * Picks a tile's row houses out of its building list (`buildingData`), and returns the rest. `streets` are the tile's
   * street polylines; `heightAt` its ground. The houses' blocks are kept in `blocks` for when the tile is far.
   */
  sort(key, bounds, list, streets, heightAt) {
    const toStreet = streetFinder(streets), homes = [], others = [];
    for (const b of list) {
      const house = asHouse(b.ring, b.h, toStreet);
      if (house) homes.push({ ...b, house }); else others.push(b);
    }
    this.tiles.set(key, { bounds, homes, heightAt, meshes: null, blocks: null });
    return { homes, others };
  }

  /** Takes a tile's row houses as the city worker sorted them out (`city-worker.mjs`). */
  adopt(key, bounds, homes, heightAt) {
    this.tiles.set(key, { bounds, homes, heightAt, meshes: null, blocks: null });
  }

  /** The kind of house for a home: a postcard row is all gables, the avenues are stucco, and elsewhere height decides. */
  kind({ house: { x, z }, h }) {
    const [l, t, r, b] = this.ladies, rnd = hash2(Math.round(x * 2), Math.round(z * 2));
    if (x >= l && x <= r && z >= t && z <= b) return 1;
    if (x < this.avenues && rnd < 0.75) return 3;
    return h > 11.2 ? 2 : h < 7.6 ? (rnd < 0.6 ? 3 : 1) : rnd < 0.5 ? 0 : rnd < 0.8 ? 1 : 2;
  }

  dress(tile) {
    const byKind = this.plans.map(() => []), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), at = new THREE.Vector3(), size = new THREE.Vector3();
    for (const home of tile.homes) byKind[this.kind(home)].push(home);
    const [l, t, r, b] = this.ladies;
    tile.meshes = [];
    byKind.forEach((list, kind) => {
      if (!list.length) return;
      const plan = this.plans[kind], mesh = new THREE.InstancedMesh(plan.geometry, this.material, list.length);
      list.forEach((home, n) => {
        const h = home.house, front = tile.heightAt(h.x + Math.sin(h.yaw) * h.hd, h.z + Math.cos(h.yaw) * h.hd) ?? 0, middle = tile.heightAt(h.x, h.z) ?? 0;
        mesh.setMatrixAt(n, m.compose(at.set(h.x, Math.min(front, middle), h.z), q.setFromAxisAngle(up, h.yaw), size.set((h.hw * 2) / plan.w, Math.max(0.7, home.h / plan.h), (h.hd * 2) / plan.d)));
        const lady = h.x >= l && h.x <= r && h.z >= t && h.z <= b;
        if (lady) c.setHex(LADIES[Math.floor(hash2(Math.round(h.x), Math.round(h.z)) * LADIES.length)]);
        else c.setRGB(home.r / 255, home.g / 255, home.b / 255, THREE.SRGBColorSpace);
        mesh.setColorAt(n, c);
      });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.ownShadows = true;
      mesh.matrixAutoUpdate = false;
      mesh.computeBoundingSphere();
      tile.parent.add(mesh);
      tile.meshes.push(mesh);
    });
  }

  /** Gives a tile somewhere to put its houses and the block mesh that stands in for them far off. */
  place(key, parent, blocks) {
    const tile = this.tiles.get(key);
    if (!tile) return;
    tile.parent = parent;
    tile.blocks = blocks;
  }

  remove(key) {
    const tile = this.tiles.get(key);
    for (const mesh of tile?.meshes ?? []) { mesh.removeFromParent(); mesh.dispose(); }
    this.tiles.delete(key);
  }

  /** Dresses the tiles near the camera, a few a frame, and shows each tile its houses or their blocks. */
  update(camera, budget = 2) {
    for (const tile of this.tiles.values()) {
      if (!tile.parent || !tile.homes.length) continue;
      const [l, t, r, b] = tile.bounds, d = Math.hypot(Math.max(l - camera.x, 0, camera.x - r), Math.max(t - camera.z, 0, camera.z - b));
      const near = d < DRESS;
      if (near && !tile.meshes && budget > 0) { budget--; this.dress(tile); }
      const dressed = near && Boolean(tile.meshes);
      for (const mesh of tile.meshes ?? []) mesh.visible = dressed;
      if (tile.blocks) tile.blocks.visible = !dressed;
    }
  }

  /** True while a tile near the camera is still to be dressed. */
  waiting(camera) {
    for (const tile of this.tiles.values()) {
      if (!tile.parent || !tile.homes.length || tile.meshes) continue;
      const [l, t, r, b] = tile.bounds;
      if (Math.hypot(Math.max(l - camera.x, 0, camera.x - r), Math.max(t - camera.z, 0, camera.z - b)) < DRESS) return true;
    }
    return false;
  }
}
