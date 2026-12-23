// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

// The build replaces this file with a version that carries the worker inside, because pages opened from the disk cannot load one
export const spawnWorker = () => new Worker(new URL('../worker.js', import.meta.url), { type: 'module' });
