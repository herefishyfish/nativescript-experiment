import { describe, expect, it, vi } from 'vitest';
import {
  ANIM_ITERATIONS_INFINITE_BITS,
  ANIM_PROGRAM_HEADER_BYTES,
  ANIM_PROGRAM_MAGIC,
  ANIM_PROGRAM_VERSION,
  ANIM_SEG_CURVE_INHERIT,
  ANIM_STOP_FLAG_FROM_CURRENT,
  AnimControlOp,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
  AnimTrackProp,
  AnimationEngine,
  Easings,
  TransformProp,
  animateSharedElements,
  computeFlipTransform,
  createAnimationId,
  createColorInterpolator,
  createInterpolator,
  cubicBezier,
  decodeAnimationProgram,
  encodeAnimationProgram,
  f32ToU32,
  isAnimationId,
  stepSpringScalar,
  steps,
  u32ToF32,
  type AnimationCommandSink,
  type AnimationHandle,
  type AnimationSpec,
  type SharedElementAnimator,
} from '../src/index.js';

function createJsSink() {
  const widgetProps: Array<{
    nodeId: number;
    opcode: number;
    propId: number;
    arg0: number;
  }> = [];
  const hostOpacities: Array<{ nodeId: number; opacity: number }> = [];
  const hostBgColors: Array<{ nodeId: number; rgba: number }> = [];
  const hostTransforms: Array<{
    nodeId: number;
    propId: number;
    value: number;
    unit: number | undefined;
  }> = [];

  const sink: AnimationCommandSink<number> = {
    setWidgetProp(nodeId, opcode, propId, arg0) {
      widgetProps.push({ nodeId, opcode, propId, arg0 });
    },
    setHostOpacity(nodeId, opacity) {
      hostOpacities.push({ nodeId, opacity });
    },
    setHostBgColor(nodeId, rgba) {
      hostBgColors.push({ nodeId, rgba });
    },
    setHostTransform(nodeId, propId, value, unit) {
      hostTransforms.push({ nodeId, propId, value, unit });
    },
  };

  return { sink, widgetProps, hostOpacities, hostBgColors, hostTransforms };
}

function createNativeSink() {
  const base = createJsSink();
  const submits: Array<{
    nodeId: number;
    kind: number;
    programBytes: Uint8Array;
  }> = [];
  const controls: Array<{
    nodeId: number;
    action: number;
    animId: number;
    arg1: number | undefined;
  }> = [];

  const sink: AnimationCommandSink<number> = {
    ...base.sink,
    submitHostAnimation(nodeId, kind, programBytes) {
      submits.push({ nodeId, kind, programBytes });
    },
    controlHostAnimation(nodeId, action, animId, arg1) {
      controls.push({ nodeId, action, animId, arg1 });
    },
  };

  return { ...base, sink, submits, controls };
}

