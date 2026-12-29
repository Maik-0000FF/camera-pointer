// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { IMAGE, TRACK } from '../config.js';

// The four edges of a mark that are measured. Group number of an edge: mark * EDGES + edge
export const EDGES = 4;
const [ACROSS, DOWN, END_ACROSS, END_DOWN] = [0, 1, 2, 3];
const STEP = TRACK.scanStep;
export const OUTER = [ACROSS, DOWN];
export const ENDS = [END_ACROSS, END_DOWN];

// Points on the outer edges and the ends of all marks. (ox, oy) points out of the white
export function edgePoints(marks) {
  const [from, to] = TRACK.span,
    along = Array.from({ length: TRACK.samples }, (_, i) => from + ((to - from) * i) / (TRACK.samples - 1));
  return marks.flatMap((m, k) => [
    ...along.map(t => ({ group: k * EDGES + ACROSS, end: false, x: m.x - m.sx * m.ax * t, y: m.y, ox: 0, oy: m.sy })),
    ...along.map(t => ({ group: k * EDGES + DOWN, end: false, x: m.x, y: m.y - m.sy * m.ay * t, ox: m.sx, oy: 0 })),
    ...TRACK.ends.map(t => ({
      group: k * EDGES + END_ACROSS,
      end: true,
      x: m.x - m.sx * m.ax,
      y: m.y - m.sy * m.band * t,
      ox: -m.sx,
      oy: 0,
    })),
    ...TRACK.ends.map(t => ({
      group: k * EDGES + END_DOWN,
      end: true,
      x: m.x - m.sx * m.band * t,
      y: m.y - m.sy * m.ay,
      ox: 0,
      oy: -m.sy,
    })),
  ]);
}

/* Distance of a bright edge from its expected place along the normal, the nearest one counts. null: none fits.
   at(r): brightness r pixels outwards, band: expected width of the arm in pixels, end: the edge is the end of an arm */
export function edgeOffset(at, reach, band, white, end) {
  let best = null;
  for (let r = reach, before = at(reach + STEP); r >= -reach; r -= STEP) {
    const v = at(r);
    if (v >= white && before < white) {
      const q = refine(at, r, band, end);
      if (q !== null && (best === null || Math.abs(q) < Math.abs(best))) best = q;
    }
    before = v;
  }
  return best;
}
// The place of half the brightness near r. null when the contrast is too small or the bright strip has the wrong width
function refine(at, r, band, end) {
  let low = 256,
    peak = at(r);
  for (let q = r + STEP; q <= r + band; q += STEP) low = Math.min(low, at(q) || 0);
  for (let q = r - STEP; q >= r - band; q -= STEP) peak = Math.max(peak, at(q) || 0);
  if (peak - low < IMAGE.edgeContrast) return null;
  const half = (peak + low) / 2;
  let q = r + band,
    outer = at(q);
  while (q > r - band) {
    const inner = at(q - STEP);
    if (inner >= half && outer < half) {
      q -= (STEP * (half - outer)) / (inner - outer);
      break;
    }
    q -= STEP;
    outer = inner;
  }
  if (end) return q;
  let e = q - STEP;
  while (e > q - band * TRACK.bandMax - TRACK.bandBeyond && at(e) >= half) e -= STEP;
  const width = q - e;
  return width > band * TRACK.bandMin - TRACK.bandLess && width < band * TRACK.bandMax + TRACK.bandMore ? q : null;
}
