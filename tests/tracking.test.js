// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POSE } from '../src/config.js';
import { MarkFinder } from '../src/detect/finder.js';
import { aimOff, bendOf, clutter, layoutOf, picture, poseAt } from './scene.js';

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
// Too large for the time between two images. Once the last pose is not fresh any more, the same place is accepted
const CORNER = [-0.95, -0.95],
  SOON = POSE.freshFor * 1000 - FRAME,
  LATER = POSE.freshFor * 1000 + FRAME;
for (const [name, before, to] of [
  ['depth', [poseAt(900)], poseAt(1350)],
  ['roll', [poseAt(900)], poseAt(900, 0, 0, [0, 0, 35])],
  // A single mark needs a pose from before
  ['tilt with a single mark', [poseAt(700), poseAt(700, ...CORNER)], poseAt(700, ...CORNER, [0, 20, 0])],
])
  test(`jumps: ${name}, only accepted later`, () => {
    const finder = new MarkFinder(),
      image = picture(to),
      last = (before.length - 1) * LATER;
    for (const [i, pose] of before.entries()) assert.ok(finder.detect(picture(pose), L, i * LATER));
    assert.ok(finder.detect(image, L, last + SOON) === null, 'accepted too early');
    assert.ok(aimOff(finder.detect(image, L, last + LATER), to) < 1.5);
  });
test('radius unknown: a strong curve is measured once enough marks come into the image', () => {
  const bend = bendOf(1000),
    layout = layoutOf({ bend: null }),
    finder = new MarkFinder();
  let found = null,
    pose = null;
  for (const [i, x] of [-0.9, -0.8, -0.7, -0.5, -0.3, -0.1].entries()) {
    pose = poseAt(900, x, 0, [3, 5, 0], bend);
    found = finder.detect(picture(pose, { noise: 8 }), layout, i * FRAME);
  }
  assert.equal(found?.count, 4);
  assert.ok(aimOff(found, pose) < 1);
  assert.ok(Math.abs(found.pose[6] - bend) < 0.03);
});
test('radius unknown: a hit that cannot measure the bend keeps the one it was found with', () => {
  const bend = bendOf(1000),
    layout = layoutOf({ bend: null }),
    pose = poseAt(700, 0, 0, [0, 0, 0], bend),
    finder = new MarkFinder();
  finder.learnBend = hit => hit;
  assert.ok(finder.detect(picture(pose), layout, 0));
  assert.ok(Math.abs(finder.bendNow() - bend) < 0.05, `bend ${finder.bendNow()}`);
  assert.ok(aimOff(finder.detect(picture(pose), layout, FRAME), pose) < 1);
});
// The first image always needs a search, a sudden drop to less than half needs one more
for (const [name, whites, blur, needed] of [
  ['gets darker', [230, 190, 150, 120, 95, 75], 9, 1],
  ['flickers', [230, 95, 230, 95, 230, 95], 5, 2],
])
  test(`image ${name}: tracking goes on without further searches`, () => {
    const finder = new MarkFinder(),
      search = finder.search.bind(finder),
      pose = poseAt(1100, 0, 0, [3, 6, 0]);
    let searches = 0,
      off = 0;
    finder.search = known => {
      searches++;
      return search(known);
    };
    for (const [i, white] of whites.entries())
      off = Math.max(off, aimOff(finder.detect(picture(pose, { white, blur, noise: 8 }), L, i * FRAME), pose));
    assert.equal(searches, needed);
    assert.ok(off < 0.5, `${off.toFixed(2)} mm`);
  });
test('jumps: tilt with all marks is accepted at once', () => {
  const to = poseAt(900, 0, 0, [0, 35, 0]);
  assert.ok(follow(poseAt(900), to, FRAME).off < 1.5);
});
// How the image after the second one is tracked: the first attempt must already succeed. The step is too large to be found without the right guess
const MOVE = 0.2;
for (const [name, pause, moves] of [
  ['the camera moves on steadily', FRAME, 2],
  ['the marks were found again after ten seconds and the camera rests', 10000, 1],
])
  test(`tracks at the first attempt: ${name}`, () => {
    const to = n => poseAt(700, MOVE * n, 0),
      { finder } = follow(to(0), to(1), pause),
      track = finder.track.bind(finder),
      attempts = [];
    finder.track = (...given) => {
      const hit = track(...given);
      attempts.push(hit !== null);
      return hit;
    };
    const found = finder.detect(picture(to(moves)), L, pause + FRAME);
    assert.deepEqual(attempts, [true]);
    assert.ok(aimOff(found, to(moves)) < 1.5);
  });
test('a single mark is not enough once the pose is forgotten', () => {
  const { finder } = follow(poseAt(700), poseAt(700, -0.95, -0.95), 61000);
  assert.equal(finder.state, 'cut');
});
test('a new layout starts from scratch', () => {
  const finder = new MarkFinder();
  finder.detect(picture(poseAt(700)), L, 0);
  assert.ok(finder.detect(picture(poseAt(700, -0.95, -0.95)), { ...L, key: 'other' }, FRAME) === null, 'found in the new layout');
});
