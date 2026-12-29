// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

// Parts that talk to the browser, with stand-ins for it
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { DOT_RADIUS, createPointer } from '../src/index.js';
import { Camera } from '../src/camera/camera.js';
import { exposureOf, fixExposure, restoreExposure } from '../src/camera/exposure.js';
import { CAMERA, DOTS, LENS, MM_PER_INCH, POSE } from '../src/config.js';
import { FORBIDDEN } from '../eslint.config.js';
import { GONE, drawAim, helpFor, start } from '../examples/shared.js';
import { drawDots, drawMarks } from '../src/draw.js';
import { Motion } from '../src/motion.js';
import { camOf, poseAt } from './scene.js';

function track({
  modes = ['manual', 'continuous'],
  range = { min: 3, max: 2047, step: 1 },
  obeys = true,
  throws = false,
  rounds = v => v,
} = {}) {
  const now = { exposureMode: 'continuous', exposureTime: 300 };
  return {
    getCapabilities: () => ({ exposureMode: modes, exposureTime: range }),
    getSettings: () => now,
    applyConstraints: async ({ advanced: [c] }) => {
      if (throws) throw new Error('refused');
      if (obeys) Object.assign(now, c, c.exposureTime && { exposureTime: rounds(c.exposureTime) });
    },
  };
}
// Row by row after the table in src/camera/exposure.js
for (const [name, given, expected] of [
  ['browser without capabilities', {}, { result: 'unsupported' }],
  ['no manual mode', track({ modes: ['continuous'] }), { result: 'unsupported' }],
  ['no exposure time', track({ range: null }), { result: 'unsupported' }],
  ['applied', track(), { result: 'fixed', ms: 8 }],
  ['shortest time of the camera is longer', track({ range: { min: 100, max: 2047, step: 1 } }), { result: 'fixed', ms: 10 }],
  ['rounded', track({ rounds: v => v - 2 }), { result: 'fixed', ms: 7.8 }],
  ['rounded to coarse steps', track({ range: { min: 50, max: 2000, step: 50 }, rounds: () => 100 }), { result: 'fixed', ms: 10 }],
  ['another time than the wanted one', track({ rounds: v => v + 3 }), { result: 'refused' }],
  ['ignored', track({ obeys: false }), { result: 'refused' }],
  ['rejected', track({ throws: true }), { result: 'refused' }],
])
  test(`exposure: ${name}`, async () => assert.deepEqual(await fixExposure(given, 8), expected));

// Row by row after the table of exposureOf in src/camera/exposure.js, the wanted time is 8 ms
const AUTOMATIC = { exposureMode: 'continuous' },
  RANGE = { min: 3, max: 2047, step: 1 };
for (const [name, now, can, expected] of [
  ['automatic', { exposureMode: 'continuous', exposureTime: 80 }, {}, 'same'],
  ['manual with another time', { exposureMode: 'manual', exposureTime: 83 }, {}, 'same'],
  ['manual without a time', { exposureMode: 'manual' }, {}, 'same'],
  ['left behind', { exposureMode: 'manual', exposureTime: 80 }, {}, AUTOMATIC],
  ['left behind and rounded', { exposureMode: 'manual', exposureTime: 78 }, {}, AUTOMATIC],
  [
    'left behind with coarse steps',
    { exposureMode: 'manual', exposureTime: 100 },
    { exposureTime: { min: 50, max: 2000, step: 50 } },
    AUTOMATIC,
  ],
  [
    'left behind at the shortest time',
    { exposureMode: 'manual', exposureTime: 100 },
    { exposureTime: { min: 100, max: 2047, step: 1 } },
    AUTOMATIC,
  ],
  ['left behind at the longest time', { exposureMode: 'manual', exposureTime: 50 }, { exposureTime: { min: 3, max: 50 } }, AUTOMATIC],
  ['left behind, no automatic mode', { exposureMode: 'manual', exposureTime: 80 }, { exposureMode: ['manual'] }, 'same'],
  ['manual without a range', { exposureMode: 'manual', exposureTime: 80 }, { exposureTime: undefined }, 'same'],
  ['no mode told', {}, {}, AUTOMATIC],
  ['no mode told, no automatic mode', {}, { exposureMode: ['manual'] }, null],
  ['no mode told, no manual mode', {}, { exposureMode: ['continuous'] }, null],
  ['no mode told, no range', {}, { exposureTime: undefined }, null],
])
  test(`exposure before: ${name}`, () => {
    const t = { getSettings: () => now, getCapabilities: () => ({ exposureMode: ['manual', 'continuous'], exposureTime: RANGE, ...can }) };
    assert.deepEqual(exposureOf(t, 8), expected === 'same' ? { exposureTime: undefined, ...now } : expected);
  });
