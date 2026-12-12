/**
 * Landmarks the streamed city draws as plain boxes, rebuilt with Fly for Fog's model kit.
 *
 *  - The Palace of Fine Arts. DataSF draws its rotunda and its two colonnades as footprints
 *    with heights. The rotunda becomes the game's: eight piers, each with a column before
 *    it, an entablature, a cornice and the dome, 49 m to the top. Each colonnade becomes
 *    columns round its footprint carrying an entablature at the footprint's height.
 *  - The two windmills at the ocean end of Golden Gate Park, with sails that turn.
 *
 * `skip` tells the streamed city which footprints not to draw as boxes, and `build` makes
 * a tile's landmarks once its ground has loaded.
 */
import * as THREE from 'three';
import { BAY_BRIDGE, buildBridge } from './bridges.mjs';
import { extrude } from './buildings.mjs';
import { Kit } from './kit.mjs';
import { createSculptMaterial } from './sculpt.mjs';

const TAU = Math.PI * 2;
const TAN = { color: 0xd9a877, rough: 0.8 }, STONE = { color: 0xb8ad9c, rough: 0.85 }, DOME = { color: 0xc98a5a, rough: 0.7 };
const SHINGLE = { color: 0x6b4a34, rough: 0.9 }, WHITE = { color: 0xf0ece0, rough: 0.7 }, CLOTH = { color: 0xe6dcc4, rough: 0.9 };
/** DataSF building ids (`sf16_bldgid`). */
const ROTUNDA = '201006.0000986', COLONNADES = new Set(['201006.0006360', '201006.0006456']);
/** The windmills by longitude and latitude, with their height and the span of their sails in metres. */
const WINDMILLS = [
  { name: 'Dutch Windmill', at: [-122.50883, 37.77138], tall: 23, span: 31 },
  { name: 'Murphy Windmill', at: [-122.50884, 37.76862], tall: 29, span: 35 },
];

export class ExploreLandmarks {
  constructor(projection) {
    this.projection = projection;
    this.material = createSculptMaterial();
    this.windmills = WINDMILLS.map(mill => ({ ...mill, scene: this.scene(mill.at) }));
    this.sails = [];
  }

  scene(coordinate) {
    return this.projection.scene(this.projection.eastNorth(coordinate));
  }

  /** True for a building footprint that a landmark here replaces. */
  skip(feature, id) {
    if (id === ROTUNDA || COLONNADES.has(id)) return true;
    const ring = feature.geometry?.type === 'Polygon' ? feature.geometry.coordinates[0] : feature.geometry?.coordinates?.[0]?.[0];
    if (!ring) return false;
    const [x, z] = centroid(ring.map(coordinate => this.scene(coordinate)));
    return this.windmills.some(({ scene: [mx, mz] }) => Math.hypot(x - mx, z - mz) < 9);
  }

