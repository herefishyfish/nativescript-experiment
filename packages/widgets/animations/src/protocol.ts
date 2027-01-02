/**
 * Canonical binary "NSA1" animation program codec.
 *
 * Layout (little-endian, 4-byte aligned, aligned with `native/kernel/include/ns_kernel.h`
 * and `packages/runtime/kernel/src/abi.ts`):
 * - Header: 64 bytes (16 x u32)
 *   [0]  magic = 0x4E534131 ("NSA1")
 *   [1]  version = 1
 *   [2]  animId (u32 > 0)
 *   [3]  kind (AnimKind 1..4)
 *   [4]  flags (AnimFlag bitmask)
 *   [5]  durationMs (f32 bits)
 *   [6]  delayMs (f32 bits)
 *   [7]  iterations (f32 bits; 0 => 1, 0x7F800000 => Infinity)
 *   [8]  curveKind (AnimCurveKind 0..7)
 *   [9..12] p0..p3 (f32 bits)
 *   [13] restParams: (u16 round(restDelta * 10000)) | (u16 round(restSpeed * 10000) << 16); 0 => 0.001
 *   [14] trackCount (u32)
 *   [15] auxNodeId (u32)
 * - Tracks (trackCount entries):
 *   [0]  propId (AnimTrackProp 1..13)
 *   [1]  stopCount (u32 >= 2)
 *   followed by stopCount stops (16 bytes each):
 *   [s0] offset (f32 bits in [0, 1])
 *   [s1] value (f32 bits, or 0xRRGGBBAA u32 for BACKGROUND_COLOR)
 *   [s2] segCurve (0xFFFFFFFF inherit, or AnimCurveKind 0..5)
 *   [s3] stopFlags (0x01 FROM_CURRENT)
 */

export const ANIM_PROGRAM_MAGIC = 0x4e534131 as const;
export const ANIM_PROGRAM_VERSION = 1 as const;
export const ANIM_PROGRAM_HEADER_WORDS = 16 as const;
export const ANIM_PROGRAM_HEADER_BYTES = 64 as const;
export const ANIM_TRACK_HEADER_BYTES = 8 as const;
export const ANIM_STOP_WORDS = 4 as const;
export const ANIM_STOP_BYTES = 16 as const;

export const ANIM_STOP_FLAG_FROM_CURRENT = 0x01 as const;
export const ANIM_SEG_CURVE_INHERIT = 0xffffffff as const;
export const ANIM_ITERATIONS_INFINITE_BITS = 0x7f800000 as const;

const REST_SCALE = 10000;
const DEFAULT_REST_VALUE = 0.001;

export const TransformProp = {
  TRANSLATE_X: 1,
  TRANSLATE_Y: 2,
  SCALE_X: 3,
  SCALE_Y: 4,
  ROTATE: 5,
  ROTATE_X: 6,
  ROTATE_Y: 7,
  ORIGIN_X: 8,
  ORIGIN_Y: 9,
  RESET: 10,
} as const;

export type TransformPropValue =
  (typeof TransformProp)[keyof typeof TransformProp];

export const AnimKind = {
  TIMING: 1,
  SPRING: 2,
  KEYFRAMES: 3,
  SHARED_ELEMENT: 4,
} as const;

export type AnimKindValue = (typeof AnimKind)[keyof typeof AnimKind];

export const AnimControlOp = {
  CANCEL: 1,
  PAUSE: 2,
  RESUME: 3,
  FINISH: 4,
  SEEK: 5,
  CANCEL_NODE: 6,
  SET_PLAYBACK_RATE: 7,
} as const;

export type AnimControlOpValue =
  (typeof AnimControlOp)[keyof typeof AnimControlOp];

export const AnimTrackProp = {
  TRANSLATE_X: 1,
  TRANSLATE_Y: 2,
  SCALE_X: 3,
  SCALE_Y: 4,
  ROTATE: 5,
  ROTATE_X: 6,
  ROTATE_Y: 7,
  OPACITY: 8,
  BACKGROUND_COLOR: 9,
  WIDTH: 10,
  HEIGHT: 11,
  BORDER_RADIUS: 12,
  ELEVATION: 13,
} as const;

export type AnimTrackPropValue =
  (typeof AnimTrackProp)[keyof typeof AnimTrackProp];

