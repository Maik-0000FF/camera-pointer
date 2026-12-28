// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { LENS, SECOND } from '../config.js';
import { standAngle, viewAngle } from '../pose/geometry.js';
import { dotPlaces, findDot } from './dots.js';
import { calibrateLens } from './lens.js';

export const SIDES = ['left', 'right', 'above', 'below'];

// The side the camera stands on, null when it is almost in front of the center
export function sideOf([across, up]) {
  if (Math.max(Math.abs(across), Math.abs(up)) < LENS.side) return null;
  return Math.abs(across) > Math.abs(up) ? (across > 0 ? 'left' : 'right') : up > 0 ? 'above' : 'below';
}

/* Collects images from different directions until the lens can be calculated.
   An image counts when
     the camera is almost at rest,
     its direction differs from all images so far by at least minStep,
     enough dots are visible.
   It ends with minFrames images and minSide images from every side */
export class LensSession {
  constructor() {
    this.frames = [];
    this.sides = Object.fromEntries(SIDES.map(s => [s, 0]));
    this.side = null; // where the camera stands now
    this.last = null;
  }
  // The camera is not seen any more
  pause() {
    this.side = this.last = null;
  }
  // Sides that still need images
  get missing() {
    return SIDES.filter(s => this.sides[s] < LENS.minSide);
  }
  get progress() {
    return { frames: this.frames.length, needed: LENS.minFrames, sides: { ...this.sides }, missing: this.missing, side: this.side };
  }
  // found: result of the detection, aim: the point aimed at. now in ms. Returns the result of calibrateLens once there is enough
  add(found, aim, { half, bend, radius, mmPerPixel, start }, now) {
    const before = this.last;
    this.last = found && aim ? { x: aim.x, y: aim.y, at: now } : null;
    this.side = found ? sideOf(standAngle(found.pose)) : null;
    if (!before || !this.last) return null;
    const speed = (Math.hypot(aim.x - before.x, aim.y - before.y) * mmPerPixel) / ((now - before.at) / SECOND);
    if (!(speed <= LENS.maxSpeed)) return null;
    const view = viewAngle(found.pose);
    if (this.frames.some(f => Math.hypot(f.view[0] - view[0], f.view[1] - view[1]) < LENS.minStep)) return null;
    const pairs = dotPlaces(half)
      .map(m => ({ m, s: findDot(found, half, m, radius) }))
      .filter(p => p.s);
    if (pairs.length < LENS.minDots) return null;
    this.frames.push({ pose: found.pose, pairs, view });
    if (this.side) this.sides[this.side]++;
    if (this.frames.length < LENS.minFrames || this.missing.length) return null;
    return calibrateLens(this.frames, half.x, bend, found.cam.cx * 2, found.cam.cy * 2, start);
  }
}