test('exposure before: browser without settings or capabilities', () => {
  assert.equal(exposureOf({}, 8), null);
  assert.deepEqual(exposureOf({ getSettings: () => ({ exposureMode: 'manual', exposureTime: 80 }) }, 8), {
    exposureMode: 'manual',
    exposureTime: 80,
  });
});
test('exposure: when the time is refused the camera gets its automatic mode back', async () => {
  for (const reaction of ['rejects', 'ignores']) {
    const now = { exposureMode: 'continuous', exposureTime: 300 },
      t = {
        ...track(),
        getSettings: () => now,
        applyConstraints: async ({ advanced: [c] }) => {
          if (c.exposureTime && reaction === 'rejects') throw new Error('refused');
          now.exposureMode = c.exposureMode;
        },
      };
    assert.deepEqual(await fixExposure(t, 8), { result: 'refused' });
    assert.equal(now.exposureMode, 'continuous', reaction);
  }
});
test('options are checked', () => {
  const canvas = { getContext: () => ({}) },
    make = (screen, camera) => () => createPointer({ canvas, screen, camera });
  assert.throws(() => createPointer(), TypeError);
  assert.throws(() => createPointer({ canvas: {}, screen: { inch: 27 } }), TypeError);
  assert.throws(() => createPointer({ canvas: { getContext: () => null }, screen: { inch: 27 } }), /2D context/);
  for (const none of [{ screen: null }, { screen: { inch: 27, curve: 300 } }])
    assert.throws(() => createPointer({ canvas, ...none }), RangeError);
  assert.equal(createPointer({ canvas, screen: { inch: 27 }, camera: null, smoothing: null }).smoothing, 0.6);
  assert.throws(() => (LENS.minFrames = 1), TypeError);
  for (const bad of [
    make(),
    make({ inch: 0 }),
    make({ inch: '27' }),
    make({ inch: 27, curve: -1 }),
    make({ inch: 27 }, { fov: 10 }),
    make({ inch: 27 }, { k1: 1 }),
    make({ inch: 27 }, { exposureMs: NaN }),
    make({ inch: 27 }, { exposureMs: 0 }),
    make({ inch: 27 }, { exposure: 'manual' }),
    make({ inch: 27 }, { center: { x: 0.5 } }),
  ])
    assert.throws(bad, RangeError);
  for (const good of [
    make({ inch: 27 }),
    make({ inch: 27, curve: 1500 }),
    make({ inch: 27, curve: null }, { fov: 78, k1: -0.02, exposure: 'fixed', center: { x: 0.52, y: 0.5, roll: 0.1 } }),
  ])
    assert.equal(good().state, 'off');
  assert.equal(make({ inch: 27 })().position(), null);
  // Half the diagonal divided by the radius may be POSE.bendMax at most
  for (const inch of [27, 34, 49]) {
    const limit = (inch * MM_PER_INCH) / 2 / POSE.bendMax;
    assert.equal(make({ inch, curve: Math.ceil(limit) })().state, 'off');
    assert.throws(make({ inch, curve: Math.floor(limit) }), RangeError);
    assert.equal(make({ inch, curve: 800 })().state, 'off');
  }
  // Only an exposure the camera controls needs a bright background
  assert.match(make({ inch: 27 })().background, /^rgb/);
  assert.equal(make({ inch: 27 }, { exposure: 'fixed' })().background, null);
  const { background, backgroundGray: gray } = make({ inch: 27 })();
  assert.equal(background, `rgb(${gray}, ${gray}, ${gray})`);
  assert.equal(make({ inch: 27 }, { exposure: 'fixed' })().backgroundGray, null);
  const p = createPointer({ canvas, screen: { inch: 27 }, smoothing: 0.2 });
  p.smoothing = 1;
  assert.equal(p.smoothing, 1);
  assert.throws(() => (p.smoothing = 1.1), RangeError);
  assert.throws(() => createPointer({ canvas, screen: { inch: 27 }, smoothing: -1 }), RangeError);
  assert.deepEqual(make({ inch: 27 }, { center: { x: 0.52, y: 0.5, roll: 0.1 } })().center, { x: 0.52, y: 0.5, roll: 0.1 });
  for (const event of ['click', 'constructor']) assert.throws(() => make({ inch: 27 })().on(event, () => {}), RangeError);
  assert.throws(() => make({ inch: 27 })().on('state'), TypeError);
  for (const bad of [{ fov: '69' }, { k1: '0.1' }, { deviceId: '' }, { deviceId: 5 }]) assert.throws(make({ inch: 27 }, bad), RangeError);
  assert.equal(make({ inch: 27 }, { deviceId: 'abc' })().state, 'off');
});

/* Stand-in for a page with a camera. Every step waits until the test calls go(step), so that stop() can come in between */
const STEPS = ['permission', 'exposure', 'play'];
function page(t) {
  const waiting = [],
    streams = [],
    videos = new Set(),
    step = name => new Promise((resolve, reject) => waiting.push({ name, resolve, reject })),
    settle = () => new Promise(r => setImmediate(r));
  const makeStream = () => {
    const camera = Object.assign(new EventTarget(), {
      live: true,
      stop: () => (camera.live = false),
      getCapabilities: () => ({ exposureMode: ['manual'], exposureTime: { min: 1, max: 1000 } }),
      getSettings: () => ({}),
      // The exposure needs two settings, only the first one waits
      applyConstraints: ({ advanced: [c] }) => (c.exposureTime ? Promise.resolve() : step('exposure')),
    });
    streams.push(camera);
    return { getTracks: () => [camera], getVideoTracks: () => [camera] };
  };
  const makeVideo = () => {
    const v = { style: {}, play: () => step('play'), remove: () => videos.delete(v), requestVideoFrameCallback() {} };
    return v;
  };
  const globals = {
    navigator: { mediaDevices: { getUserMedia: () => step('permission').then(makeStream) } },
    document: { createElement: makeVideo, body: { append: v => videos.add(v) } },
    Worker: class {
      terminate() {}
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => (before ? Object.defineProperty(globalThis, name, before) : delete globalThis[name]));
  }
  return {
    streams,
    // Lets a waiting step finish, or fail with an error
    async go(name, error, which = 0) {
      await settle();
      const found = waiting.filter(w => w.name === name)[which];
      assert.ok(found, `nothing waits for ${name}`);
      waiting.splice(waiting.indexOf(found), 1);
      if (error) found.reject(error);
      else found.resolve();
      await settle();
    },
    waits: name => waiting.some(w => w.name === name),
    // Cameras still on and videos still in the page
    get left() {
      return { cameras: streams.filter(s => s.live).length, videos: videos.size };
    },
  };
}
const NOTHING = { cameras: 0, videos: 0 };

