// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { WORKER } from '../config.js';
import { answer } from './answer.js';
import { MarkFinder } from './finder.js';
import { spawnWorker } from './spawn.js';

/* Runs the detection in a worker, or in the page when there is none.
   Situation                                      Where the next image is evaluated
   worker answers                                 worker
   the browser cannot start a worker              page
   the worker reports an error                    page, from now on
   no answer for stallMs, firstMs at the start    page, from now on, the worker is ended
   the page itself was blocked meanwhile          worker, it gets the time once more
   image while the worker is still busy           nowhere, it is skipped
   image after end()                              nowhere, it is skipped
   answer after end()                             ignored

   Who reads the pixels, which takes several milliseconds?
   worker, browser can hand over bitmaps          worker
   worker, no bitmaps or handing over fails       page
   no worker                                      page */
const bitmapsWork = () => typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function';

export class Detector {
  constructor(spawn = spawnWorker, bitmaps = bitmapsWork()) {
    this.bitmaps = bitmaps;
    this.id = 0;
    this.pending = null; // { id, sentAt, done }
    this.finder = null; // only for the page
    this.askedAt = -Infinity; // last call of detect
    this.answered = false;
    this.ended = false;
    try {
      this.worker = spawn();
      this.worker.onmessage = ({ data }) => this.receive(data);
      this.worker.onerror = () => this.fallBack();
    } catch {
      this.fallBack();
    }
  }
  get inWorker() {
    return this.worker !== null;
  }
  // source: { pixels(), bitmap() }, see Camera. now in ms. done(result) follows at once or later
  detect(source, layout, now, wantGray, done) {
    if (this.ended) return;
    const pause = now - this.askedAt;
    this.askedAt = now;
    if (this.pending) {
      // No image for long means that the page stood still. The answer may be waiting behind this call
      if (pause >= WORKER.stallMs) this.pending.sentAt = now;
      if (now - this.pending.sentAt < (this.answered ? WORKER.stallMs : WORKER.firstMs)) return;
      this.fallBack();
    }
    if (!this.worker) {
      done(answer(this.finder, source.pixels(), layout, now, wantGray));
      return;
    }
    const id = ++this.id,
      rest = { id, layout, now, wantGray };
    this.pending = { id, sentAt: now, done };
    if (!this.bitmaps) {
      try {
        this.sendPixels(source, rest);
      } catch {
        this.fallBack();
      }
      return;
    }
    const sent = source.bitmap().then(
      bitmap => {
        // Meanwhile the worker may be gone or the image forgotten
        if (this.worker && this.pending?.id === id) this.worker.postMessage({ ...rest, bitmap }, [bitmap]);
        else bitmap.close();
      },
      () => {
        this.bitmaps = false;
        if (this.worker && this.pending?.id === id) this.sendPixels(source, rest);
      },
    );
    // The image cannot be handed over at all
    sent.catch(() => this.fallBack());
  }
  sendPixels(source, rest) {
    const image = source.pixels();
    this.worker.postMessage({ ...rest, image }, [image.data.buffer]);
  }
  receive({ id, result }) {
    if (!this.pending || id !== this.pending.id) return;
    const { done } = this.pending;
    this.answered = true;
    this.pending = null;
    done(result);
  }
  fallBack() {
    if (this.worker) this.worker.terminate();
    this.worker = this.pending = null;
    this.finder = new MarkFinder();
  }
  end() {
    this.ended = true;
    if (this.worker) this.worker.terminate();
    this.worker = this.pending = null;
  }
}
