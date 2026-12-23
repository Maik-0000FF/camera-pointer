// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

// Calculated camera images for the tests. Whether the library works well enough, only a real camera can tell
import { armBoxes, layoutMarks } from '../src/detect/layout.js';
import { focalOf } from '../src/calibrate/lens.js';
import { dotPlaces, dotRadius } from '../src/calibrate/dots.js';
import { lookAt, radians } from '../src/pose/geometry.js';

export const WIDTH = 2560,
  HEIGHT = 1440,
  half = { x: WIDTH / 2, y: HEIGHT / 2 },
  w = 1280,
  h = 720,
  FOV = 69,
  mmPerPixel = (32 * 25.4) / Math.hypot(WIDTH, HEIGHT),
  bendOf = radius => (half.x * mmPerPixel) / radius,
  dots = dotPlaces(half),
  radius = dotRadius(WIDTH, HEIGHT);
export const camOf = (fov = FOV, k1 = 0) => ({ f: focalOf(fov) * w, cx: w / 2, cy: h / 2, k1 });
export const layoutOf = ({ bend = 0, k1 = 0 } = {}) => ({
  marks: layoutMarks(WIDTH, HEIGHT),
  half,
  focal: focalOf(FOV),
  k1,
  bend,
  key: `${bend} ${k1}`,
});

// Camera mm away from the point (x, y), given as a share of half the screen, turned by the angles in degrees
export function poseAt(mm, x = 0, y = 0, [a, b, c] = [0, 0, 0], bend = 0, cam = camOf()) {
  const p = [radians(a), radians(b), radians(c), 0, 0, mm / mmPerPixel, bend];
  for (let i = 0; i < 40; i++) {
    const s = lookAt(p, cam, half.x, { x: cam.cx, y: cam.cy }),
      dx = s.x - x * half.x,
      dy = s.y - y * half.y,
      co = Math.cos(p[2]),
      si = Math.sin(p[2]);
    p[3] += co * dx - si * dy;
    p[4] += si * dx + co * dy;
  }
  return p;
}
export const aimOff = (found, pose, cam = camOf()) => {
  if (!found) return Infinity;
  const c = { x: cam.cx, y: cam.cy },
    a = lookAt(found.pose, found.cam, half.x, c),
    b = lookAt(pose, cam, half.x, c);
  return Math.hypot(a.x - b.x, a.y - b.y) * mmPerPixel;
};

/* extra: more bright boxes, hide: marks that are covered, blur: odd number of pixels, noise: brightness levels,
   skew: shift of the rows over the image height, withDots: also the calibration dots */
export function picture(
  pose,
  { cam = camOf(), extra = [], hide = [], blur = 1, noise = 0, skew = [0, 0], withDots = false, white = 220 } = {},
) {
  const black = 15,
    boxes = [
      ...layoutMarks(WIDTH, HEIGHT)
        .filter((_, i) => !hide.includes(i))
        .flatMap(m => armBoxes(m)),
      ...extra,
    ],
    corners = [-0.25, 0.25].flatMap(x => [-0.25, 0.25].map(y => [x, y])),
    g = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    const k = (y - cam.cy) / (h + skew[1]);
    for (let x = 0; x < w; x++, i++)
      for (const [a, b] of corners) {
        const s = lookAt(pose, cam, half.x, { x: x + a - skew[0] * k, y: y + b - skew[1] * k });
        if (!s) continue;
        const lit =
          boxes.some(q => Math.abs(s.x - q.x) <= q.hx && Math.abs(s.y - q.y) <= q.hy) ||
          (withDots && dots.some(d => (s.x - d.x) ** 2 + (s.y - d.y) ** 2 <= radius ** 2));
        if (lit) g[i] += 0.25;
      }
  }
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5,
    data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let i = 0; i < blur; i++) v += g[y * w + Math.max(0, Math.min(w - 1, x + i - (blur >> 1)))];
      const p = (y * w + x) * 4;
      data[p] = data[p + 1] = data[p + 2] = black + ((white - black) * v) / blur + noise * random();
    }
  return { data, w, h };
}
export const flat = v => ({ data: new Uint8ClampedArray(w * h * 4).fill(v), w, h });
const size = 50;
export const clutter = [
  { x: -300, y: 100, hx: size, hy: size },
  { x: 250, y: -120, hx: size, hy: size },
  { x: 80, y: 260, hx: size * 3, hy: size },
  { x: 500, y: 200, hx: size * 0.7, hy: size * 0.7 },
];
