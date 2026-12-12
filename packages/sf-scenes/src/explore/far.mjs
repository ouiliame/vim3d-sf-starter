/**
 * The far city: every building out to a few kilometres, past the tiles streamed round the
 * camera, so that a view from a hill or from the air reaches the horizon.
 *
 * The far city is read in cells of 960 m, nearest first. Each cell's buildings are drawn as
 * blocks by the game's extruder and facade (`buildings.mjs`), with the windows that light up
 * at night, in one mesh: one draw call to a cell. Every building is tagged with the 320 m
 * square of the streamed tiles it belongs to, and the far facade folds it away once that
 * square's tile has loaded, because the tile draws it itself.
 */
import * as THREE from 'three';
import { driveTileSize } from '../city-drive-tiles.mjs';
import { BlockBuilder, buildingData } from './buildings.mjs';

const CELL = driveTileSize * 3;

export class FarCity {
  /**
   * `heightAt` is the ground in metres above the sea; `skip(feature, id)` leaves a building out; `material` is the far
   * facade, which folds away the buildings of squares whose tiles have loaded.
   */
  /**
   * `onCanopy(cell, features)` hears each cell's tree canopy and gives back the work it makes of it, as small steps to run
   * a few at a time; `onDrop(cell)` hears that a cell has gone.
   */
  /** `read(id, col, row)` gives a DataSF dataset's features in one cell (`datasf-cells.mjs`). */
  constructor({ material, projection, heightAt, bounds, skip, read, radius = 5600, maxConcurrent = 6, onChange, onError, onCanopy, onDrop, canopyRadius = 2800 }) {
    Object.assign(this, { material, projection, heightAt, bounds, skip, read, radius, maxConcurrent, onChange, onError, onCanopy, onDrop, canopyRadius });
    this.group = new THREE.Group();
    this.group.name = 'explore-far-city';
    this.cells = new Map();
    this.active = 0;
    /**
     * Work on data that has arrived, done a few milliseconds a frame so that no frame stalls: each job takes a deadline,
     * does what it can, and says whether it has finished.
     */
    this.queue = [];
    this.toScene = coordinate => projection.scene(projection.eastNorth(coordinate));
  }

  /** True once every cell within `radius` of a point has loaded or failed. */
  loadedWithin(x, z, radius) {
    const [west, south, east, north] = this.bounds;
    for (let col = Math.floor(Math.max(west, x - radius) / CELL); col <= Math.floor(Math.min(east, x + radius) / CELL); col++) {
      for (let row = Math.floor(Math.max(south, z - radius) / CELL); row <= Math.floor(Math.min(north, z + radius) / CELL); row++) {
        const left = col * CELL, top = row * CELL;
        if (Math.hypot(Math.max(left - x, x - left - CELL, 0), Math.max(top - z, z - top - CELL, 0)) > radius) continue;
        const state = this.cells.get(`${col}/${row}`)?.state;
        if (state !== 'ready' && state !== 'failed') return false;
      }
    }
    return true;
  }

  get status() {
    let loaded = 0, pending = 0;
    for (const cell of this.cells.values()) cell.state === 'ready' ? loaded++ : cell.state === 'loading' && pending++;
    return { loaded, pending };
  }

