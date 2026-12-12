import { Heightfield } from '@vim3d/core';
import { createExtrudeGeometry, createMeshGeometry } from '@vim3d/threejs/esm/geometry.js';
import { readTerrarium } from '@vim3d/tiles';
import { Color, Float32BufferAttribute, Group, Mesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cityDriveBbox, cityDriveBounds, cityDriveOrigin } from './city-drive-config.mjs';
import { createCityDriveHorizon } from './city-drive-horizon.mjs';
import { createCityDriveLandmarks, isStreamedLandmarkFootprint } from './city-drive-landmarks.mjs';
import { createCityDriveMaterials, groundTileSize, roadTileSize, tileUVs } from './city-drive-materials.mjs';
import { driveTileKey, streamDriveTiles } from './city-drive-tiles.mjs';
import { terrariumUrl } from './dem.mjs';
import { createDriveStreetlights, driveLampPlacements } from './drive-streetlights.mjs';
import { createDriveTrafficView } from './drive-traffic-view.mjs';
import { clipSegment, extent, localProjection } from './geometry.mjs';
import { groundSampler } from './ground-sampler.mjs';
import { buildLayers } from './layers.mjs';
import { buildRibbons } from './map-features.mjs';
import { loadDataSf, sources } from './sources.mjs';

const projection = localProjection(cityDriveOrigin);
const project = coordinate => projection.scene(projection.eastNorth(coordinate));
const [lon, lat] = cityDriveOrigin;
const buildingsId = 'building-footprints';
const streetsId = 'street-centerlines';
const groundColor = new Color('#a89972');
const waterColor = new Color('#4d8589');
const streetLift = 0.055;
const wheelClearance = streetLift + 0.025;

function dataBounds([west, south, east, north]) {
  const pad = 10;
  const bbox = extent([
    [west - pad, south - pad], [west - pad, north + pad],
    [east + pad, south - pad], [east + pad, north + pad],
  ].map(projection.wgs84));
  return bbox.map((value, i) => i < 2 ? Math.max(value, cityDriveBbox[i]) : Math.min(value, cityDriveBbox[i]));
}

export async function readDriveTile({ bounds }, signal, flat, {
  readElevation = readTerrarium, readFeatures = loadDataSf, shapeTerrain, extraFeatures = [],
} = {}) {
  const bbox = dataBounds(bounds);
  const features = id => bbox[0] < bbox[2] && bbox[1] < bbox[3]
    ? readFeatures(id, bbox, { signal, maxFeatures: 1500, maxPositions: 100_000 }) : [];
  const entries = await Promise.allSettled([
    flat ? null : readElevation({ url: terrariumUrl, origin: { lon, lat, elevation: 0 },
      sceneBounds: bounds, zoom: 14, spacing: 8, maxTiles: 8 }, { signal }),
    features(buildingsId), features(streetsId),
    // A host can ask for more of DataSF with each tile, such as the explorer's tree canopy and street trees.
    ...extraFeatures.map(({ id, maxFeatures = 1500 }) => bbox[0] < bbox[2] && bbox[1] < bbox[3]
      ? readFeatures(id, bbox, { signal, maxFeatures, maxPositions: 200_000 }) : []),
  ]);
  const labels = ['terrain', 'buildings', 'streets', ...extraFeatures.map(({ id }) => id)];
  // A host can reshape the ground as it arrives, such as the explorer giving its beaches a slope and its lakes a bed.
  if (shapeTerrain && entries[0].value) shapeTerrain(entries[0].value.grid);
  return {
    ...Object.fromEntries(entries.slice(0, 3).map((entry, i) => [labels[i], entry.value ?? (i ? [] : null)])),
    extra: Object.fromEntries(entries.slice(3).map((entry, i) => [labels[i + 3], entry.value ?? []])),
    warnings: entries.flatMap((entry, i) => entry.status === 'rejected' ? [`${labels[i]} unavailable`]
      : i && i < 3 && entry.value.length >= 1500 ? [`${labels[i]} capped`] : []),
  };
}

const meshGeometry = ({ positions, indices, normals, smooth }, tileSize, wallVertices) =>
  createMeshGeometry(positions, indices, tileUVs(positions, tileSize, wallVertices), normals, smooth);

function colorize(geometry, colorAt) {
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) colorAt(positions.getY(i)).toArray(colors, i * 3);
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

function groundMaterial(geometry, terrain, materials) {
  const submerged = y => terrain && y + terrain.datum <= 0.15;
  colorize(geometry, y => submerged(y) ? waterColor : groundColor);
  if (!terrain) return materials.ground;

  const land = [], water = [];
  const positions = geometry.getAttribute('position');
  const indices = geometry.index.array;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    (submerged(positions.getY(a)) && submerged(positions.getY(b)) && submerged(positions.getY(c))
      ? water : land).push(a, b, c);
  }
  if (!land.length) return materials.water;
  if (!water.length) return materials.ground;
  geometry.setIndex(land.concat(water));
  geometry.addGroup(0, land.length, 0);
  geometry.addGroup(land.length, water.length, 1);
  return [materials.ground, materials.water];
}

