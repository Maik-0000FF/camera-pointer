// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { DOTS } from './config.js';
import { dotPlaces, dotRadius } from './calibrate/dots.js';
import { grayOf } from './detect/brightness.js';
import { armBoxes, layoutMarks } from './detect/layout.js';

const BLACK = '#000';

// Draws in units of width x height, whatever the resolution of the canvas is
function scaled(ctx, width, height, draw) {
  ctx.save();
  ctx.setTransform(ctx.canvas.width / width, 0, 0, ctx.canvas.height / height, ctx.canvas.width / 2, ctx.canvas.height / 2);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.shadowColor = 'transparent';
  draw();
  ctx.restore();
}
const box = (ctx, { x, y, hx, hy }) => ctx.fillRect(x - hx, y - hy, 2 * hx, 2 * hy);

// The corner marks with their black surroundings
export function drawMarks(ctx, width, height, level = 1) {
  scaled(ctx, width, height, () => {
    for (const m of layoutMarks(width, height)) {
      ctx.fillStyle = BLACK;
      for (const b of armBoxes(m, m.band)) box(ctx, b);
      ctx.fillStyle = grayOf(level);
      for (const b of armBoxes(m)) box(ctx, b);
    }
  });
}
// The dots for the calibration
export function drawDots(ctx, width, height, level = 1) {
  const r = dotRadius(width, height),
    disc = ({ x, y }, radius) => {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fill();
    };
  scaled(ctx, width, height, () => {
    for (const d of dotPlaces({ x: width / 2, y: height / 2 })) {
      ctx.fillStyle = BLACK;
      disc(d, r * DOTS.clear);
      ctx.fillStyle = grayOf(level);
      disc(d, r);
    }
  });
}