describe('NSA1 binary protocol codec', () => {
  it('round-trips header, tracks, color values, infinite iterations, rest params, and stop flags', () => {
    const bytes = encodeAnimationProgram({
      animId: 42,
      kind: AnimKind.KEYFRAMES,
      flags: AnimFlag.FILL_FORWARDS | AnimFlag.DIRECTION_ALTERNATE | AnimFlag.INTERRUPT_EXISTING,
      durationMs: 350,
      delayMs: 50,
      iterations: Number.POSITIVE_INFINITY,
      curveKind: AnimCurveKind.CUBIC_BEZIER,
      p0: 0.25,
      p1: 0.1,
      p2: 0.25,
      p3: 1,
      restDelta: 0.0025,
      restSpeed: 0.005,
      auxNodeId: 7,
      tracks: [
        {
          propId: AnimTrackProp.TRANSLATE_X,
          stops: [
            {
              offset: 0,
              value: -20,
              segCurve: AnimCurveKind.EASE_OUT,
              flags: ANIM_STOP_FLAG_FROM_CURRENT,
            },
            { offset: 1, value: 120 },
          ],
        },
        {
          propId: AnimTrackProp.BACKGROUND_COLOR,
          stops: [
            { offset: 0, value: 0x112233ff },
            { offset: 0.5, value: 0x884422cc },
            { offset: 1, value: 0x00ff0080 },
          ],
        },
      ],
    });

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(0, true)).toBe(ANIM_PROGRAM_MAGIC);
    expect(view.getUint32(4, true)).toBe(ANIM_PROGRAM_VERSION);
    expect(view.getUint32(28, true)).toBe(ANIM_ITERATIONS_INFINITE_BITS);
    expect(bytes.byteLength % 4).toBe(0);

    // Decode from a subarray with non-zero byteOffset to verify view slicing.
    const padded = new Uint8Array(bytes.byteLength + 16);
    padded.set(bytes, 8);
    const decoded = decodeAnimationProgram(padded.subarray(8, 8 + bytes.byteLength));

    expect(decoded.version).toBe(1);
    expect(decoded.animId).toBe(42);
    expect(decoded.kind).toBe(AnimKind.KEYFRAMES);
    expect(decoded.flags).toBe(
      AnimFlag.FILL_FORWARDS | AnimFlag.DIRECTION_ALTERNATE | AnimFlag.INTERRUPT_EXISTING,
    );
    expect(decoded.durationMs).toBeCloseTo(350, 4);
    expect(decoded.delayMs).toBeCloseTo(50, 4);
    expect(decoded.iterations).toBe(Number.POSITIVE_INFINITY);
    expect(decoded.curveKind).toBe(AnimCurveKind.CUBIC_BEZIER);
    expect(decoded.p0).toBeCloseTo(0.25, 5);
    expect(decoded.p1).toBeCloseTo(0.1, 5);
    expect(decoded.p2).toBeCloseTo(0.25, 5);
    expect(decoded.p3).toBeCloseTo(1, 5);
    expect(decoded.restDelta).toBeCloseTo(0.0025, 4);
    expect(decoded.restSpeed).toBeCloseTo(0.005, 4);
    expect(decoded.auxNodeId).toBe(7);
    expect(decoded.tracks).toHaveLength(2);
    expect(decoded.tracks[0]).toEqual({
      propId: AnimTrackProp.TRANSLATE_X,
      stops: [
        {
          offset: 0,
          value: -20,
          segCurve: AnimCurveKind.EASE_OUT,
          flags: ANIM_STOP_FLAG_FROM_CURRENT,
        },
        {
          offset: 1,
          value: 120,
          segCurve: ANIM_SEG_CURVE_INHERIT,
          flags: 0,
        },
      ],
    });
    expect(decoded.tracks[1]?.stops.map((s) => s.value)).toEqual([
      0x112233ff,
      0x884422cc,
      0x00ff0080,
    ]);
  });

  it('maps zero restParams word to default 0.001 and zero iterations float to 1', () => {
    const bytes = encodeAnimationProgram({
      animId: 1,
      kind: AnimKind.TIMING,
      durationMs: 100,
      iterations: 0,
      curveKind: AnimCurveKind.LINEAR,
      tracks: [
        {
          propId: AnimTrackProp.OPACITY,
          stops: [
            { offset: 0, value: 0 },
            { offset: 1, value: 1 },
          ],
        },
      ],
    });
    const decoded = decodeAnimationProgram(bytes);
    expect(decoded.iterations).toBe(1);
    expect(decoded.restDelta).toBeCloseTo(0.001, 5);
    expect(decoded.restSpeed).toBeCloseTo(0.001, 5);
  });

  it('rejects malformed payloads at the decode boundary', () => {
    const valid = encodeAnimationProgram({
      animId: 1,
      kind: AnimKind.TIMING,
      durationMs: 100,
      curveKind: AnimCurveKind.LINEAR,
      tracks: [
        {
          propId: AnimTrackProp.OPACITY,
          stops: [
            { offset: 0, value: 0 },
            { offset: 1, value: 1 },
          ],
        },
      ],
    });

    const mutate = (fn: (view: DataView) => void): Uint8Array => {
      const copy = new Uint8Array(valid);
      fn(new DataView(copy.buffer));
      return copy;
    };

    expect(() => decodeAnimationProgram(new Uint8Array(60))).toThrow(RangeError);
    expect(() => decodeAnimationProgram(new Uint8Array(65))).toThrow(RangeError);
    expect(() => decodeAnimationProgram(mutate((v) => v.setUint32(0, 0xdeadbeef, true)))).toThrow(
      RangeError,
    );
    expect(() => decodeAnimationProgram(mutate((v) => v.setUint32(4, 2, true)))).toThrow(
      RangeError,
    );
    expect(() => decodeAnimationProgram(mutate((v) => v.setUint32(8, 0, true)))).toThrow(
      RangeError,
    );
    expect(() => decodeAnimationProgram(mutate((v) => v.setUint32(12, 9, true)))).toThrow(
      RangeError,
    );
    expect(() => decodeAnimationProgram(mutate((v) => v.setUint32(32, 9, true)))).toThrow(
      RangeError,
    );
    expect(() => decodeAnimationProgram(mutate((v) => v.setUint32(56, 0, true)))).toThrow(
      RangeError,
    );
    expect(() =>
      decodeAnimationProgram(mutate((v) => v.setUint32(ANIM_PROGRAM_HEADER_BYTES, 99, true))),
    ).toThrow(RangeError);
    expect(() =>
      decodeAnimationProgram(mutate((v) => v.setUint32(ANIM_PROGRAM_HEADER_BYTES + 4, 1, true))),
    ).toThrow(RangeError);
    expect(() =>
      decodeAnimationProgram(
        mutate((v) => v.setUint32(ANIM_PROGRAM_HEADER_BYTES + 4, 0x7fffffff, true)),
      ),
    ).toThrow(RangeError);
    expect(() =>
      decodeAnimationProgram(
        mutate((v) => v.setFloat32(ANIM_PROGRAM_HEADER_BYTES + 8, 1.5, true)),
      ),
    ).toThrow(RangeError);
    expect(() =>
      decodeAnimationProgram(
        mutate((v) => v.setUint32(ANIM_PROGRAM_HEADER_BYTES + 16, 7, true)),
      ),
    ).toThrow(RangeError);

    const trailing = new Uint8Array(valid.byteLength + 4);
    trailing.set(valid);
    expect(() => decodeAnimationProgram(trailing)).toThrow(RangeError);
  });
});

