// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { CAMERA } from '../config.js';
import { exposureOf, fixExposure, restoreExposure } from './exposure.js';
import { pixelReader } from './pixels.js';

const stopTracks = stream => stream.getTracks().forEach(t => t.stop());

/* Resolves once every camera of the page that was stopped has its exposure back and is off, null when there is none.
   Shared by all cameras, because the next start may come from another pointer.
   What start() would do without waiting for it          Consequence
   read the short time as the setting of the camera      the setting it had before is lost
   fix the exposure before the setting back arrives      'fixed' is reported while the camera controls the exposure
   Both can still happen with a camera that takes longer than CAMERA.restoreMs, and when the next pointer starts before the old one stops */
let releasing = null;

// The camera: stream, exposure and the pixels of each new image. Nothing is stored and nothing leaves the page
export class Camera {
  constructor({ deviceId, exposureMs = CAMERA.exposureMs } = {}) {
    this.deviceId = deviceId;
    this.exposureMs = exposureMs;
    this.video = this.stream = this.read = null;
    this.exposure = 'auto'; // 'fixed' once the page controls it
    this.before = null; // exposure to set back, null while it is untouched
    this.run = 0;
  }
  /* onImage(image, now) is called for every new image. image.pixels() reads it at once, which blocks the page for some milliseconds,
     image.bitmap() returns a promise of an ImageBitmap that a worker can read instead.
     onOpen() is called once the camera is on and its first image is awaited.
     Situation                                               start()      Afterwards
     camera delivers                                         resolves     onImage for every image
     no camera, no permission, video does not play           rejects      camera off
     camera is on but delivers no image                      may wait     camera on, onOpen was called
     camera does not answer to the exposure setting          resolves     as usual, after CAMERA.fixMs, see fix()
     stop() before start() is done                           resolves     camera off, also when a later step fails
     stop() and a new start() while the first one waits      resolves     only the camera of the new start is on
     start() right after stop()                              resolves     as usual, at most CAMERA.restoreMs after the last stop()
     camera unplugged or permission withdrawn, also while    resolves     camera off, onEnd once
     it starts */
  async start(onImage, onEnd = () => {}, onOpen = () => {}) {
    const run = ++this.run,
      current = () => run === this.run;
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw Object.assign(new Error('camera-pointer: the browser gives no camera, the page needs https or localhost'), {
          name: 'NotSupportedError',
        });
      // Another pointer may stop in the meantime
      while (releasing) await releasing;
      if (!current()) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: CAMERA.width },
          height: { ideal: CAMERA.height },
          frameRate: { ideal: CAMERA.fps },
          ...(this.deviceId ? { deviceId: { exact: this.deviceId } } : {}),
        },
      });
      // Kept out of this.stream, which may already belong to a newer start
      if (!current()) {
        stopTracks(stream);
        return;
      }
      this.stream = stream;
      const [track] = stream.getVideoTracks();
      track.addEventListener('ended', () => {
        if (!current()) return;
        this.stop();
        onEnd();
      });
      if (this.exposureMs) {
        this.before = exposureOf(track, this.exposureMs);
        await this.fix(track, current);
        if (!current()) return;
      }
      const v = (this.video = document.createElement('video'));
      v.muted = v.playsInline = true;
      v.srcObject = stream;
      // Browsers signal new images reliably only for videos that are part of the page
      v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none';
      document.body.append(v);
      // Browsers may wait for the first image in play()
      onOpen();
      await v.play();
      if (current()) this.watch(run, onImage);
    } catch (e) {
      if (!current()) return;
      this.stop();
      throw e;
    }
  }
  /* Fixes the exposure, but waits for CAMERA.fixMs at most. current: false once the camera was stopped
     The camera answers                 exposure                              stop() sets it back, trying for CAMERA.restoreMs at most
     in time, fixed                     'fixed'                               yes
     in time, refused or unsupported    'auto'                                no, fixExposure has done it
     too late, fixed                    'auto' at first, then 'fixed'         yes
     too late, refused                  'auto'                                until the answer, afterwards no, as above
     never                              'auto'                                yes, it may still have taken the setting
     after stop()                       'auto', a new start is not touched    has tried it already */
  async fix(track, current) {
    let limit;
    const late = new Promise(done => (limit = setTimeout(done, CAMERA.fixMs))),
      fixed = fixExposure(track, this.exposureMs, current).then(({ result }) => {
        if (!current()) return;
        this.exposure = result === 'fixed' ? 'fixed' : 'auto';
        if (result !== 'fixed') this.before = null;
      });
    try {
      await Promise.race([fixed, late]);
    } finally {
      clearTimeout(limit);
    }
  }
  watch(run, onImage) {
    const v = this.video,
      next = () => {
        if (run !== this.run) return;
        this.watch(run, onImage);
        onImage(this, performance.now());
      };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(next);
    else {
      // Older browsers: look for a new image before each repaint
      const seen = v.currentTime,
        look = () => (run !== this.run ? undefined : v.currentTime === seen ? requestAnimationFrame(look) : next());
      requestAnimationFrame(look);
    }
  }
  pixels() {
    this.read ??= pixelReader(() => document.createElement('canvas'));
    return this.read(this.video, this.video.videoWidth, this.video.videoHeight);
  }
  bitmap() {
    return createImageBitmap(this.video);
  }
  stop() {
    this.run++;
    this.release();
  }
  // Gives the camera back the exposure it had
  async restore() {
    const { stream, before } = this;
    if (stream && before) await restoreExposure(stream.getVideoTracks()[0], before);
  }
  release() {
    const { stream } = this;
    if (stream && this.before) {
      // A camera that is off takes no settings, so it stays on for this moment. Its images are not read any more
      const late = new Promise(done => setTimeout(done, CAMERA.restoreMs));
      const off = Promise.race([this.restore(), late]).then(() => stopTracks(stream)),
        all = Promise.all([releasing, off]).then(() => {
          if (releasing === all) releasing = null;
        });
      releasing = all;
    } else if (stream) stopTracks(stream);
    if (this.video) this.video.remove();
    this.stream = this.video = this.before = null;
    this.exposure = 'auto';
  }
}
