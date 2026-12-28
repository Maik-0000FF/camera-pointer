// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { POSE, SOLVE } from '../config.js';
import { projector, skewed } from './geometry.js';

/* Damped least squares. Changes the entries of start listed in free until errors(values) is as small as possible.
   scale: typical size of a change per entry, limit: keeps values in their range. null when the equations break down */
export function minimize(errors, start, scale, free, rounds, limit = () => {}) {
  const cost = r => r.reduce((sum, v) => sum + v * v, 0),
    n = free.length;
  let P = [...start],
    r = errors(P),
    c = cost(r),
    damp = SOLVE.damp;
  for (let round = 0; round < rounds; round++) {
    const J = free.map(i => {
        const q = [...P];
        q[i] += scale[i] * SOLVE.step;
        return errors(q).map((v, k) => (v - r[k]) / SOLVE.step);
      }),
      A = J.map((a, i) => [
        ...J.map((b, j) => a.reduce((sum, v, k) => sum + v * b[k], 0) * (i === j ? 1 + damp : 1)),
        -a.reduce((sum, v, k) => sum + v * r[k], 0),
      ]);
    for (let i = 0; i < n; i++) {
      let m = i;
      for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j;
      [A[i], A[m]] = [A[m], A[i]];
      if (!(Math.abs(A[i][i]) > SOLVE.pivotMin)) return null;
      for (let j = 0; j < n; j++)
        if (j !== i) {
          const f = A[j][i] / A[i][i];
          for (let k = i; k <= n; k++) A[j][k] -= f * A[i][k];
        }
    }
    const next = [...P];
    free.forEach((p, i) => (next[p] += (A[i][n] / A[i][i]) * scale[p]));
    limit(next);
    const e = errors(next),
      better = cost(e);
    if (better < c) {
      const gain = c - better;
      P = next;
      r = e;
      c = better;
      damp = Math.max(SOLVE.dampMin, damp / SOLVE.dampLess);
      if (gain < SOLVE.gainMin * (1 + c)) break;
    } else {
      damp *= SOLVE.dampMore;
      if (damp > SOLVE.dampMax) break;
    }
  }
  return { values: P, error: Math.sqrt(c / r.length) };
}

/* The pose that makes residuals(project) as small as possible.
   bend null: estimated as well. skew null: no row skew, otherwise the start value of its estimate. pull: hold at the start pose
   error covers the residuals only */
export function solvePose(residuals, { halfWidth, cam, start, bend, rounds = POSE.rounds, skew = null, pull = 0 }) {
  const { turn } = SOLVE,
    unit = halfWidth * SOLVE.move,
    scale = [turn, turn, turn, unit, unit, unit, SOLVE.bend, SOLVE.skew, SOLVE.skew],
    from = [...start.slice(0, 6), bend === null ? start[6] : bend, ...(skew || [])],
    free = [0, 1, 2, 3, 4, 5, ...(bend === null ? [6] : []), ...(skew ? [7, 8] : [])],
    off = p => {
      const project = projector(p, cam, halfWidth);
      return residuals(skew ? skewed(project, cam, [p[7], p[8]]) : project);
    },
    hold = p => [
      ...(pull ? [0, 1, 2, 3, 4, 5].map(i => (pull * (p[i] - start[i])) / scale[i]) : []),
      ...(skew ? [p[7] * POSE.skewPull, p[8] * POSE.skewPull] : []),
    ],
    fit = minimize(
      p => [...off(p), ...hold(p)],
      from,
      scale,
      free,
      rounds,
      p => (p[6] = Math.min(POSE.bendMax, Math.max(0, p[6]))),
    );
  if (!fit || !fit.values.every(Number.isFinite) || !(fit.values[5] > 0)) return null;
  const r = off(fit.values);
  return {
    pose: fit.values.slice(0, 7),
    skew: skew ? fit.values.slice(7) : null,
    error: Math.sqrt(r.reduce((sum, v) => sum + v * v, 0) / r.length),
  };
}

// Pose from points: pairs [{ m: screen point, s: image point }]
export const pointResiduals = pairs => project =>
  pairs.flatMap(({ m, s }) => {
    const q = project(m.x, m.y);
    return [q.x - s.x, q.y - s.y];
  });
// Pose from edges: the screen point (x, y) should appear r pixels along the normal (nx, ny) from (px, py)
export const edgeResiduals = points => project =>
  points.map(p => {
    const q = project(p.x, p.y);
    return (q.x - p.px) * p.nx + (q.y - p.py) * p.ny - p.r;
  });