// Row by row after the table in src/camera/camera.js
for (const [i, name] of STEPS.entries())
  for (const error of [null, new Error('too late')])
    test(`camera: stopped while waiting for ${name}${error ? ', which then fails' : ''}`, async t => {
      const p = page(t),
        c = new Camera(),
        started = c.start(() => {});
      for (const s of STEPS.slice(0, i)) await p.go(s);
      c.stop();
      await Promise.all([started, p.go(name, error)]);
      assert.deepEqual(p.left, NOTHING);
      assert.deepEqual([c.video, c.stream], [null, null]);
    });
for (const name of ['permission', 'play'])
  test(`camera: a start that fails at ${name} rejects and leaves nothing behind`, async t => {
    const p = page(t),
      refused = assert.rejects(
        new Camera().start(() => {}),
        /broken/,
      );
    for (const s of STEPS.slice(0, STEPS.indexOf(name))) await p.go(s);
    await Promise.all([refused, p.go(name, new Error('broken'))]);
    assert.deepEqual(p.left, NOTHING);
  });
test('camera: a stopped start does not disturb the next one', async t => {
  const p = page(t),
    c = new Camera({ exposureMs: 0 }),
    first = c.start(() => {});
  c.stop();
  const second = c.start(() => {});
  // The permission of the second start comes first
  await p.go('permission', null, 1);
  await p.go('permission');
  await p.go('play');
  await Promise.all([first, second]);
  assert.deepEqual(
    p.streams.map(s => s.live),
    [true, false],
  );
  c.stop();
  assert.deepEqual(p.left, NOTHING);
});
for (const error of [null, new Error('broken')])
  test(`pointer: a second start waits for the first one${error ? ' and fails with it' : ''}`, async t => {
    const p = page(t),
      pointer = createPointer({ canvas: { getContext: () => ({}) }, screen: { inch: 27 } }),
      done = [],
      calls = [1, 2].map(n =>
        pointer.start().then(
          () => done.push(`${n} ok`),
          e => done.push(`${n} ${e.message}`),
        ),
      );
    for (const s of STEPS.slice(0, -1)) await p.go(s);
    assert.deepEqual(done, []);
    await p.go('play', error);
    await Promise.all(calls);
    assert.deepEqual(done.sort(), error ? ['1 broken', '2 broken'] : ['1 ok', '2 ok']);
    assert.equal(p.streams.length, 1);
    // Running: nothing changes. Failed: the next start is a new one
    const third = pointer.start();
    if (error) for (const s of STEPS) await p.go(s);
    await third;
    assert.equal(p.streams.length, error ? 2 : 1);
    pointer.stop();
    assert.deepEqual(p.left, NOTHING);
  });
const running = () => createPointer({ canvas: { getContext: () => ({}) }, screen: { inch: 27 } });
test('pointer: the function returned by on() removes the listener and returns nothing', async t => {
  page(t);
  const pointer = running(),
    seen = [],
    off = pointer.on('state', s => seen.push(s));
  assert.equal(off(), undefined);
  assert.equal(off(), undefined);
  pointer.on('state', s => s === 'starting' && pointer.stop());
  await pointer.start();
  assert.deepEqual(seen, []);
});
test('pointer: stopped by a listener that hears of the start, the camera stays off', async t => {
  const p = page(t),
    pointer = running();
  pointer.on('state', s => s === 'starting' && pointer.stop());
  await pointer.start();
  assert.equal(pointer.state, 'off');
  assert.equal(p.streams.length, 0);
});
test('pointer: a listener that throws is reported and does not stop the start', async t => {
  const p = page(t),
    reported = [],
    seen = [];
  globalThis.reportError = e => reported.push(e.message);
  t.after(() => delete globalThis.reportError);
  const pointer = running();
  pointer.on('state', () => {
    throw new Error('bug of the page');
  });
  pointer.on('state', s => seen.push(s));
  const started = pointer.start();
  for (const s of STEPS) await p.go(s);
  await started;
  assert.deepEqual([reported, seen, p.left], [['bug of the page'], ['starting'], { cameras: 1, videos: 1 }]);
  pointer.stop();
  assert.deepEqual(p.left, NOTHING);
});
test('pointer: all listeners see the same order, a start inside of a listener shares the running one', async t => {
  const p = page(t),
    pointer = running(),
    seen = [];
  let inner = null;
  pointer.on('state', s => {
    if (s === 'starting') inner ??= pointer.start();
    if (s === 'starting' && seen.length === 0) seen.push('first');
  });
  pointer.on('state', s => {
    if (s === 'starting') pointer.stop();
  });
  pointer.on('state', s => seen.push(s));
  const outer = pointer.start();
  assert.equal(inner, outer);
  await outer;
  assert.deepEqual(seen, ['first', 'starting', 'off']);
  assert.equal(p.streams.length, 0);
});
test('pointer: a start after stop() does not share the stopped one', async t => {
  const p = page(t),
    pointer = createPointer({ canvas: { getContext: () => ({}) }, screen: { inch: 27 } }),
    first = pointer.start();
  pointer.stop();
  const second = pointer.start();
  assert.notEqual(first, second);
  await p.go('permission');
  await first;
  // The end of the first one must not hide that the second one still waits
  assert.equal(pointer.start(), second);
  for (const s of STEPS) await p.go(s);
  await second;
  assert.deepEqual(p.left, { cameras: 1, videos: 1 });
  pointer.stop();
});
/* A camera with settings of its own, after the table of restoreExposure in src/camera/exposure.js.
   Settings of a camera that is off are refused, as in a browser, also when it goes off before it has answered. asked: all settings
   hangs: never answers once it is running
   slow: ms until the old setting is back after stop(), Infinity for never
   answers: the same for each of the two settings that fix the exposure, only at the first start. obeys: false when it ignores the time */