describe('math primitives and AnimationId branding', () => {
  it('converges steep cubic-bezier curves and preserves overshoot y values', () => {
    const steep = cubicBezier(0.95, 0.05, 0.05, 0.95);
    expect(steep(0)).toBe(0);
    expect(steep(0.5)).toBeCloseTo(0.5, 3);
    expect(steep(1)).toBe(1);

    const overshoot = cubicBezier(0.34, 1.56, 0.64, 1);
    expect(overshoot(0.6)).toBeGreaterThan(1);
    expect(Easings.ease(0.5)).toBeGreaterThan(0.5);
  });

  it('implements CSS steps(count, jumpEnd/jumpStart)', () => {
    const end4 = steps(4, true);
    expect(end4(0)).toBe(0);
    expect(end4(0.24)).toBe(0);
    expect(end4(0.25)).toBe(0.25);
    expect(end4(0.99)).toBe(0.75);
    expect(end4(1)).toBe(1);

    const start2 = steps(2, false);
    expect(start2(0)).toBe(0);
    expect(start2(0.1)).toBe(0.5);
    expect(start2(0.5)).toBe(1);
    expect(start2(1)).toBe(1);
  });

  it('keeps sub-stepped spring integration stable at large dt and high stiffness', () => {
    const settled = stepSpringScalar(0, 0, 100, 1800, 80, 1, 2.0);
    expect(Number.isFinite(settled.pos)).toBe(true);
    expect(Number.isFinite(settled.vel)).toBe(true);
    expect(settled.pos).toBeCloseTo(100, 1);
    expect(Math.abs(settled.vel)).toBeLessThan(1);
  });

  it('validates AnimationId brands at the boundary', () => {
    expect(isAnimationId(0)).toBe(false);
    expect(isAnimationId(1.5)).toBe(false);
    expect(isAnimationId(42)).toBe(true);
    expect(createAnimationId(1)).toBe(1);
    expect(() => createAnimationId(0)).toThrow(RangeError);
  });
});