  /** The landmarks in one tile, in the tile's own heights, or null. */
  build({ bounds, heightAt, buildings, idOf }) {
    const [minX, minZ, maxX, maxZ] = bounds, kit = new Kit(), group = new THREE.Group();
    group.name = 'explore-landmarks';
    for (const feature of buildings) {
      const id = idOf(feature);
      if (id !== ROTUNDA && !COLONNADES.has(id)) continue;
      const ring = (feature.geometry.type === 'Polygon' ? feature.geometry.coordinates : feature.geometry.coordinates[0])[0].map(c => this.scene(c));
      const [x, z] = centroid(ring);
      if (x < minX || x >= maxX || z < minZ || z >= maxZ) continue;
      const y = heightAt(x, z) ?? 0;
      if (id === ROTUNDA) rotunda(kit, x, y, z);
      else colonnade(kit, ring, y, Number(feature.properties?.hgt_median_m) || 18);
    }
    for (const mill of this.windmills) {
      const [x, z] = mill.scene;
      if (x < minX || x >= maxX || z < minZ || z >= maxZ) continue;
      this.windmill(group, x, heightAt(x, z) ?? 0, z, mill.tall, mill.span);
    }
    if (!kit.empty) {
      const mesh = new THREE.Mesh(kit.build(), this.material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group.children.length ? group : null;
  }

  windmill(group, x, y, z, tall, span) {
    const k = tall / 20.2, body = new Kit(), sails = new Kit(), arm = span / 2;
    body.post(x, y - 1, z, 5.2 * k, 17 * k + 1, SHINGLE, 8, 0.56).post(x, y + 5 * k, z, 6.4 * k, 0.5, WHITE, 8).post(x, y + 17 * k, z, 3.1 * k, 3.2 * k, SHINGLE, 8, 0.5);
    for (let q = 0; q < 4; q++) {
      const a = (q / 4) * TAU;
      sails.box(Math.cos(a) * arm * 0.52, Math.sin(a) * arm * 0.52, 0, arm, 0.26, 0.26, WHITE, 0, 0, a);
      sails.box(Math.cos(a) * arm * 0.6 - Math.sin(a) * 1.3, Math.sin(a) * arm * 0.6 + Math.cos(a) * 1.3, 0.1, arm * 0.76, 2.5, 0.06, CLOTH, 0, 0, a);
    }
    const tower = new THREE.Mesh(body.build(), this.material);
    tower.castShadow = tower.receiveShadow = true;
    const wheel = new THREE.Mesh(sails.build(), this.material);
    // The sails face the wind off the ocean.
    wheel.position.set(x - 3.7 * k, y + 18.2 * k, z);
    wheel.rotation.y = Math.PI / 2;
    wheel.castShadow = true;
    group.add(tower, wheel);
    this.sails.push(wheel);
  }

  /** Turns the windmills' sails. */
  update(dt) {
    this.sails = this.sails.filter(wheel => wheel.parent);
    for (const wheel of this.sails) wheel.rotation.x += dt * 0.5;
  }
}

/**
 * The western crossing of the Bay Bridge, from Rincon Hill to Yerba Buena Island, built by the game's bridge routine. Its
 * line is the one the game's bake recorded from the map, in the game's own coordinates: metres east and south of the
 * middle of a block of eight by eight zoom-14 map tiles. The towers stand at the real span lengths along it.
 */
const BAY_LINE = { path: [[3440, -1532], [3752, -1903], [3837, -2000], [5665, -4158], [5760, -4270]], from: 2, to: 3, towers: [353, 1057, 1763, 2469], anchor: 1410 };
function gameLonLat(x, z) {
  const n = 2 ** 14, tile = (40075016.686 / n) * Math.cos((37.77 * Math.PI) / 180), half = 4 * tile;
  const fx = (x + half) / tile + 2616, fy = (z + half) / tile + 6329;
  return [(fx / n) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * fy) / n))) * 180) / Math.PI];
}
/** The bridge as a mesh, and its lights as x, y, z and kind in turn. `land` is the ground or sea bed in metres above the sea. */
export function buildBayBridge({ projection, land, material }) {
  const kit = new Kit(), toScene = coordinate => projection.scene(projection.eastNorth(coordinate));
  const line = { ...BAY_LINE, path: BAY_LINE.path.map(([x, z]) => toScene(gameLonLat(x, z))) };
  // The game also gave the bridge's solids to its collision list; the explorer has nothing to collide, so the list is empty.
  const bridge = buildBridge(kit, { add() {} }, land, line, BAY_BRIDGE);
  const mesh = new THREE.Mesh(kit.build(), material);
  mesh.name = 'explore-bay-bridge';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return { mesh, lights: bridge.lights };
}

/**
 * Alcatraz, which DataSF leaves out because the island is federal land: the cellhouse along the crest, the barracks at the
 * dock and the New Industries building at the north end as blocks in the city's facade, and the game's lighthouse and
 * water tower. Each block is its middle (latitude, longitude), length and width in metres, height, and the bearing of its
 * long side in degrees from north.
 */