  /**
   * Loads the cells round `x`, `z`; `height` is the camera's height above the sea, which sees further the higher it is.
   * `budgetMs` is how long this frame may spend building what has arrived.
   */
  update(x, z, height = 0, budgetMs = 4) {
    const [west, south, east, north] = this.bounds, wanted = [], radius = Math.min(this.radius + height * 6, this.radius * 1.6);
    for (let col = Math.floor(Math.max(west, x - radius) / CELL); col <= Math.floor(Math.min(east, x + radius) / CELL); col++) {
      for (let row = Math.floor(Math.max(south, z - radius) / CELL); row <= Math.floor(Math.min(north, z + radius) / CELL); row++) {
        const left = col * CELL, top = row * CELL, distance = Math.hypot(Math.max(left - x, x - left - CELL, 0), Math.max(top - z, z - top - CELL, 0));
        if (distance <= radius) wanted.push({ key: `${col}/${row}`, bounds: [left, top, left + CELL, top + CELL], distance });
      }
    }
    const keep = new Set(wanted.map(({ key }) => key));
    for (const [key, cell] of this.cells) {
      const [col, row] = key.split('/').map(Number);
      const far = Math.hypot(Math.max(col * CELL - x, x - col * CELL - CELL, 0), Math.max(row * CELL - z, z - row * CELL - CELL, 0)) > radius + 600;
      if (!keep.has(key) && far) this.drop(key, cell);
    }
    wanted.sort((a, b) => a.distance - b.distance);
    for (const cell of wanted) {
      if (this.active >= this.maxConcurrent) break;
      // Trees are drawn out to a few kilometres; a cell further off is not asked for its canopy.
      if (!this.cells.has(cell.key)) this.load(cell, cell.distance < this.canopyRadius);
    }
    // Nearest first, for as long as the frame allows.
    this.queue.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    const deadline = performance.now() + budgetMs;
    while (this.queue.length && performance.now() < deadline) {
      const job = this.queue[0];
      if (this.cells.get(job.key) !== job.cell || job.step(deadline)) this.queue.shift();
    }
  }

  async load({ key, bounds }, withCanopy) {
    const controller = new AbortController(), cell = { state: 'loading', controller, meshes: null, bounds };
    this.cells.set(key, cell);
    this.active++;
    try {
      const [col, row] = key.split('/').map(Number);
      const [features, canopy] = await Promise.all([
        this.read('building-footprints', col, row),
        this.onCanopy && withCanopy ? this.read('urban-tree-canopy', col, row).catch(() => []) : [],
      ]);
      if (controller.signal.aborted) return;
      const x = (bounds[0] + bounds[2]) / 2, z = (bounds[1] + bounds[3]) / 2;
      const finish = () => { cell.state = 'ready'; this.onChange?.(); };
      const builder = new BlockBuilder(this.heightAt, {
        rims: false, tileOf: ({ ring }) => [Math.floor(ring[0] / driveTileSize), Math.floor(ring[1] / driveTileSize)],
      });
      let next = 0;
      cell.meshes = [];
      // The buildings, a few hundred a frame, then the canopy's steps, then the cell is ready.
      this.queue.push({ key, cell, x, z, step: deadline => {
        while (next < features.length && performance.now() < deadline) {
          for (const building of buildingData([features[next++]], { bounds, toScene: this.toScene, skip: this.skip, minArea: 12 })) builder.add(building);
        }
        if (next < features.length) return false;
        if (builder.pos.length) {
          const mesh = new THREE.Mesh(builder.geometry(), this.material);
          mesh.name = `far-${key}`;
          mesh.matrixAutoUpdate = false;
          mesh.receiveShadow = true;
          mesh.userData.ownShadows = true;
          this.group.add(mesh);
          cell.meshes.push(mesh);
        }
        const steps = withCanopy && canopy.length ? this.onCanopy?.({ key, bounds }, canopy) ?? [] : [];
        this.queue.push({ key, cell, x, z, step: until => {
          while (steps.length && performance.now() < until) steps.shift()();
          if (steps.length) return false;
          finish();
          return true;
        } });
        return true;
      } });
    } catch (error) {
      if (!controller.signal.aborted) {
        cell.state = 'failed';
        this.onError?.(new Error(`Far city cell ${key} unavailable: ${error.message}`));
      }
    } finally {
      this.active--;
    }
  }

  drop(key, cell) {
    cell.controller.abort();
    if (cell.state === 'ready') this.onDrop?.({ key, bounds: cell.bounds });
    for (const mesh of cell.meshes ?? []) { mesh.removeFromParent(); mesh.geometry.dispose(); }
    this.cells.delete(key);
  }
}
