// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { IMAGE, POSE, REFERENCE_WIDTH, SEARCH, TRACK } from '../config.js';
import { distance, lookAt, projector, ratio, rotation, skewed } from '../pose/geometry.js';
import { edgeResiduals, pointResiduals, solvePose } from '../pose/solve.js';
import { EDGES, ENDS, OUTER, edgeOffset, edgePoints } from './edges.js';
import { brightAreas, reduce, sample, toGray } from './image.js';
import { armBoxes } from './layout.js';

const NO_SKEW = [0, 0];
const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];
// Corner, end of the horizontal arm and end of the vertical arm among the outermost points of an area, for each mark
const PLACES = [
  [0, 1, 3],
  [1, 0, 2],
  [2, 3, 1],
  [3, 2, 0],
];

/* Finds the corner marks in consecutive camera images. Works without a page, so it can run in a worker.

   Input                                               Result (state)
   all marks visible, also tilted or from the side     ok
   two or more visible, pose unknown                   ok, the shape of a mark tells its corner
   one visible, pose known not long ago                ok when the mark is whole or its corner is in the image
   one visible, pose never known or forgotten          cut
   mark cut off by the edge of the image               tracking uses the visible part, a search only near a recent pose
   depth or roll jumps                                 rejected while the last pose is fresh
   tilt jumps                                          the same with a single mark, ok with more, they fix the tilt
   image rows shifted by a fast movement               ok, the skew is estimated as well
   curve unknown, three or more marks visible          ok at any usual radius, the bend is estimated first
   curve unknown, fewer marks visible                  ok with a slight bend assumed, the place is less exact.
                                                       A strong curve from close up may need a third mark
   other bright areas                                  rejected, they are no L or do not fit the pose
   only other bright areas                             none
   image gets darker                                   tracking goes on, the threshold for the edges sinks as well
   image gets brighter, or flickers                    tracking goes on, the threshold stays
   empty or dark image                                 dark
   overexposed image                                   bright
   camera rolled by more than about 40 degrees         not supported. Upside down it passes for upright, the marks look the same then */