function streetPolylines(streets, bounds) {
  return streets.flatMap(({ geometry, properties }) => {
    const lines = geometry?.type === 'LineString' ? [geometry.coordinates]
      : geometry?.type === 'MultiLineString' ? geometry.coordinates : [];
    return lines.flatMap(line => {
      const points = line.map(project);
      const parts = [];
      let part;
      for (let i = 1; i < points.length; i++) {
        const segment = clipSegment(points[i - 1], points[i], bounds);
        if (!segment) {
          part = undefined;
          continue;
        }
        const [start, end] = segment;
        const last = part?.at(-1);
        if (!last || Math.hypot(last[0] - start[0], last[1] - start[1]) > 1e-6) parts.push(part = [start]);
        part.push(end);
      }
      return parts.map(points => ({
        points, id: properties?.cnn, direction: properties?.oneway, streetClass: properties?.classcode,
        layer: properties?.layer,
      }));
    });
  });
}

function batches(parent, parts, material) {
  const indexed = parts.filter(part => part.index);
  const nonIndexed = parts.filter(part => !part.index);
  for (const batch of [indexed, nonIndexed]) {
    if (!batch.length) continue;
    const geometry = mergeGeometries(batch);
    for (const part of batch) part.dispose();
    parent.add(new Mesh(geometry, material));
  }
}

export function buildDriveTile({ key, bounds }, { terrain, buildings, streets, warnings }, materials, { skipFootprint } = {}) {
  const [west, south, east, north] = bounds;
  const grid = terrain?.grid ?? { extent: bounds, columns: 2, rows: 2, heights: [0, 0, 0, 0] };
  const { columns, rows } = grid;
  const field = new Heightfield(grid);
  const sampler = groundSampler({ columns, rows, origin: [west, south],
    spacing: [(east - west) / (columns - 1), (north - south) / (rows - 1)], heights: grid.heights });
  const heightAt = (x, z) => field.sampleHeight(x, z);
  const elevation = meshGeometry(field.mesh(), groundTileSize);
  const tile = new Group();
  tile.name = `drive-tile-${key}`;
  tile.add(new Mesh(elevation, groundMaterial(elevation, terrain, materials)));

  const frameBounds = [west, -north, east, -south];
  const features = buildings.flatMap(feature => {
    const { geometry } = feature;
    const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates]
      : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
    return polygons.flatMap(coordinates => {
      const first = coordinates[0]?.[0];
      if (!first || driveTileKey(...project(first)) !== key) return [];
      return [{ ...feature, geometry: { type: 'Polygon', coordinates } }];
    });
  });
  const shells = buildLayers({ heightScale: 1 }, projection, frameBounds, [{
    layer: { kind: 'buildings', source: buildingsId, fallbackHeightM: 8, color: '#c5b79c' },
    features, source: sources[buildingsId],
  }], {}, undefined, { ground: false });
  const buildingBatches = new Map();
  const footprints = new Set();
  for (const { geometry, foundation, center, feature } of shells) {
    footprints.add(foundation.rings);
    if (isStreamedLandmarkFootprint(features[feature.index].geometry.coordinates)) continue;
    // A host may draw some buildings itself, as the explorer does the Palace of Fine Arts.
    if (skipFootprint?.(features[feature.index], String(features[feature.index].properties[sources[buildingsId].id]))) continue;
    // Extend the foundation to the lowest sampled point; roofs stay level on slopes.
    const bottom = sampler.footprintBase(foundation.rings[0]) ?? heightAt(...center) ?? 0;
    const { material, tileSize } = materials.buildingFor(features[feature.index].properties[sources[buildingsId].id]);
    let mesh;
    if (geometry.primitive === 'extrude') {
      mesh = createExtrudeGeometry(geometry.footprint, geometry.height, geometry.base);
      const uvs = tileUVs(mesh.getAttribute('position').array, tileSize, mesh.groups[0].count);
      mesh.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    } else {
      mesh = meshGeometry(geometry, tileSize, geometry.indices ? 0 : geometry.positions.length / 3);
    }
    mesh.translate(0, bottom - foundation.base, 0);
    if (!buildingBatches.has(material)) buildingBatches.set(material, []);
    buildingBatches.get(material).push(mesh);
  }
  for (const [material, parts] of buildingBatches) batches(tile, parts, material);

  const ribbons = buildRibbons({ id: streetsId, source: sources[streetsId], features: streets },
    { origin: cityDriveOrigin, bounds: frameBounds }, { color: '#6c6870', widthM: 9 }, {});
  const roadSurfaces = ribbons.map(({ geometry }) => sampler.drapeSurface(geometry, streetLift)).filter(Boolean);
  batches(tile, roadSurfaces.map(road => meshGeometry(road, roadTileSize)), materials.road);
  const lines = streetPolylines(streets, bounds);
  const minimap = { bounds, streets: lines.map(({ points }) => points), buildings: [...footprints] };
  const roads = lines.filter(({ streetClass, layer }) =>
    ![0, 1, 6].includes(Number(streetClass)) && !layer?.startsWith('PAPER'));
  return { key, tile, heightAt, warnings, terrainLoaded: Boolean(terrain), minimap, roads };
}

