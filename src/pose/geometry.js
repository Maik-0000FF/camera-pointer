// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { POSE } from '../config.js';

/* Pose of the camera in front of a flat or curved screen.
   Screen points are in screen pixels from the center: x to the right, y down, z away from the viewer. A curved screen bends
   towards the viewer at its left and right edge.
   pose: [rotation x, y, z (rad), translation x, y, z, bend], bend = half the width divided by the radius of the curve
   cam: { f, cx, cy, k1 } focal length and center in image pixels, lens distortion */

export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const ratio = (a, b) => (a > b ? a / b : b / a);
export const radians = degrees => (degrees * Math.PI) / 180;
export const degrees = rad => (rad * 180) / Math.PI;

export function rotation([a, b, c]) {
  const angle = Math.hypot(a, b, c);
  if (angle < 1e-9) return [1, -c, b, c, 1, -a, -b, a, 1];
  const x = a / angle,
    y = b / angle,
    z = c / angle,
    s = Math.sin(angle),
    k = Math.cos(angle),
    v = 1 - k;
  return [
    k + x * x * v,
    x * y * v - z * s,
    x * z * v + y * s,
    y * x * v + z * s,
    k + y * y * v,
    y * z * v - x * s,
    z * x * v - y * s,
    z * y * v + x * s,
    k + z * z * v,
  ];
}

// Returns (x, y) on the screen => { x, y } in the image
export function projector(pose, cam, halfWidth) {
  const R = rotation(pose),
    bend = pose[6] / halfWidth,
    k1 = cam.k1 || 0;
  return (x, y) => {
    const a = x * bend,
      flat = Math.abs(a) < 1e-6,
      X = flat ? x : Math.sin(a) / bend,
      Z = flat ? (-x * a) / 2 : -(1 - Math.cos(a)) / bend,
      z = R[6] * X + R[7] * y + R[8] * Z + pose[5],
      u = (R[0] * X + R[1] * y + R[2] * Z + pose[3]) / z,
      v = (R[3] * X + R[4] * y + R[5] * Z + pose[4]) / z,
      k = 1 + k1 * (u * u + v * v);
    return { x: cam.cx + cam.f * u * k, y: cam.cy + cam.f * v * k };
  };
}

// The screen point seen at the image point p, and its distance from the camera in screen pixels. null: p misses the screen
export function lookAt(pose, cam, halfWidth, p) {
  const u0 = (p.x - cam.cx) / cam.f,
    v0 = (p.y - cam.cy) / cam.f,
    k1 = cam.k1 || 0;
  let k = 1;
  // The distortion is small, a few steps invert it
  if (k1) for (let i = 0; i < 6; i++) k = 1 + (k1 * (u0 * u0 + v0 * v0)) / (k * k);
  const R = rotation(pose),
    ray = [u0 / k, v0 / k, 1],
    turn = a => [0, 1, 2].map(i => R[i] * a[0] + R[3 + i] * a[1] + R[6 + i] * a[2]),
    o = turn(pose.slice(3, 6)).map(v => -v),
    n = turn(ray),
    length = Math.hypot(...ray);
  if (pose[6] < POSE.bendFlat) {
    const t = -o[2] / n[2];
    return t > 0 ? { x: o[0] + t * n[0], y: o[1] + t * n[1], distance: t * length } : null;
  }
  const r = halfWidth / pose[6],
    c = o[2] + r,
    A = n[0] * n[0] + n[2] * n[2],
    B = o[0] * n[0] + c * n[2],
    D = B * B - A * (o[0] * o[0] + c * c - r * r);
  if (D < 0) return null;
  const t = (-B + Math.sqrt(D)) / A;
  return t > 0 ? { x: Math.atan2(o[0] + t * n[0], c + t * n[2]) * r, y: o[1] + t * n[1], distance: t * length } : null;
}

/* Row skew: many cameras read the image row by row. When the camera moves meanwhile, the upper and the lower rows are shifted
   against each other. skew: [x, y] shift over the whole height of the image in pixels, zero in its center */
export const NO_SKEW = [0, 0];
export function skewed(project, cam, [vx, vy]) {
  return (x, y) => {
    const q = project(x, y),
      k = (q.y - cam.cy) / (2 * cam.cy);
    return { x: q.x + vx * k, y: q.y + vy * k };
  };
}
export function unskew(p, cam, [vx, vy]) {
  const k = (p.y - cam.cy) / (2 * cam.cy + vy);
  return { x: p.x - vx * k, y: p.y - vy * k };
}

// Direction of the view against the screen in degrees: [sideways, vertical]
export function viewAngle(pose) {
  const R = rotation(pose);
  return [degrees(Math.atan2(R[6], R[8])), degrees(Math.atan2(R[7], R[8]))];
}
// Place of the camera in screen pixels from the center of the screen: [right, down, behind the screen], so the last one is negative
export function placeOf(pose) {
  const R = rotation(pose);
  return [0, 1, 2].map(i => -(R[i] * pose[3] + R[3 + i] * pose[4] + R[6 + i] * pose[5]));
}
// Where the camera stands as seen from the center of the screen, in degrees: [left positive, above positive]. Turning alone does not count
export function standAngle(pose) {
  const [x, y, z] = placeOf(pose);
  return [degrees(Math.atan2(-x, -z)), degrees(Math.atan2(-y, -z))];
}
