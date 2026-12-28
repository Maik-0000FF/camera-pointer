// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { BRIGHTNESS, SECOND } from '../config.js';

/* While the camera controls the exposure, white marks bleed in front of dark content. They are then drawn darker.
   State of the detection              Marks in the camera image    Step
   ok                                  below low                    one brighter
   ok for calmFor s                    otherwise                    one brighter, marks should be as bright as possible
   ok, next step is avoided            from low on                  stays
   ok, not that long yet               from low on, also bleeding   stays
   lost                                bright or much glare         one darker after lostFor s, the old step is avoided for avoidFor s,
                                                                    from the bottom it starts at the top again, without avoiding
   lost                                otherwise                    one brighter after lostFor s, from the top it starts at the bottom again
   marks not drawn, for example in a pause       any                          stays, see rest
   At most one step every waitFor s, the camera needs time to adapt. level: share of the full luminance */
export class BrightnessControl {
  constructor() {
    this.reset();
  }
  reset() {
    this.step = 0;
    this.changedAt = this.okAt = -Infinity;
    this.okSince = null;
    this.avoidUntil = BRIGHTNESS.levels.map(() => -Infinity);
  }
  get level() {
    return BRIGHTNESS.levels[this.step];
  }
  // Marks that are not drawn cannot be found: keep the level, and count the time without them anew. now in ms
  rest(now) {
    this.okAt = now / SECOND;
    this.okSince = null;
  }
  // now in ms
  update(state, light, glare, now) {
    const K = BRIGHTNESS,
      last = K.levels.length - 1,
      s = now / SECOND;
    let next = this.step;
    if (this.okAt === -Infinity) this.okAt = s;
    if (state === 'ok') {
      this.okAt = s;
      if (this.okSince === null) this.okSince = s;
      const dim = light !== null && light < K.low,
        calm = s - Math.max(this.okSince, this.changedAt) > K.calmFor;
      if (this.step > 0 && (dim || (calm && s > this.avoidUntil[this.step - 1]))) next--;
    } else {
      this.okSince = null;
      if (s - this.okAt > K.lostFor) {
        if (state === 'bright' || glare > K.glare) next = next === last ? 0 : next + 1;
        else next = next === 0 ? last : next - 1;
      }
    }
    if (next === this.step || s - this.changedAt <= K.waitFor) return;
    if (state !== 'ok' && next === this.step + 1) this.avoidUntil[this.step] = s + K.avoidFor;
    this.step = next;
    this.changedAt = s;
  }
}
// Screens work with a gamma curve: luminance from 0 to 1 as a gray value from 0 to 255
export const grayValue = level => Math.round(255 * level ** (1 / BRIGHTNESS.gamma));
// The same as a color
export function grayOf(level) {
  const v = grayValue(level);
  return `rgb(${v}, ${v}, ${v})`;
}
