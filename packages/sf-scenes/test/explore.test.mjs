import assert from 'node:assert/strict';
import test from 'node:test';
import { cityDriveOrigin } from '../src/city-drive-config.mjs';
import { buildingData, extrude } from '../src/explore/buildings.mjs';
import { CoverMap } from '../src/explore/cover.mjs';
import { buildNoise } from '../src/explore/noise.mjs';
import { exploreScenes } from '../src/explore/scenes.mjs';
import { buildSeaWorld, seaWorldBox } from '../src/explore/sea.mjs';
import { localProjection } from '../src/geometry.mjs';

const projection = localProjection(cityDriveOrigin);
const toScene = coordinate => projection.scene(projection.eastNorth(coordinate));

test('every place has a time, a fog setting and heights above the ground', () => {
  assert.equal(new Set(exploreScenes.map(({ id }) => id)).size, exploreScenes.length);
  for (const { id, from, to, time, fog } of exploreScenes) {
    for (const [lat, lon, above] of [from, to]) {
      // A view may look out to sea, so its target can lie a little past the shore.
      assert.ok(lat > 37.70 && lat < 37.84 && lon > -122.56 && lon < -122.35, `${id} is in or off San Francisco`);
      // Heights are above the ground: a place written in metres above the sea would put most eyes underground.
      assert.ok(above >= 0 && above <= 400, `${id} stands between 0 and 400 m above the ground`);
    }
    assert.ok(Number.isFinite(Date.parse(time)), `${id} has a time`);
    assert.ok(fog === 'hour' || fog === 'late' || (typeof fog === 'number' && fog >= 0 && fog <= 1), `${id} has a fog setting`);
  }
});

test('a footprint becomes walls that know their storeys and a roof that faces up', () => {
  const ring = [[-122.4200, 37.7780], [-122.4199, 37.7780], [-122.4199, 37.7781], [-122.4200, 37.7781], [-122.4200, 37.7780]];
  const feature = { geometry: { type: 'Polygon', coordinates: [ring] }, properties: { sf16_bldgid: 'a', hgt_median_m: '12.5' } };
  const [x, z] = toScene(ring[0]);
  const bounds = [x - 1, z - 1, x + 1, z + 1];
  const [house] = buildingData([feature], { bounds, toScene });
  assert.equal(house.h, 12.5);
  assert.equal(house.ring.length, 8, 'four corners, without the closing one');
  assert.deepEqual(buildingData([feature], { bounds: [x + 5, z + 5, x + 6, z + 6], toScene }), [], 'a building is drawn by the tile its first corner is in');
  assert.deepEqual(buildingData([feature], { bounds, toScene, skip: (_, id) => id === 'a' }), []);
  const geometry = extrude([house], () => 10);
  const { position, normal, wall } = geometry.attributes;
  const ys = Array.from({ length: position.count }, (_, i) => position.getY(i));
  assert.equal(Math.min(...ys), 10 - 1.5, 'walls start a little under the ground');
  assert.equal(Math.max(...ys), 10 + 12.5, 'and stop at the footprint height');
  // Walls carry their length and the building's height; the roof carries nothing.
  const walls = Array.from({ length: wall.count }, (_, i) => wall.getY(i)).filter(length => length > 0);
  assert.ok(walls.length >= 16 && walls.every(length => length > 8 && length < 12), 'four walls about nine to eleven metres long');
  const index = geometry.index.array;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    if (normal.getY(a) < 0.5) continue;
    const ux = position.getX(b) - position.getX(a), uz = position.getZ(b) - position.getZ(a);
    const vx = position.getX(c) - position.getX(a), vz = position.getZ(c) - position.getZ(a);
    assert.ok(uz * vx - ux * vz > 0, 'every roof triangle winds to face up');
  }
});

test('the cover map paints parks, woods, streets and the ground round buildings', () => {
  const sea = { centre: [0, 0], side: 2048 * 8, n: 3, sand: new Float32Array(9) };
  const cover = new CoverMap({ origin: cityDriveOrigin, sea });
  const square = (x, z, half) => [[[x - half, z - half], [x + half, z - half], [x + half, z + half], [x - half, z + half]].map(([a, b]) => cover.at(a, b))];
  cover.fill(square(0, 0, 100), 0, 255);
  assert.equal(cover.lawn(0, 0), 1);
  assert.equal(cover.lawn(300, 0), 0);
  const line = (x0, x1, z) => ({ geometry: { type: 'LineString', coordinates: [[x0, z], [x1, z]].map(point => projection.wgs84(point)) } });
  cover.paintTile({ streets: [line(-500, -200, 400), line(-90, 90, 0)], buildings: [[[[600, 600], [620, 600], [620, 620], [600, 620]]]] });
  assert.ok(cover.paved(-350, 400) > 0.9, 'a city street is paved');
  assert.ok(cover.paved(-350, 410) > 0.3, 'and so are its pavements');
  assert.equal(cover.paved(-350, 440), 0, 'but not the yards behind them');
  assert.ok(cover.paved(0, 9) < 0.1, 'a drive through a park is paved only as wide as its roadway');
  assert.ok(cover.paved(610, 610) > 0.9, 'the ground under a building is paved');
});