describe('AnimationEngine (JS mirror mode)', () => {
  it('supports delay, fill modes, iterations, alternate direction, and playbackRate', async () => {
    const { sink, hostOpacities } = createJsSink();
    const engine = new AnimationEngine(sink, { mode: 'js' });

    const backwards = engine.animate(1, {
      kind: 'timing',
      durationMs: 100,
      delayMs: 50,
      fill: 'backwards',
      from: { opacity: 0.2 },
      to: { opacity: 1 },
    });
    expect(backwards.state).toBe('pending');
    expect(hostOpacities.at(-1)?.opacity).toBeCloseTo(0.2, 4);

    engine.tick(25);
    expect(backwards.state).toBe('pending');

    engine.tick(75); // total 100ms => 50ms active => progress 0.5
    expect(backwards.state).toBe('running');
    expect(hostOpacities.at(-1)?.opacity).toBeCloseTo(0.6, 4);

    engine.tick(100); // finishes => fill:'backwards' reverts to base (1)
    expect(backwards.state).toBe('finished');
    expect(await backwards.finished).toBe('finished');
    expect(hostOpacities.at(-1)?.opacity).toBe(1);

    const alt = engine.animate(2, {
      kind: 'timing',
      durationMs: 100,
      iterations: 2,
      direction: 'alternate',
      fill: 'forwards',
      playbackRate: 2,
      from: { translateX: 0 },
      to: { translateX: 100 },
    });

    engine.tick(25); // 50ms scaled => iter 0, p=0.5 => 50
    expect(engine.getLiveValue(2, 'translateX')).toBeCloseTo(50, 3);
    engine.tick(50); // 150ms scaled => iter 1 (reverse), p=0.5 => 50
    expect(engine.getLiveValue(2, 'translateX')).toBeCloseTo(50, 3);
    engine.tick(25); // 200ms scaled => finishes iter 1 reversed => 0
    expect(alt.state).toBe('finished');
    expect(engine.getLiveValue(2, 'translateX')).toBeCloseTo(0, 3);
  });

  it('supports keyframe segment curves and fractional iterations', () => {
    const { sink } = createJsSink();
    const engine = new AnimationEngine(sink, { mode: 'js' });

    const kf = engine.animate(1, {
      kind: 'keyframes',
      durationMs: 200,
      iterations: 1.5,
      direction: 'alternate',
      keyframes: [
        { offset: 0, translateX: 0, curve: 'linear' },
        { offset: 1, translateX: 100 },
      ],
    });

    engine.tick(300); // finishes at iter 1, frac 0.5 reversed => 50
    expect(kf.state).toBe('finished');
    expect(engine.getLiveValue(1, 'translateX')).toBeCloseTo(50, 3);
  });

  it('preserves live velocity when interrupting or retargeting a spring and leaves unrelated props running', async () => {
    const { sink } = createJsSink();
    const engine = new AnimationEngine(sink, { mode: 'js' });

    const first = engine.animate(5, {
      kind: 'spring',
      from: { translateX: 0, opacity: 0 },
      to: { translateX: 200, opacity: 1 },
      stiffness: 180,
      damping: 18,
    });

    engine.tick(48);
    const posBefore = engine.getLiveValue(5, 'translateX')!;
    const velBefore = engine.getLiveVelocity(5, 'translateX');
    expect(posBefore).toBeGreaterThan(0);
    expect(velBefore).toBeGreaterThan(50);

    // Interrupt only translateX; opacity stays on `first`.
    const second = engine.animate(5, {
      kind: 'spring',
      to: { translateX: 400 },
      stiffness: 180,
      damping: 18,
    });
    expect(first.state).toBe('running');

    engine.tick(16);
    expect(engine.getLiveValue(5, 'translateX')!).toBeGreaterThan(posBefore);
    expect(engine.getLiveVelocity(5, 'translateX')).toBeGreaterThan(0);

    // Interrupting opacity cancels `first` because no tracks remain on it.
    engine.animate(5, {
      kind: 'timing',
      durationMs: 100,
      to: { opacity: 0.5 },
    });
    expect(await first.finished).toBe('cancelled');

    // Retarget `second` in-place preserving live position and velocity.
    const posBeforeRetarget = engine.getLiveValue(5, 'translateX')!;
    const velBeforeRetarget = engine.getLiveVelocity(5, 'translateX');
    expect(velBeforeRetarget).toBeGreaterThan(0);
    second.retarget({ translateX: 100 });
    engine.tick(16);
    // Positive momentum carries it briefly forward or decelerates smoothly without snapping to 0.
    expect(engine.getLiveValue(5, 'translateX')!).toBeGreaterThan(posBeforeRetarget * 0.8);

    for (let i = 0; i < 120 && second.state !== 'finished'; i += 1) {
      engine.tick(16);
    }
    expect(second.state).toBe('finished');
    expect(engine.getLiveValue(5, 'translateX')).toBeCloseTo(100, 2);
  });

  it('springs backgroundColor RGBA values to target', () => {
    const { sink } = createJsSink();
    const engine = new AnimationEngine(sink, { mode: 'js' });

    const h = engine.animate(3, {
      kind: 'spring',
      from: { backgroundColor: 0x000000ff },
      to: { backgroundColor: 0xff0000ff },
      stiffness: 220,
      damping: 24,
    });

    engine.tick(48);
    const mid = engine.getLiveValue(3, 'backgroundColor')!;
    expect((mid >>> 24) & 0xff).toBeGreaterThan(0);
    expect((mid >>> 24) & 0xff).toBeLessThan(255);

    for (let i = 0; i < 150 && h.state !== 'finished'; i += 1) {
      engine.tick(16);
    }
    expect(h.state).toBe('finished');
    expect(engine.getLiveValue(3, 'backgroundColor')).toBe(0xff0000ff);
  });

  it('supports pause, resume, seek, cancel(commit:false), finish, advanceTo, and frame loop', async () => {
    const { sink, hostTransforms } = createJsSink();
    const queued: Array<(nowMs: number) => void> = [];
    const engine = new AnimationEngine(sink, {
      mode: 'js',
      requestFrame: (cb) => {
        queued.push(cb);
        return queued.length;
      },
      cancelFrame: vi.fn(),
    });

    const h = engine.animate(1, {
      kind: 'timing',
      durationMs: 200,
      from: { translateX: 10 },
      to: { translateX: 110 },
    });

    expect(engine.startFrameLoop()).toBe(true);
    expect(queued).toHaveLength(1);
    queued.shift()!(1000);
    queued.shift()!(1100);
    expect(engine.getLiveValue(1, 'translateX')).toBeCloseTo(60, 3);
    engine.stopFrameLoop();

    h.pause();
    engine.advanceTo(2000);
    engine.advanceTo(2100);
    expect(engine.getLiveValue(1, 'translateX')).toBeCloseTo(60, 3);

    h.seek(0.25);
    expect(engine.getLiveValue(1, 'translateX')).toBeCloseTo(35, 3);

    h.resume();
    engine.tick(50);
    expect(engine.getLiveValue(1, 'translateX')).toBeCloseTo(60, 3);

    h.cancel({ commit: false });
    expect(await h.finished).toBe('cancelled');
    // baseSnapshot defaults translateX to 0 when no prior live value existed.
    expect(hostTransforms.at(-1)).toMatchObject({
      nodeId: 1,
      propId: TransformProp.TRANSLATE_X,
      value: 0,
    });
  });
});

