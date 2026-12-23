// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { MARKS } from '../config.js';

/* The four corner marks in the order top left, top right, bottom right, bottom left, in screen pixels from the center.
   Each mark is an L: (x, y) is its outer corner, sx and sy tell the side of the screen, ax and ay are the lengths of its arms.
   points: outer corner, outer end of the horizontal arm, outer end of the vertical arm */
export function layoutMarks(width, height) {
  const short = Math.min(width, height),
    X = width / 2 - MARKS.inset * short,
    Y = height / 2 - MARKS.inset * short,
    ax = 2 * X * MARKS.arm,
    ay = 2 * Y * MARKS.arm,
    band = MARKS.band * short;
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sy]) => {
    const x = sx * X,
      y = sy * Y;
    return {
      sx,
      sy,
      x,
      y,
      ax,
      ay,
      band,
      points: [
        { x, y },
        { x: x - sx * ax, y },
        { x, y: y - sy * ay },
      ],
    };
  });
}

// Both arms as rectangles { x, y, hx, hy } around their center, enlarged by grow on every side
export function armBoxes(m, grow = 0) {
  return [
    { x: m.x - (m.sx * m.ax) / 2, y: m.y - (m.sy * m.band) / 2, hx: m.ax / 2 + grow, hy: m.band / 2 + grow },
    { x: m.x - (m.sx * m.band) / 2, y: m.y - (m.sy * m.ay) / 2, hx: m.band / 2 + grow, hy: m.ay / 2 + grow },
  ];
}
