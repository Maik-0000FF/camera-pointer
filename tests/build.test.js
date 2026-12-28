// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

// The built files: complete, usable both ways, and with a worker that calculates the same as the source
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { MarkFinder } from '../src/detect/finder.js';
import { layoutOf, picture, poseAt } from './scene.js';

const NAME = 'camera-pointer',
  EXPORTS = ['DOT_RADIUS', 'LENS', 'MARKS', 'VERSION', 'createPointer'];
let folder;
before(() => {
  folder = mkdtempSync(path.join(tmpdir(), `${NAME}-`));
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('../build.js', import.meta.url)), folder], { encoding: 'utf8' });
  assert.equal(run.stderr, '');
  assert.equal(run.status, 0);
});
after(() => rmSync(folder, { recursive: true, force: true }));

test('module: carries the version of package.json', async () => {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal((await import(pathToFileURL(path.join(folder, `${NAME}.mjs`)))).VERSION, version);
});
test('types: next to the module', () => {
  assert.match(readFileSync(path.join(folder, `${NAME}.d.mts`), 'utf8'), /export function createPointer/);
});
test('module: exports the same as the source', async () => {
  assert.deepEqual(Object.keys(await import(pathToFileURL(path.join(folder, `${NAME}.mjs`)))).sort(), EXPORTS);
});
test('script: one global, no module syntax, and a worker that finds the marks', async () => {
  const code = readFileSync(path.join(folder, `${NAME}.js`), 'utf8');
  assert.doesNotMatch(code, /import\.meta|^\s*(import|export)\s/m);
  // Stand-ins that keep the source of the worker. The camera is missing, so the start fails afterwards
  let source = null;
  class Blob {
    constructor([text]) {
      source = text;
    }
  }
  const page = vm.createContext({
    Blob,
    URL: { createObjectURL: () => 'blob:' },
    Worker: class {
      terminate() {}
    },
    navigator: {},
    canvas: { getContext: () => ({}) },
  });
  vm.runInContext(code, page);
  assert.deepEqual(Object.keys(vm.runInContext('CameraPointer', page)).sort(), EXPORTS);

  await assert.rejects(vm.runInContext('CameraPointer.createPointer({ canvas, screen: { inch: 27 } }).start()', page));
  const self = { posted: [], postMessage: (m, transfer) => self.posted.push({ m, transfer }) },
    pose = poseAt(1100),
    layout = layoutOf();
  vm.runInNewContext(source, { self, performance });
  self.onmessage({ data: { id: 5, image: picture(pose), layout, now: 0, wantGray: true } });
  const [{ m, transfer }] = self.posted,
    direct = new MarkFinder().detect(picture(pose), layout, 0);
  assert.equal(m.id, 5);
  assert.equal(m.result.state, 'ok');
  assert.equal(m.result.found.count, 4);
  assert.equal(transfer.length, 1);
  direct.pose.forEach((v, i) => assert.ok(Math.abs(v - m.result.found.pose[i]) < 1e-6));
});
