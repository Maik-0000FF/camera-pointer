// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

// The browser counts exposure times in steps of 0.1 ms
const STEPS_PER_MS = 10,
  AUTOMATIC = 'continuous',
  MANUAL = 'manual',
  ROUNDING = 2; // steps, cameras round the time a little

// The time to set in steps: the wanted one, or the nearest the camera allows
const timeFor = (range, ms) => Math.min(range.max, Math.max(range.min, ms * STEPS_PER_MS)),
  // Cameras with coarse steps are further off
  isTime = (range, time, set) => Math.abs(time - set) <= Math.max(ROUNDING, range.step || 0);

/* What the camera should get back later, for restoreExposure. ms: the time this library is about to set
   Camera now                                          Result
   automatic, or manual with another time              as it is
   manual with the time that would be set, that is     automatic: a page was closed without stop() and left it behind.
   ms or the nearest allowed time, within its          Whoever sets this time by hand uses the option 'fixed', then nothing is touched
   rounding or one step of the camera, automatic
   possible
   the same, automatic not possible                    as it is
   manual, the camera tells no range of times          as it is, this library cannot have set it
   browser does not tell the mode, but this library    automatic, if the camera offers it. Otherwise the short time would stay
   can set it
   browser does not tell the mode, otherwise           null */
export function exposureOf(track, ms) {
  const { exposureMode, exposureTime } = track.getSettings ? track.getSettings() : {},
    { exposureMode: modes = [], exposureTime: range } = (track.getCapabilities && track.getCapabilities()) || {};
  if (!exposureMode) return range && modes.includes(MANUAL) && modes.includes(AUTOMATIC) ? { exposureMode: AUTOMATIC } : null;
  const left = exposureMode === MANUAL && range && isTime(range, exposureTime, timeFor(range, ms)) && modes.includes(AUTOMATIC);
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
    await track.applyConstraints({ advanced: [{ exposureMode, ...(exposureMode === MANUAL && exposureTime ? { exposureTime } : {}) }] });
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
   applied, also when the camera rounds it a little        fixed, ms: the actual time */
export async function fixExposure(track, ms, wanted = () => true) {
  const can = track.getCapabilities ? track.getCapabilities() : {},
    range = can.exposureTime;
  if (!can.exposureMode || !can.exposureMode.includes(MANUAL) || !range) return { result: 'unsupported' };
  const before = exposureOf(track, ms),
    refused = async () => {
      if (wanted()) await restoreExposure(track, before);
      return { result: 'refused' };
    };
  const time = timeFor(range, ms);
  try {
    // First the mode, then the time: some browsers ignore the time when both come at once
    await track.applyConstraints({ advanced: [{ exposureMode: MANUAL }] });
    if (!wanted()) return refused();
    await track.applyConstraints({ advanced: [{ exposureMode: MANUAL, exposureTime: time }] });
  } catch {
    return refused();
  }
  const now = track.getSettings(),
    applied = now.exposureMode === MANUAL && isTime(range, now.exposureTime, time);
  return applied ? { result: 'fixed', ms: now.exposureTime / STEPS_PER_MS } : refused();
}