describe('AnimationEngine (native SAB offload mode)', () => {
  it('encodes NSA1 programs, marks interrupted tracks FROM_CURRENT, dispatches controls, and settles via handleNativeEvent', async () => {
    const { sink, submits, controls } = createNativeSink();
    const engine = new AnimationEngine(sink, { mode: 'auto' });

    const h1 = engine.animate(7, {
      kind: 'timing',
      durationMs: 250,
      curve: { kind: 'cubicBezier', x1: 0.2, y1: 0, x2: 0.4, y2: 1 },
      from: { translateY: 0 },
      to: { translateY: 100 },
    });

    expect(submits).toHaveLength(1);
    expect(submits[0]!.nodeId).toBe(7);
    expect(submits[0]!.kind).toBe(AnimKind.TIMING);

    const decoded1 = decodeAnimationProgram(submits[0]!.programBytes);
    expect(decoded1.animId).toBe(h1.id);
    expect(decoded1.curveKind).toBe(AnimCurveKind.CUBIC_BEZIER);
    expect(decoded1.tracks[0]?.propId).toBe(AnimTrackProp.TRANSLATE_Y);
    expect(decoded1.tracks[0]?.stops[0]?.flags).toBe(0);

    // Interrupt translateY with a new spring; expect INTERRUPT_EXISTING + FROM_CURRENT.
    const h2 = engine.animate(7, {
      kind: 'spring',
      to: { translateY: 200 },
      stiffness: 200,
      damping: 22,
    });
    expect(await h1.finished).toBe('cancelled');
    const decoded2 = decodeAnimationProgram(submits[1]!.programBytes);
    expect(decoded2.kind).toBe(AnimKind.SPRING);
    expect(decoded2.flags & AnimFlag.INTERRUPT_EXISTING).not.toBe(0);
    expect(decoded2.tracks[0]?.stops[0]?.flags).toBe(ANIM_STOP_FLAG_FROM_CURRENT);

    h2.pause();
    h2.resume();
    h2.seek(0.4);
    h2.setPlaybackRate(1.5);
    expect(controls.map((c) => c.action)).toEqual([
      AnimControlOp.PAUSE,
      AnimControlOp.RESUME,
      AnimControlOp.SEEK,
      AnimControlOp.SET_PLAYBACK_RATE,
    ]);
    expect(u32ToF32(controls[2]!.arg1!)).toBeCloseTo(0.4, 5);
    expect(u32ToF32(controls[3]!.arg1!)).toBeCloseTo(1.5, 5);
    expect(controls[0]!.arg1).toBe(0);

    // Retarget allocates a new native animId so a late cancel on the old one does not settle h2.
    h2.retarget({ translateY: 50 });
    const decoded3 = decodeAnimationProgram(submits[2]!.programBytes);
    expect(decoded3.animId).not.toBe(decoded2.animId);
    expect(decoded3.tracks[0]?.stops[0]?.flags).toBe(ANIM_STOP_FLAG_FROM_CURRENT);
    expect(decoded3.tracks[0]?.stops[1]?.value).toBe(50);

    engine.handleNativeEvent(decoded2.animId, 'cancel');
    expect(h2.state).toBe('running');

    engine.handleNativeEvent(decoded3.animId, 'finish');
    expect(h2.state).toBe('finished');
    expect(await h2.finished).toBe('finished');
  });

  it('throws when mode:"native" is forced without sink hooks or with custom JS easing', () => {
    const jsOnly = createJsSink();
    const forced = new AnimationEngine(jsOnly.sink, { mode: 'native' });
    expect(() =>
      forced.animate(1, { kind: 'timing', durationMs: 100, to: { opacity: 0 } }),
    ).toThrow(/submitHostAnimation/);

    const native = createNativeSink();
    const nativeEngine = new AnimationEngine(native.sink, { mode: 'native' });
    expect(() =>
      nativeEngine.animate(1, {
        kind: 'timing',
        durationMs: 100,
        curve: (t) => t * t,
        to: { opacity: 0 },
      }),
    ).toThrow(/custom JS easing/);

    // In auto mode, custom JS easing falls back cleanly to JS mirror.
    const autoEngine = new AnimationEngine(native.sink, { mode: 'auto' });
    const h = autoEngine.animate(1, {
      kind: 'timing',
      durationMs: 100,
      curve: (t) => t * t,
      from: { opacity: 0 },
      to: { opacity: 1 },
    });
    expect(native.submits).toHaveLength(0);
    autoEngine.tick(50);
    expect(autoEngine.getLiveValue(1, 'opacity')).toBeCloseTo(0.25, 4);
    expect(h.state).toBe('running');
  });

  it('cancelNode emits a single CANCEL_NODE control op for native animations', () => {
    const { sink, controls } = createNativeSink();
    const engine = new AnimationEngine(sink, { mode: 'native' });

    const a = engine.animate(9, { kind: 'timing', durationMs: 200, to: { opacity: 0 } });
    const b = engine.animate(9, { kind: 'timing', durationMs: 200, to: { translateX: 50 } });
    engine.cancelNode(9, { commit: true });

    expect(a.state).toBe('cancelled');
    expect(b.state).toBe('cancelled');
    expect(controls).toHaveLength(1);
    expect(controls[0]).toEqual({
      nodeId: 9,
      action: AnimControlOp.CANCEL_NODE,
      animId: 0,
      arg1: 1,
    });
    expect(f32ToU32(1)).toBe(0x3f800000);
  });
});

