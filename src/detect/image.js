// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { IMAGE, SEARCH } from '../config.js';

export const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];

export function toGray({ data, w, h }) {
  const n = w * h,
    g = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) g[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  return g;
}

// Brightness between the pixels, NaN outside of the image
export function sample(g, w, h, x, y) {
  if (!(x >= 0 && y >= 0 && x < w - 1 && y < h - 1)) return NaN;
  const i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    p = j * w + i;
  return (g[p] * (1 - a) + g[p + 1] * a) * (1 - b) + (g[p + w] * (1 - a) + g[p + w + 1] * a) * b;
}

/* Reduced image for the search with its darkest and brightest level.
   Image                                              state
   almost no contrast, brightest level at the limit   bright
   almost no contrast otherwise                       dark
   anything else                                      null, the image can be searched */
export function reduce(g, w, h) {
  const step = Math.max(1, Math.round(w / IMAGE.searchWidth)),
    sw = Math.floor(w / step),
    sh = Math.floor(h / step),
    s = new Uint8Array(sw * sh),
    counts = new Int32Array(256),
    area = step * step;
  for (let y = 0, p = 0; y < sh; y++)
    for (let x = 0; x < sw; x++, p++) {
      let sum = 0;
      for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) sum += g[(y * step + j) * w + x * step + i];
      s[p] = Math.floor(sum / area);
      counts[s[p]]++;
    }
  const level = share => {
      let n = 0,
        i = 0;
      while (i < 255 && (n += counts[i]) < share * s.length) i++;
      return i;
    },
    lo = level(IMAGE.rangeLow),
    hi = level(IMAGE.rangeHigh);
  let over = 0;
  for (let i = IMAGE.glare; i < counts.length; i++) over += counts[i];
  return {
    s,
    sw,
    sh,
    step,
    lo,
    hi,
    glare: over / s.length,
    state: hi - lo >= IMAGE.contrastMin ? null : hi >= IMAGE.glare ? 'bright' : 'dark',
    up: p => ({ x: (p.x + 0.5) * step - 0.5, y: (p.y + 0.5) * step - 0.5 }),
  };
}

/* Connected areas of at least the brightness threshold and the extent least.
   n: pixels, edge: touches the edge of the image, q: outermost points towards top left, top right, bottom right, bottom left */
export function brightAreas({ s, sw: w, sh: h }, threshold, least) {
  const label = new Int32Array(w * h),
    parent = new Int32Array(w * h + 1),
    root = i => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    };
  let next = 1;
  for (let y = 0, p = 0; y < h; y++)
    for (let x = 0; x < w; x++, p++) {
      if (s[p] < threshold) continue;
      const left = x ? label[p - 1] : 0,
        above = y ? label[p - w] : 0;
      if (left && above && left !== above) {
        const a = root(left),
          b = root(above);
        label[p] = Math.min(a, b);
        parent[Math.max(a, b)] = label[p];
      } else if (left || above) label[p] = left || above;
      else {
        parent[next] = next;
        label[p] = next++;
      }
    }
  const areas = new Map();
  for (let y = 0, p = 0; y < h; y++)
    for (let x = 0; x < w; x++, p++) {
      if (!label[p]) continue;
      const id = root(label[p]);
      let a = areas.get(id);
      if (!a)
        areas.set(
          id,
          (a = { n: 0, x0: w, x1: 0, y0: h, y1: 0, best: [Infinity, -Infinity, -Infinity, Infinity], q: [null, null, null, null] }),
        );
      a.n++;
      a.x0 = Math.min(a.x0, x);
      a.x1 = Math.max(a.x1, x);
      a.y0 = Math.min(a.y0, y);
      a.y1 = y;
      const sum = x + y,
        diff = x - y;
      if (sum < a.best[0]) [a.best[0], a.q[0]] = [sum, { x, y }];
      if (diff > a.best[1]) [a.best[1], a.q[1]] = [diff, { x, y }];
      if (sum > a.best[2]) [a.best[2], a.q[2]] = [sum, { x, y }];
      if (diff < a.best[3]) [a.best[3], a.q[3]] = [diff, { x, y }];
    }
  return [...areas.values()]
    .filter(a => a.x1 - a.x0 >= least && a.y1 - a.y0 >= least * SEARCH.minHeight)
    .map(({ n, x0, x1, y0, y1, q }) => ({ n, q, edge: !x0 || !y0 || x1 === w - 1 || y1 === h - 1 }));
}