function settingsPage(
  t,
  { mode = 'continuous', time = 300, min = 3, hangs = false, tells = true, slow = 0, answers = 0, obeys = true } = {},
) {
  const p = page(t),
    now = { exposureMode: mode, exposureTime: time },
    asked = [],
    { getUserMedia } = navigator.mediaDevices;
  let fixed = false;
  navigator.mediaDevices.getUserMedia = async () => {
    const stream = await getUserMedia(),
      [camera] = stream.getVideoTracks(),
      first = p.streams.length === 1,
      delay = ms => new Promise(r => ms < Infinity && setTimeout(r, ms));
    camera.getSettings = () => (tells ? { ...now } : {});
    camera.getCapabilities = () => ({ exposureMode: ['manual', 'continuous'], exposureTime: { min, max: 2047 } });
    camera.applyConstraints = async ({ advanced: [c] }) => {
      if (hangs && fixed) return new Promise(() => {});
      if (!camera.live) throw new Error('camera is off');
      asked.push(c);
      const back = c.exposureMode === 'continuous' || c.exposureTime === time;
      if (slow && fixed && back) await delay(slow);
      if (answers && first && !back) await delay(answers);
      if (!camera.live) throw new Error('camera is off');
      Object.assign(now, obeys ? c : { exposureMode: c.exposureMode });
      fixed ||= c.exposureTime === 80;
    };
    return stream;
  };
  return { p, now, asked, wait: ms => new Promise(r => setTimeout(r, ms)) };
}
for (const [name, given, expected] of [
  ['automatic', {}, { exposureMode: 'continuous' }],
  ['manual with a time of its own', { mode: 'manual', time: 250 }, { exposureMode: 'manual', exposureTime: 250 }],
  ['left behind by a closed page', { mode: 'manual', time: 79 }, { exposureMode: 'continuous' }],
  ['left behind by a closed page at its shortest time', { mode: 'manual', time: 100, min: 100 }, { exposureMode: 'continuous' }],
])
  test(`exposure: set back after stop(), before it was ${name}`, async t => {
    const { p, now, wait } = settingsPage(t, given),
      pointer = createPointer({ canvas: { getContext: () => ({}) }, screen: { inch: 27 } }),
      started = pointer.start();
    for (const s of ['permission', 'play']) await p.go(s);
    await started;
    assert.deepEqual([pointer.exposure, now], ['fixed', { exposureMode: 'manual', exposureTime: given.min ?? 80 }]);
    pointer.stop();
    await wait(10);
    for (const [key, value] of Object.entries(expected)) assert.equal(now[key], value);
    assert.deepEqual(p.left, NOTHING);
  });
/* start() right after stop(), while the camera is slow to take its old setting back
   Exposure before             Next start by       While it runs    After the last stop()
   automatic                   the same pointer    fixed            automatic
   automatic                   a new pointer       fixed            automatic
   manual, time of its own     the same pointer    fixed            that time
   manual, time of its own     a new pointer       fixed            that time */
const SLOW = 60;
async function begin(pointer, p, wait) {
  const started = pointer.start();
  for (const s of ['permission', 'play']) await soon(p, wait, s);
  await started;
  return pointer;
}
// Goes on as soon as something waits for the step, which may take as long as setting the camera back
async function soon(p, wait, name) {
  for (const from = performance.now(); performance.now() - from < 2 * CAMERA.restoreMs; await wait(5)) if (p.waits(name)) return p.go(name);
  assert.fail(`nothing waits for ${name}`);
}
for (const [name, given, expected] of [
  ['automatic', {}, { exposureMode: 'continuous' }],
  ['manual with a time of its own', { mode: 'manual', time: 250 }, { exposureMode: 'manual', exposureTime: 250 }],
])
  for (const [who, next] of [
    ['the same pointer', pointer => pointer],
    ['a new pointer', running],
  ])
    test(`exposure: ${who} starts right after stop(), before it was ${name}`, async t => {
      const { p, now, wait } = settingsPage(t, { ...given, slow: SLOW }),
        first = await begin(running(), p, wait);
      first.stop();
      const second = await begin(next(first), p, wait);
      await wait(2 * SLOW);
      assert.deepEqual([second.exposure, now], ['fixed', { exposureMode: 'manual', exposureTime: 80 }]);
      second.stop();
      await wait(2 * SLOW);
      for (const [key, value] of Object.entries(expected)) assert.equal(now[key], value);
      assert.deepEqual(p.left, NOTHING);
    });