export const AnimCurveKind = {
  LINEAR: 0,
  EASE: 1,
  EASE_IN: 2,
  EASE_OUT: 3,
  EASE_IN_OUT: 4,
  CUBIC_BEZIER: 5,
  SPRING: 6,
  STEPS: 7,
} as const;

export type AnimCurveKindValue =
  (typeof AnimCurveKind)[keyof typeof AnimCurveKind];

export const AnimFlag = {
  NONE: 0x00,
  FILL_FORWARDS: 0x01,
  FILL_BACKWARDS: 0x02,
  DIRECTION_REVERSE: 0x04,
  DIRECTION_ALTERNATE: 0x08,
  COMMIT_ON_CANCEL: 0x10,
  INTERRUPT_EXISTING: 0x20,
} as const;

export type AnimFlagValue = (typeof AnimFlag)[keyof typeof AnimFlag];

export interface EncodedAnimStop {
  readonly offset: number;
  readonly value: number;
  readonly segCurve?: number | undefined;
  readonly flags?: number | undefined;
}

export interface EncodedAnimTrack {
  readonly propId: AnimTrackPropValue;
  readonly stops: readonly EncodedAnimStop[];
}

export interface EncodedAnimationProgram {
  readonly animId: number;
  readonly kind: AnimKindValue;
  readonly flags?: number | undefined;
  readonly durationMs: number;
  readonly delayMs?: number | undefined;
  readonly iterations?: number | undefined;
  readonly curveKind: AnimCurveKindValue;
  readonly p0?: number | undefined;
  readonly p1?: number | undefined;
  readonly p2?: number | undefined;
  readonly p3?: number | undefined;
  readonly restDelta?: number | undefined;
  readonly restSpeed?: number | undefined;
  readonly auxNodeId?: number | undefined;
  readonly tracks: readonly EncodedAnimTrack[];
}

export interface DecodedAnimStop {
  readonly offset: number;
  readonly value: number;
  readonly segCurve: number;
  readonly flags: number;
}

export interface DecodedAnimTrack {
  readonly propId: AnimTrackPropValue;
  readonly stops: readonly DecodedAnimStop[];
}

export interface DecodedAnimationProgram {
  readonly version: number;
  readonly animId: number;
  readonly kind: AnimKindValue;
  readonly flags: number;
  readonly durationMs: number;
  readonly delayMs: number;
  readonly iterations: number;
  readonly curveKind: AnimCurveKindValue;
  readonly p0: number;
  readonly p1: number;
  readonly p2: number;
  readonly p3: number;
  readonly restDelta: number;
  readonly restSpeed: number;
  readonly auxNodeId: number;
  readonly tracks: readonly DecodedAnimTrack[];
}

function isAnimKind(value: number): value is AnimKindValue {
  return (
    value === AnimKind.TIMING ||
    value === AnimKind.SPRING ||
    value === AnimKind.KEYFRAMES ||
    value === AnimKind.SHARED_ELEMENT
  );
}

function isAnimCurveKind(value: number): value is AnimCurveKindValue {
  return (
    Number.isInteger(value) &&
    value >= AnimCurveKind.LINEAR &&
    value <= AnimCurveKind.STEPS
  );
}

function isAnimTrackProp(value: number): value is AnimTrackPropValue {
  return (
    Number.isInteger(value) &&
    value >= AnimTrackProp.TRANSLATE_X &&
    value <= AnimTrackProp.ELEVATION
  );
}

function isValidSegCurve(value: number): boolean {
  return (
    value === ANIM_SEG_CURVE_INHERIT ||
    (Number.isInteger(value) &&
      value >= AnimCurveKind.LINEAR &&
      value <= AnimCurveKind.CUBIC_BEZIER)
  );
}

function encodeRestWord(
  restDelta: number | undefined,
  restSpeed: number | undefined,
): number {
  if (restDelta === undefined && restSpeed === undefined) {
    return 0;
  }
  const d = restDelta ?? DEFAULT_REST_VALUE;
  const s = restSpeed ?? DEFAULT_REST_VALUE;
  if (!Number.isFinite(d) || d < 0 || !Number.isFinite(s) || s < 0) {
    throw new RangeError('restDelta and restSpeed must be finite and >= 0');
  }
  const d16 = Math.min(0xffff, Math.round(d * REST_SCALE));
  const s16 = Math.min(0xffff, Math.round(s * REST_SCALE));
  return (d16 | (s16 << 16)) >>> 0;
}

