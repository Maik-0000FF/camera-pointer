// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

// The browser counts exposure times in steps of 0.1 ms
const STEPS_PER_MS = 10,
  AUTOMATIC = 'continuous',
  LEFT_STEPS = 2; // cameras round the time a little

/* What the camera should get back later, for restoreExposure. ms: the time this library is about to set
   Camera now                                          Result
   automatic, or manual with another time              as it is
   manual with exactly this time, automatic possible   automatic: a page was closed without stop() and left it behind.
                                                       Whoever sets this time by hand uses the option 'fixed', then nothing is touched
   browser does not tell                               null */
export function exposureOf(track, ms) {
  const { exposureMode, exposureTime } = track.getSettings ? track.getSettings() : {},
    modes = (track.getCapabilities && track.getCapabilities().exposureMode) || [];
  if (!exposureMode) return null;
  const left = exposureMode === 'manual' && Math.abs(exposureTime - ms * STEPS_PER_MS) <= LEFT_STEPS && modes.includes(AUTOMATIC);
  return left ? { exposureMode: AUTOMATIC } : { exposureMode, exposureTime };
}
/* Cameras keep their settings after the page is gone, and the next program would get a dark picture. So they are set back.
   Exposure before        What is set
   automatic              the mode, the camera then finds its own time
   manual                 the mode and the time
   unknown                nothing
   setting fails          nothing more, the camera may be unplugged */
export async function restoreExposure(track, before) {
  if (!before) return;
  const { exposureMode, exposureTime } = before;
  try {
    await track.applyConstraints({ advanced: [{ exposureMode, ...(exposureMode === 'manual' && exposureTime ? { exposureTime } : {}) }] });
  } catch {
    // Nothing left to do
  }
}

/* Fixes the exposure time where the browser allows it. wanted: asked between the steps, false when the camera was stopped meanwhile
   Situation                                               result
   browser or camera does not know exposure modes          unsupported
   camera has no manual mode or no exposure time           unsupported
   time outside of the range of the camera                 nearest allowed time
   setting rejected or not applied                         refused, set back to what it was
   not wanted any more                                     refused, whoever stopped the camera sets it back
   applied                                                 fixed, ms: the actual time */
export async function fixExposure(track, ms, wanted = () => true) {
  const can = track.getCapabilities ? track.getCapabilities() : {},
    range = can.exposureTime;
  if (!can.exposureMode || !can.exposureMode.includes('manual') || !range) return { result: 'unsupported' };
  const before = exposureOf(track, ms),
    refused = async () => {
      if (wanted()) await restoreExposure(track, before);
      return { result: 'refused' };
    };
  const time = Math.min(range.max, Math.max(range.min, ms * STEPS_PER_MS));
  try {
    // First the mode, then the time: some browsers ignore the time when both come at once
    await track.applyConstraints({ advanced: [{ exposureMode: 'manual' }] });
    if (!wanted()) return refused();
    await track.applyConstraints({ advanced: [{ exposureMode: 'manual', exposureTime: time }] });
  } catch {
    return refused();
  }
  const now = track.getSettings(),
    applied = now.exposureMode === 'manual' && Math.abs(now.exposureTime - time) <= Math.max(1, range.step || 1);
  return applied ? { result: 'fixed', ms: now.exposureTime / STEPS_PER_MS } : refused();
}
