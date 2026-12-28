// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPose } from '../src/calibrate/dots.js';
import { calibrateLens } from '../src/calibrate/lens.js';
import { LensSession, sideOf } from '../src/calibrate/session.js';
import { MarkFinder, aimOf } from '../src/detect/finder.js';
import { lookAt, placeOf, projector, radians, rotation, standAngle } from '../src/pose/geometry.js';
import { bendOf, camOf, dots, h, half, layoutOf, mmPerPixel, picture, poseAt, radius, w } from './scene.js';

const BEND = bendOf(1500),
  START = { fov: 65, k1: 0 };
let seed = 11;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  normal = () => Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random());
// n views from directions up to tilt degrees. The start poses are a little wrong
const views = (n, tilt, fov, k1, noise, bend = BEND) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI,
      cam = camOf(fov, k1),
      pose = poseAt(850 + 60 * random(), 0, 0, [tilt * Math.sin(a), tilt * Math.cos(a), 6 * (random() - 0.5)], bend, cam),
      project = projector(pose, cam, half.x);
    return {
      pose: pose.map((v, k) => (k < 3 ? v + radians(1) : k < 6 ? v * 1.1 : v)),
      pairs: dots
        .map(m => ({ m, s: project(m.x, m.y) }))
        .filter(({ s }) => s.x > 3 && s.y > 3 && s.x < w - 4 && s.y < h - 4)
        .map(({ m, s }) => ({ m, s: { x: s.x + noise * normal(), y: s.y + noise * normal() } })),
    };
  });
const solve = frames => calibrateLens(frames, half.x, BEND, w, h, START);

test('projecting and looking back cancel out', () => {
  const cam = camOf(69, -0.08),
    pose = poseAt(900, 0.2, 0.1, [8, -12, 5], BEND, cam),
    p = lookAt(pose, cam, half.x, projector(pose, cam, half.x)(700, -400));
  assert.ok(Math.hypot(p.x - 700, p.y + 400) < 0.05);
});
for (const [fov, k1] of [
  [69, 0],
  [69, -0.08],
  [58, 0.04],
  [80, -0.05],
])
  test(`lens: ${fov} degrees, distortion ${k1}`, () => {
    const r = solve(views(14, 20, fov, k1, 0.2));
    assert.equal(r.result, 'ok');
    assert.ok(Math.abs(r.fov - fov) < 1 && Math.abs(r.k1 - k1) < 0.015, `${r.fov.toFixed(2)}, ${r.k1.toFixed(3)}`);
  });
for (const radius of [1300, 1800, 3000])
  test(`lens: a wrong radius of ${radius} mm is corrected`, () => {
    const r = calibrateLens(views(14, 18, 69, 0.01, 0.15), half.x, bendOf(radius), w, h, START);
    assert.equal(r.result, 'ok');
    assert.ok(Math.abs(r.fov - 69) < 1.2, r.fov.toFixed(2));
    assert.ok(Math.abs(bendOf(1) / r.bend - 1500) < 60, (bendOf(1) / r.bend).toFixed(0));
  });
test('lens: a flat screen stays flat', () => {
  assert.equal(calibrateLens(views(14, 20, 69, 0, 0.2, 0), half.x, 0, w, h, START).bend, 0);
});
test('lens: refused without enough or good enough images', () => {
  assert.equal(solve(views(6, 20, 69, 0, 0.2)).result, 'few');
  assert.equal(solve(views(14, 6, 69, -0.05, 0.2)).result, 'flat');
  assert.equal(solve(views(14, 20, 69, 0, 3)).result, 'poor');
});
test('place of the camera: straight in front and beside the screen', () => {
  for (const [pose, x, y] of [
    [poseAt(900), 0, 0],
    [poseAt(900, 0.4, -0.3), 0.4 * half.x * mmPerPixel, -0.3 * half.y * mmPerPixel],
  ]) {
    const at = placeOf(pose).map(v => v * mmPerPixel);
    [x, y, -900].forEach((v, i) => assert.ok(Math.abs(at[i] - v) < 0.01, at.join(' ')));
  }
});
test('side: where the camera stands, turning alone does not count', () => {
  const stand = (x, y, a, b) => {
    const R = rotation([radians(a), radians(b), 0]),
      C = [x, y, -1000].map(v => v / mmPerPixel);
    return sideOf(standAngle([radians(a), radians(b), 0, ...[0, 3, 6].map(i => -(R[i] * C[0] + R[i + 1] * C[1] + R[i + 2] * C[2])), 0]));
  };
  assert.deepEqual(
    [stand(-300, 0, 0, 0), stand(300, 0, 0, 0), stand(0, -300, 0, 0), stand(0, 300, 0, 0), stand(0, 0, 12, -15)],
    ['left', 'right', 'above', 'below', null],
  );
});
test('check of a pose measures how far it is off', () => {
  const L = layoutOf(),
    found = new MarkFinder().detect(picture(poseAt(900), { withDots: true }), L, 0),
    moved = mm => checkPose({ ...found, pose: found.pose.map((v, i) => (i === 3 ? v + mm / mmPerPixel : v)) }, half, dots, radius);
  assert.equal(moved(0).verdict, 'good');
  assert.equal(moved(6).verdict, 'good');
  assert.ok(Math.abs(moved(6).off * mmPerPixel - 6) < 0.5);
  assert.equal(moved(14).verdict, 'wrong');
  assert.equal(checkPose(found, half, [], radius).verdict, 'open');
});
test('session: a pause forgets where the camera stood, but not what was measured', () => {
  const session = new LensSession(),
    see = now => session.add({ pose: poseAt(900, 0, 0, [0, 20, 0]) }, { x: 0, y: 0 }, { mmPerPixel }, now);
  session.sides.above = 1;
  see(0);
  assert.notEqual(session.progress.side, null);
  session.pause();
  assert.equal(session.progress.side, null);
  assert.equal(session.progress.sides.above, 1);
  // The speed since the last image is unknown, so the next one does not count
  assert.equal(see(1000), null);
  assert.equal(session.progress.frames, 0);
});
test('session: collects resting views from all sides and finds the lens', () => {
  const session = new LensSession(),
    cam = camOf(66, 0),
    L = layoutOf(),
    settings = { half, bend: 0, radius, mmPerPixel, start: { fov: 69, k1: 0 } };
  let result = null,
    now = 0;
  for (let i = 0; i < 16 && !result; i++) {
    const a = i * 0.45,
      image = picture(poseAt(900, 0, 0, [17 * Math.sin(a), 17 * Math.cos(a), 0], 0, cam), { cam, withDots: true }),
      finder = new MarkFinder();
    // Two images each: the first one still counts as movement
    for (let k = 0; k < 2 && !result; k++) {
      const found = finder.detect(image, L, (now += 33));
      result = session.add(found, found && aimOf(found, L), settings, now);
    }
  }
  assert.equal(result?.result, 'ok');
  assert.ok(Math.abs(result.fov - 66) < 1, result.fov.toFixed(2));
});