test('the sea world finds the sea, the lakes and the beaches, and keeps the water level', async () => {
  // A coast running north and south: sea to the west sloping up to a beach, then land rising to the east, with a lake.
  const readElevation = async ({ sceneBounds: [minX, minZ, maxX, maxZ], spacing }) => {
    const columns = Math.ceil((maxX - minX) / spacing) + 1, rows = Math.ceil((maxZ - minZ) / spacing) + 1, heights = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const x = minX + ((maxX - minX) * i) / (columns - 1);
      heights.push(x < -6000 ? -12 + (x + 8000) * 0.006 : 0.5 + (x + 6000) * 0.004);
    }
    return { grid: { columns, rows, heights, extent: [minX, minZ, maxX, maxZ] }, datum: 0 };
  };
  const lake = [[[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => projection.wgs84([-2000 + a * 300, b * 300]))];
  const readFeatures = async () => [{ geometry: { type: 'Polygon', coordinates: lake }, properties: { body_name: 'Test Lake' } }];
  const world = await buildSeaWorld({ origin: cityDriveOrigin, noise: buildNoise(), readElevation, readFeatures });
  const [cx, cz] = world.centre, cell = world.side / (world.n - 1);
  const index = (x, z) => Math.round((z - cz + world.side / 2) / cell) * world.n + Math.round((x - cx + world.side / 2) / cell);
  assert.equal(world.side, seaWorldBox.side);
  assert.equal(world.waterAt(-9000, cz), 0, 'the sea is at sea level');
  assert.equal(world.waterAt(0, 0), -Infinity, 'land is dry');
  // The lake's shore runs from 15 m to 18 m above the sea; its level is the middle of those.
  assert.ok(world.waterAt(-2000, 0) > 15 && world.waterAt(-2000, 0) < 18, 'the lake lies at the height of its shore');
  assert.ok(world.heightAt(-2000, 0) < world.waterAt(-2000, 0) - 2, 'and has a bed under its surface');
  const shore = Array.from({ length: 100 }, (_, i) => -7000 + i * 20).find(x => world.waterAt(x, cz) === -Infinity);
  assert.ok(Math.abs(shore + 6000) < 40, 'the coast is where the ground crosses sea level');
  assert.ok(world.sand[index(shore + 40, cz)] > 0.5, 'a low shore with shallow water off it is a beach');
  assert.equal(world.sand[index(shore + 400, cz)], 0, 'and the beach ends inland');
});

test('a plain lot becomes a row house facing its street, and an odd one stays a block', async () => {
  const { asHouse } = await import('../src/explore/houses.mjs');
  // A lot 7.6 m wide and 20 m deep, its front on a street running east and west 12 m to the south.
  const lot = [0, 0, 7.6, 0, 7.6, 20, 0, 20];
  const street = (x, z) => (Math.abs(z - 32) < 70 ? [x, 32] : null);
  const house = asHouse(lot, 9, street);
  assert.ok(house, 'the lot is a house');
  assert.ok(Math.abs(house.hw - 3.8) < 0.01 && Math.abs(house.hd - 10) < 0.01, 'it is the lot\'s width and depth');
  assert.ok(Math.abs(Math.sin(house.yaw)) < 1e-6 && Math.cos(house.yaw) > 0.99, 'and faces south, to the street');
  assert.equal(asHouse(lot, 30, street), null, 'a tower is not a row house');
  assert.equal(asHouse([0, 0, 60, 0, 60, 60, 0, 60], 9, street), null, 'nor is a block sixty metres square');
  assert.equal(asHouse(lot, 9, () => null), null, 'nor a lot with no street near');
});

test('blocks built in the worker come back as the same geometry', async () => {
  const { BlockBuilder, geometryFromArrays } = await import('../src/explore/buildings.mjs');
  const square = { ring: [0, 0, 10, 0, 10, 12, 0, 12], h: 9, r: 200, g: 190, b: 180 };
  const direct = new BlockBuilder(() => 5, { tileOf: () => [3, 4] });
  direct.add(square);
  const arrays = direct.arrays();
  assert.ok(Object.values(arrays).every(array => ArrayBuffer.isView(array)), 'every part is a typed array, so it changes hands without a copy');
  const geometry = geometryFromArrays(arrays);
  assert.equal(geometry.attributes.position.count, arrays.position.length / 3);
  assert.deepEqual([...geometry.attributes.tile.array.slice(0, 2)], [3, 4], 'each vertex names its building\'s square');
  assert.equal(geometry.index.count, arrays.index.length);
});

test('every streamed tile lies inside the sea world, which the horizon leaves to the finer ground', async () => {
  const { cityDriveBounds } = await import('../src/city-drive-config.mjs');
  const [cx, cz] = toScene(seaWorldBox.centre), half = seaWorldBox.side / 2, tile = 320;
  const [west, south, east, north] = [
    Math.floor(cityDriveBounds[0] / tile) * tile, Math.floor(cityDriveBounds[1] / tile) * tile,
    Math.ceil(cityDriveBounds[2] / tile) * tile, Math.ceil(cityDriveBounds[3] / tile) * tile,
  ];
  assert.ok(west >= cx - half && east <= cx + half && south >= cz - half && north <= cz + half,
    'a tile outside the square would be drawn over by city drive\'s horizon shell');
});