export class MarkFinder {
  constructor() {
    this.key = '';
    this.state = 'none';
    this.glare = 0;
    this.light = null;
    this.level = 0; // last successful threshold
    this.spin = 0;
    this.reset();
  }
  reset() {
    this.pose = this.older = this.bend = this.skew = null;
    this.guess = null; // bend from the points of a search, until it is measured
    this.lastAt = -Infinity;
    this.white = 255;
    this.fresh = this.recent = false;
  }
  /* image: { data (RGBA), w, h }. now: time in ms
     layout: { marks, half: { x, y }, focal (focal length per image width), k1, bend or null to estimate it, key }
     Returns { pose, skew, error, count, light, gray, cam } or null, see state */
  detect(image, layout, now) {
    const { w, h } = image;
    this.g = toGray(image);
    this.w = w;
    this.h = h;
    this.layout = layout;
    this.cam = { f: layout.focal * w, cx: w / 2, cy: h / 2, k1: layout.k1 || 0 };
    this.unit = w / REFERENCE_WIDTH;
    this.startedAt = performance.now();
    if (layout.key !== this.key) {
      this.reset();
      this.key = layout.key;
    }
    const age = (now - this.lastAt) / 1000,
      known = this.pose !== null && age < POSE.rememberFor;
    this.fresh = known && age < POSE.freshFor;
    this.recent = known && age < POSE.recentFor;
    let hit = null;
    if (this.recent) {
      const ahead = this.older ? this.pose.map((v, i) => (i < 6 ? 2 * v - this.older[i] : v)) : this.pose;
      hit = this.track(ahead, TRACK.reach, this.skewNow()) || (this.older && this.track(this.pose, TRACK.reach, this.skewNow()));
    }
    if (!hit) hit = this.search(known);
    if (!hit) {
      if (!known) this.pose = null;
      this.older = null;
      return null;
    }
    // For the next images, in case this hit has too few marks to measure the bend
    this.guess = hit.pose[6];
    hit = this.learnBend(hit);
    // Only two poses shortly after each other tell a movement
    this.older = this.fresh ? this.pose : null;
    this.pose = hit.pose;
    this.skew = hit.skew;
    this.lastAt = now;
    this.state = 'ok';
    this.light = this.brightness(hit);
    // The camera may change its exposure while the marks are tracked. The threshold only sinks: after a bright image or a reflection
    // it would be too high for the next one. A search sets it anew
    if (this.light !== null) this.white = Math.min(this.white, this.light);
    return { pose: hit.pose, skew: hit.skew, error: hit.error, count: hit.count, light: this.light, gray: this.g, cam: this.cam };
  }
  skewNow() {
    return this.fresh ? this.skew : null;
  }
  late() {
    return performance.now() - this.startedAt > SEARCH.budgetMs;
  }
  bendNow() {
    const { bend } = this.layout;
    return bend ?? this.bend ?? this.guess ?? POSE.bendStart;
  }
  solve(residuals, start, bend, skew, pull = 0) {
    return solvePose(residuals, { halfWidth: this.layout.half.x, cam: this.cam, start, bend, skew, pull });
  }
  project(pose, skew) {
    return skewed(projector(pose, this.cam, this.layout.half.x), this.cam, skew || NO_SKEW);
  }
  // Without a known curve it is estimated from all marks and smoothed
  learnBend(hit) {
    if (this.layout.bend !== null || hit.count < POSE.bendMarks) return hit;
    const residuals = edgeResiduals(hit.points),
      free = this.solve(residuals, hit.pose, null, hit.skew, POSE.pull);
    if (!free) return hit;
    this.bend = this.bend === null ? free.pose[6] : this.bend + (free.pose[6] - this.bend) * POSE.bendRate;
    const fit = this.solve(residuals, free.pose, this.bend, hit.skew, POSE.pull);
    return fit ? { ...hit, ...fit } : hit;
  }
  // Brightness of the marks in the image, measured in the middle of their arms
  brightness({ pose, skew }) {
    const project = this.project(pose, skew),
      seen = this.layout.marks
        .flatMap(m => armBoxes(m))
        .map(b => project(b.x, b.y))
        .map(p => sample(this.g, this.w, this.h, p.x, p.y))
        .filter(v => !Number.isNaN(v));
    return seen.length ? median(seen) : null;
  }

