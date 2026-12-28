// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WORKER } from '../src/config.js';
import { Detector } from '../src/detect/detector.js';
import { flat, layoutOf } from './scene.js';

// Row by row after the table in src/detect/detector.js, with a stand-in for the worker
const L = layoutOf(),
  RESULT = { found: null, state: 'none' };
function setup(bitmap = null) {
  const worker = { sent: [], ended: false, postMessage: m => worker.sent.push(m), terminate: () => (worker.ended = true) },
    detector = new Detector(() => worker, bitmap !== null),
    results = [],
    grabbed = [],
    image = {
      pixels: () => {
        grabbed.push(1);
        return flat(10);
      },
      bitmap,
    };
  return {
    worker,
    detector,
    results,
    grabbed,
    send: now => detector.detect(image, L, now, false, r => results.push(r)),
    reply: () => worker.onmessage({ data: { id: worker.sent.at(-1).id, result: RESULT } }),
  };
}
test('worker answers', () => {
  const s = setup();
  s.send(0);
  assert.equal(s.results.length, 0);
  s.reply();
  assert.deepEqual(s.results, [RESULT]);
  assert.ok(s.detector.inWorker);
});
test('no worker: the page takes over', () => {
  const results = [],
    detector = new Detector(() => {
      throw new Error('blocked');
    });
  detector.detect({ pixels: () => flat(10) }, L, 0, false, r => results.push(r));
  assert.equal(results[0].state, 'dark');
  assert.ok(!detector.inWorker);
});
test('worker error: the page takes over', () => {
  const s = setup();
  s.send(0);
  s.worker.onerror();
  assert.ok(s.worker.ended);
  s.send(33);
  assert.equal(s.results[0].state, 'dark');
});
// Images keep coming every STEP ms while the worker does not answer
const STEP = 33;
function askUntil(s, from, to) {
  for (let now = from; now < to; now += STEP) s.send(now);
}
test('worker hangs: the page takes over after the time limit, the first image gets more time', () => {
  const s = setup();
  s.send(0);
  s.reply();
  askUntil(s, STEP, STEP + WORKER.stallMs - 1);
  assert.equal(s.results.length, 1);
  s.send(STEP + WORKER.stallMs);
  assert.ok(s.worker.ended);
  assert.equal(s.results[1].state, 'dark');
  const slow = setup();
  askUntil(slow, 0, WORKER.firstMs - 1);
  assert.ok(!slow.worker.ended);
  slow.send(WORKER.firstMs);
  assert.ok(slow.worker.ended);
});
test('page blocked for long: the worker keeps its place', () => {
  const s = setup();
  s.send(0);
  s.reply();
  s.send(STEP);
  s.send(STEP + 5 * WORKER.stallMs);
  assert.ok(s.detector.inWorker);
  s.reply();
  assert.equal(s.results.length, 2);
});
for (const [name, bitmap] of [
  ['bitmaps', async () => fakeBitmap()],
  ['pixels', null],
])
  test(`${name} that cannot be handed over: the page takes over`, async () => {
    const s = setup(bitmap);
    s.worker.postMessage = () => {
      throw new Error('cannot be cloned');
    };
    s.send(0);
    await SETTLED();
    assert.ok(!s.detector.inWorker);
  });
test('busy worker: the image is skipped without reading it', () => {
  const s = setup();
  s.send(0);
  s.send(33);
  assert.equal(s.grabbed.length, 1);
  assert.equal(s.worker.sent.length, 1);
});
for (const [name, prepare] of [
  ['worker', () => {}],
  ['page', s => s.worker.onerror()],
])
  test(`images after the end are skipped, ${name}`, () => {
    const s = setup();
    prepare(s);
    s.detector.end();
    s.send(0);
    assert.deepEqual([s.results, s.grabbed, s.worker.sent], [[], [], []]);
  });
test('answers after the end are ignored', () => {
  const s = setup();
  s.send(0);
  s.detector.end();
  s.reply();
  assert.equal(s.results.length, 0);
});

const SETTLED = () => new Promise(resolve => setImmediate(resolve));
function fakeBitmap() {
  const b = { closed: false, close: () => (b.closed = true) };
  return b;
}
test('bitmaps: the worker reads the pixels', async () => {
  const b = fakeBitmap(),
    s = setup(async () => b);
  s.send(0);
  await SETTLED();
  assert.equal(s.grabbed.length, 0);
  assert.equal(s.worker.sent[0].bitmap, b);
  s.reply();
  assert.deepEqual(s.results, [RESULT]);
});
test('bitmaps: when they fail the page reads the pixels, from then on at once', async () => {
  const s = setup(async () => {
    throw new Error('not supported');
  });
  s.send(0);
  await SETTLED();
  assert.equal(s.grabbed.length, 1);
  assert.ok(s.worker.sent[0].image);
  s.reply();
  s.send(33);
  assert.equal(s.grabbed.length, 2);
});
test('bitmaps: released when the image was forgotten meanwhile', async () => {
  const b = fakeBitmap(),
    s = setup(async () => b);
  s.send(0);
  s.detector.end();
  await SETTLED();
  assert.ok(b.closed);
  assert.equal(s.worker.sent.length, 0);
});