test('exposure: another pointer stops while the next start waits', async t => {
  const { p, now, wait } = settingsPage(t, { slow: SLOW }),
    [first, second] = [await begin(running(), p, wait), await begin(running(), p, wait)];
  first.stop();
  const next = begin(running(), p, wait);
  await wait(SLOW / 2);
  second.stop();
  const third = await next;
  await wait(2 * SLOW);
  assert.deepEqual([third.exposure, now], ['fixed', { exposureMode: 'manual', exposureTime: 80 }]);
  third.stop();
  await wait(2 * SLOW);
  assert.deepEqual(p.left, NOTHING);
});
test('exposure: the next start does not wait longer than the limit', async t => {
  const { p, wait } = settingsPage(t, { slow: Infinity }),
    pointer = await begin(running(), p, wait);
  pointer.stop();
  const from = performance.now();
  await begin(pointer, p, wait);
  const took = performance.now() - from;
  // Timers may fire a little early, and a busy computer is late
  assert.ok(took > CAMERA.restoreMs - 20 && took < 2 * CAMERA.restoreMs, `${took} ms`);
  assert.equal(pointer.exposure, 'fixed');
  pointer.stop();
  await wait(CAMERA.restoreMs + 50);
  assert.deepEqual(p.left, NOTHING);
});
test('exposure: stopped again while it waits for the camera to be set back', async t => {
  const { p, wait } = settingsPage(t, { slow: SLOW }),
    pointer = running(),
    started = pointer.start();
  for (const s of ['permission', 'play']) await p.go(s);
  await started;
  pointer.stop();
  let resolved = false;
  pointer.start().then(() => (resolved = true));
  pointer.stop();
  await wait(2 * SLOW);
  assert.equal(p.waits('permission'), false);
  assert.deepEqual([resolved, pointer.state], [true, 'off']);
  assert.deepEqual(p.left, NOTHING);
});
test('exposure: set back after stop(), the browser does not tell the mode', async t => {
  const { p, now, wait } = settingsPage(t, { tells: false }),
    pointer = running(),
    started = pointer.start();
  for (const s of ['permission', 'play']) await p.go(s);
  await started;
  pointer.stop();
  await wait(10);
  assert.equal(now.exposureMode, 'continuous');
  assert.deepEqual(p.left, NOTHING);
});
test('examples: a screen that the library refuses gets a hint', () => {
  const refused = () => createPointer({ canvas: { getContext: () => ({}) }, screen: { inch: 49, curve: 500 } });
  assert.throws(refused, e => /diagonal and the radius/.test(helpFor(e)));
});
test('exposure: a camera that does not answer is turned off all the same', async t => {
  const { p, wait } = settingsPage(t, { hangs: true }),
    pointer = createPointer({ canvas: { getContext: () => ({}) }, screen: { inch: 27 } }),
    started = pointer.start();
  for (const s of ['permission', 'play']) await p.go(s);
  await started;
  pointer.stop();
  await wait(CAMERA.restoreMs + 50);
  assert.deepEqual(p.left, NOTHING);
});
/* The camera answers later than start() waits, after the table of fix() in src/camera/camera.js. back: how often stop() sets it back
   Answer                 After start()    Later                After stop()    back
   never                  auto             auto                 as before       1
   too late               auto             fixed                as before       1
   too late, refused      auto             auto, as before      as before       0
   only after stop()      auto             stopped before it    as before       1 */
const LATE = 0.9 * CAMERA.fixMs, // for each of the two settings, so both together take far too long
  ANSWERED = 2 * LATE - CAMERA.fixMs + 300; // from the end of start() until the answer has surely come
async function slowStart(pointer, p, wait) {
  const started = pointer.start();
  await soon(p, wait, 'permission');
  await wait(CAMERA.fixMs);
  await soon(p, wait, 'play');
  await started;
}
for (const [name, given, later, back] of [
  ['never', { answers: Infinity }, ['auto', 'continuous'], 1],
  ['too late', { answers: LATE }, ['fixed', 'manual'], 1],
  ['too late and refuses the time', { answers: LATE, obeys: false }, ['auto', 'continuous'], 0],
  ['only after stop()', { answers: LATE }, null, 1],
])
  test(`exposure: the camera answers ${name}`, async t => {
    const { p, now, asked, wait } = settingsPage(t, given),
      pointer = running(),
      from = performance.now();
    await slowStart(pointer, p, wait);
    const took = performance.now() - from;
    assert.ok(took < 1.5 * CAMERA.fixMs, `${took} ms`);
    assert.equal(pointer.exposure, 'auto');
    if (later) {
      await wait(ANSWERED);
      assert.deepEqual([pointer.exposure, now.exposureMode], later);
    }
    const before = asked.length;
    pointer.stop();
    await wait(ANSWERED);
    assert.equal(asked.length - before, back);
    assert.deepEqual([pointer.exposure, now.exposureMode], ['auto', 'continuous']);
    assert.deepEqual(p.left, NOTHING);
  });
