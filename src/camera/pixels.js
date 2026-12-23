// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

// Returns a function that reads the pixels { data (RGBA), w, h } of a video or an ImageBitmap. makeCanvas: a canvas of the page or of a worker
export function pixelReader(makeCanvas) {
  let ctx = null;
  return (source, w, h) => {
    if (!ctx || ctx.canvas.width !== w || ctx.canvas.height !== h) {
      const canvas = makeCanvas();
      canvas.width = w;
      canvas.height = h;
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    }
    ctx.drawImage(source, 0, 0);
    return { data: ctx.getImageData(0, 0, w, h).data, w, h };
  };
}
