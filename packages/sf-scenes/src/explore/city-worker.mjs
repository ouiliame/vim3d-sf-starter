/**
 * The explorer's buildings, built off the main thread.
 *
 * The worker reads DataSF's building footprints itself, a 960 m cell at a time, and does
 * everything that turns them into something to draw: it projects every outline into the
 * scene, sorts out the row houses and which way each faces, extrudes the blocks for the
 * facade shader, and places the street lamps clear of the buildings. What it sends back is
 * typed arrays, which change hands without being copied, so the page only has to wrap them
 * in geometry. A stream of arriving tiles no longer stalls the frames.
 *
 * Messages, each with an `id` that the answer repeats:
 *  - `init`: the scene's origin and the sea world's heights, for the far city's ground.
 *  - `far`: one cell of the far city as blocks, each tagged with its 320 m square.
 *  - `near`: one streamed tile, given its shaped terrain and its roads (`{ points, id }`): blocks, row houses,
 *    footprints, lamps, and the footprints the explorer's landmarks replace.
 */
import { Heightfield } from '@vim3d/core';
import { isStreamedLandmarkFootprint } from '../city-drive-landmarks.mjs';
import { driveLampPlacements } from '../drive-streetlights.mjs';
import { localProjection } from '../geometry.mjs';
import { BlockBuilder, buildingData, transferables } from './buildings.mjs';
import { CELL, createDataSfCells } from './datasf-cells.mjs';
import { asHouse, streetFinder } from './houses.mjs';
import { ExploreLandmarks } from './landmarks.mjs';

const SQUARE = 320;
let projection, cells, landmarks, sea;

const toScene = coordinate => projection.scene(projection.eastNorth(coordinate));
const outline = feature => (feature.geometry?.type === 'MultiPolygon' ? feature.geometry.coordinates[0] : feature.geometry?.coordinates) ?? [];
const skip = (feature, id) => landmarks.skip(feature, id) || isStreamedLandmarkFootprint(outline(feature));

/** The sea world's ground, in metres above the sea, as `sea.mjs` samples it. */
function seaHeight(x, z) {
  const { centre: [cx, cz], side, n, heights } = sea, cell = side / (n - 1);
  const fx = Math.min(n - 1.001, Math.max(0, (x - (cx - side / 2)) / cell)), fz = Math.min(n - 1.001, Math.max(0, (z - (cz - side / 2)) / cell));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * n + i;
  return heights[k] * (1 - u) * (1 - v) + heights[k + 1] * u * (1 - v) + heights[k + n] * (1 - u) * v + heights[k + n + 1] * u * v;
}

function far({ col, row, bounds }) {
  return cells.cell('building-footprints', col, row).then(features => {
    const builder = new BlockBuilder(seaHeight, { rims: false, tileOf: ({ ring }) => [Math.floor(ring[0] / SQUARE), Math.floor(ring[1] / SQUARE)] });
    for (const building of buildingData(features, { bounds, toScene, skip, minArea: 12 })) builder.add(building);
    const arrays = builder.pos.length ? builder.arrays() : null;
    return [{ arrays }, arrays ? transferables(arrays) : []];
  });
}

async function near({ key, bounds, grid, roads }) {
  // Vim3D's height field takes a plain array of heights; the grid arrives as a typed one.
  const field = grid ? new Heightfield({ ...grid, heights: Array.from(grid.heights) }) : null;
  const heightAt = (x, z) => field?.sampleHeight(x, z) ?? 0;
  const features = await cells.cell('building-footprints', Math.floor((bounds[0] + bounds[2]) / 2 / CELL), Math.floor((bounds[1] + bounds[3]) / 2 / CELL));
  const list = buildingData(features, { bounds, toScene, skip });
  const toStreet = streetFinder(roads.map(({ points }) => points)), homes = [], others = [];
  for (const building of list) {
    const house = asHouse(building.ring, building.h, toStreet);
    if (house) homes.push({ ...building, house }); else others.push(building);
  }
  const build = batch => {
    if (!batch.length) return null;
    const builder = new BlockBuilder(heightAt);
    for (const building of batch) builder.add(building);
    return builder.arrays();
  };
  const blocks = build(others), homeBlocks = build(homes);
  const footprints = list.map(({ ring }) => Float32Array.from(ring));
  const rings = footprints.map(flat => [Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2], flat[i * 2 + 1]])]);
  const lamps = driveLampPlacements({ key, roads, buildings: rings, heightAt }, 2026)
    .map(({ x, y, z, yaw }) => ({ x, y, z, yaw }));
  const landmarkFeatures = features.filter(feature => landmarks.skip(feature, String(feature.properties?.sf16_bldgid ?? '')));
  return [{
    blocks, homeBlocks, footprints, lamps, landmarkFeatures,
    homes: homes.map(({ house, h, r, g, b }) => ({ house, h, r, g, b })),
  }, [...(blocks ? transferables(blocks) : []), ...(homeBlocks ? transferables(homeBlocks) : []), ...footprints.map(({ buffer }) => buffer)]];
}

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === 'init') {
      projection = localProjection(data.origin);
      cells = createDataSfCells(projection);
      landmarks = new ExploreLandmarks(projection);
      sea = data.sea;
      self.postMessage({ id });
      return;
    }
    const [answer, transfer] = await (type === 'far' ? far(data) : near(data));
    self.postMessage({ id, ...answer }, transfer);
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};
