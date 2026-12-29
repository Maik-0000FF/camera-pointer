// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

/* Every tunable value of the library. Lengths on the screen are shares of its shorter side, lengths in the camera
   image are pixels at REFERENCE_WIDTH and scale with the real width of the image. */
export const REFERENCE_WIDTH = 1280;

// Longest time a camera has to answer to an exposure setting in ms. The same for fixing and setting back, otherwise a slow camera is fixed but not set back
const ANSWER_MS = 1000;

export const CAMERA = {
  width: 1280,
  height: 720,
  fps: 30,
  exposureMs: 8, // short enough to keep fast movements sharp
  silentMs: 1000, // without a new image for so long the camera counts as frozen
  fixMs: ANSWER_MS, // longest time start() waits for the camera to fix its exposure
  restoreMs: ANSWER_MS, // longest time the camera stays on after stop() to get its exposure back, the next start() waits for it
  fov: 70, // horizontal field of view of a common webcam in degrees, until it is calibrated
};

// The four corner marks
export const MARKS = {
  arm: 0.2, // length of each arm as a share of the screen side it runs along
  inset: 0.062, // distance of the marks from the edge of the screen
  band: 0.022, // width of an arm
};

export const IMAGE = {
  searchWidth: 640, // width of the reduced image the search works on
  thresholds: [0.5, 0.35, 0.65, 0.8, 0.9], // between the darkest and the brightest level
  rangeLow: 0.02,
  rangeHigh: 0.9995, // shares of the pixels that define darkest and brightest
  contrastMin: 40, // smaller ranges count as an empty picture
  glare: 250, // from here a pixel counts as overexposed
  edgeContrast: 24, // smallest step that counts as an edge
};

// Tracking: edges near the expected place
export const TRACK = {
  samples: 14, // points along each arm
  ends: [0.3, 0.5, 0.7], // points across the end of an arm
  span: [0.04, 0.96], // measured part of an arm
  normalStep: 0.02, // from an edge to the point that gives its normal, as a share of half the screen width
  reach: [40, 14, 5], // search distances, one pass each
  reachFound: [24, 10, 5], // the same after a search
  border: 3, // points closer to the edge of the image are ignored
  white: 0.5, // threshold as a share of the brightest level
  bandMin: 0.5,
  bandMax: 1.7, // accepted width of an arm relative to the expected one
  // The next four are pixels of the image as it is, they do not scale with its width
  bandLess: 1,
  bandMore: 1.5, // the width may be off by so much in addition
  bandBeyond: 2, // so far beyond bandMax the other edge of an arm is looked for
  scanStep: 0.5, // between two places where the brightness across an edge is read
  share: 0.5, // share of the visible points that must be found
  minPoints: 3, // per edge
  outlier: 0.35, // allowed distance from the median of an edge as a share of the search distance
  outlierMin: 1.5,
};

// Search: L-shaped areas in the whole picture
export const SEARCH = {
  minArea: 8, // smallest extent in the reduced image
  minHeight: 0.5, // smallest height as a share of it
  areaRatio: 1.8, // allowed deviation of the area from that of a mark
  armRatio: 1.8, // allowed deviation of the ratio of the arms
  openMin: 0.95,
  openMax: 2.2, // allowed angle between the arms in rad
  probes: [0.25, 0.5, 0.75], // where an arm is checked for light
  edgeProbes: [0.1, 0.2, 0.3], // the same for marks cut off by the edge of the image
  probeLight: 0.7, // light needed there as a share of the threshold
  cornerIn: 2, // smallest distance of a cut off mark's corner from the edge of the reduced image
  matchReach: 0.5, // allowed distance from the expected place in arm lengths
  maxCandidates: 24,
  maxPairs: 80,
  maxMoves: 6,
  minMarks: 2, // needed without any known pose
  roughError: 2, // allowed error of a pose from corner points relative to POSE.maxError
  budgetMs: 14, // no further attempt starts after this time
  goodError: 1, // with all marks and at most this error the search stops
};

export const POSE = {
  rounds: 25,
  maxError: 2.2, // largest mean error
  pull: 0.05, // weak hold at the start pose
  skewPull: 0.1, // weak hold of the row skew at zero
  bendStart: 0.1,
  bendMax: 0.9,
  bendFlat: 1e-6, // below this the screen counts as flat in the equations
  bendSmall: 0.03, // below this it is reported as flat
  bendRate: 0.15, // share of a new estimate of the bend
  bendMarks: 3, // marks needed to estimate the bend
  facing: 0.5, // cosine of the steepest view of the screen
  recentFor: 3, // seconds in which tracking continues from the last pose
  freshFor: 0.5, // seconds in which the last pose limits the next one
  rememberFor: 60, // seconds in which a single whole mark is enough to resume
  depthJump: 1.4,
  rollJump: 0.5, // largest change while the last pose is fresh
  soloDepth: 1.15,
  soloTurn: 0.25,
  soloError: 1.4, // stricter limits when only one mark is visible
  rollStep: 0.05, // from the center to the points that give the roll, as a share of half the screen width
};

