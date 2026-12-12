#!/usr/bin/env node
/**
 * `pnpm shots`: renders every place in the explorer (`scenes.mjs`) to a PNG.
 *
 * It starts the viewer in explore mode with `--shots`, opens the explorer in headless
 * Chrome on the graphics card, and waits while the page visits each place, waits for its
 * tiles, trees and far city to load and its light to settle, and posts the picture back.
 *
 *   pnpm shots [--only ocean-beach-surf,palace-of-fine-arts] [--out dist/explore-shots]
 *              [--size 1600x900] [--browser PATH]
 */
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { file } from '../files.mjs';

const { values } = parseArgs({ options: {
  only: { type: 'string' }, out: { type: 'string', default: 'dist/explore-shots' }, size: { type: 'string', default: '1600x900' },
  dpr: { type: 'string', default: '1' },
  browser: { type: 'string', default: process.env.VIM3D_BROWSER ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
} });
const [width, height] = values.size.split('x').map(Number);
if (!(width > 0 && height > 0)) throw new Error('Expected --size as WIDTHxHEIGHT');

const viewer = spawn(process.execPath, [fileURLToPath(file('src/view.mjs')), fileURLToPath(file('dist/sf-explore.vim3d')),
  '--explore', '--shots', values.out, '--port', '0', '--no-open'], { stdio: ['ignore', 'pipe', 'inherit'] });
const url = await new Promise((resolve, reject) => {
  viewer.once('exit', code => reject(new Error(`The viewer stopped before it started (exit ${code}); run pnpm scene sf-explore first`)));
  createInterface({ input: viewer.stdout }).on('line', line => {
    const match = line.match(/at (http:\/\/127\.0\.0\.1:\d+\/)/);
    if (match) resolve(match[1]);
    else console.log(line);
  });
});
const profile = await mkdtemp(join(tmpdir(), 'sf-explore-shots-'));
const chrome = spawn(values.browser, [
  '--headless=new', '--no-first-run', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars',
  `--window-size=${width},${height + 120}`, '--force-device-scale-factor=1', `--user-data-dir=${profile}`,
  `${url}?shots=${values.only ?? 'all'}&size=${width}x${height}#panel=0&dpr=${values.dpr}`,
], { stdio: 'ignore' });
chrome.once('error', error => { console.error(`Could not start Chrome (set --browser): ${error.message}`); viewer.kill(); });
const code = await new Promise(resolve => viewer.once('exit', resolve));
chrome.kill();
await new Promise(resolve => chrome.once('exit', resolve));
await rm(profile, { recursive: true, force: true, maxRetries: 3 });
process.exit(code ?? 0);