test('exposure: an answer after stop() does not touch the next start', async t => {
  const { p, now, wait } = settingsPage(t, { answers: LATE }),
    pointer = running();
  await slowStart(pointer, p, wait);
  pointer.stop();
  await begin(pointer, p, wait);
  assert.equal(pointer.exposure, 'fixed');
  await wait(ANSWERED);
  assert.deepEqual([pointer.exposure, now], ['fixed', { exposureMode: 'manual', exposureTime: 80 }]);
  pointer.stop();
  await wait(50);
  assert.equal(now.exposureMode, 'continuous');
  assert.deepEqual(p.left, NOTHING);
});
test('exposure: a slow camera that answers in time is fixed at once and set back', async t => {
  // In ms and not as a share of the limits, so that limits that are too short are noticed
  const slow = 350,
    { p, now, wait } = settingsPage(t, { answers: slow, slow }),
    pointer = running(),
    started = pointer.start();
  await soon(p, wait, 'permission');
  await wait(slow);
  // Still waiting for the answer
  assert.equal(p.waits('play'), false);
  await wait(slow);
  await soon(p, wait, 'play');
  await started;
  assert.deepEqual([pointer.exposure, now], ['fixed', { exposureMode: 'manual', exposureTime: 80 }]);
  pointer.stop();
  await wait(slow + 100);
  assert.equal(now.exposureMode, 'continuous');
  assert.deepEqual(p.left, NOTHING);
});
test('exposure: stopped between the two settings, the second one is left out', async () => {
  const now = { exposureMode: 'continuous', exposureTime: 300 };
  let wanted = true;
  const t = {
    ...track(),
    getSettings: () => ({ ...now }),
    applyConstraints: async ({ advanced: [c] }) => {
      Object.assign(now, c);
      wanted = false;
    },
  };
  assert.deepEqual(await fixExposure(t, 8, () => wanted), { result: 'refused' });
  assert.deepEqual(now, { exposureMode: 'manual', exposureTime: 300 });
  await restoreExposure(t, { exposureMode: 'continuous', exposureTime: 300 });
  assert.equal(now.exposureMode, 'continuous');
});
for (const [when, steps] of [
  ['while it runs', STEPS],
  ['while it starts', STEPS.slice(0, -1)],
])
  test(`pointer: camera unplugged ${when}`, async t => {
    const p = page(t),
      seen = [],
      pointer = createPointer({ canvas: { getContext: () => ({}) }, screen: { inch: 27 } });
    pointer.on('state', s => seen.push(s));
    pointer.on('ended', () => seen.push('ended'));
    const started = pointer.start();
    for (const s of steps) await p.go(s);
    p.streams[0].dispatchEvent(new Event('ended'));
    if (!steps.includes('play')) await p.go('play', new Error('aborted'));
    await started;
    assert.deepEqual(seen, ['starting', 'off', 'ended']);
    assert.deepEqual(p.left, NOTHING);
    // The next start works again
    const again = pointer.start();
    for (const s of STEPS) await p.go(s);
    await again;
    assert.deepEqual(p.left, { cameras: 1, videos: 1 });
    pointer.stop();
    assert.deepEqual(p.left, NOTHING);
  });

test('dots are drawn with the exported radius', () => {
  const radii = new Set(),
    ctx = new Proxy(
      { canvas: { width: 1600, height: 900 }, arc: (x, y, r) => radii.add(r) },
      { get: (o, key) => o[key] ?? (() => {}), set: () => true },
    );
  drawDots(ctx, 1600, 900, 1);
  assert.equal(Math.min(...radii), DOT_RADIUS * 900);
});
test('marks are drawn without the filter and the shadow of the page', () => {
  const kept = { filter: 'blur(4px)', shadowColor: 'red' },
    seen = new Set(),
    ctx = {
      ...kept,
      canvas: { width: 1600, height: 900 },
      save() {},
      restore() {},
      setTransform() {},
      fillRect() {
        seen.add([this.filter, this.shadowColor].join());
      },
    };
  drawMarks(ctx, 1600, 900);
  assert.deepEqual([...seen], ['none,transparent']);
});
test('pointer: length of a pixel, in fullscreen from the page at any zoom', t => {
  const set = (name, value) => {
      const before = Object.getOwnPropertyDescriptor(globalThis, name);
      Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
      t.after(() => (before ? Object.defineProperty(globalThis, name, before) : delete globalThis[name]));
    },
    query = { matches: false };
  set('screen', { width: 1920, height: 1080 });
  set('innerWidth', 1536); // 125% zoom
  set('innerHeight', 864);
  set('matchMedia', () => query);
  const pointer = createPointer({ canvas: { getContext: () => ({}) }, screen: { inch: 27 } }),
    normal = pointer.mmPerPixel;
  query.matches = true;
  assert.ok(Math.abs(pointer.mmPerPixel / normal - 1.25) < 1e-9);
});
test('pointer: frozen camera and stop() during a calibration', async t => {
  const p = page(t),
    seen = [];
  let next = null;
  const { createElement } = globalThis.document;
  const picture = { drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }) };
  globalThis.Worker.prototype.postMessage = () => {};
  globalThis.document.createElement = tag =>
    tag === 'canvas'
      ? {
          getContext() {
            return { ...picture, canvas: this };
          },
        }
      : Object.assign(createElement(), { requestVideoFrameCallback: f => (next = f) });
  const pointer = createPointer({ canvas: { getContext: () => ({}), clientWidth: 1600, clientHeight: 900 }, screen: { inch: 27 } });
  Object.defineProperty(globalThis, 'screen', { value: { width: 1600, height: 900 }, configurable: true });
  t.after(() => delete globalThis.screen);
  pointer.on('state', s => seen.push(s));
  pointer.on('calibration', e => seen.push('calibration ' + e.result));
  const started = pointer.start();
  for (const s of STEPS) await p.go(s);
  await started;
  next();
  await new Promise(r => setTimeout(r, CAMERA.silentMs + 50));
  assert.deepEqual([seen, pointer.setCenter()], [['starting', 'none'], false]);
  pointer.calibrate();
  pointer.stop();
  assert.deepEqual(seen, ['starting', 'none', 'calibration stopped', 'off']);
});
// The camera is on, but its first image does not come
for (const [name, playing, state] of [
  ['the video waits for it', null, 'none'],
  ['the video plays already', [], 'none'],
  ['the video does not play', [new Error('broken')], 'off'],
])
  test(`pointer: no first image, ${name}`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const p = page(t),
      pointer = running(),
      started = pointer.start().catch(e => e.message);
    for (const s of STEPS.slice(0, -1)) await p.go(s);
    if (playing) {
      await p.go('play', ...playing);
      assert.equal(await started, playing[0]?.message);
    }
    t.mock.timers.tick(CAMERA.silentMs - 1);
    assert.equal(pointer.state, playing?.length ? 'off' : 'starting');
    t.mock.timers.tick(1);
    assert.equal(pointer.state, state);
    pointer.stop();
    if (!playing) await p.go('play', new Error('aborted'));
    await started;
    t.mock.timers.tick(CAMERA.silentMs + CAMERA.restoreMs);
    assert.equal(pointer.state, 'off');
    assert.deepEqual(p.left, NOTHING);
  });