export function createCityDriveWorld(scene, { radius, flat, traffic = 24, streetlights = true, seed = 2026, onChange, onError,
  shapeTerrain, groundMaterial, extraFeatures, onTileAdded, onTileRemoved, skipFootprint, decorateMaterials, maxConcurrent = 3,
  readFeatures, materialsBase, beforeBuild }) {
  let disposed = false;
  let changedRoads = true;
  const drive = createCityDriveMaterials({ onChange: () => { if (!disposed) onChange?.(); }, ...(materialsBase && { base: materialsBase }) });
  // A host can draw the ground in its own material; everything else keeps the drive's.
  const materials = groundMaterial ? Object.create(drive, { ground: { value: groundMaterial } }) : drive;
  decorateMaterials?.(materials);
  const layer = new Group();
  layer.name = 'city-drive-tiles';
  scene.add(layer);
  const lamps = streetlights ? createDriveStreetlights() : undefined;
  const fleet = traffic ? createDriveTrafficView(scene, { count: traffic, seed, radius: Math.min(radius, 125) }, surfaceAt) : undefined;
  const horizon = createCityDriveHorizon(scene, { flat, onChange, onError });
  const landmarks = createCityDriveLandmarks(scene, {
    flat, localHeight, horizonHeight: horizon.heightAt, seaLevel: horizon.seaLevel,
  });
  const cells = streamDriveTiles({
    bounds: cityDriveBounds, radius, onError, maxConcurrent,
    async load(cell, signal) {
      const data = await readDriveTile(cell, AbortSignal.any([signal, AbortSignal.timeout(readFeatures ? 70_000 : 20_000)]), flat,
        { shapeTerrain, extraFeatures, ...(readFeatures && { readFeatures }) });
      signal.throwIfAborted();
      // A host may hand out builds a few a frame, so that tiles arriving together do not stall one.
      if (beforeBuild) {
        await beforeBuild();
        signal.throwIfAborted();
      }
      const started = performance.now();
      const result = buildDriveTile(cell, data, materials, { skipFootprint });
      result.buildMs = performance.now() - started;
      onTileAdded?.(result, data, cell);
      if (lamps) lamps.add(result.tile, driveLampPlacements({
        ...result, buildings: result.minimap.buildings,
      }, seed));
      layer.add(result.tile);
      horizon.setLocalTile(result.key, true);
      changedRoads = true;
      return result;
    },
    remove(result) {
      const { key, tile } = result;
      onTileRemoved?.(result);
      tile.removeFromParent();
      // A host may have added groups of its own to a tile, so every geometry under it goes.
      tile.traverse(object => object.geometry?.dispose());
      horizon.setLocalTile(key, false);
      changedRoads = true;
    },
    onChange,
  });
  const [west, south, east, north] = cityDriveBounds;
  function localHeight(x, z) {
    const cell = cells.get(driveTileKey(x, z));
    return cell?.terrainLoaded ? cell.heightAt(x, z) : undefined;
  }
  function surfaceAt(x, z) {
    if (x < west || x >= east || z < south || z >= north) return undefined;
    const y = localHeight(x, z);
    return y == null ? 0 : y + wheelClearance;
  }
  return {
    update: cells.update,
    updateLandmarks(x, z) {
      landmarks.update(x, z);
    },
    animateTraffic(x, z, elapsed, player) {
      if (!fleet) return;
      if (changedRoads) {
        fleet.setTiles([...cells.values()].sort((a, b) => a.key.localeCompare(b.key)));
        changedRoads = false;
      }
      fleet.update(x, z, elapsed, player);
    },
    *minimapTiles() {
      for (const { minimap } of cells.values()) yield minimap;
    },
    get status() {
      return { loaded: cells.size, pending: cells.pending,
        degraded: layer.children.filter(tile => cells.get(tile.name.slice('drive-tile-'.length))?.warnings.length).length };
    },
    surfaceAt,
    setDaylight(daylight) {
      lamps?.setDaylight(daylight);
      fleet?.setDaylight(daylight);
    },
    dispose() {
      disposed = true;
      cells.dispose();
      landmarks.dispose();
      horizon.dispose();
      layer.removeFromParent();
      materials.dispose();
      lamps?.dispose();
      fleet?.dispose();
    },
  };
}