const ALCATRAZ = [
  { at: [37.82667, -122.42295], length: 152, width: 33, height: 14, bearing: 310, paint: 0xd8d0c0 },
  { at: [37.82606, -122.42141], length: 75, width: 20, height: 12, bearing: 320, paint: 0xcfc6b5 },
  { at: [37.82783, -122.42452], length: 90, width: 16, height: 8, bearing: 310, paint: 0xc8c0b0 },
];
export function buildAlcatraz({ projection, land, facade, material }) {
  const toScene = coordinate => projection.scene(projection.eastNorth(coordinate));
  const blocks = ALCATRAZ.map(({ at: [lat, lon], length, width, height, bearing, paint }) => {
    const [x, z] = toScene([lon, lat]), a = (bearing * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a), vx = -uz, vz = ux;
    const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([s, t]) => [x + ux * s * length / 2 + vx * t * width / 2, z + uz * s * length / 2 + vz * t * width / 2]);
    return { ring, h: height, r: (paint >> 16) & 255, g: (paint >> 8) & 255, b: paint & 255 };
  });
  const buildings = new THREE.Mesh(extrude(blocks, land), facade);
  buildings.name = 'explore-alcatraz';
  const kit = new Kit(), WHITE_PAINT = { color: 0xf1efe8, rough: 0.6 }, DARK = { color: 0x2a2f38, rough: 0.3, metal: 0.4 };
  const [lx, lz] = toScene([-122.42222, 37.8262]), ly = land(lx, lz);
  kit.post(lx, ly - 1, lz, 2.9, 22.5, WHITE_PAINT, 12, 0.6).post(lx, ly + 21.5, lz, 2.6, 0.5, DARK, 12)
    .post(lx, ly + 22, lz, 1.6, 2.7, { color: 0xfff3c0, rough: 0.3, emit: 3 }, 10).post(lx, ly + 24.7, lz, 2.0, 1.5, DARK, 10, 0.1);
  const [wx, wz] = toScene([-122.42395, 37.82795]), wy = land(wx, wz), steel = { color: 0x7a7468, rough: 0.7, metal: 0.4 };
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    kit.bar(new THREE.Vector3(wx + Math.cos(a) * 5.4, wy - 1, wz + Math.sin(a) * 5.4), new THREE.Vector3(wx + Math.cos(a) * 4.3, wy + 20, wz + Math.sin(a) * 4.3), 0.36, steel);
  }
  kit.post(wx, wy + 20, wz, 5.6, 7.5, { color: 0x9a9284, rough: 0.7, metal: 0.3 }, 16).post(wx, wy + 27.5, wz, 5.8, 2.2, steel, 16, 0.1);
  const towers = new THREE.Mesh(kit.build(), material);
  towers.name = 'explore-alcatraz-towers';
  for (const mesh of [buildings, towers]) { mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; }
  return [buildings, towers];
}

/** The game's rotunda: an open ring of eight piers, 20 m out, under a dome 49 m up. */
function rotunda(kit, x, y, z, r = 20, n = 8, a0 = 0.39) {
  for (let k = 0; k < n; k++) {
    const a = a0 + (k / n) * TAU, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    kit.block(px, y - 1.5, pz, 6, 34.5, 6.4, TAN, -a);
    kit.post(px + Math.cos(a) * 3.8, y, pz + Math.sin(a) * 3.8, 1.2, 27, TAN, 10);
  }
  kit.post(x, y + 33, z, r + 4.2, 6, TAN, n).post(x, y + 39, z, r + 2.6, 1.4, STONE, 32).ball(x, y + 40.2, z, r + 1.6, DOME, 8.8 / (r + 1.6), 24);
}

/** Columns every few metres round a colonnade's outline, under an entablature the shape of the outline. */
function colonnade(kit, ring, y, height) {
  const top = height - 3.2, SPACING = 4.4;
  let carried = SPACING;
  for (let k = 0; k < ring.length - 1; k++) {
    const [ax, az] = ring[k], [bx, bz] = ring[k + 1], length = Math.hypot(bx - ax, bz - az);
    for (let t = SPACING - carried; t < length; t += SPACING) {
      const f = t / length;
      kit.post(ax + (bx - ax) * f, y - 0.5, az + (bz - az) * f, 0.75, top + 0.5, TAN, 10);
    }
    carried = (carried + length) % SPACING;
  }
  const shape = new THREE.Shape(ring.map(([px, pz]) => new THREE.Vector2(px, -pz)));
  const slab = new THREE.ExtrudeGeometry(shape, { depth: 3.2, bevelEnabled: false });
  // The outline was drawn in x and minus z, and extruded up its own z: turn it so that z is up.
  slab.rotateX(-Math.PI / 2);
  kit.add(slab, new THREE.Matrix4().makeTranslation(0, y + top, 0), TAN);
  slab.dispose();
}

function centroid(ring) {
  let area = 0, cx = 0, cz = 0;
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    const cross = ring[b][0] * ring[a][1] - ring[a][0] * ring[b][1];
    area += cross; cx += (ring[b][0] + ring[a][0]) * cross; cz += (ring[b][1] + ring[a][1]) * cross;
  }
  if (Math.abs(area) < 1e-6) return ring[0];
  return [cx / (3 * area), cz / (3 * area)];
}