let scratchBuf = new ArrayBuffer(4096);
let scratchU8 = new Uint8Array(scratchBuf);
let scratchView = new DataView(scratchBuf);

function ensureScratch(bytes: number): void {
  if (bytes <= scratchBuf.byteLength) return;
  let nextSize = scratchBuf.byteLength;
  while (nextSize < bytes) nextSize *= 2;
  scratchBuf = new ArrayBuffer(nextSize);
  scratchU8 = new Uint8Array(scratchBuf);
  scratchView = new DataView(scratchBuf);
}

function writeProgramIntoView(
  program: EncodedAnimationProgram,
  delayMs: number,
  iterations: number,
  view: DataView,
): void {
  view.setUint32(0, ANIM_PROGRAM_MAGIC, true);
  view.setUint32(4, ANIM_PROGRAM_VERSION, true);
  view.setUint32(8, program.animId >>> 0, true);
  view.setUint32(12, program.kind >>> 0, true);
  view.setUint32(16, (program.flags ?? AnimFlag.NONE) >>> 0, true);
  view.setFloat32(20, program.durationMs, true);
  view.setFloat32(24, delayMs, true);
  if (iterations === Number.POSITIVE_INFINITY) {
    view.setUint32(28, ANIM_ITERATIONS_INFINITE_BITS, true);
  } else {
    view.setFloat32(28, iterations, true);
  }
  view.setUint32(32, program.curveKind >>> 0, true);
  view.setFloat32(36, program.p0 ?? 0, true);
  view.setFloat32(40, program.p1 ?? 0, true);
  view.setFloat32(44, program.p2 ?? 0, true);
  view.setFloat32(48, program.p3 ?? 0, true);
  view.setUint32(52, encodeRestWord(program.restDelta, program.restSpeed), true);
  view.setUint32(56, program.tracks.length >>> 0, true);
  view.setUint32(60, (program.auxNodeId ?? 0) >>> 0, true);

  let cursor = ANIM_PROGRAM_HEADER_BYTES;
  for (let t = 0; t < program.tracks.length; t++) {
    const track = program.tracks[t]!;
    view.setUint32(cursor, track.propId >>> 0, true);
    view.setUint32(cursor + 4, track.stops.length >>> 0, true);
    cursor += ANIM_TRACK_HEADER_BYTES;

    const isColor = track.propId === AnimTrackProp.BACKGROUND_COLOR;
    for (let s = 0; s < track.stops.length; s++) {
      const stop = track.stops[s]!;
      view.setFloat32(cursor, stop.offset, true);
      if (isColor) {
        view.setUint32(cursor + 4, stop.value >>> 0, true);
      } else {
        view.setFloat32(cursor + 4, stop.value, true);
      }
      view.setUint32(cursor + 8, (stop.segCurve ?? ANIM_SEG_CURVE_INHERIT) >>> 0, true);
      view.setUint32(cursor + 12, (stop.flags ?? 0) >>> 0, true);
      cursor += ANIM_STOP_BYTES;
    }
  }
}

