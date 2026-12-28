// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BRIGHTNESS } from '../src/config.js';
import { BrightnessControl } from '../src/detect/brightness.js';

const LAST = BRIGHTNESS.levels.length - 1;
// Row by row after the table in src/detect/brightness.js: start step, calls [state, light, glare, ms], expected step
for (const [name, step, calls, expected] of [
  ['bleeding but detected: stays', 0, [['ok', 255, 0.2, 0]], 0],
  ['too dark: brighter', 3, [['ok', 60, 0, 0]], 2],
  ['fine: stays for now', 2, [['ok', 180, 0, 0]], 2],
  ['no measurement: stays', 2, [['ok', null, 0, 0]], 2],
  [
    'next step only after a pause',
    4,
    [
      ['ok', 60, 0, 0],
      ['ok', 60, 0, 100],
    ],
    3,
  ],
  [
    'short loss: stays',
    1,
    [
      ['ok', 180, 0, 0],
      ['none', null, 0.1, 700],
    ],
    1,
  ],
  [
    'loss with glare: darker',
    1,
    [
      ['ok', 180, 0, 0],
      ['bright', null, 0.5, 1200],
    ],
    2,
  ],
  [
    'loss in the dark: brighter',
    2,
    [
      ['ok', 180, 0, 0],
      ['none', null, 0, 1200],
    ],
    1,
  ],
  [
    'loss at full brightness: from the bottom again',
    0,
    [
      ['ok', 180, 0, 0],
      ['none', null, 0, 1200],
    ],
    LAST,
  ],
  [
    'loss with glare at the darkest step: from the top again',
    LAST,
    [
      ['ok', 180, 0, 0],
      ['bright', null, 0.5, 1200],
    ],
    0,
  ],
])
  test(name, () => {
    const c = new BrightnessControl();
    c.step = step;
    for (const call of calls) c.update(...call);
    assert.equal(c.step, expected);
  });
test('returns to full brightness while the detection works', () => {
  const c = new BrightnessControl();
  c.step = 2;
  for (let ms = 0; ms <= 6000; ms += 100) c.update('ok', 200, 0, ms);
  assert.equal(c.step, 0);
});
test('does not try a step that fails again and again', () => {
  const c = new BrightnessControl();
  let changes = 0;
  for (let ms = 0; ms <= 30000; ms += 100) {
    const before = c.step;
    if (before) c.update('ok', 200, 0, ms);
    else c.update('bright', null, 0.5, ms);
    if (c.step !== before) changes++;
  }
  assert.ok(changes <= 4, `${changes} changes`);
});
test('marks that are not drawn keep their brightness, afterwards a loss counts anew', () => {
  const c = new BrightnessControl();
  c.step = 1;
  c.update('ok', 100, 0, 0);
  const before = c.step;
  for (let ms = 100; ms <= 10000; ms += 100) c.rest(ms);
  assert.equal(c.step, before);
  c.update('none', null, 0, 10900);
  assert.equal(c.step, before);
  c.update('none', null, 0, 11100);
  assert.notEqual(c.step, before);
});