/* start() of the examples, with the text the page shows
   Situation                            While waiting    Afterwards
   images come in time                  empty            empty
   first image comes late               hint             empty
   camera unplugged while it waits      hint             what the page says about it
   video does not play                  hint             rejects, the page says why
   In all of them the hint does not come back later */
const HINT = /delivers no image/;
for (const [name, late, act, after] of [
  ['images come in time', false, p => p.go('play'), /^$/],
  ['first image comes late', true, p => p.go('play'), /^$/],
  [
    'camera unplugged while it waits',
    true,
    p => {
      p.streams[0].dispatchEvent(new Event('ended'));
      return p.go('play', new Error('aborted'));
    },
    new RegExp(`^${GONE}$`),
  ],
  ['video does not play', true, p => p.go('play', new Error('broken')), /^broken$/],
])
  test(`examples: ${name}`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const p = page(t),
      pointer = running(),
      note = { textContent: '' };
    pointer.on('ended', () => (note.textContent = GONE));
    const started = start(pointer, note).catch(e => (note.textContent = e.message));
    for (const s of STEPS.slice(0, -1)) await p.go(s);
    if (late) t.mock.timers.tick(CAMERA.silentMs);
    assert.match(note.textContent, late ? HINT : /^$/);
    await act(p);
    await started;
    assert.match(note.textContent, after);
    // Without images the state becomes 'none' again
    pointer.stop();
    const again = pointer.start();
    for (const s of STEPS) await p.go(s);
    await again;
    t.mock.timers.tick(CAMERA.silentMs);
    assert.equal(pointer.state, 'none');
    assert.match(note.textContent, after);
    pointer.stop();
  });
/* What is left when the camera lets the page down, a calibration and check() are on
   Situation                      stats       calibration                                    check()
   no more images come            0           one more event without a side, it goes on      stays on
   start() fails                  0           ends with 'stopped'                            off */
function imagesPage(t) {
  const p = page(t),
    { createElement } = globalThis.document,
    sent = [];
  let next = null,
    found = null;
  globalThis.Worker.prototype.postMessage = function (m) {
    sent.push(() =>
      this.onmessage({ data: { id: m.id, result: { found, state: found ? 'ok' : 'none', light: null, glare: 0, bend: 0, ms: 5 } } }),
    );
  };
  globalThis.document.createElement = tag =>
    tag === 'canvas'
      ? {
          getContext() {
            return { canvas: this, drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }) };
          },
        }
      : Object.assign(createElement(), { requestVideoFrameCallback: f => (next = f) });
  Object.defineProperty(globalThis, 'screen', { value: { width: 1600, height: 900 }, configurable: true });
  t.after(() => delete globalThis.screen);
  const pointer = createPointer({ canvas: { getContext: () => ({}), clientWidth: 1600, clientHeight: 900 }, screen: { inch: 27 } });
  return {
    p,
    pointer,
    image: (seen = null) => {
      found = seen;
      next();
      sent.pop()();
    },
  };
}
test('pointer: no more images, stats and a calibration say so', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { p, pointer, image } = imagesPage(t),
    seen = [],
    started = pointer.start();
  for (const s of STEPS) await p.go(s);
  await started;
  pointer.calibrate();
  pointer.on('calibration', e => seen.push([e.result, e.side, pointer.state]));
  image();
  await new Promise(r => setImmediate(r));
  image({ pose: poseAt(900, 0, 0, [0, 20, 0]), skew: null, error: 0, count: 4, cam: camOf(), gray: new Float32Array(1) });
  assert.ok(pointer.stats.ms > 0 && pointer.stats.fps > 0);
  // The camera stood beside the screen
  assert.ok(seen.at(-1)[1] !== null);
  seen.length = 0;
  t.mock.timers.tick(CAMERA.silentMs);
  assert.deepEqual([pointer.stats.fps, pointer.stats.ms], [0, 0]);
  assert.deepEqual(seen, [[null, null, 'none']]);
  pointer.stop();
  assert.equal(seen.at(-1)[0], 'stopped');
});
test('pointer: a failed start ends a calibration and check()', async t => {
  const p = page(t),
    seen = [];
  let dots = 0;
  const ctx = new Proxy(
      { canvas: { width: 1600, height: 900 }, arc: () => dots++ },
      { get: (o, key) => o[key] ?? (() => {}), set: () => true },
    ),
    pointer = createPointer({ canvas: { getContext: () => ctx, clientWidth: 1600, clientHeight: 900 }, screen: { inch: 27 } });
  pointer.on('calibration', e => seen.push(e.result));
  pointer.on('state', s => seen.push(s));
  const failed = assert.rejects(pointer.start(), /broken/);
  pointer.calibrate();
  pointer.check();
  pointer.drawMarks();
  assert.ok(dots > 0);
  for (const s of STEPS.slice(0, -1)) await p.go(s);
  await p.go('play', new Error('broken'));
  await failed;
  dots = 0;
  pointer.drawMarks();
  assert.equal(dots, 0);
  pointer.stop();
  assert.deepEqual(seen, ['starting', 'stopped', 'off']);
  assert.deepEqual(p.left, NOTHING);
});
test('camera: a page without access to cameras gets a clear error', async () => {
  await assert.rejects(
    new Camera().start(() => {}),
    { name: 'NotSupportedError' },
  );
});

