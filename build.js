// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

/* Builds the files for other projects:
   camera-pointer.mjs   module, import { createPointer } from ...
   camera-pointer.js    plain script, puts everything into the global CameraPointer. Also works for pages opened from the disk
   camera-pointer.d.mts types for the module
   The first two carry the worker inside. Usage: node build.js [folder] */
import { copyFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.dirname(fileURLToPath(import.meta.url)),
  NAME = 'camera-pointer',
  GLOBAL = 'CameraPointer',
  folder = path.resolve(process.argv[2] || path.join(ROOT, 'dist')),
  { version, license } = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8')),
  common = { bundle: true, target: 'es2022', charset: 'utf8', legalComments: 'none', logLevel: 'warning', absWorkingDir: ROOT };

const worker = await build({ ...common, entryPoints: ['src/worker.js'], format: 'iife', minify: true, write: false }),
  source = worker.outputFiles[0].text,
  // Stands in for src/detect/spawn.js
  inlineWorker = {
    name: 'inline-worker',
    setup({ onLoad }) {
      onLoad({ filter: /[\\/]detect[\\/]spawn\.js$/ }, () => ({
        contents: `const SOURCE = ${JSON.stringify(source)};
let url = null;
export function spawnWorker() {
  url ??= URL.createObjectURL(new Blob([SOURCE], { type: 'text/javascript' }));
  return new Worker(url);
}`,
      }));
    },
  };
const banner = { js: `/* ${NAME} ${version}, ${license} License, Copyright (c) 2026 Maik-0000FF */` };
await Promise.all(
  [
    { format: 'esm', outfile: path.join(folder, `${NAME}.mjs`) },
    { format: 'iife', globalName: GLOBAL, outfile: path.join(folder, `${NAME}.js`) },
  ].map(o =>
    build({
      ...common,
      ...o,
      define: { __VERSION__: JSON.stringify(version) },
      entryPoints: ['src/index.js'],
      banner,
      plugins: [inlineWorker],
    }),
  ),
);
// TypeScript finds the types by this name next to the module
await copyFile(path.join(ROOT, 'src/index.d.ts'), path.join(folder, `${NAME}.d.mts`));
