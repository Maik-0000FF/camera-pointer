// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

/** Point in CSS pixels from the top left corner of the canvas */
export interface Point {
  x: number;
  y: number;
}

export interface ScreenOptions {
  /** Diagonal of the visible area in inches */
  inch: number;
  /** Radius of the curve in mm, 0 for flat (default), null to estimate it */
  curve?: number | null;
}

/** Image point that counts as the aim, as a share of the image, and the roll in rad that counts as upright */
export interface Center {
  x: number;
  y: number;
  roll: number;
}

export interface Lens {
  /** Horizontal field of view in degrees */
  fov: number;
  /** Distortion, 0 for none */
  k1: number;
}

export type ExposureMode = 'auto' | 'fixed';

export interface CameraOptions extends Partial<Lens> {
  /** 'auto' (default): the library sets it where it can. 'fixed': it is set outside of the page */
  exposure?: ExposureMode;
  /** Wanted exposure time in ms for 'auto' */
  exposureMs?: number;
  /** From an earlier `pointer.center` */
  center?: Center;
  /** From `navigator.mediaDevices.enumerateDevices()`. Without it the browser chooses */
  deviceId?: string;
}

export interface PointerOptions {
  /** Should fill the screen */
  canvas: HTMLCanvasElement;
  screen: ScreenOptions;
  camera?: CameraOptions;
  /** From 0 (direct) to 1 (smooth) */
  smoothing?: number;
}

/** cut: only one mark visible, dark and bright: what is wrong with the camera image */
export type PointerState = 'off' | 'starting' | 'ok' | 'none' | 'cut' | 'dark' | 'bright';

export interface Position extends Point {
  /** In degrees, positive when the camera is turned clockwise */
  roll: number;
  /** From the lens to the screen in mm */
  distance: number;
  /** Place of the lens in mm from the center of the canvas: x to the right, y down, z in front of the screen */
  camera: { x: number; y: number; z: number };
}

export interface Stats {
  /** Evaluated images per second */
  fps: number;
  /** Calculation per image in ms */
  ms: number;
  /** Whether the calculation runs outside of the page */
  inWorker: boolean;
  /** Mean deviation in image pixels, null while nothing is detected */
  error: number | null;
  /** Radius of the screen in mm, 0 for flat, null while nothing is detected */
  curve: number | null;
}

export type Side = 'left' | 'right' | 'above' | 'below';

export interface CalibrationProgress {
  frames: number;
  needed: number;
  /** Images from each side so far */
  sides: Record<Side, number>;
  /** Sides that still need images */
  missing: Side[];
  /** Where the camera stands now, null when it is in front of the center or nothing is detected */
  side: Side | null;
}

/** result is null while the measurement goes on. Every other value ends it */
export type CalibrationEvent = CalibrationProgress &
  (
    | { result: null }
    /** stopped: by stop() or because the camera is gone or could not be started */
    | { result: 'flat' | 'failed' | 'stopped' }
    | { result: 'poor'; error: number }
    /** sigma: uncertainty of fov in degrees, error: mean deviation in image pixels */
    | ({ result: 'vague'; sigma: number; error: number } & Lens)
    | ({ result: 'ok'; sigma: number; error: number; curve: number } & Lens)
  );

export interface CheckEvent {
  /** Without smoothing */
  aim: Point;
  /** off: how far the pointer is off at this dot in mm, null when the dot is not visible */
  dots: (Point & { off: Point | null })[];
}

export interface PointerEvents {
  state: [state: PointerState];
  /** The camera was unplugged or its permission withdrawn. The pointer is off */
  ended: [];
  calibration: [event: CalibrationEvent];
  check: [event: CheckEvent];
}

export interface Pointer {
  readonly state: PointerState;
  /** From 0 (direct) to 1 (smooth), can change while the pointer runs */
  smoothing: number;
  readonly exposure: ExposureMode;
  /** Lens in use, belongs together with curve */
  readonly lens: Lens;
  /** Radius of the screen in use in mm, 0 for flat, null while it is estimated */
  readonly curve: number | null;
  /** Darkest background that keeps an automatic exposure short as a CSS color, null when any will do */
  readonly background: string | null;
  /** The same as a gray value from 0 to 255, null when any will do */
  readonly backgroundGray: number | null;
  /** Length of a CSS pixel on the screen in mm */
  readonly mmPerPixel: number;
  /** null while the camera is off or not ready yet */
  readonly video: HTMLVideoElement | null;
  readonly stats: Stats;
  /** For each mark its outer corner and the ends of both arms, as shares of the width and height of the camera image */
  readonly outlines: Point[][] | null;
  /** Pass it as `camera.center` to keep it for the next pointer */
  readonly center: Center;
  /**
   * Asks for the camera. Rejects when it cannot be started, resolves with the state 'off' when it was stopped meanwhile.
   * A second call shares the result of a start that is not done yet. It may wait as long as the camera delivers no image, the state is 'none' then
   */
  start(): Promise<void>;
  stop(): void;
  /** Call after drawing the own content of each frame */
  drawMarks(): void;
  /** null while the marks are not detected or the camera points past a curved screen. It can lie outside of the canvas. now: time in ms like `performance.now()` */
  position(now?: number): Position | null;
  /** The camera points at the center of the screen now. false when the marks are not detected */
  setCenter(): boolean;
  /** Starts measuring the lens, follow it with the event 'calibration' */
  calibrate(): void;
  cancelCalibration(): void;
  /** Shows dots and reports how far the pointer is off at each of them with the event 'check' */
  check(on?: boolean): void;
  /** Returns a function that removes the listener */
  on<E extends keyof PointerEvents>(event: E, listener: (...args: PointerEvents[E]) => void): () => void;
}

/** Throws a TypeError without a canvas and a RangeError for values that are not allowed */
export function createPointer(options: PointerOptions): Pointer;

/** Version of the built files such as '0.1.0', 'source' when the source is used directly */
export const VERSION: string;

/** Size and place of the marks, for keeping own content clear of them */
export const MARKS: {
  /** Distance from the edge of the canvas as a share of its shorter side */
  readonly inset: number;
  /** Width of an arm as a share of the shorter side */
  readonly band: number;
  /** Length of an arm as a share of the side it runs along */
  readonly arm: number;
};

/** Radius of the dots of the calibration and of check() as a share of the shorter side of the canvas */
export const DOT_RADIUS: number;

/** Limits of the calibration, for showing its progress */
export const LENS: {
  /** Images needed */
  readonly minFrames: number;
  /** Images needed from each side */
  readonly minSide: number;
  /** Allowed field of view in degrees, both limits excluded */
  readonly fov: readonly number[];
};