function validateAndMeasureProgram(program: EncodedAnimationProgram): {
  totalBytes: number;
  delayMs: number;
  iterations: number;
} {
  if (
    !Number.isInteger(program.animId) ||
    program.animId <= 0 ||
    program.animId > 0xffffffff
  ) {
    throw new RangeError(`animId must be an integer in [1, 0xFFFFFFFF], got ${program.animId}`);
  }
  if (!isAnimKind(program.kind)) {
    throw new RangeError(`Invalid AnimKind: ${program.kind}`);
  }
  if (!isAnimCurveKind(program.curveKind)) {
    throw new RangeError(`Invalid AnimCurveKind: ${program.curveKind}`);
  }
  if (!Number.isFinite(program.durationMs) || program.durationMs < 0) {
    throw new RangeError(`durationMs must be finite and >= 0, got ${program.durationMs}`);
  }
  const delayMs = program.delayMs ?? 0;
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    throw new RangeError(`delayMs must be finite and >= 0, got ${delayMs}`);
  }
  const iterations = program.iterations ?? 1;
  if (
    iterations !== Number.POSITIVE_INFINITY &&
    (!Number.isFinite(iterations) || iterations < 0)
  ) {
    throw new RangeError(`iterations must be finite >= 0 or Infinity, got ${iterations}`);
  }
  if (program.tracks.length === 0) {
    throw new RangeError('Animation program must contain at least one track');
  }

  let totalBytes = ANIM_PROGRAM_HEADER_BYTES;
  for (let t = 0; t < program.tracks.length; t++) {
    const track = program.tracks[t]!;
    if (!isAnimTrackProp(track.propId)) {
      throw new RangeError(`Invalid AnimTrackProp: ${track.propId}`);
    }
    if (track.stops.length < 2) {
      throw new RangeError(
        `Track prop ${track.propId} must contain at least 2 stops, got ${track.stops.length}`,
      );
    }
    for (let s = 0; s < track.stops.length; s++) {
      const stop = track.stops[s]!;
      if (!Number.isFinite(stop.offset) || stop.offset < 0 || stop.offset > 1) {
        throw new RangeError(`Stop offset must be in [0, 1], got ${stop.offset}`);
      }
      const segCurve = stop.segCurve ?? ANIM_SEG_CURVE_INHERIT;
      if (!isValidSegCurve(segCurve)) {
        throw new RangeError(`Invalid stop segCurve: ${segCurve}`);
      }
    }
    totalBytes += ANIM_TRACK_HEADER_BYTES + track.stops.length * ANIM_STOP_BYTES;
  }
  return { totalBytes, delayMs, iterations };
}

/**
 * Zero-allocation scratch-backed `"NSA1"` encoder returning a transient view valid until
 * the next `encodeAnimationProgramScratch` call. Use when immediately copying into a SAB slab.
 */
export function encodeAnimationProgramScratch(
  program: EncodedAnimationProgram,
): Uint8Array {
  const { totalBytes, delayMs, iterations } = validateAndMeasureProgram(program);
  ensureScratch(totalBytes);
  writeProgramIntoView(program, delayMs, iterations, scratchView);
  return scratchU8.subarray(0, totalBytes);
}

/** Encodes a typed animation program into an owned little-endian `"NSA1"` binary payload. */
export function encodeAnimationProgram(
  program: EncodedAnimationProgram,
): Uint8Array {
  const { totalBytes, delayMs, iterations } = validateAndMeasureProgram(program);
  ensureScratch(totalBytes);
  writeProgramIntoView(program, delayMs, iterations, scratchView);
  return scratchU8.slice(0, totalBytes);
}

