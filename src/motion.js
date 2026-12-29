// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { MOTION, SECOND } from './config.js';

// One euro filter: smooths a resting value and gives way when it moves fast
class Smooth {
  constructor() {
    this.x = null;
    this.v = 0;
  }
  step(x, dt, speedCutoff) {
    if (this.x === null || !(dt > 0)) {
      this.x = this.raw = x;
      this.v = 0;
      return;
    }
    const share = cutoff => 1 - Math.exp(-2 * Math.PI * cutoff * dt);
    this.v += ((x - this.raw) / dt - this.v) * share(speedCutoff);
    this.raw = x;
    this.x += (x - this.x) * share(MOTION.cutoff + MOTION.beta * Math.abs(this.v));
  }
}
// Values between direct and smooth. Rates are blended by their ratio, the lead in equal steps
function blend(amount) {
  const { direct: a, smooth: b } = MOTION,
    rate = key => a[key] * (b[key] / a[key]) ** amount;
  return { spring: rate('spring'), speedCutoff: rate('speedCutoff'), lead: a.lead + (b.lead - a.lead) * amount };
}

/* Turns the values of single camera images into a steady movement between them.
   Lengths are in mm. push: values of a new image, at: values for a repaint, null when the last image is too old. Times in ms */
export class Motion {
  constructor(amount = MOTION.smoothing) {
    this.smoothing = amount;
    this.reset();
  }
  // From 0 (direct) to 1 (smooth), can change at any time
  get smoothing() {
    return this.amount;
  }
  set smoothing(amount) {
    this.amount = amount;
    this.set = blend(amount);
  }
  reset() {
    this.filters = this.pos = this.vel = null;
    this.seenAt = this.drawnAt = -Infinity;
  }
  visible(now) {
    return now - this.seenAt < MOTION.lostAfter * SECOND;
  }
  push(values, now) {
    if (!this.filters || !this.visible(now)) {
      this.filters = values.map(() => new Smooth());
      this.pos = null;
    }
    const dt = (now - this.seenAt) / SECOND;
    values.forEach((v, i) => this.filters[i].step(v, dt, this.set.speedCutoff));
    this.seenAt = now;
  }
  at(now) {
    if (!this.filters || !this.visible(now)) return null;
    const { spring, lead } = this.set,
      age = Math.max(0, now - this.seenAt) / SECOND,
      predicting = age < MOTION.leadSpan,
      ahead = lead + Math.min(age, MOTION.leadSpan),
      goal = this.filters.map(f => f.x + f.v * ahead),
      speed = this.filters.map(f => (predicting ? f.v : 0));
    if (!this.pos) {
      this.pos = goal;
      this.vel = speed;
      this.drawnAt = now;
      return this.pos;
    }
    const dt = Math.max(0, now - this.drawnAt) / SECOND,
      decay = Math.exp(-spring * dt);
    this.drawnAt = now;
    // Critically damped spring towards a goal that moves on with its own speed
    this.pos = this.pos.map((p, i) => {
      const x = p - (goal[i] - speed[i] * dt),
        v = this.vel[i] - speed[i],
        c = (v + spring * x) * dt;
      this.vel[i] = (v - spring * c) * decay + speed[i];
      return goal[i] + (x + c) * decay;
    });
    return this.pos;
  }
}
