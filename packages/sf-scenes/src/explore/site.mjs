#!/usr/bin/env node
/**
 * `pnpm explore:site`: the explorer as a static site, for GitHub Pages or any web server.
 *
 * It writes `dist/explore-site/` (or `--out`): the page, a minified bundle, the scene as the
 * viewer serves it, and the textures the streamed city's roads wear. Everything is loaded by
 * relative paths, so the folder works at the root of a site or in a folder of one. The city
 * itself still streams from DataSF and the Terrarium tiles at run time.
 *
 *   pnpm scene sf-explore && pnpm explore:site [--out dist/explore-site] [--shots dist/explore-shots]
 *
 * `--shots` copies the stills `pnpm shots` made into `shots/`, for a pull request to show.
 */
import { spawn } from 'node:child_process';
import { copyFile, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import catalog from '../../materials/catalog.json' with { type: 'json' };
import { file } from '../files.mjs';

const { values } = parseArgs({ options: { out: { type: 'string', default: 'dist/explore-site' }, shots: { type: 'string' } } });
const out = values.out;
await rm(out, { recursive: true, force: true });
await mkdir(join(out, 'materials'), { recursive: true });

// The scene exactly as the viewer gives it to the page, without the tile builders, which the explorer does not use.
const viewer = spawn(process.execPath, [fileURLToPath(file('src/view.mjs')), fileURLToPath(file('dist/sf-explore.vim3d')),
  '--explore', '--port', '0', '--no-open'], { stdio: ['ignore', 'pipe', 'inherit'] });
try {
  const url = await new Promise((resolve, reject) => {
    viewer.once('exit', code => reject(new Error(`The viewer stopped (exit ${code}); run pnpm scene sf-explore first`)));
    createInterface({ input: viewer.stdout }).on('line', line => {
      const match = line.match(/at (http:\/\/127\.0\.0\.1:\d+\/)/);
      if (match) resolve(match[1]);
    });
  });
  const response = await fetch(new URL('scene.json', url));
  if (!response.ok) throw new Error(`scene.json: HTTP ${response.status}`);
  const { builders, ...scene } = await response.json();
  if ('diagnostics' in scene) throw new Error(scene.diagnostics.map(({ message }) => message).join('\n'));
  await writeFile(join(out, 'scene.json'), JSON.stringify(scene));
} finally {
  viewer.kill();
}

for (const [entry, name] of [['explore.mjs', 'explore.js'], ['city-worker.mjs', 'explore-worker.js']]) {
  await build({
    entryPoints: [fileURLToPath(file(`src/explore/${entry}`))], bundle: true, format: 'esm', minify: true,
    outfile: join(out, name), legalComments: 'none',
  });
}
await copyFile(fileURLToPath(file('src/explore/explore.html')), join(out, 'index.html'));
for (const { baseColorTexture } of Object.values(catalog)) {
  const target = join(out, 'materials', baseColorTexture);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(fileURLToPath(file(`materials/${baseColorTexture}`)), target);
}
// GitHub Pages leaves files alone when this is present.
await writeFile(join(out, '.nojekyll'), '');
if (values.shots) {
  await mkdir(join(out, 'shots'), { recursive: true });
  for (const name of await readdir(values.shots)) {
    if (/\.(png|jpg)$/.test(name)) await copyFile(join(values.shots, name), join(out, 'shots', name));
  }
}
console.log(`Wrote ${out}`);
