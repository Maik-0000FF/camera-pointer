// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { LENS, POSE, REFERENCE_WIDTH, SOLVE } from '../config.js';
import { NO_SKEW, projector, radians, skewed, viewAngle } from '../pose/geometry.js';
import { minimize, pointResiduals, solvePose } from '../pose/solve.js';

// Focal length per image width for a horizontal field of view in degrees
export const focalOf = fov => 0.5 / Math.tan(radians(fov) / 2);

// Largest difference between two directions of view in degrees
export function viewSpread(poses) {
  const all = poses.map(viewAngle);
  return Math.max(0, ...all.flatMap(a => all.map(b => Math.hypot(a[0] - b[0], a[1] - b[1]))));
}

/* Field of view and distortion of the lens, and the curve of the screen, from dots seen from different directions.
   Input                                          result
   fewer than minFrames images                    few
   all directions alike                           flat, field of view and distance cannot be told apart
   the equations break down or hit a limit        failed
   the dots do not fit the model                  poor
   the field of view stays uncertain              vague
   otherwise                                      ok with fov, k1, bend and sigma, the uncertainty of fov in degrees
   A wrong curve shifts the field of view by several degrees and still fits well. On a curved screen it is therefore estimated too,
   on a flat one (bend 0) it stays flat
   frames: [{ pose, pairs: [{ m: screen point, s: image point }] }], w, h: size of the image, bend: known or likely curve,
   start: { fov, k1 } */
export function calibrateLens(frames, halfWidth, bend, w, h, start) {
  const free = bend === 0 ? [0, 1] : [0, 1, 2];
  if (frames.length < LENS.minFrames) return { result: 'few' };
  if (viewSpread(frames.map(f => f.pose)) < LENS.minSpread) return { result: 'flat' };
  const camOf = ([fov, k1]) => ({ f: focalOf(fov) * w, cx: w / 2, cy: h / 2, k1 });
  let broken;
  // For each attempt the best pose of every image. What still deviates is due to the lens
  const errors = values => {
    const cam = camOf(values),
      curve = values[2];
    return frames.flatMap(({ pose, pairs }) => {
      const residuals = pointResiduals(pairs),
        fit = solvePose(residuals, { halfWidth, cam, start: pose, bend: curve, rounds: LENS.poseRounds, skew: NO_SKEW });
      if (fit) return residuals(skewed(projector(fit.pose, cam, halfWidth), cam, fit.skew));
      broken = true;
      return pairs.flatMap(() => [LENS.maxError * SOLVE.brokenError, LENS.maxError * SOLVE.brokenError]);
    });
  };
  const fit = minimize(
    errors,
    [start.fov, start.k1, bend],
    [SOLVE.fov, SOLVE.k1, SOLVE.bend],
    free,
    LENS.rounds,
    v => (v[2] = Math.min(POSE.bendMax, Math.max(0, v[2]))),
  );
  // A failed attempt on the way does not matter, only the result has to work for every image
  broken = false;
  if (fit) errors(fit.values);
  if (!fit || broken) return { result: 'failed' };
  const [fov, k1, curve] = fit.values,
    { error } = fit;
  if (!(fov > LENS.fov[0] && fov < LENS.fov[1] && Math.abs(k1) < LENS.k1Max)) return { result: 'failed' };
  if (error > (LENS.maxError * w) / REFERENCE_WIDTH) return { result: 'poor', error };
  const sigma = uncertainty(errors, fit.values, free, free.length + frames.length * 8); // unknown: these values, and pose and skew of every image
  return { result: sigma < LENS.maxSigma ? 'ok' : 'vague', fov, k1, bend: curve, sigma, error };
}

// Standard deviation of the first free value, from how strongly the deviations react to each of them
function uncertainty(errors, values, free, unknowns) {
  const at = errors(values),
    slopes = free.map(i => errors(values.map((v, j) => (j === i ? v + SOLVE.probe[i] : v))).map((v, n) => (v - at[n]) / SOLVE.probe[i])),
    dot = (x, y) => x.reduce((sum, v, i) => sum + v * y[i], 0),
    variance = dot(at, at) / Math.max(1, at.length - unknowns),
    // What remains of the first slope when the others explain as much of it as they can
    others = [];
  for (const s of slopes.slice(1)) others.push(others.reduce((r, o) => r.map((v, i) => v - (dot(r, o) / dot(o, o)) * o[i]), s));
  const own = others.reduce((r, o) => r.map((v, i) => v - (dot(r, o) / dot(o, o)) * o[i]), slopes[0]);
  return Math.sqrt(variance / dot(own, own));
}