// Brightness of the marks while the camera controls the exposure
export const BRIGHTNESS = {
  levels: [1, 0.6, 0.36, 0.22, 0.13, 0.08], // share of the full luminance
  low: 140, // darker marks in the camera image are drawn brighter
  glare: 0.01, // share of overexposed pixels that calls for darker marks
  waitFor: 0.4,
  lostFor: 1,
  calmFor: 2,
  avoidFor: 20, // seconds
  drawnFor: 0.25, // seconds after which marks that are no longer drawn count as hidden
  gamma: 2.2,
  background: 0.4, // least luminance of the content that keeps an automatic exposure short
};

export const WORKER = {
  stallMs: 600, // a worker that takes longer for one image counts as broken
  firstMs: 3000, // the same for the first image, the worker still has to start
};

/* Smoothing: one euro filter per camera image, damped spring in between. The spring also knows the speed of the pointer,
   so it does not lag behind a steady movement. The amount from 0 to 1 blends between direct and smooth:
   direct shows every step of the camera, smooth reacts later */
export const MOTION = {
  smoothing: 0.6, // default amount
  direct: { spring: 120, lead: 0.03, speedCutoff: 8 }, // 1/s, prediction in s, Hz
  smooth: { spring: 28, lead: 0, speedCutoff: 3 },
  leadSpan: 0.045, // the prediction goes on for this long (s) after an image
  cutoff: 2, // Hz
  beta: 0.43, // Hz per mm/s
  lostAfter: 0.4,
};

export const LENS = {
  minFrames: 12,
  minSpread: 25, // degrees between the most different views
  minStep: 4, // degrees between two accepted views
  side: 10, // from this angle a view counts as being from one side
  minSide: 2, // views needed from each side
  minDots: 9,
  maxSpeed: 60, // mm/s of the aim, faster images are skipped
  fov: [35, 120],
  k1Max: 0.4,
  maxError: 0.8,
  maxSigma: 1, // largest uncertainty of the field of view in degrees
  poseRounds: 12,
  rounds: 15,
};

// Dots on the screen for the calibration and for checking a pose
export const DOTS = {
  radius: 0.011,
  clear: 4, // dark surroundings in radii
  ring: 2.6, // where the surroundings are checked, in radii
  maxOff: 2.3, // accepted distance from the expected place in radii
  minDue: 2,
  good: 0.6, // share of the expected dots that must fit
  passes: 3, // how often a dot is measured, each time around the place found before
  reachFirst: 2.2, // measured surroundings in the first pass in radii, the dot may be next to its expected place
  reach: 1.9, // the same in the other passes
  floor: 0.25, // from here light counts, between the darkest and the brightest level
  // share of half the width and half the height of the screen
  places: [
    ...[-0.675, 0.675].flatMap(y => [-0.588, -0.245, 0.245, 0.588].map(x => [x, y])),
    ...[-0.386, 0.386].flatMap(y => [-0.823, 0.823].map(x => [x, y])),
    ...[-0.411, 0, 0.411].map(x => [x, 0]),
  ],
};

// Least squares, see pose/solve.js and calibrate/lens.js
export const SOLVE = {
  step: 0.01, // change that shows how the errors react, as a share of the scale
  turn: 0.01, // scale of a rotation in rad
  move: 0.01, // scale of a shift as a share of half the screen width
  bend: 0.01, // scale of the bend
  skew: 1, // scale of the row skew in pixels
  fov: 1, // scale of the field of view in degrees
  k1: 0.01, // scale of the distortion
  pivotMin: 1e-12, // smaller ones mean that the equations break down
  damp: 1e-3, // damping at the start
  dampLess: 5, // divisor after a step that helped
  dampMore: 8, // factor after one that did not
  dampMin: 1e-9,
  dampMax: 1e6, // from here no further step will help
  gainMin: 1e-7, // relative gain that ends the calculation
  probe: [0.05, 0.001, 0.001], // changes of field of view, distortion and bend that show the uncertainty
  brokenError: 10, // error of an image without a pose relative to LENS.maxError
};

export const MM_PER_INCH = 25.4;
export const SECOND = 1000; // ms

// Given to the page, so nobody can change the library through them
for (const o of [MARKS, LENS, LENS.fov]) Object.freeze(o);
