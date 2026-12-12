import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { build, context } from 'esbuild';
import materials from '../materials/catalog.json' with { type: 'json' };
import { cityDriveName, defaultDriveRadius, maxDriveRadius } from './city-drive-config.mjs';
import { parseClock } from './time-of-day.mjs';
import { file } from './files.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  port: { type: 'string', default: '0' }, 'no-open': { type: 'boolean' }, game: { type: 'boolean' }, explore: { type: 'boolean' },
  radius: { type: 'string' }, flat: { type: 'boolean' },
  traffic: { type: 'string' }, 'no-streetlights': { type: 'boolean' }, seed: { type: 'string' },
  time: { type: 'string' }, shots: { type: 'string' },
} });
const [scene] = positionals;
if (positionals.length !== 1) {
  throw new Error('Usage: pnpm run view dist/NAME.vim3d [--game [--radius METRES] [--flat] [--traffic COUNT] [--no-streetlights] [--seed SEED]] [--explore [--shots DIR]] [--time HH:MM] [--port PORT] [--no-open]');
}
if (!/^\d+$/.test(values.port) || Number(values.port) > 65535) throw new Error('Invalid viewer port');
const name = basename(scene, '.vim3d').replace(/\.ps2$/, '');
const city = name === cityDriveName;
if (city && !values.game) throw new Error(`${cityDriveName} requires --game to stream city geometry`);
if ((!city || !values.game) && (values.radius !== undefined || values.flat
  || values.traffic !== undefined || values['no-streetlights'] || values.seed !== undefined)) {
  throw new Error(`--radius, --flat, --traffic, --no-streetlights and --seed require ${cityDriveName} --game`);
}
if (values.time !== undefined && !values.game) throw new Error('--time requires --game');
if (values.time !== undefined && parseClock(values.time) === undefined) throw new Error('Expected --time as HH:MM (24-hour)');
const traffic = Number(values.traffic ?? 24);
if (!/^\d+$/.test(values.traffic ?? '24') || traffic > 60) throw new Error('Expected --traffic count between 0 and 60');
const seed = Number(values.seed ?? 2026);
if (!/^\d+$/.test(values.seed ?? '2026') || seed > 0xffffffff) throw new Error('Expected --seed between 0 and 4294967295');
const radius = Number(values.radius ?? defaultDriveRadius);
if (!Number.isFinite(radius) || radius < 150 || radius > maxDriveRadius) {
  throw new Error(`Expected --radius between 150 and ${maxDriveRadius} metres`);
}

if (values.game && values.explore) throw new Error('Choose --game or --explore');
if (values.shots !== undefined && !values.explore) throw new Error('--shots requires --explore');
const gameAssets = new Map();
if (values.explore) {
  // Built again on every load, so a reload shows the latest code.
  const explore = await context({
    entryPoints: [fileURLToPath(file('src/explore/explore.mjs'))], bundle: true, format: 'esm', write: false,
  });
  const worker = await context({
    entryPoints: [fileURLToPath(file('src/explore/city-worker.mjs'))], bundle: true, format: 'esm', write: false,
  });
  await explore.rebuild();
  await worker.rebuild();
  gameAssets.set('/', ['text/html; charset=utf-8', () => readFile(file('src/explore/explore.html'))]);
  gameAssets.set('/explore.js', ['text/javascript; charset=utf-8', async () => (await explore.rebuild()).outputFiles[0].contents]);
  gameAssets.set('/explore-worker.js', ['text/javascript; charset=utf-8', async () => (await worker.rebuild()).outputFiles[0].contents]);
}
if (values.game) {
  const { driveSetup } = await import('./game-rig.mjs');
  const setup = driveSetup(name);
  const { outputFiles: [bundle] } = await build({
    entryPoints: [fileURLToPath(file('src/game.mjs'))], bundle: true, format: 'esm', jsx: 'automatic', write: false,
  });
  gameAssets.set('/', ['text/html; charset=utf-8', await readFile(file('src/game.html'))]);
  gameAssets.set('/game.js', ['text/javascript; charset=utf-8', bundle.contents]);
  gameAssets.set('/game.json', ['application/json; charset=utf-8',
    JSON.stringify({ ...setup, ...(values.time && { timeOfDay: { time: values.time } }), ...(city && { streaming: {
      radius, flat: Boolean(values.flat), traffic, streetlights: !values['no-streetlights'], seed,
    } }) })]);
}
const assets = new Map(Object.values(materials).map(({ baseColorTexture }) =>
  [`/materials/${baseColorTexture}`, file(`materials/${baseColorTexture}`)]));
