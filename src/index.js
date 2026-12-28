// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { DOTS } from './config.js';

export { createPointer } from './pointer.js';
export { LENS, MARKS } from './config.js';
export const DOT_RADIUS = DOTS.radius;
// The build puts in the version from package.json, the source itself has none
export const VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'source';