describe('timelines, interpolators, and FLIP shared elements', () => {
  it('runs parallel, sequence, and stagger timelines deterministically', async () => {
    const { sink } = createJsSink();
    const engine = new AnimationEngine(sink, { mode: 'js' });

    const seq = engine.sequence([
      { nodeId: 1, spec: { kind: 'timing', durationMs: 100, from: { opacity: 0 }, to: { opacity: 1 } } },
      { nodeId: 2, spec: { kind: 'timing', durationMs: 100, from: { opacity: 0 }, to: { opacity: 1 } } },
    ]);

    engine.tick(50);
    expect(engine.getLiveValue(1, 'opacity')).toBeCloseTo(0.5, 4);
    expect(engine.getLiveValue(2, 'opacity')).toBeUndefined();

    engine.tick(50); // t=100: node 1 finishes, node 2 starts at t=0 (opacity 0)
    expect(engine.getLiveValue(1, 'opacity')).toBe(1);
    expect(engine.getLiveValue(2, 'opacity')).toBe(0);

    engine.tick(100);
    expect(await seq.finished).toEqual(['finished', 'finished']);
    expect(engine.getLiveValue(2, 'opacity')).toBe(1);

    // Same-node overlapping sequence chains synchronously without cancelling the first entry.
    const sameNodeSeq = engine.sequence([
      { nodeId: 10, spec: { kind: 'timing', durationMs: 100, from: { opacity: 0 }, to: { opacity: 1 } } },
      { nodeId: 10, spec: { kind: 'timing', durationMs: 100, from: { opacity: 1 }, to: { opacity: 0.2 } } },
    ]);
    engine.tick(100);
    expect(engine.getLiveValue(10, 'opacity')).toBe(1);
    engine.tick(50);
    expect(engine.getLiveValue(10, 'opacity')).toBeCloseTo(0.6, 4);
    engine.tick(50);
    expect(await sameNodeSeq.finished).toEqual(['finished', 'finished']);
    expect(engine.getLiveValue(10, 'opacity')).toBeCloseTo(0.2, 4);

    const stag = engine.stagger(50, [
      { nodeId: 3, spec: { kind: 'timing', durationMs: 100, from: { translateX: 0 }, to: { translateX: 100 } } },
      { nodeId: 4, spec: { kind: 'timing', durationMs: 100, from: { translateX: 0 }, to: { translateX: 100 } } },
    ]);
    engine.tick(75);
    expect(engine.getLiveValue(3, 'translateX')).toBeCloseTo(75, 3);
    expect(engine.getLiveValue(4, 'translateX')).toBeCloseTo(25, 3);
    engine.tick(100);
    expect(await stag.finished).toEqual(['finished', 'finished']);
  });

  it('interpolates scroll/gesture ranges with clamp, extend, identity, and colors', () => {
    const clamped = createInterpolator([0, 100], [0, 1]);
    expect(clamped(-50)).toBe(0);
    expect(clamped(50)).toBeCloseTo(0.5, 5);
    expect(clamped(150)).toBe(1);

    const extended = createInterpolator([0, 100], [10, 30], {
      extrapolateLeft: 'extend',
      extrapolateRight: 'identity',
    });
    expect(extended(-50)).toBeCloseTo(0, 5);
    expect(extended(150)).toBe(150);

    expect(() => createInterpolator([0], [0])).toThrow(RangeError);
    expect(() => createInterpolator([10, 0], [0, 1])).toThrow(RangeError);
    expect(() => createInterpolator([0, 1], [0, 1, 2])).toThrow(RangeError);

    const color = createColorInterpolator([0, 1], [0x000000ff, 0xff0000ff]);
    expect(color(0.5)).toBe(0x800000ff);
  });

  it('computes FLIP transforms guarding zero-size rects and settles shared elements to identity', async () => {
    expect(
      computeFlipTransform(
        { x: 10, y: 20, width: 50, height: 100 },
        { x: 110, y: 70, width: 100, height: 200 },
      ),
    ).toEqual({
      translateX: -100,
      translateY: -50,
      scaleX: 0.5,
      scaleY: 0.5,
    });

    expect(
      computeFlipTransform(
        { x: 0, y: 0, width: 0, height: 40 },
        { x: 10, y: 10, width: 100, height: 0 },
      ),
    ).toEqual({
      translateX: -10,
      translateY: -10,
      scaleX: 1,
      scaleY: 1,
    });

    const { sink } = createJsSink();
    const engine = new AnimationEngine(sink, { mode: 'js' });
    const tl = animateSharedElements(
      engine,
      [
        {
          key: 'hero',
          targetNodeId: 12,
          fromRect: { x: 10, y: 20, width: 50, height: 50 },
          toRect: { x: 110, y: 120, width: 100, height: 100 },
        },
      ],
      { kind: 'timing', durationMs: 200, curve: 'linear' },
    );

    engine.tick(100);
    expect(engine.getLiveValue(12, 'translateX')).toBeCloseTo(-50, 3);
    expect(engine.getLiveValue(12, 'scaleX')).toBeCloseTo(0.75, 3);

    engine.tick(100);
    expect(await tl.finished).toEqual(['finished']);
    expect(engine.getLiveValue(12, 'translateX')).toBe(0);
    expect(engine.getLiveValue(12, 'translateY')).toBe(0);
    expect(engine.getLiveValue(12, 'scaleX')).toBe(1);
    expect(engine.getLiveValue(12, 'scaleY')).toBe(1);
  });

  it('drives animateSharedElements through a minimal SharedElementAnimator mock', async () => {
    const calls: Array<{ nodeId: number; spec: AnimationSpec }> = [];
    const mockAnimator: SharedElementAnimator<number> = {
      animate(nodeId, spec): AnimationHandle<number> {
        calls.push({ nodeId, spec });
        return {
          id: createAnimationId(calls.length),
          nodeId,
          state: 'finished',
          progress: 1,
          currentTimeMs: 0,
          playbackRate: 1,
          finished: Promise.resolve('finished'),
          pause: vi.fn(),
          resume: vi.fn(),
          cancel: vi.fn(),
          finish: vi.fn(),
          seek: vi.fn(),
          setPlaybackRate: vi.fn(),
          retarget: vi.fn(),
        };
      },
    };

    const tl = animateSharedElements(
      mockAnimator,
      [
        {
          key: 'card',
          targetNodeId: 42,
          fromRect: { x: 0, y: 0, width: 100, height: 50 },
          toRect: { x: 50, y: 25, width: 200, height: 100 },
        },
      ],
      { kind: 'timing', durationMs: 150, curve: 'linear' },
    );

    expect(calls).toHaveLength(1);
    expect(calls[0]!.nodeId).toBe(42);
    expect(calls[0]!.spec).toMatchObject({
      kind: 'timing',
      durationMs: 150,
      curve: 'linear',
      from: { translateX: -50, translateY: -25, scaleX: 0.5, scaleY: 0.5 },
      to: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 },
    });
    expect(await tl.finished).toEqual(['finished']);
  });
});
