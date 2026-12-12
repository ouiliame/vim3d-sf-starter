/**
 * Explore San Francisco: the whole city streamed round the camera, as City Drive streams it,
 * drawn through Fly for Fog's renderer (`stage.mjs`), with places to jump to (`scenes.mjs`).
 *
 * The page waits for the sea and the fog (`sea.mjs`), then streams the city. The Vim3D player
 * draws through the stage, and its view controls move the camera. `#scene=<id>` in the address
 * opens at a place, and `window.explore.ready` turns true once the view has finished loading,
 * which is what `pnpm shots` waits for.
 */
import { daylight, fromStorageGraph, solarPosition } from '@vim3d/core';
import { Vim3DPlayer, Vim3DViewControls } from '@vim3d/threejs';
import { ElevationSources, readTerrarium } from '@vim3d/tiles';
import { TileBuilders } from '@vim3d/tiles/esm/builders.js';
import { Group, Mesh } from 'three';
import { cityDriveBounds, cityDriveOrigin } from '../city-drive-config.mjs';
import { createCityDriveWorld } from '../city-drive-world.mjs';
import { driveTileKey, driveTilesAt } from '../city-drive-tiles.mjs';
import { terrariumUrl } from '../dem.mjs';
import { localProjection } from '../geometry.mjs';
import { solarHour } from '../golden-hour/karl.mjs';
import { createFacadeMaterial, geometryFromArrays } from './buildings.mjs';
import { CoverMap } from './cover.mjs';
import { createDataSfCells } from './datasf-cells.mjs';
import { FarCity } from './far.mjs';
import { Houses } from './houses.mjs';
import { createGroundMaterial } from './ground.mjs';
import { buildMidground, createTileCoverage } from './midground.mjs';
import { buildGroundTextures } from './textures.mjs';
import { ExploreLandmarks, buildAlcatraz, buildBayBridge } from './landmarks.mjs';
import { Lamps, litByLamps } from './lamps.mjs';
import { exploreScenes } from './scenes.mjs';
import { buildSeaWorld } from './sea.mjs';
import { Stage } from './stage.mjs';
import { CYPRESS, EUCALYPTUS, ROUND, Trees } from './trees.mjs';

const canvas = document.querySelector('#world');
const panel = document.querySelector('#panel');
const list = document.querySelector('#scenes');
const slider = document.querySelector('#time');
const hourOut = document.querySelector('#hour');
const status = document.querySelector('#status');
const message = document.querySelector('#message');
const curtain = document.querySelector('#curtain');
const curtainTitle = document.querySelector('#curtain-title');
const curtainNote = document.querySelector('#curtain-note');
const [lon, lat] = cityDriveOrigin;
const projection = localProjection(cityDriveOrigin);
const toScene = ([la, lo, y]) => { const [x, z] = projection.scene(projection.eastNorth([lo, la])); return [x, y, z]; };
const midnight = Date.parse('2026-07-25T00:00:00-07:00');