  // Measures the edges around the expected pose with shorter and shorter distances. null when the result is not convincing
  track(guess, reaches, skew) {
    const { marks, half } = this.layout,
      { g, w, h } = this,
      all = edgePoints(marks),
      step = half.x * 0.02,
      band = marks[0].band,
      groups = marks.length * EDGES,
      inImage = p => p.x > TRACK.border && p.y > TRACK.border && p.x < w - TRACK.border - 1 && p.y < h - TRACK.border - 1;
    let fit = { pose: guess, skew },
      points = [],
      inside = [];
    for (const [pass, distanceNow] of reaches.entries()) {
      const project = this.project(fit.pose, fit.skew),
        seen = Array.from({ length: groups }, () => []),
        reach = distanceNow * this.unit;
      inside = new Array(groups).fill(0);
      for (const s of all) {
        // While tracking, the ends count from the second pass on, before that they may be too far away
        if (s.end && !pass && reaches === TRACK.reach) continue;
        const a = project(s.x, s.y);
        if (!inImage(a)) continue;
        const o = project(s.x + s.ox * step, s.y + s.oy * step),
          b = project(s.x - s.ox * band, s.y - s.oy * band),
          l = distance(a, o),
          nx = (o.x - a.x) / l,
          ny = (o.y - a.y) / l;
        inside[s.group]++;
        const r = edgeOffset(
          d => sample(g, w, h, a.x + nx * d, a.y + ny * d),
          reach,
          Math.max(2, distance(a, b)),
          this.white * TRACK.white,
          s.end,
        );
        if (r !== null) seen[s.group].push({ x: s.x, y: s.y, px: a.x, py: a.y, nx, ny, r });
      }
      // Drop outliers against the median of their edge, and edges with too few points
      points = seen.map((list, i) => {
        if (!list.length || list.length < Math.min(TRACK.minPoints, inside[i]) || list.length < inside[i] * TRACK.share) return [];
        const middle = median(list.map(p => p.r));
        return list.filter(p => Math.abs(p.r - middle) < Math.max(TRACK.outlierMin, reach * TRACK.outlier));
      });
      if (!OUTER.every(e => points.some((list, i) => i % EDGES === e && list.length))) return null;
      // The skew only shows when upper and lower marks are visible
      const rows = new Set(points.flatMap((list, i) => (list.length ? [marks[Math.floor(i / EDGES)].sy] : [])));
      fit = this.solve(edgeResiduals(points.flat()), fit.pose, this.bendNow(), rows.size > 1 ? fit.skew || NO_SKEW : null, POSE.pull);
      if (!fit) return null;
    }
    /* Which marks count as found?
       both outer edges and every visible end measured     found
       a visible end is missing                            not found: covered, or it is no mark
       whole mark in the image but not found               missing
       At most one mark may be missing for every two found. A single one needs both ends */
    const has = i => points[i].length > 0,
      due = i => inside[i] > 0,
      found = marks.map((_, k) => OUTER.every(e => has(k * EDGES + e)) && ENDS.every(e => !due(k * EDGES + e) || has(k * EDGES + e))),
      count = found.filter(Boolean).length,
      missing = found.filter(
        (f, k) =>
          !f && OUTER.every(e => inside[k * EDGES + e] === TRACK.samples) && ENDS.every(e => inside[k * EDGES + e] === TRACK.ends.length),
      ).length,
      alone = count === 1 && ENDS.every(e => has(found.indexOf(true) * EDGES + e));
    if (fit.error >= POSE.maxError * this.unit || missing > count / 2 || !(count > 1 || alone)) return null;
    if (!this.plausible(fit.pose) || (count === 1 && !this.plausibleAlone(fit))) return null;
    return { ...fit, count, points: points.flat() };
  }
  // Can the camera stand like this? Shortly after the last pose, depth and roll can only change a little
  plausible(pose) {
    if (rotation(pose)[8] < POSE.facing) return false;
    return !this.fresh || (ratio(pose[5], this.pose[5]) < POSE.depthJump && Math.abs(pose[2] - this.pose[2]) < POSE.rollJump);
  }
  // A single mark fixes the pose only weakly
  plausibleAlone({ pose, error }) {
    if (error > POSE.soloError * this.unit) return false;
    return (
      !this.fresh ||
      (ratio(pose[5], this.pose[5]) < POSE.soloDepth && Math.hypot(pose[0] - this.pose[0], pose[1] - this.pose[1]) < POSE.soloTurn)
    );
  }

