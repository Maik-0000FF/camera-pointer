// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MarkFinder } from '../src/detect/finder.js';
import { aimOff, clutter, layoutOf, picture, poseAt } from './scene.js';

const L = layoutOf(),
  FRAME = 33;
// Detects from, then to after the time ms
function follow(from, to, ms, image = {}) {
  const finder = new MarkFinder();
  finder.detect(picture(from), L, 0);
  return { finder, off: aimOff(finder.detect(picture(to, image), L, ms), to) };
}
test('follows the camera into a corner until one mark is left', () => {
  const finder = new MarkFinder();
  finder.detect(picture(poseAt(700)), L, 0);
  let found = null,
    pose = null;
  for (let i = 1; i <= 10; i++) {
    pose = poseAt(700, -0.095 * i, -0.095 * i, [3, -4, 2]);
    found = finder.detect(picture(pose, { noise: 12 }), L, i * FRAME);
  }
  assert.equal(found?.count, 1);
  assert.ok(aimOff(found, pose) < 1.5);
});
for (const [name, from, to, ms, image] of [
  ['jump to a single whole mark', poseAt(700), poseAt(700, -0.95, -0.95), 700, { noise: 12 }],
  ['a single mark after ten seconds and from another distance', poseAt(900), poseAt(700, -0.95, -0.95), 10000, { noise: 12 }],
  ['another tilt, a single mark', poseAt(900, 0, 0, [18, -18, 0]), poseAt(700, -0.95, -0.95, [-8, 10, 4]), 1500, { noise: 12 }],
  [
    'another tilt, all marks and other bright areas',
    poseAt(900, 0, 0, [22, -22, 0]),
    poseAt(900, 0, 0, [-15, 15, 5]),
    1500,
    { noise: 12, extra: clutter },
  ],
])
  test(`resumes: ${name}`, () => {
    const { finder, off } = follow(from, to, ms, image);
    assert.equal(finder.state, 'ok');
    assert.ok(off < 3, `${off.toFixed(2)} mm`);
  });
test('a single mark is not enough once the pose is forgotten', () => {
  const { finder } = follow(poseAt(700), poseAt(700, -0.95, -0.95), 61000);
  assert.equal(finder.state, 'cut');
});
test('a new layout starts from scratch', () => {
  const finder = new MarkFinder();
  finder.detect(picture(poseAt(700)), L, 0);
  assert.equal(finder.detect(picture(poseAt(700, -0.95, -0.95)), { ...L, key: 'other' }, FRAME), null);
});
