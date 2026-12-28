// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POSE } from '../src/config.js';
import { MarkFinder } from '../src/detect/finder.js';
import { aimOff, bendOf, camOf, clutter, flat, layoutOf, picture, poseAt } from './scene.js';

// Row by row after the table in src/detect/finder.js, first image without any prior knowledge
const CURVE = bendOf(1500);
const seen = [
  ['straight in front', poseAt(1100), {}, {}, 0.5],
  ['tilted and from the side', poseAt(1100, 0.1, 0.1, [12, -22, 15]), {}, {}, 0.5],
  ['rolled by 35 degrees', poseAt(1100, 0, 0, [0, 0, 35]), {}, {}, 0.5],
  ['two meters away, noisy', poseAt(2000), {}, { noise: 12 }, 1.5],
  ['blurred by 11 pixels', poseAt(1100), {}, { blur: 11 }, 1.5],
  ['one mark covered', poseAt(1100), {}, { hide: [2] }, 0.8],
  ['two marks visible', poseAt(700, -0.9, 0), {}, {}, 1.5],
  ['other bright areas', poseAt(1100), {}, { extra: clutter }, 0.5],
  ['curved screen', poseAt(1100, 0.3, 0, [5, 10, 0], CURVE), { bend: CURVE }, {}, 0.5],
  ['curved screen, curve estimated', poseAt(1100, 0.3, 0, [5, 10, 0], CURVE), { bend: null }, {}, 1],
  ['rows shifted sideways', poseAt(1000, 0.1, 0.05, [4, -6, 3]), {}, { skew: [24, 0] }, 1],
  ['rows shifted in both directions', poseAt(1000, 0.1, 0.05, [4, -6, 3]), {}, { skew: [-18, 12] }, 1],
];
for (const [name, pose, options, image, limit] of seen)
  test(`found: ${name}`, () => {
    const finder = new MarkFinder(),
      off = aimOff(finder.detect(picture(pose, image), layoutOf(options), 0), pose);
    assert.equal(finder.state, 'ok');
    assert.ok(off < limit, `${off.toFixed(2)} mm`);
  });
// Without knowing the radius: from close up, straight and at an angle, all marks and one of them covered
for (const radius of [0, 1800, 1000])
  for (const [name, angles, hide] of [
    ['straight', [0, 0, 0], []],
    ['at an angle', [5, 14, 3], []],
    ['one mark covered', [5, 14, 3], [2]],
  ])
    test(`found: ${radius ? `${radius} mm` : 'flat'}, radius unknown, ${name}`, () => {
      const bend = radius ? bendOf(radius) : 0,
        pose = poseAt(700, 0.1, 0, angles, bend),
        found = new MarkFinder().detect(picture(pose, { noise: 8, hide }), layoutOf({ bend: null }), 0),
        off = aimOff(found, pose);
      assert.ok(off < 1, `${off.toFixed(2)} mm`);
      assert.ok(Math.abs(found.pose[6] - bend) < 0.03, `bend ${found.pose[6].toFixed(3)} instead of ${bend.toFixed(3)}`);
    });
test('refused: radius unknown, a bend that was only tried is forgotten', () => {
  const finder = new MarkFinder(),
    image = picture(poseAt(700, 0, 0, [0, 0, 0], bendOf(1000))),
    tried = new Set();
  finder.track = () => tried.add(finder.bendNow()) && null;
  assert.ok(finder.detect(image, layoutOf({ bend: null }), 0) === null, 'found');
  assert.ok(
    [...tried].some(bend => bend > POSE.bendStart + 0.1),
    'no other bend tried',
  );
  assert.equal(finder.bendNow(), POSE.bendStart);
});
test('found: upside down passes for upright, the aim is mirrored', () => {
  const found = new MarkFinder().detect(picture(poseAt(1100, 0.2, 0.1, [0, 0, 180])), layoutOf(), 0);
  assert.ok(aimOff(found, poseAt(1100, -0.2, -0.1)) < 0.5);
});
test('found: distorting lens', () => {
  const cam = camOf(undefined, -0.06),
    pose = poseAt(1000, 0.2, 0.1, [6, -8, 0], 0, cam),
    off = aimOff(new MarkFinder().detect(picture(pose, { cam }), layoutOf({ k1: -0.06 }), 0), pose, cam);
  assert.ok(off < 0.5, `${off.toFixed(2)} mm`);
});

const refused = [
  ['only other bright areas', () => picture(poseAt(1100), { extra: clutter, hide: [0, 1, 2, 3] }), 'none'],
  ['rolled by 60 degrees', () => picture(poseAt(900, 0, 0, [0, 0, 60])), 'none'],
  ['a single mark', () => picture(poseAt(700, -0.95, -0.95)), 'cut'],
  ['dark image', () => flat(10), 'dark'],
  ['overexposed image', () => flat(255), 'bright'],
];
for (const [name, image, state] of refused)
  test(`refused: ${name}`, () => {
    const finder = new MarkFinder();
    assert.ok(finder.detect(image(), layoutOf(), 0) === null, 'found');
    assert.equal(finder.state, state);
  });
