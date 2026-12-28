// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { BRIGHTNESS, CAMERA, LENS, MM_PER_INCH, MOTION, POSE } from './config.js';
import { dotOffsets, dotPlaces, dotRadius } from './calibrate/dots.js';
import { focalOf } from './calibrate/lens.js';
import { LensSession } from './calibrate/session.js';
import { Camera } from './camera/camera.js';
import { BrightnessControl, grayOf, grayValue } from './detect/brightness.js';
import { Detector } from './detect/detector.js';
import { aimOf } from './detect/finder.js';
import { layoutMarks } from './detect/layout.js';
import { drawDots, drawMarks } from './draw.js';
import { degrees, placeOf, projector, skewed } from './pose/geometry.js';
import { Motion } from './motion.js';

const EVENTS = ['state', 'ended', 'calibration', 'check'];
const SECOND = 1000;
// Image point that counts as the aim, as a share of the image, and the roll in rad that counts as upright
const STRAIGHT = { x: 0.5, y: 0.5, roll: 0 };

/* Options are checked once, here.
   Left out or null means the default, except for screen.curve.
   Option             Allowed                                        Otherwise
   canvas             a canvas that gives a 2D context               TypeError
   screen.inch        positive number, diagonal of the screen        RangeError
   screen.curve       radius in mm, at least smallestCurve(inch),    RangeError
                      0 for flat, null to estimate it (default 0)
   smoothing          0 (direct) to 1 (smooth)                       RangeError
   camera.fov         within LENS.fov                                RangeError
   camera.k1          within LENS.k1Max of zero                      RangeError
   camera.exposure    'auto': the library sets it where it can,      RangeError
                      'fixed': it is set outside of the page
   camera.exposureMs  positive number, wanted time for 'auto'        RangeError
   camera.center      { x, y, roll } from an earlier pointer.center  RangeError
   camera.deviceId    not empty string from enumerateDevices(),      RangeError
                      without it the browser chooses
   Numbers given as text are refused as well */
// The solver knows no stronger bend. Half the diagonal is more than half the width, whatever the shape of the screen is
const smallestCurve = inch => (inch * MM_PER_INCH) / 2 / POSE.bendMax;
const validSmoothing = v => Number.isFinite(v) && v >= 0 && v <= 1;
function checked(options) {
  const { canvas } = options ?? {},
    screen = options?.screen ?? {},
    camera = options?.camera ?? {},
    o = {
      canvas,
      smoothing: options?.smoothing ?? MOTION.smoothing,
      inch: screen.inch,
      curve: screen.curve === undefined ? 0 : screen.curve,
      fov: camera.fov ?? CAMERA.fov,
      k1: camera.k1 ?? 0,
      exposure: camera.exposure ?? 'auto',
      exposureMs: camera.exposureMs ?? CAMERA.exposureMs,
      center: camera.center ?? STRAIGHT,
      deviceId: camera.deviceId ?? undefined,
    },
    need = (good, name) => {
      if (!good) throw new RangeError(`camera-pointer: invalid ${name}`);
    };
  if (!canvas || typeof canvas.getContext !== 'function') throw new TypeError('camera-pointer: canvas is missing');
  need(Number.isFinite(o.inch) && o.inch > 0, 'screen.inch');
  need(o.curve === null || o.curve === 0 || (Number.isFinite(o.curve) && o.curve >= smallestCurve(o.inch)), 'screen.curve');
  need(validSmoothing(o.smoothing), 'smoothing');
  need(Number.isFinite(o.fov) && o.fov > LENS.fov[0] && o.fov < LENS.fov[1], 'camera.fov');
  need(Number.isFinite(o.k1) && Math.abs(o.k1) < LENS.k1Max, 'camera.k1');
  need(['auto', 'fixed'].includes(o.exposure), 'camera.exposure');
  need(Number.isFinite(o.exposureMs) && o.exposureMs > 0, 'camera.exposureMs');
  need([o.center.x, o.center.y, o.center.roll].every(Number.isFinite), 'camera.center');
  need(o.deviceId === undefined || (typeof o.deviceId === 'string' && o.deviceId !== ''), 'camera.deviceId');
  return o;
}

