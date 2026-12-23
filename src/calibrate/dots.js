// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { DOTS, IMAGE } from '../config.js';
import { sample } from '../detect/image.js';
import { distance, lookAt, projector, skewed, unskew } from '../pose/geometry.js';

const PASSES = 3;
const TURNS = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);

export const dotPlaces = half => DOTS.places.map(([x, y]) => ({ x: x * half.x, y: y * half.y }));
export const dotRadius = (width, height) => DOTS.radius * Math.min(width, height);

/* Measures a dot in the camera image as the center of its light. found: result of MarkFinder.detect
   null: outside of the image, too small, too little contrast, or no bright dot in dark surroundings */
export function findDot({ pose, skew, gray, cam }, half, dot, radius) {
  const w = cam.cx * 2,
    h = cam.cy * 2,
    project = skewed(projector(pose, cam, half.x), cam, skew || [0, 0]),
    at = project(dot.x, dot.y),
    r = distance(at, project(dot.x + radius, dot.y));
  if (!(r > 1)) return null;
  let { x: cx, y: cy } = at;
  for (let pass = 0; pass < PASSES; pass++) {
    // The first pass looks further, the dot may be next to its expected place
    const reach = r * (pass ? 1.9 : 2.2) + 1,
      x0 = Math.floor(cx - reach),
      x1 = Math.ceil(cx + reach),
      y0 = Math.floor(cy - reach),
      y1 = Math.ceil(cy + reach);
    if (!(x0 >= 0 && y0 >= 0 && x1 < w && y1 < h)) return null;
    let low = 255,
      peak = 0;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        low = Math.min(low, gray[y * w + x]);
        peak = Math.max(peak, gray[y * w + x]);
      }
    if (peak - low < IMAGE.edgeContrast) return null;
    const base = low + (peak - low) * 0.25;
    let sum = 0,
      sx = 0,
      sy = 0;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        if (Math.hypot(x - cx, y - cy) > reach) continue;
        const v = Math.max(0, gray[y * w + x] - base);
        sum += v;
        sx += v * x;
        sy += v * y;
      }
    if (!sum) return null;
    cx = sx / sum;
    cy = sy / sum;
  }
  // Bright content is no dot: almost everything around it must be darker
  const around = TURNS.map(([a, b]) => sample(gray, w, h, cx + a * r * DOTS.ring, cy + b * r * DOTS.ring) || 0).sort((a, b) => a - b);
  return sample(gray, w, h, cx, cy) - around[around.length - 2] >= IMAGE.edgeContrast ? { x: cx, y: cy } : null;
}

// How far each dot is from its expected place, { x, y } in screen pixels, or null when it is not visible
export function dotOffsets(found, half, dots, radius) {
  const { pose, skew, cam } = found;
  return dots.map(d => {
    const s = findDot(found, half, d, radius),
      at = s && lookAt(pose, cam, half.x, skew ? unskew(s, cam, skew) : s);
    return at ? { x: at.x - d.x, y: at.y - d.y } : null;
  });
}

/* Checks a pose against the dots, which the detection itself does not use.
   Expected dots in the image     of these close enough     verdict
   fewer than minDue              any                       open
   enough                         at least good             good
   enough                         fewer                     wrong
   off: median distance of the dots found from their expected place in screen pixels, or null */
export function checkPose(found, half, dots, radius) {
  const { pose, cam } = found,
    project = projector(pose, cam, half.x),
    offs = [];
  let due = 0,
    fits = 0;
  for (const d of dots) {
    const inside = [[0, 0], ...TURNS].every(([a, b]) => {
      const p = project(d.x + a * radius * DOTS.ring, d.y + b * radius * DOTS.ring);
      return p.x > 1 && p.y > 1 && p.x < cam.cx * 2 - 2 && p.y < cam.cy * 2 - 2;
    });
    if (!inside) continue;
    due++;
    const [o] = dotOffsets(found, half, [d], radius);
    if (!o) continue;
    const off = Math.hypot(o.x, o.y);
    offs.push(off);
    if (off <= radius * DOTS.maxOff) fits++;
  }
  offs.sort((a, b) => a - b);
  return {
    off: offs.length ? offs[offs.length >> 1] : null,
    verdict: due < DOTS.minDue ? 'open' : fits >= due * DOTS.good ? 'good' : 'wrong',
  };
}