function value(result) {
  if ('diagnostics' in result) throw new Error(result.diagnostics.map(({ message: text }) => text).join('\n'));
  return result.value;
}
async function json(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path}: ${response.status}`);
  return response.json();
}
function notice(text) {
  message.textContent = text;
  message.hidden = !text;
}

async function start() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.get('panel') === '0') panel.classList.add('hidden');
  // A fixed size for stills, whatever the window: `?size=1600x900`.
  const size = new URLSearchParams(location.search).get('size')?.match(/^(\d+)x(\d+)$/);
  if (size) Object.assign(canvas.style, { width: `${size[1]}px`, height: `${size[2]}px` });
  // Relative, so that the page works from the viewer and from a copy in a folder of a static site (`site.mjs`).
  const payload = await json('scene.json');
  if ('diagnostics' in payload) value(payload);
  const builders = new TileBuilders(payload.builders ? (await import(payload.builders)).default : []);
  const elevation = new ElevationSources();
  const scene = value(fromStorageGraph(payload.graph, { contexts: elevation.contexts(builders.contexts()) }));
  await elevation.load(scene, { signal: AbortSignal.timeout(45_000) });

  const stage = new Stage(canvas, { pixelRatio: Number(params.get('dpr') ?? Math.min(devicePixelRatio, 1.75)) });
  const player = new Vim3DPlayer(scene, { renderer: stage, camera: payload.view?.camera, shadows: false, ambientOcclusion: false,
    onDiagnostics: diagnostics => notice(diagnostics.map(({ message: text }) => text).join('\n')) });
  value(player.renderFrame(0));
  // The game keymap flies with W, A, S and D as they are; Vim3D's default vi keymap spends them on wireframe, lights and
  // shading, flies only with the right button held, and resets the camera on H, which hides the panel here.
  const controls = new Vim3DViewControls(player, canvas, { keyTarget: window, preset: 'game' });

  // Terrarium measures heights from the ground at the origin. The city is lifted by that much, so the sea is at nought.
  const { datum } = await readTerrarium({ url: terrariumUrl, origin: { lon, lat, elevation: 0 }, sceneBounds: [-8, -8, 8, 8],
    zoom: 14, spacing: 8, maxTiles: 4 }, { signal: AbortSignal.timeout(30_000) });
  status.textContent = curtainNote.textContent = 'Working out the sea, the swell and the fog';
  const sea = await buildSeaWorld({ origin: cityDriveOrigin, noise: stage.noise });
  stage.setWorld({ level: sea.level, side: sea.n, centre: sea.centre, size: sea.side, surf: sea.surf, karl: sea.karl });
  // The city worker reads and builds the buildings off the main thread (`city-worker.mjs`).
  const worker = new Worker(new URL('explore-worker.js', document.baseURI), { type: 'module' });
  const answers = new Map();
  let asked = 0;
  worker.onmessage = ({ data }) => {
    const waiting = answers.get(data.id);
    answers.delete(data.id);
    if (data.error) waiting?.reject(new Error(data.error)); else waiting?.resolve(data);
  };
  worker.onerror = event => notice(`City worker: ${event.message}`);
  const ask = (type, message = {}, transfer = []) => new Promise((resolve, reject) => {
    const id = ++asked;
    answers.set(id, { resolve, reject });
    worker.postMessage({ id, type, ...message }, transfer);
  });
  const seaHeights = Float32Array.from(sea.heights);
  await ask('init', { origin: cityDriveOrigin, sea: { centre: sea.centre, side: sea.side, n: sea.n, heights: seaHeights } }, [seaHeights.buffer]);
  status.textContent = curtainNote.textContent = 'Reading the parks';
  const cover = new CoverMap({ origin: cityDriveOrigin, sea });
  await cover.loadParks({ signal: AbortSignal.timeout(30_000) }).catch(error => notice(`Parks unavailable: ${error.message}`));
  const lamps = new Lamps(stage.sky, stage.world);
  player.adapter.scene.add(lamps.group);
  const night = stage.sky.uniforms.uLamps;
  const groundTextures = buildGroundTextures(stage.renderer.capabilities.getMaxAnisotropy());
  const ground = litByLamps(createGroundMaterial({ cover: cover.texture, world: stage.world, textures: groundTextures }),
    { lamps, world: stage.world, night, key: 'ground' });
  const facade = createFacadeMaterial(stage.sky, lamps, stage.world);
  const coverage = createTileCoverage(sea);
  const farFacade = createFacadeMaterial(stage.sky, lamps, stage.world, { cull: coverage.uniforms });
  player.adapter.scene.add(buildMidground({ sea, material: createGroundMaterial({ cover: cover.texture, world: stage.world, textures: groundTextures, horizon: coverage.uniforms }) }));
  const trees = new Trees({ sky: stage.sky, time: stage.time, solid: stage.noise.solid, cover, kindAt: woodsKind(), waterAt: sea.waterAt });
  const landmarks = new ExploreLandmarks(projection);
  const houses = new Houses({ sky: stage.sky, lamps, world: stage.world, projection });
  const bayBridge = buildBayBridge({ projection, land: sea.heightAt, material: landmarks.material });
  player.adapter.scene.add(bayBridge.mesh);
  lamps.addFixed(bayBridge.lights);
  player.adapter.scene.add(...buildAlcatraz({ projection, land: sea.heightAt, facade, material: landmarks.material }));
  /** Puts up a tile's buildings, row houses, lamps and landmarks as the city worker built them. */
  function adoptBuildings(result, cell, { blocks, homeBlocks, homes, footprints, lamps: placements, landmarkFeatures }, tileHeight) {
    if (blocks) {
      const mesh = new Mesh(geometryFromArrays(blocks), facade);
      mesh.name = 'explore-buildings';
      result.tile.add(mesh);
    }
    const homeMesh = homeBlocks ? new Mesh(geometryFromArrays(homeBlocks), facade) : null;
    if (homeMesh) {
      homeMesh.name = 'explore-house-blocks';
      result.tile.add(homeMesh);
    }
    houses.adopt(result.key, cell.bounds, homes, tileHeight);
    houses.place(result.key, result.tile, homeMesh);
    lamps.addTile(result.key, cell.bounds, placements.map(lamp => ({ ...lamp, y: lamp.y + datum })));
    cover.paintTile({ buildings: footprints.map(flat => [Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2], flat[i * 2 + 1]])]) });
    const built = landmarks.build({ bounds: cell.bounds, buildings: landmarkFeatures, idOf: feature => String(feature.properties?.sf16_bldgid), heightAt: tileHeight });
    if (built) result.tile.add(built);
  }
  const loadedTiles = new Set();
  /** How long each part of the work on an arriving tile takes, in milliseconds, for `explore.timings`. */
  const timings = {};
  const timed = (label, work) => {
    const started = performance.now(), value = work(), measured = label === 'city drive tile' ? value : performance.now() - started;
    const entry = timings[label] ??= { count: 0, total: 0, max: 0 };
    entry.count++; entry.total += measured; entry.max = Math.max(entry.max, measured);
    return value;
  };
  const dataSf = createDataSfCells(projection);
  // The buildings are read and built by the city worker; the streamed tiles ask DataSF only for the rest here.
  const readFeatures = (id, bbox) => id === 'building-footprints' ? Promise.resolve([]) : dataSf.read(id, bbox);
  /** Each loaded tile's result, to tell an answer for a tile that has gone from one for the tile now standing there. */
  const tileResults = new Map();
  /** Tiles whose buildings the worker is still building. */
  const building = new Set();
  /** Releases held tile builds: a few a frame behind the curtain, one in view (`beforeBuild`). */
  const buildSlots = [];
  /** Each loaded tile's own ground, which is finer than the sea world's. */
  const tileGround = new Map();
  /** The ground or the water under a point, whichever is higher, in metres above the sea. */
  const groundAt = (x, z) => {
    const local = tileGround.get(driveTileKey(x, z))?.(x, z);
    return Math.max(local != null ? local + datum : sea.heightAt(x, z), sea.waterAt(x, z));
  };
  /** A latitude, longitude and height above the ground as a scene point, and whether the ground under it is the fine one. */
  const placeAt = ([la, lo, above]) => {
    const [x, , z] = toScene([la, lo, 0]);
    return { point: [x, groundAt(x, z) + above, z], fine: tileGround.has(driveTileKey(x, z)) };
  };
  // The far city's squares plant their trees as balls of leaves, sparser than near, and give way to their streamed tiles.
  trees.hidden = tile => tile.startsWith('far:') && loadedTiles.has(tile.slice(4));
  const farSquares = ({ key, bounds: [minX, minZ] }) => {
    const squares = [];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const left = minX + i * 320, top = minZ + j * 320;
      squares.push({ key: driveTileKey(left + 1, top + 1), bounds: [left, top, left + 320, top + 320] });
    }
    return squares;
  };
  const far = new FarCity({ material: farFacade, projection, bounds: cityDriveBounds,
    radius: Number(params.get('far') ?? 5600), onError: error => console.warn(error.message), read: dataSf.cell,
    blocks: (col, row, bounds) => ask('far', { col, row, bounds }).then(answer => answer.arrays),
    // A cell's canopy is painted and planted in small steps, which the far city runs a few milliseconds a frame.
    onCanopy(cell, features) {
      const steps = [], rings = [];
      for (let i = 0; i < features.length; i += 150) {
        const part = features.slice(i, i + 150);
        steps.push(() => {
          cover.paintTile({ canopy: part });
          for (const feature of part) rings.push(...sceneRings(feature.geometry));
        });
      }
      for (const square of farSquares(cell)) steps.push(() => {
        const [minX, minZ, maxX, maxZ] = square.bounds;
        const mine = rings.filter(([outline]) => outline[0][0] >= minX && outline[0][0] < maxX && outline[0][1] >= minZ && outline[0][1] < maxZ);
        trees.addTile(`far:${square.key}`, square.bounds, sea.heightAt, mine, [], { step: 14, farOnly: true });
      });
      return steps;
    },
    onDrop: cell => { for (const square of farSquares(cell)) trees.removeTile(`far:${square.key}`); },
  });
  player.adapter.scene.add(far.group);
  player.adapter.scene.add(trees.group);
  const root = new Group();
  root.name = 'explore-city';
  root.position.y = datum;
  root.updateMatrixWorld();
  player.adapter.scene.add(root);
  const radius = Number(params.get('radius') ?? 900);
  const sceneRings = geometry => (geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [])
    .map(rings => rings.map(ring => ring.map(coordinate => projection.scene(projection.eastNorth(coordinate)))));
  const city = createCityDriveWorld(root, {
    radius, flat: false, traffic: Number(params.get('traffic') ?? 20), streetlights: false, maxConcurrent: 6, readFeatures,
    beforeBuild: () => new Promise(resolve => buildSlots.push(resolve)),
    materialsBase: 'materials/',
    shapeTerrain: grid => sea.shape(grid, datum), onError: error => notice(String(error)),
    groundMaterial: ground,
    extraFeatures: [{ id: 'urban-tree-canopy', maxFeatures: 5000 }, { id: 'street-trees', maxFeatures: 5000 }],
    onTileAdded(result, data, cell) {
      timed('city drive tile', () => result.buildMs);
      const key = result.key, tileHeight = (x, z) => (result.terrainLoaded ? result.heightAt(x, z) : undefined);
      const canopy = timed('canopy rings', () => data.extra['urban-tree-canopy'].flatMap(feature => sceneRings(feature.geometry)));
      timed('cover paint', () => cover.paintTile({ canopy: data.extra['urban-tree-canopy'], streets: data.streets }));
      const street = timed('street trees', () => data.extra['street-trees'].flatMap(({ geometry, properties }) => {
        if (geometry?.type !== 'Point') return [];
        const [x, z] = projection.scene(projection.eastNorth(geometry.coordinates));
        return [{ x, z, species: properties?.species, size: treeSize(properties?.dbhrange) }];
      }));
      tileResults.set(key, result);
      loadedTiles.add(key);
      coverage.set(key, true);
      if (result.terrainLoaded) tileGround.set(key, (x, z) => result.heightAt(x, z));
      timed('trees', () => trees.addTile(key, cell.bounds, (x, z) => {
        const y = tileHeight(x, z);
        return y == null ? null : y + datum;
      }, canopy, street));
      // The buildings, row houses, lamps and landmarks come from the city worker, built from the same terrain and roads.
      const grid = data.terrain?.grid;
      building.add(key);
      ask('near', {
        key, bounds: cell.bounds, roads: result.roads.map(({ points, id }) => ({ points, id })),
        grid: grid && { columns: grid.columns, rows: grid.rows, extent: grid.extent, heights: Float32Array.from(grid.heights) },
      }).then(answer => {
        building.delete(key);
        if (tileResults.get(key) === result) timed('worker answer', () => adoptBuildings(result, cell, answer, tileHeight));
      }, error => {
        building.delete(key);
        notice(`Buildings for tile ${key}: ${error.message}`);
      });
    },
    onTileRemoved: result => {
      tileResults.delete(result.key);
      building.delete(result.key);
      houses.remove(result.key);
      trees.removeTile(result.key);
      lamps.removeTile(result.key);
      loadedTiles.delete(result.key);
      coverage.set(result.key, false);
      tileGround.delete(result.key);
    },
    skipFootprint: () => true,
    decorateMaterials: materials => litByLamps(materials.road, { lamps, world: stage.world, night, key: 'road', strength: 1.1 }),
  });

  let clock = midnight + 18 * 3600e3, current, frames = 0, lastJump = 0, horizon, settling = null;
  /**
   * Vim3D flies at three quarters of the distance to the point the view looks at, per second, which differs from place to
   * place by a factor of twenty. Here the speed follows the height above the ground instead: a brisk walk's worth at the
   * street, a few hundred metres a second high over the city, and four times that with Shift.
   */
  function pace(p) {
    const above = Math.max(1.5, p.y - groundAt(p.x, p.z)), wanted = Math.min(500, Math.max(14, above * 1.4));
    controls.flySpeed = wanted / (0.75 * Math.max(1, p.distanceTo(controls.getTarget())));
  }
  /**
   * Puts the eye and its target where a place says, by their heights above the ground. Until the tiles under them load
   * the ground is the sea world's coarser one; the view is set again once, from the tiles' own ground, unless it has been
   * moved in the meantime.
   */
  function stand(from, to) {
    const eye = placeAt(from), aim = placeAt(to), view = { position: eye.point, target: aim.point, near: from[2] < 10 ? 0.3 : 1, far: 40000 };
    controls.setView(view);
    settling = eye.fine && aim.fine ? null : { from, to, view };
  }
  function settle() {
    if (!settling) return;
    const now = controls.getView(), { from, to, view } = settling;
    if (!now || now.position.some((v, i) => Math.abs(v - view.position[i]) > 1e-3)) { settling = null; return; }
    if (!placeAt(from).fine || !placeAt(to).fine) return;
    stand(from, to);
  }
  // The horizon shell lays its sea bed flat at sea level, where the sea would not show. It goes a few metres under.
  const lowerHorizon = () => {
    const mesh = root.getObjectByName('horizon-terrain');
    if (!mesh || mesh === horizon) return;
    horizon = mesh;
    const positions = mesh.geometry.getAttribute('position');
    // So does any of it the sea world puts under water: the coarse terrain smears the shore out into the bay.
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i) + datum, water = sea.waterAt(positions.getX(i), positions.getZ(i)), wet = water !== -Infinity;
      if (y <= 0.05 || (wet && y < water + 1.5)) positions.setY(i, Math.min(y, wet ? water : 0) - 6 - datum);
    }
    positions.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
    // The horizon wears the game's ground too. Its own material knows which squares the streamed tiles cover; asking it
    // for its uniforms with an empty shader hands them over.
    const asked = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <clipping_planes_fragment>' };
    mesh.material.onBeforeCompile(asked);
    const { localCoverage, localBounds, localGrid } = asked.uniforms;
    mesh.material = createGroundMaterial({ cover: cover.texture, world: stage.world, textures: groundTextures, horizon: { localCoverage, localBounds, localGrid }, outside: true });
    // Ground this far off only takes shadows; drawing it into the shadow map as well would cost a second pass for nothing.
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.ownShadows = true;
  };
  const setHour = hour => {
    clock = midnight + hour * 3600e3;
    slider.value = String(hour);
    hourOut.textContent = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`;
  };
  function jump(id) {
    const place = exploreScenes.find(entry => entry.id === id) ?? exploreScenes[0];
    current = place;
    stand(place.from, place.to);
    const at = Date.parse(place.time);
    setHour((at - midnight) / 3600e3);
    const karl = sea.karl;
    karl.hold = typeof place.fog === 'number' ? place.fog : null;
    karl.day = place.fog === 'late' ? 0 : 1;
    karl.lastHour = -1;
    stage.time.value = 0;
    stage.refreshSky();
    for (const button of list.children) button.setAttribute('aria-current', String(button.dataset.id === place.id));
    lastJump = frames;
    tick(0);
  }
  for (const place of exploreScenes) {
    const button = document.createElement('button');
    button.textContent = place.title;
    button.dataset.id = place.id;
    button.addEventListener('click', () => { location.hash = `scene=${place.id}`; });
    list.append(button);
  }
  slider.addEventListener('input', () => setHour(Number(slider.value)));
  addEventListener('hashchange', () => visit(new URLSearchParams(location.hash.slice(1)).get('scene')));
  let visiting = 0, hurry = false;
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  /**
   * The place in view has loaded: the streamed tiles round the eye, their trees and houses, and the far city out to 1.6 km.
   * The far city stands in for any streamed tile further off that is still on its way, so the view is whole without them.
   */
  const nearReady = () => {
    const p = player.getRenderCamera()?.position;
    return Boolean(p) && driveTilesAt(p.x, p.z, 450, cityDriveBounds).every(({ key }) => loadedTiles.has(key) && !building.has(key))
      && !trees.growing && !houses.waiting(p) && far.loadedWithin(p.x, p.z, 1600);
  };
  /**
   * Goes to a place behind the curtain: the view is covered, the place loads, the camera settles onto the tiles' own
   * ground, and the light meter, the sky's light and the fog settle on a few seconds run at once. Only then does the
   * curtain lift, so a place is never seen half built.
   */
  async function visit(id) {
    const mine = ++visiting, place = exploreScenes.find(entry => entry.id === id) ?? exploreScenes[0];
    curtainTitle.textContent = place.title;
    curtainNote.textContent = `${new Date(place.time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' })} · loading`;
    const covered = !curtain.classList.contains('open');
    curtain.classList.remove('open');
    if (!covered) await pause(470);
    if (mine !== visiting) return;
    jump(place.id);
    hurry = true;
    const started = performance.now();
    while (!nearReady() && performance.now() - started < 15_000) {
      await frame();
      if (mine !== visiting) return;
    }
    for (let i = 0; i < 40; i++) tick(0.1);
    await frame();
    if (mine !== visiting) return;
    hurry = false;
    curtain.classList.add('open');
  }
  addEventListener('keydown', event => { if (event.key === 'h' || event.key === 'H') panel.classList.toggle('hidden'); });
  addEventListener('resize', () => stage.resize());

  function tick(dt) {
    // City drive's held tile builds: several a frame behind the curtain, one in view.
    for (let i = 0; i < (hurry ? 4 : 1) && buildSlots.length; i++) buildSlots.shift()();
    const camera = player.getRenderCamera();
    if (!camera) return;
    const p = camera.position;
    settle();
    pace(p);
    city.update(p.x, p.z);
    city.updateLandmarks(p.x, p.z);
    // City drive's cars keep to the streets round the camera.
    city.animateTraffic(p.x, p.z, dt, undefined);
    lowerHorizon();
    // Behind the curtain trees are grown many groves a frame; in view, a few, so that flying stays smooth.
    trees.update(p, dt > 0 ? (hurry ? 80 : 6) : 400);
    // Behind the curtain the far city may take most of a frame to build; in view, four milliseconds, so flying stays smooth.
    far.update(p.x, p.z, p.y, hurry ? 40 : 4);
    if (frames % 300 === 0) dataSf.forget(p.x, p.z, 9000);
    lamps.update(camera, stage.size.y);
    landmarks.update(dt);
    houses.update(p, hurry ? 8 : 2);
    cover.upload(performance.now() / 1000, dt > 0 ? 1 : 0);
    const sun = solarPosition(clock, lat, lon);
    stage.update(dt, { sun: sun.direction, hour: solarHour(clock, lon), focus: controls.getTarget() });
    city.setDaylight(daylight(sun.elevation));
    player.redraw();
    frames++;
    const { loaded, pending } = city.status;
    status.textContent = `${loaded} tiles${pending ? ` · loading ${pending}` : ''} · ${stage.drawn.triangles.toLocaleString()} triangles`;
  }
  let last = performance.now();
  function loop(now) {
    // The next frame is asked for first, so that one failure is reported and drawing carries on.
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    try {
      tick(dt);
    } catch (error) {
      console.error(error);
      notice(error.stack ?? String(error));
    }
  }
  requestAnimationFrame(loop);
  // Stills take their own pictures; an ordinary visit opens on its first place behind the curtain.
  if (!new URLSearchParams(location.search).get('shots')) visit(params.get('scene') ?? exploreScenes[0].id);
  else { jump(params.get('scene') ?? exploreScenes[0].id); curtain.classList.add('open'); }
  /** For `pnpm shots`: each place in turn, once it has loaded and the light meter has settled, posted to the viewer as a PNG. */
  async function shoot(ids) {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    for (const id of ids) {
      jump(id);
      const started = performance.now();
      while (!window.explore.ready && performance.now() - started < 180_000) await frame();
      // The light meter follows the picture over a few seconds; it is given eight, run at once, so every still is settled.
      for (let i = 0; i < 80; i++) tick(0.1);
      for (let i = 0; i < 10; i++) await frame();
      // The picture is taken in the same task as the frame is drawn, before the browser clears it.
      const png = await new Promise(resolve => { tick(1 / 60); canvas.toBlob(resolve, 'image/png'); });
      await fetch(`/shot/${id}.png`, { method: 'POST', body: png });
    }
    await fetch('/shot/done', { method: 'POST' });
  }
  window.explore = {
    stage, player, controls, city, sea, cover, trees, far, lamps, houses, timings, scenes: exploreScenes, jump, toScene,
    /** Looks from `from` at `to`, each latitude, longitude and metres above the ground, at `hour` if given. */
    look(from, to, hour) {
      stand(from, to);
      if (hour !== undefined) setHour(hour);
      tick(0);
    },
    /** The view as latitude, longitude and height for `from` and `to`, to paste into `scenes.mjs`. */
    where() {
      const view = controls.getView(), back = ([x, y, z]) => { const [lo, la] = projection.wgs84([x, z]); return [+la.toFixed(5), +lo.toFixed(5), +(y - groundAt(x, z)).toFixed(1)]; };
      return view && { from: back(view.position), to: back(view.target) };
    },
    /** Runs `seconds` of frames now, for a hidden page or a capture. */
    step(seconds) { for (let t = 0; t < seconds; t += 1 / 30) tick(1 / 30); },
    /** True once the place in view has finished loading. */
    // Stills wait for every streamed tile and the far city out to 4.5 km; past that the air hides what is missing.
    get ready() {
      const p = player.getRenderCamera()?.position;
      return Boolean(current && p) && nearReady() && city.status.pending === 0 && far.loadedWithin(p.x, p.z, 4500) && frames - lastJump > 40;
    },
  };
  const shots = new URLSearchParams(location.search).get('shots');
  if (shots) shoot(shots === 'all' ? exploreScenes.map(({ id }) => id) : shots.split(','));
}