  // Search in the whole image. Only two thresholds per image, the last good one and one of the others in turn: more would cost camera images
  search(known) {
    const all = IMAGE.thresholds,
      small = reduce(this.g, this.w, this.h);
    this.glare = small.glare;
    this.state = small.state || 'none';
    if (small.state) return null;
    this.white = small.hi;
    this.spin = (this.spin % (all.length - 1)) + 1;
    let most = 0;
    for (const i of [this.level, (this.level + this.spin) % all.length]) {
      const found = this.candidates(small, all[i]),
        hit = this.match(found, known);
      if (hit) {
        this.level = i;
        return hit;
      }
      most = Math.max(most, found.filter(c => !c.edge).length);
    }
    if (most === 1) this.state = 'cut';
    return null;
  }
  // L-shaped bright areas. kind: index of the mark, arm: length of the horizontal arm. With a recent pose also those cut off by the image (edge)
  candidates(small, share) {
    const { marks } = this.layout,
      { ax, ay, band } = marks[0],
      { s, sw, sh, step } = small,
      threshold = small.lo + (small.hi - small.lo) * share,
      project = this.recent ? this.project(this.pose, null) : null,
      // Is the arm from c to p bright? Measured in the middle of its width b, which extends towards o
      lit = (c, p, o, b, probes) => {
        const l = distance(o, c);
        return probes.every(
          t =>
            sample(s, sw, sh, c.x + (p.x - c.x) * t + ((o.x - c.x) / l) * (b / 2), c.y + (p.y - c.y) * t + ((o.y - c.y) / l) * (b / 2)) >=
            threshold * SEARCH.probeLight,
        );
      },
      found = [];
    for (const a of brightAreas(small, threshold, SEARCH.minArea)) {
      if (a.edge && !this.recent) continue;
      PLACES.forEach((place, kind) => {
        let [c, e, f] = place.map(i => a.q[i]);
        if (a.edge) {
          // The ends are not in the image, direction and length of the arms follow from the last pose
          if (c.x < SEARCH.cornerIn || c.y < SEARCH.cornerIn || c.x >= sw - SEARCH.cornerIn || c.y >= sh - SEARCH.cornerIn) return;
          const [corner, across, down] = marks[kind].points.map(p => project(p.x, p.y)),
            to = p => ({ x: c.x + (p.x - corner.x) / step, y: c.y + (p.y - corner.y) / step });
          e = to(across);
          f = to(down);
        }
        const lu = distance(c, e),
          lv = distance(c, f);
        if (!lu || !lv || ratio(lu / lv, ax / ay) > SEARCH.armRatio) return;
        const open = Math.acos(((e.x - c.x) * (f.x - c.x) + (e.y - c.y) * (f.y - c.y)) / (lu * lv)),
          b = Math.max(1, (lu * band) / ax),
          whole = (lu + lv - b) * b;
        if (
          !(open > SEARCH.openMin && open < SEARCH.openMax) ||
          (a.edge ? a.n > whole * SEARCH.areaRatio : ratio(a.n, whole) > SEARCH.areaRatio)
        )
          return;
        // Both arms must be bright. Otherwise the dark diagonal between the ends would pass as the arm of a second mark
        const probes = a.edge ? SEARCH.edgeProbes : SEARCH.probes;
        if (!lit(c, e, f, b, probes) || !lit(c, f, e, b, probes)) return;
        found.push({ kind, edge: a.edge, points: [c, e, f].map(small.up), arm: lu * step });
      });
    }
    return found.sort((a, b) => a.edge - b.edge).slice(0, SEARCH.maxCandidates);
  }
  // Two different marks give a pose without prior knowledge and go first. With a known pose a single one is enough
  match(found, known) {
    const { guess } = this,
      hit = this.combine(found.filter(c => !c.edge));
    // Only a hit confirms what was tried, see detect
    this.guess = guess;
    if (hit || !known) return hit;
    for (const [i, c] of found.slice(0, SEARCH.maxMoves).entries()) {
      if (i && this.late()) return null;
      const moved = this.relocate(c);
      if (moved) return moved;
    }
    return null;
  }
  pairs(c) {
    return this.layout.marks[c.kind].points.map((m, i) => ({ m, s: c.points[i] }));
  }
  // Moves the last pose so that the mark fits, then measures exactly
  relocate(c) {
    const P = [...this.pose],
      [corner, across] = this.layout.marks[c.kind].points,
      place = p => this.project(P, null)(p.x, p.y);
    // After a longer loss the depth may have changed, it follows from the length of the arm
    if (!c.edge && !this.fresh) P[5] *= distance(place(corner), place(across)) / c.arm;
    const R = rotation(P),
      at = place(corner),
      z = R[6] * corner.x + R[7] * corner.y + P[5];
    P[3] += ((c.points[0].x - at.x) * z) / this.cam.f;
    P[4] += ((c.points[0].y - at.y) * z) / this.cam.f;
    // The three points of a whole mark also give the tilt. Starting from the old pose it is unambiguous
    const fit = c.edge ? null : this.solve(pointResiduals(this.pairs(c)), P, this.bendNow(), null);
    return this.track(fit ? fit.pose : P, TRACK.reachFound, null);
  }
  // Pose from two different marks. The others join when they are where the pose expects them
  combine(found) {
    const { marks } = this.layout,
      limit = POSE.maxError * this.unit,
      { guess } = this,
      unknown = this.layout.bend === null && this.bend === null;
    let best = null,
      tries = 0;
    for (const a of found)
      for (const b of found) {
        if (a.kind >= b.kind || ratio(a.arm, b.arm) > SEARCH.armRatio || ++tries > SEARCH.maxPairs) continue;
        // The first pair always runs, otherwise a slow computer would never find anything
        if (tries > 1 && this.late()) return best;
        this.guess = guess;
        const used = [a, b],
          across = marks[a.kind].sy !== marks[b.kind].sy;
        let fit = this.solve(pointResiduals(used.flatMap(c => this.pairs(c))), this.roughPose(a), this.bendNow(), across ? NO_SKEW : null);
        if (!fit || fit.error > limit * 2) continue;
        const project = this.project(fit.pose, fit.skew);
        marks.forEach((m, kind) => {
          if (kind === a.kind || kind === b.kind) return;
          const at = project(m.x, m.y),
            near = found.filter(c => c.kind === kind && distance(c.points[0], at) < a.arm * SEARCH.matchReach);
          if (near.length) used.push(near.reduce((p, q) => (distance(q.points[0], at) < distance(p.points[0], at) ? q : p)));
        });
        if (used.length > 2)
          fit = this.solve(pointResiduals(used.flatMap(c => this.pairs(c))), fit.pose, this.bendNow(), fit.skew || NO_SKEW) || fit;
        // The edges are only found with about the right bend. The points of enough marks already tell it
        if (unknown && used.length >= POSE.bendMarks) {
          const free = this.solve(pointResiduals(used.flatMap(c => this.pairs(c))), fit.pose, null, fit.skew || NO_SKEW);
          if (free) {
            fit = free;
            this.guess = free.pose[6];
          }
        }
        const hit = this.track(fit.pose, TRACK.reachFound, fit.skew);
        if (!hit || hit.count < SEARCH.minMarks) continue;
        if (!best || hit.count > best.count || (hit.count === best.count && hit.error < best.error)) best = hit;
        if (best.count === marks.length && best.error < SEARCH.goodError * this.unit) return best;
      }
    return best;
  }
  // First guess from the size and the direction of one mark, looking straight at the screen
  roughPose(c) {
    const { f, cx, cy } = this.cam,
      m = this.layout.marks[c.kind],
      [corner, across] = c.points,
      roll = Math.atan2(-m.sx * (across.y - corner.y), -m.sx * (across.x - corner.x)),
      z = (f * m.ax) / c.arm,
      co = Math.cos(roll),
      si = Math.sin(roll);
    return [
      0,
      0,
      roll,
      ((corner.x - cx) / f) * z - (co * m.x - si * m.y),
      ((corner.y - cy) / f) * z - (si * m.x + co * m.y),
      z,
      this.bendNow(),
    ];
  }
}

// The screen point the camera points at, its distance and the roll. center: image point that counts as the aim, as a share of the image
export function aimOf(found, layout, center = { x: 0.5, y: 0.5 }) {
  const { pose, cam } = found,
    p = lookAt(pose, cam, layout.half.x, { x: center.x * cam.cx * 2, y: center.y * cam.cy * 2 });
  if (!p) return null;
  const project = projector(pose, cam, layout.half.x),
    a = project(-layout.half.x * 0.05, 0),
    b = project(layout.half.x * 0.05, 0);
  return { ...p, roll: Math.atan2(b.y - a.y, b.x - a.x) };
}