test('motion: rests at a resting value, disappears after a loss', () => {
  const m = new Motion();
  assert.equal(m.at(0), null);
  for (let t = 0; t <= 1000; t += 33) m.push([100, -50], t);
  const p = m.at(1000);
  assert.ok(Math.abs(p[0] - 100) < 0.01 && Math.abs(p[1] + 50) < 0.01);
  assert.equal(m.at(1500), null);
});

// An image with every second repaint, a movement of 500 mm/s with an abrupt stop. Returns the largest errors in mm
function follow(amount) {
  const m = new Motion(amount),
    speed = 0.5, // mm/ms
    stop = 990,
    paint = 16.5,
    truth = t => Math.min(t, stop) * speed,
    seen = { moving: 0, settled: 0, step: 0 };
  let before = null;
  for (let i = 0; i * paint <= 1700; i++) {
    const t = i * paint;
    if (i % 2 === 0) m.push([truth(t)], t);
    const p = m.at(t)[0],
      off = Math.abs(p - truth(t));
    if (t > 600 && t < stop) {
      seen.moving = Math.max(seen.moving, off);
      seen.step = Math.max(seen.step, Math.abs(p - before - speed * paint));
    }
    if (t > stop + 400) seen.settled = Math.max(seen.settled, off);
    before = p;
  }
  return seen;
}
for (const amount of [0, 0.6, 1])
  test(`motion: smoothing ${amount} keeps up, moves evenly and comes to rest`, () => {
    const { moving, settled, step } = follow(amount);
    assert.ok(moving < 20, `${moving.toFixed(1)} mm while moving`);
    assert.ok(step < 1, `${step.toFixed(2)} mm uneven step`);
    assert.ok(settled < 0.5, `${settled.toFixed(2)} mm after the stop`);
  });
test('motion: more smoothing passes on less of the noise', () => {
  const shake = amount => {
    const m = new Motion(amount);
    let sum = 0,
      before = null;
    for (let i = 0; i < 200; i++) {
      if (i % 2 === 0) m.push([i % 4 ? 0.5 : -0.5], i * 16.5);
      const p = m.at(i * 16.5)[0];
      if (i > 50) sum += Math.abs(p - before);
      before = p;
    }
    return sum;
  };
  assert.ok(shake(0) > 1.5 * shake(0.6) && shake(0.6) > 1.2 * shake(1), [0, 0.6, 1].map(shake).join(' '));
});

/* drawAim() of the examples
   Background       Cross
   a light color    black
   null, so black   white */
for (const [name, background, color] of [
  ['black on a light background', '#aaa', '#000'],
  ['white on black', null, '#fff'],
])
  test(`examples: the cross is ${name} and reaches out of the surroundings of a dot`, () => {
    const ends = [],
      nothing = () => {},
      add = (x, y) => ends.push(Math.hypot(x, y)),
      ctx = {
        save: nothing,
        restore: nothing,
        translate: nothing,
        rotate: nothing,
        beginPath: nothing,
        stroke: nothing,
        moveTo: add,
        lineTo: add,
      },
      [width, height] = [1920, 1080];
    drawAim(ctx, { x: 100, y: 100, roll: 0 }, { width, height }, background);
    assert.equal(ctx.strokeStyle, color);
    assert.equal(ends.length, 8);
    assert.ok(Math.max(...ends) > 1.25 * DOTS.clear * DOT_RADIUS * height);
  });
test('examples: the cross is drawn before the marks, so that it does not cover them', () => {
  for (const page of ['basic', 'calibrate', 'inspect']) {
    const source = readFileSync(new URL(`../examples/${page}.html`, import.meta.url), 'utf8'),
      [cross, marks] = ['drawAim(', 'pointer.drawMarks('].map(call => source.split(call));
    assert.deepEqual([cross.length, marks.length], [2, 2], page);
    assert.ok(cross[0].length < marks[0].length, page);
  }
});

test('nothing is stored and nothing is sent', () => {
  const root = new URL('../', import.meta.url),
    files = ['src/', 'examples/'].flatMap(d =>
      readdirSync(new URL(d, root), { recursive: true })
        .filter(f => /\.(js|html)$/.test(f))
        .map(f => d + f),
    );
  assert.ok(files.length > 10);
  // The same list as for the lint rules, which do not see the pages of the examples
  const forbidden = new RegExp(`(?<![\\w-])(?:${FORBIDDEN.join('|')}|download)(?![\\w-])|(?<![\\w.-])open\\(`);
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8').replace(/^\s*(\/\/|<!--).*$/gm, ''), forbidden, f);
});