/** A street tree's size from the trunk's width in the inventory, such as "12-18" inches. */
function treeSize(range) {
  const inches = Number(String(range ?? '').match(/\d+/)?.[0] ?? 6);
  return Math.min(1.25, 0.5 + inches / 30);
}

/**
 * Which kind of tree grows in a wood: cypress and eucalyptus by the ocean and in the Presidio, eucalyptus on Mount Sutro,
 * and mostly broad trees elsewhere. A small patch of canopy (`single`) is usually a street or garden tree.
 */
function woodsKind() {
  const at = ([lo, la]) => projection.scene(projection.eastNorth([lo, la]));
  const [west] = at([-122.4765, 37.77]), [, presidioSouth] = at([-122.45, 37.787]), [presidioEast] = at([-122.447, 37.8]);
  const sutro = at([-122.4575, 37.758]);
  return (x, z, r, single = false) => {
    if (single) return r < 0.8 ? ROUND : r < 0.9 ? EUCALYPTUS : CYPRESS;
    if (Math.hypot(x - sutro[0], z - sutro[1]) < 700) return r < 0.85 ? EUCALYPTUS : ROUND;
    if (x < west || (z < presidioSouth && x < presidioEast)) return r < 0.5 ? CYPRESS : r < 0.85 ? EUCALYPTUS : ROUND;
    return r < 0.7 ? ROUND : r < 0.85 ? EUCALYPTUS : CYPRESS;
  };
}

start().catch(error => notice(error.stack ?? String(error)));