const cli = createRequire(import.meta.url).resolve('@vim3d/cli/cli.js');
const viewer = spawn(process.execPath, [
  cli, 'view', scene, '--builders', fileURLToPath(file('dist/tile-builders.mjs')),
  '--host', '127.0.0.1', '--port', '0', '--no-open',
], { stdio: ['ignore', 'pipe', 'inherit'] });

// The Vim3D viewer underneath stops with this one, however this one stops.
process.once('exit', () => viewer.kill());
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(0));

const lines = createInterface({ input: viewer.stdout });
let upstreamPort;
for await (const line of lines) {
  const bound = line.match(/ at http:\/\/127\.0\.0\.1:(\d+)\/$/);
  if (bound) {
    upstreamPort = Number(bound[1]);
    break;
  }
  console.error(line);
}
if (!upstreamPort) throw new Error('Vim3D viewer did not start');

const server = createServer(async (incoming, outgoing) => {
  if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(incoming.headers.host ?? '')) {
    outgoing.writeHead(403).end();
    return;
  }
  // With --shots the explorer posts each still here as a PNG, then says it is done, and the viewer stops.
  if (values.shots !== undefined && incoming.method === 'POST' && incoming.url.startsWith('/shot/')) {
    const shot = incoming.url.slice('/shot/'.length);
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    if (shot === 'done') {
      outgoing.writeHead(204).end();
      console.log('Shots done');
      setTimeout(() => process.exit(0), 100);
      return;
    }
    if (!/^[a-z0-9-]+\.png$/.test(shot)) {
      outgoing.writeHead(400).end();
      return;
    }
    await mkdir(values.shots, { recursive: true });
    await writeFile(join(values.shots, shot), Buffer.concat(chunks));
    console.log(`Shot ${join(values.shots, shot)}`);
    outgoing.writeHead(204).end();
    return;
  }
  if (!['GET', 'HEAD'].includes(incoming.method)) {
    outgoing.writeHead(405).end();
    return;
  }
  const path = incoming.url.split('?')[0];
  const gameAsset = gameAssets.get(path);
  if (gameAsset) {
    const [type, body] = gameAsset;
    try {
      outgoing.writeHead(200, { 'content-type': type }).end(typeof body === 'function' ? await body() : body);
    } catch (error) {
      outgoing.writeHead(500, { 'content-type': 'text/plain' }).end(String(error.message ?? error));
    }
    return;
  }
  const asset = assets.get(path);
  if (asset) {
    try {
      outgoing.writeHead(200, { 'content-type': 'image/jpeg' }).end(await readFile(asset));
    } catch {
      outgoing.destroy();
    }
    return;
  }
  const upstream = request({ hostname: '127.0.0.1', port: upstreamPort, path: incoming.url,
    method: incoming.method }, response => {
    outgoing.writeHead(response.statusCode, response.headers);
    response.pipe(outgoing);
  });
  outgoing.on('close', () => upstream.destroy());
  upstream.on('error', () => outgoing.destroy());
  upstream.end();
});
try {
  server.listen(Number(values.port), '127.0.0.1');
  await once(server, 'listening');
} catch (error) {
  viewer.kill();
  throw error;
}
const url = `http://127.0.0.1:${server.address().port}/`;
console.log(`Viewing ${scene} at ${url}`);
if (!values['no-open']) {
  const [command, ...args] = process.platform === 'darwin' ? ['open', url]
    : process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : ['xdg-open', url];
  const browser = spawn(command, args, { stdio: 'ignore', detached: true });
  browser.on('error', () => console.error(`Open ${url} in a browser`));
  browser.unref();
}
viewer.once('exit', code => {
  server.close();
  server.closeAllConnections();
  process.exitCode = code ?? 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => viewer.kill(signal));
