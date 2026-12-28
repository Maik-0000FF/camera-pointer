// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

// Checked twice: the compiler compares the use below with the types, running it compares the types with the real interface
import { test } from 'node:test';
import { DOT_RADIUS, LENS, MARKS, VERSION, createPointer } from '../src/index.js';
import type { Center, Lens, Pointer, PointerEvents, PointerState } from '../src/index.js';

const MEMBERS: Record<keyof Pointer, true> = {
  state: true,
  smoothing: true,
  exposure: true,
  lens: true,
  curve: true,
  background: true,
  backgroundGray: true,
  mmPerPixel: true,
  video: true,
  stats: true,
  outlines: true,
  center: true,
  start: true,
  stop: true,
  drawMarks: true,
  position: true,
  setCenter: true,
  calibrate: true,
  cancelCalibration: true,
  check: true,
  on: true,
};
const EVENTS: Record<keyof PointerEvents, true> = { state: true, ended: true, calibration: true, check: true };

const canvas = { getContext: () => ({}) } as unknown as HTMLCanvasElement,
  same = (a: string[], b: string[]) => {
    if (a.sort().join() !== b.sort().join()) throw new Error(`types: ${b.join()}\nreal:  ${a.join()}`);
  };

test('types: the same members and events as the real pointer', () => {
  const pointer = createPointer({ canvas, screen: { inch: 27 } });
  same(Object.keys(pointer), Object.keys(MEMBERS));
  for (const event of Object.keys(EVENTS) as (keyof PointerEvents)[]) pointer.on(event, () => {})();
  if (!(LENS.minFrames > 0 && LENS.minSide > 0 && LENS.fov.length === 2)) throw new Error('LENS');
  if (![MARKS.inset, MARKS.band, MARKS.arm].every(v => v > 0 && v < 1)) throw new Error('MARKS');
  if (!(DOT_RADIUS > 0 && DOT_RADIUS < 1)) throw new Error('DOT_RADIUS');
  if (VERSION.length === 0) throw new Error('VERSION');
});

// Only compiled, never called
export async function use(): Promise<void> {
  const pointer = createPointer({
    canvas,
    screen: { inch: 32, curve: null },
    camera: { fov: 69, exposure: 'fixed', center: { x: 0.5, y: 0.5, roll: 0 }, deviceId: 'id' },
    smoothing: 0.5,
  });
  await pointer.start();
  const aim = pointer.position(),
    state: PointerState = pointer.state,
    kept: [Lens, Center] = [pointer.lens, pointer.center];
  if (aim) console.log(aim.x, aim.y, aim.roll, aim.distance, aim.camera.z, state, kept);
  const off: () => void = pointer.on('calibration', e => {
    if (e.result === null) console.log(e.missing.join(), e.sides.left);
    else if (e.result === 'ok') console.log(e.fov, e.curve);
    // @ts-expect-error a failed measurement has no field of view
    else if (e.result === 'failed') console.log(e.fov);
  });
  off();
  pointer.on('check', ({ dots }) => dots.map(d => d.off?.x));
  // @ts-expect-error unknown event
  pointer.on('click', () => {});
  // @ts-expect-error read only
  pointer.state = 'ok';
  // @ts-expect-error the diagonal is needed
  createPointer({ canvas, screen: {} });
}
