// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

// Runs the detection outside of the page, so that long calculations do not stop its drawing
import { pixelReader } from './camera/pixels.js';
import { answer } from './detect/answer.js';
import { MarkFinder } from './detect/finder.js';

const finder = new MarkFinder(),
  read = pixelReader(() => new OffscreenCanvas(1, 1));
// The image comes as pixels or as a bitmap that is read here
self.onmessage = ({ data: { id, image, bitmap, layout, now, wantGray } }) => {
  if (bitmap) {
    image = read(bitmap, bitmap.width, bitmap.height);
    bitmap.close();
  }
  const result = answer(finder, image, layout, now, wantGray);
  self.postMessage({ id, result }, result.found?.gray ? [result.found.gray.buffer] : []);
};