/** Strictly parses and validates a little-endian `"NSA1"` binary animation program. */
export function decodeAnimationProgram(bytes: Uint8Array): DecodedAnimationProgram {
  if (bytes.byteLength < ANIM_PROGRAM_HEADER_BYTES) {
    throw new RangeError(
      `NSA1 payload too short: expected at least ${ANIM_PROGRAM_HEADER_BYTES} bytes, got ${bytes.byteLength}`,
    );
  }
  if ((bytes.byteLength & 3) !== 0) {
    throw new RangeError(
      `NSA1 payload length must be 4-byte aligned, got ${bytes.byteLength}`,
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== ANIM_PROGRAM_MAGIC) {
    throw new RangeError(
      `Invalid NSA1 magic: expected 0x${ANIM_PROGRAM_MAGIC.toString(16)}, got 0x${magic.toString(16)}`,
    );
  }
  const version = view.getUint32(4, true);
  if (version !== ANIM_PROGRAM_VERSION) {
    throw new RangeError(
      `Unsupported NSA1 version: expected ${ANIM_PROGRAM_VERSION}, got ${version}`,
    );
  }
  const animId = view.getUint32(8, true);
  if (animId === 0) {
    throw new RangeError('Invalid NSA1 animId: must be > 0');
  }
  const kind = view.getUint32(12, true);
  if (!isAnimKind(kind)) {
    throw new RangeError(`Invalid NSA1 AnimKind: ${kind}`);
  }
  const flags = view.getUint32(16, true);
  const durationMs = view.getFloat32(20, true);
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    throw new RangeError(`Invalid NSA1 durationMs: ${durationMs}`);
  }
  const delayMs = view.getFloat32(24, true);
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    throw new RangeError(`Invalid NSA1 delayMs: ${delayMs}`);
  }
  const rawIterationsBits = view.getUint32(28, true);
  let iterations: number;
  if (rawIterationsBits === ANIM_ITERATIONS_INFINITE_BITS) {
    iterations = Number.POSITIVE_INFINITY;
  } else {
    const rawIter = view.getFloat32(28, true);
    if (!Number.isFinite(rawIter) || rawIter < 0) {
      throw new RangeError(`Invalid NSA1 iterations: ${rawIter}`);
    }
    iterations = rawIter === 0 ? 1 : rawIter;
  }

  const curveKind = view.getUint32(32, true);
  if (!isAnimCurveKind(curveKind)) {
    throw new RangeError(`Invalid NSA1 AnimCurveKind: ${curveKind}`);
  }
  const p0 = view.getFloat32(36, true);
  const p1 = view.getFloat32(40, true);
  const p2 = view.getFloat32(44, true);
  const p3 = view.getFloat32(48, true);

  const restWord = view.getUint32(52, true);
  const rawRestDelta = restWord & 0xffff;
  const rawRestSpeed = (restWord >>> 16) & 0xffff;
  const restDelta = rawRestDelta === 0 ? DEFAULT_REST_VALUE : rawRestDelta / REST_SCALE;
  const restSpeed = rawRestSpeed === 0 ? DEFAULT_REST_VALUE : rawRestSpeed / REST_SCALE;

  const trackCount = view.getUint32(56, true);
  if (trackCount === 0) {
    throw new RangeError('Invalid NSA1 trackCount: must be >= 1');
  }
  const auxNodeId = view.getUint32(60, true);

  const tracks: DecodedAnimTrack[] = [];
  let cursor = ANIM_PROGRAM_HEADER_BYTES;

  for (let t = 0; t < trackCount; t += 1) {
    const remaining = bytes.byteLength - cursor;
    if (remaining < ANIM_TRACK_HEADER_BYTES) {
      throw new RangeError(`Truncated NSA1 track header at track ${t}`);
    }
    const propId = view.getUint32(cursor, true);
    const stopCount = view.getUint32(cursor + 4, true);
    cursor += ANIM_TRACK_HEADER_BYTES;

    if (!isAnimTrackProp(propId)) {
      throw new RangeError(`Invalid NSA1 AnimTrackProp: ${propId}`);
    }
    if (stopCount < 2) {
      throw new RangeError(`Invalid NSA1 stopCount at track ${t}: must be >= 2, got ${stopCount}`);
    }
    const stopsRemaining = bytes.byteLength - cursor;
    if (stopCount > Math.floor(stopsRemaining / ANIM_STOP_BYTES)) {
      throw new RangeError(`Truncated NSA1 stops at track ${t}`);
    }

    const isColor = propId === AnimTrackProp.BACKGROUND_COLOR;
    const stops: DecodedAnimStop[] = [];
    for (let s = 0; s < stopCount; s += 1) {
      const offset = view.getFloat32(cursor, true);
      if (!Number.isFinite(offset) || offset < 0 || offset > 1) {
        throw new RangeError(`Invalid NSA1 stop offset at track ${t}, stop ${s}: ${offset}`);
      }
      const value = isColor
        ? view.getUint32(cursor + 4, true)
        : view.getFloat32(cursor + 4, true);
      const segCurve = view.getUint32(cursor + 8, true);
      if (!isValidSegCurve(segCurve)) {
        throw new RangeError(`Invalid NSA1 segCurve at track ${t}, stop ${s}: ${segCurve}`);
      }
      const stopFlags = view.getUint32(cursor + 12, true);
      stops.push({ offset, value, segCurve, flags: stopFlags });
      cursor += ANIM_STOP_BYTES;
    }

    tracks.push({ propId, stops });
  }

  if (cursor !== bytes.byteLength) {
    throw new RangeError(
      `Trailing bytes in NSA1 payload: parsed ${cursor} bytes, buffer has ${bytes.byteLength}`,
    );
  }

  return {
    version,
    animId,
    kind,
    flags,
    durationMs,
    delayMs,
    iterations,
    curveKind,
    p0,
    p1,
    p2,
    p3,
    restDelta,
    restSpeed,
    auxNodeId,
    tracks,
  };
}