// An error in a listener belongs to the page. It is reported there and does not stop the pointer
const report = error => {
  if (typeof reportError === 'function') reportError(error);
  else
    queueMicrotask(() => {
      throw error;
    });
};

// The canvas should fill the screen. Positions are in CSS pixels from its top left corner
export function createPointer(options) {
  const set = checked(options),
    { canvas } = set,
    ctx = canvas.getContext('2d'),
    fullscreen = globalThis.matchMedia?.('(display-mode: fullscreen)'),
    camera = new Camera({ deviceId: set.deviceId, exposureMs: set.exposure === 'auto' ? set.exposureMs : 0 }),
    motion = new Motion(set.smoothing),
    brightness = new BrightnessControl(),
    listeners = Object.fromEntries(EVENTS.map(e => [e, new Set()]));
  if (!ctx) throw new TypeError('camera-pointer: the canvas gives no 2D context, it already has another one');
  let state = 'off',
    center = { ...set.center },
    last = null, // latest detection and its layout
    detector = null,
    session = null,
    sessionKey = null, // layout the session has begun with
    starting = null, // promise of a start that is not done yet
    run = 0, // counts starts and stops, so that a start notices when it was stopped
    events = null, // waiting to be delivered, null while nothing is delivered
    checking = false,
    silence = null, // timer that notices when no more images come
    drawnAt = -Infinity, // when the marks were drawn last
    times = [], // when the results of the last second arrived
    ms = 0;

  // Listeners may start and stop the pointer themselves. What happens then is delivered afterwards, so that all listeners see the same order
  function emit(event, value) {
    if (events) {
      events.push([event, value]);
      return;
    }
    events = [[event, value]];
    for (const [name, v] of events)
      for (const f of [...listeners[name]])
        try {
          f(v);
        } catch (e) {
          report(e);
        }
    events = null;
  }
  const size = () => ({ width: canvas.clientWidth || canvas.width, height: canvas.clientHeight || canvas.height }),
    /* In fullscreen the page is as large as the screen, that is right at any zoom. Otherwise some browsers give the size of the screen
       without the zoom, then the lengths in mm are only right at 100% */
    mmPerPixel = () => {
      const { screen, innerWidth, innerHeight } = globalThis,
        full = fullscreen?.matches || globalThis.document?.fullscreenElement;
      return (set.inch * MM_PER_INCH) / (full ? Math.hypot(innerWidth, innerHeight) : Math.hypot(screen.width, screen.height));
    },
    exposure = () => (set.exposure === 'fixed' ? 'fixed' : camera.exposure),
    markLevel = () => (exposure() === 'fixed' ? 1 : brightness.level),
    setState = next => {
      if (next === state) return;
      state = next;
      emit('state', state);
    };
  function layout() {
    const { width, height } = size(),
      half = { x: width / 2, y: height / 2 },
      bend = set.curve === null ? null : set.curve === 0 ? 0 : (half.x * mmPerPixel()) / set.curve;
    return {
      marks: layoutMarks(width, height),
      half,
      focal: focalOf(set.fov),
      k1: set.k1,
      bend,
      key: [width, height, set.fov, set.k1, bend].join('|'),
    };
  }
  // The camera is still there but delivers nothing, for example because a switch on it covers the lens
  function onSilence() {
    last = null;
    times = [];
    ms = 0;
    session?.pause();
    setState('none');
    // Without images nothing else would tell that the calibration does not go on
    if (session) emit('calibration', { result: null, ...session.progress });
  }
  function watchSilence() {
    clearTimeout(silence);
    silence = setTimeout(onSilence, CAMERA.silentMs);
    silence.unref?.(); // Node.js, for the tests
  }
  function onImage(image, now) {
    watchSilence();
    const L = layout();
    detector.detect(image, L, now, session !== null || checking, result => onResult(result, L, now));
  }
  // now: when the browser delivered the image, not when the result arrived
  function onResult({ found, state: next, light, glare, bend, ms: took }, L, now) {
    const aim = found && aimOf(found, L, center);
    if (now - drawnAt > BRIGHTNESS.drawnFor * SECOND) brightness.rest(now);
    else brightness.update(next, light, glare, now);
    times = [...times.filter(t => now - t < SECOND), now];
    ms = took;
    last = aim ? { found, L } : null;
    if (aim)
      motion.push(
        [...[aim.x, aim.y, aim.distance].map(v => v * mmPerPixel()), aim.roll, ...placeOf(found.pose).map(v => v * mmPerPixel())],
        now,
      );
    setState(next);
    // The first images of a calibration may still come without the gray image
    if (session && (!found || found.gray)) calibrate(found, aim, L, bend, now);
    if (checking && aim && found.gray) check(found, aim, L);
  }
  // Compares where the dots appear with where they should be
  function check(found, aim, L) {
    const mm = mmPerPixel(),
      { width, height } = size(),
      places = dotPlaces(L.half);
    emit('check', {
      aim: { x: aim.x + L.half.x, y: aim.y + L.half.y },
      dots: dotOffsets(found, L.half, places, dotRadius(width, height)).map((o, i) => ({
        x: places[i].x + L.half.x,
        y: places[i].y + L.half.y,
        off: o && { x: o.x * mm, y: o.y * mm },
      })),
    });
  }
  function calibrate(found, aim, L, bend, now) {
    // Places from before a change of size do not fit to those after it
    if (sessionKey !== null && sessionKey !== L.key) session = new LensSession();
    sessionKey = L.key;
    const { width, height } = size(),
      result = session.add(
        found,
        aim,
        {
          half: L.half,
          bend: L.bend ?? bend,
          radius: dotRadius(width, height),
          mmPerPixel: mmPerPixel(),
          start: { fov: set.fov, k1: set.k1 },
        },
        now,
      );
    if (!result) return emit('calibration', { result: null, ...session.progress });
    const { progress } = session,
      { bend: measured, ...rest } = result;
    session = null;
    if (result.result !== 'ok') return emit('calibration', { ...progress, ...rest });
    const curve = measured > POSE.bendSmall ? (L.half.x * mmPerPixel()) / measured : 0;
    // The three values belong together, a different curve would need a different field of view
    Object.assign(set, { fov: result.fov, k1: result.k1, curve });
    emit('calibration', { ...progress, ...rest, curve });
  }
  function stop() {
    const { progress } = session ?? {};
    run++;
    clearTimeout(silence);
    camera.stop();
    if (detector) detector.end();
    motion.reset();
    last = session = starting = null;
    checking = false;
    times = [];
    ms = 0;
    brightness.reset();
    if (progress) emit('calibration', { ...progress, result: 'stopped' });
    setState('off');
  }
  async function launch() {
    const own = ++run;
    setState('starting');
    // A listener has stopped it again
    if (own !== run) return;
    detector = new Detector();
    try {
      await camera.start(onImage, onEnd, watchSilence);
    } catch (e) {
      stop();
      throw e;
    }
  }
  // The camera was unplugged or its permission withdrawn
  function onEnd() {
    stop();
    emit('ended');
  }

  return {
    get state() {
      return state;
    },
    // From 0 (direct) to 1 (smooth), can change while the pointer runs
    get smoothing() {
      return motion.smoothing;
    },
    set smoothing(v) {
      if (!validSmoothing(v)) throw new RangeError('camera-pointer: invalid smoothing');
      motion.smoothing = v;
    },
    // 'fixed' when the library could set the exposure or it is set outside of the page, otherwise 'auto'
    get exposure() {
      return exposure();
    },
    // Lens in use, worth keeping after a calibration together with curve
    get lens() {
      return { fov: set.fov, k1: set.k1 };
    },
    // Radius of the screen in use in mm, 0 for flat, null while it is estimated
    get curve() {
      return set.curve;
    },
    // Darkest background that keeps an automatic exposure short, null when any will do
    get background() {
      return exposure() === 'fixed' ? null : grayOf(BRIGHTNESS.background);
    },
    // The same as a gray value from 0 to 255
    get backgroundGray() {
      return exposure() === 'fixed' ? null : grayValue(BRIGHTNESS.background);
    },
    // Length of a CSS pixel on the screen in mm, as the pointer uses it
    get mmPerPixel() {
      return mmPerPixel();
    },
    // The video of the camera, for a preview. null while the camera is off
    get video() {
      return camera.video;
    },
    // How well it works at the moment. ms: calculation per image, inWorker: outside of the page,
    // error: mean deviation in image pixels, curve: radius of the screen in mm, 0 for flat. The last two are null while nothing is detected
    get stats() {
      const bend = last && last.found.pose[6];
      return {
        fps: times.length > 1 ? ((times.length - 1) * SECOND) / (times.at(-1) - times[0]) : 0,
        ms,
        inWorker: detector !== null && detector.inWorker,
        error: last && last.found.error,
        curve: last && (bend > POSE.bendSmall ? (last.L.half.x * mmPerPixel()) / bend : 0),
      };
    },
    // Where the marks are in the camera image: for each its outer corner and the ends of both arms, as shares of width and height
    get outlines() {
      if (!last) return null;
      const { found, L } = last,
        { cam } = found,
        project = skewed(projector(found.pose, cam, L.half.x), cam, found.skew || [0, 0]);
      return L.marks.map(m =>
        m.points.map(p => {
          const q = project(p.x, p.y);
          return { x: q.x / (2 * cam.cx), y: q.y / (2 * cam.cy) };
        }),
      );
    },
    // Resolves with the state 'off' when the pointer was stopped or the camera ended meanwhile
    // A call while another start is not done yet shares its result, a call while the pointer runs changes nothing
    start() {
      if (state !== 'off') return starting ?? Promise.resolve();
      let settle;
      const own = new Promise((resolve, reject) => (settle = { resolve, reject })),
        done = () => {
          if (starting === own) starting = null;
        };
      own.then(done, done);
      // Known before the listeners hear of it, they may call start() as well
      starting = own;
      launch().then(settle.resolve, settle.reject);
      return own;
    },
    stop,
    // Call after drawing the own content of each frame. While it is not called, for example in a pause, the marks keep their brightness
    drawMarks() {
      const { width, height } = size();
      drawnAt = performance.now();
      if (session || checking) drawDots(ctx, width, height, markLevel());
      drawMarks(ctx, width, height, markLevel());
    },
    // { x, y } in CSS pixels, roll in degrees, distance in mm, camera: its place { x, y, z } in mm. null while the marks are not detected
    position(now = performance.now()) {
      const p = motion.at(now);
      if (!p) return null;
      const { width, height } = size(),
        mm = mmPerPixel();
      return {
        x: p[0] / mm + width / 2,
        y: p[1] / mm + height / 2,
        roll: -degrees(p[3] - center.roll),
        distance: p[2],
        camera: { x: p[4], y: p[5], z: -p[6] },
      };
    },
    // Set by setCenter(), pass it as camera.center to keep it for the next pointer
    get center() {
      return { ...center };
    },
    // The camera points at the center of the screen: from now on this counts as the center. For cameras that are not mounted exactly straight
    setCenter() {
      if (!last) return false;
      const { found, L } = last,
        p = aimOf(found, L, center),
        q = projector(found.pose, found.cam, L.half.x)(0, 0);
      center = { x: q.x / (2 * found.cam.cx), y: q.y / (2 * found.cam.cy), roll: p.roll };
      motion.reset();
      return true;
    },
    // Starts measuring the lens. Follow it with the event 'calibration'
    calibrate() {
      session = new LensSession();
      sessionKey = null;
    },
    cancelCalibration() {
      session = null;
    },
    // Shows the dots and reports with every image how far each one is off: event 'check' with
    // { aim: { x, y } without smoothing, dots: [{ x, y, off: { x, y } in mm or null }] }
    check(on = true) {
      checking = on;
    },
    // Returns a function that removes the listener
    on(event, listener) {
      if (!EVENTS.includes(event)) throw new RangeError(`camera-pointer: unknown event ${event}`);
      if (typeof listener !== 'function') throw new TypeError('camera-pointer: listener is not a function');
      listeners[event].add(listener);
      return () => {
        listeners[event].delete(listener);
      };
    },
  };
}
