import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Color } from '@ns-experiment/core';
import {
  ANIM_PROGRAM_MAGIC,
  ANIM_PROGRAM_VERSION,
  AnimControlOp,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
  AnimTrackProp,
  Animation,
  AnimationCurve,
  Button,
  CompatColor,
  CssAnimationProperty,
  CssScope,
  CssTransitionManager,
  CubicBezierAnimationCurve,
  FadeTransition,
  FlipTransition,
  Frame,
  KeyframeAnimation,
  Label,
  ModalTransition,
  Page,
  PageTransition,
  SAB_RING_HEADER_BYTES,
  SAB_RING_SLOT_WORDS,
  SharedTransition,
  SharedTransitionAnimationType,
  SharedTransitionHelper,
  SlideTransition,
  StackLayout,
  StandardKernelOpcode,
  StandardSabRing,
  StandardSabSession,
  TransformProp,
  View,
  clearTaggedAdditionalCSS,
  installStandardSabSession,
  parseTransitionDeclarations,
  runPageTransition,
  setAnimationClock,
  setColorConstructor,
  stepCompatAnimations,
  type AnimationClock,
  type ExternalColorConstructor,
  type StandardSabFlushTransport,
} from '../src/index.js';

interface RecordedCommand {
  opcode: number;
  flags: number;
  propId: number;
  nodeId: number;
  arg0: number;
  arg1: number;
  slabBytes?: Uint8Array;
}

function createRecordingSabSession(): {
  session: StandardSabSession;
  commands: RecordedCommand[];
  flushAll(): number;
} {
  const ring = StandardSabRing.create({ capacity: 128, slabCapacity: 64 * 1024 });
  const commands: RecordedCommand[] = [];

  const transport: StandardSabFlushTransport = {
    flush(ringBytes: Uint8Array): number {
      const header = new Uint32Array(ringBytes.buffer, ringBytes.byteOffset, 16);
      const capacity = header[2]!;
      const mask = capacity - 1;
      const writeIdx = Atomics.load(header, 4);
      let readIdx = Atomics.load(header, 8);
      const slabOffset = header[12]!;
      const slots = new Uint32Array(
        ringBytes.buffer,
        ringBytes.byteOffset + SAB_RING_HEADER_BYTES,
        capacity * SAB_RING_SLOT_WORDS,
      );
      let count = 0;
      while (((writeIdx - readIdx) >>> 0) > 0) {
        const base = (readIdx & mask) * SAB_RING_SLOT_WORDS;
        const word0 = slots[base]!;
        const opcode = word0 & 0xff;
        const flags = (word0 >>> 8) & 0xff;
        const propId = (word0 >>> 16) & 0xffff;
        const nodeId = slots[base + 1]!;
        const arg0 = slots[base + 2]!;
        const arg1 = slots[base + 3]!;
        const rec: RecordedCommand = { opcode, flags, propId, nodeId, arg0, arg1 };
        if ((flags & 0x01) !== 0) {
          rec.slabBytes = ringBytes.slice(slabOffset + arg0, slabOffset + arg0 + arg1);
        }
        commands.push(rec);
        readIdx = (readIdx + 1) >>> 0;
        count++;
      }
      Atomics.store(header, 8, readIdx);
      Atomics.store(header, 14, 0);
      return count;
    },
  };

  const session = new StandardSabSession({ transport, ring });
  return {
    session,
    commands,
    flushAll: () => session.flush(),
  };
}

interface DecodedNsa1 {
  magic: number;
  version: number;
  animId: number;
  kind: number;
  flags: number;
  durationMs: number;
  delayMs: number;
  iterations: number;
  curveKind: number;
  p0: number;
  p1: number;
  p2: number;
  p3: number;
  restParams: number;
  trackCount: number;
  auxNodeId: number;
  tracks: Array<{
    propId: number;
    stops: Array<{ offset: number; value: number; segCurve: number; stopFlags: number }>;
  }>;
}

function decodeNsa1(bytes: Uint8Array): DecodedNsa1 {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const trackCount = dv.getUint32(56, true);
  const tracks: DecodedNsa1['tracks'] = [];
  let off = 64;
  for (let i = 0; i < trackCount; i++) {
    const propId = dv.getUint32(off, true);
    const stopCount = dv.getUint32(off + 4, true);
    off += 8;
    const isColor = propId === AnimTrackProp.BACKGROUND_COLOR;
    const stops: DecodedNsa1['tracks'][number]['stops'] = [];
    for (let s = 0; s < stopCount; s++) {
      stops.push({
        offset: dv.getFloat32(off, true),
        value: isColor ? dv.getUint32(off + 4, true) : dv.getFloat32(off + 4, true),
        segCurve: dv.getUint32(off + 8, true),
        stopFlags: dv.getUint32(off + 12, true),
      });
      off += 16;
    }
    tracks.push({ propId, stops });
  }
  expect(off).toBe(bytes.byteLength);
  return {
    magic: dv.getUint32(0, true),
    version: dv.getUint32(4, true),
    animId: dv.getUint32(8, true),
    kind: dv.getUint32(12, true),
    flags: dv.getUint32(16, true),
    durationMs: dv.getFloat32(20, true),
    delayMs: dv.getFloat32(24, true),
    iterations: dv.getFloat32(28, true),
    curveKind: dv.getUint32(32, true),
    p0: dv.getFloat32(36, true),
    p1: dv.getFloat32(40, true),
    p2: dv.getFloat32(44, true),
    p3: dv.getFloat32(48, true),
    restParams: dv.getUint32(52, true),
    trackCount,
    auxNodeId: dv.getUint32(60, true),
    tracks,
  };
}

function createManualClock(): AnimationClock {
  let now = 0;
  let nextId = 1;
  return {
    now: () => now,
    schedule: () => nextId++,
    cancel: () => {},
  };
}

function cleanupFrames(): void {
  for (const frame of [...Frame._stack()]) {
    try {
      frame._tearDownUI(true);
    } catch {
      // ignore
    }
    frame._removeFromFrameStack();
  }
}

beforeEach(() => {
  setAnimationClock(createManualClock());
});

afterEach(() => {
  setAnimationClock(null);
  installStandardSabSession(null);
  setColorConstructor(null);
  clearTaggedAdditionalCSS();
  cleanupFrames();
});

describe('View.animate(), Animation, and SAB "NSA1" wire format', () => {
  it('interpolates opacity, transform, size, borderRadius, elevation, and color deterministically', async () => {
    setColorConstructor(Color as unknown as ExternalColorConstructor);
    const box = new View();
    box.opacity = 1;
    box.translateX = 0;
    box.translateY = 0;
    box.scaleX = 1;
    box.scaleY = 1;
    box.rotate = 0;
    box.rotateX = 0;
    box.rotateY = 0;
    box.width = 100;
    box.height = 50;
    box.borderRadius = 0;
    box.androidElevation = 0;
    box.backgroundColor = new Color('#FF0000');

    const animPromise = box.animate({
      opacity: 0,
      translate: { x: 100, y: -40 },
      scale: { x: 2, y: 0.5 },
      rotate: 90,
      rotateX: 30,
      rotateY: 60,
      width: 200,
      height: 150,
      borderRadius: 16,
      elevation: 8,
      backgroundColor: '#0000FF',
      duration: 200,
      curve: AnimationCurve.linear,
    });

    expect(animPromise).toBeInstanceOf(Promise);
    expect(typeof animPromise.cancel).toBe('function');

    stepCompatAnimations(100);
    expect(box.opacity).toBeCloseTo(0.5, 4);
    expect(box.translateX).toBeCloseTo(50, 4);
    expect(box.translateY).toBeCloseTo(-20, 4);
    expect(box.scaleX).toBeCloseTo(1.5, 4);
    expect(box.scaleY).toBeCloseTo(0.75, 4);
    expect(box.rotate).toBeCloseTo(45, 4);
    expect(box.rotateX).toBeCloseTo(15, 4);
    expect(box.rotateY).toBeCloseTo(30, 4);
    expect(box.width).toBeCloseTo(150, 4);
    expect(box.height).toBeCloseTo(100, 4);
    expect(box.borderRadius).toBeCloseTo(8, 4);
    expect(box.androidElevation).toBeCloseTo(4, 4);
    expect(box.backgroundColor).toBeInstanceOf(Color);
    const midColor = box.backgroundColor as Color;
    expect(midColor.r).toBeCloseTo(128, 0);
    expect(midColor.g).toBe(0);
    expect(midColor.b).toBeCloseTo(128, 0);

    stepCompatAnimations(100);
    await animPromise;
    expect(box.opacity).toBe(0);
    expect(box.translateX).toBe(100);
    expect(box.translateY).toBe(-40);
    expect((box.backgroundColor as Color).hex).toBe('#0000FF');
  });

  it('supports parallel & playSequentially animations, cubic-bezier curves, damped springs, and cancel/commitOnCancel', async () => {
    const v1 = new View();
    v1.opacity = 1;
    v1.translateX = 0;

    // Sequential: opacity 1->0 (100ms), then translateX 0->50 (100ms)
    const seq = new Animation(
      [
        { target: v1, opacity: 0, duration: 100, curve: AnimationCurve.linear },
        { target: v1, translate: { x: 50 }, duration: 100, curve: AnimationCurve.linear },
      ],
      true,
    );
    const seqPromise = seq.play();
    expect(seq.isPlaying).toBe(true);

    stepCompatAnimations(50);
    expect(v1.opacity).toBeCloseTo(0.5, 4);
    expect(v1.translateX).toBe(0);

    stepCompatAnimations(50);
    expect(v1.opacity).toBe(0);
    expect(v1.translateX).toBe(0);

    stepCompatAnimations(50);
    expect(v1.translateX).toBeCloseTo(25, 4);

    stepCompatAnimations(50);
    await seqPromise;
    expect(seq.isPlaying).toBe(false);
    expect(v1.translateX).toBe(50);

    // Parallel with cubic-bezier non-linear curve
    const v2 = new View();
    v2.translateX = 0;
    const v3 = new View();
    v3.opacity = 0;
    const bezier = new CubicBezierAnimationCurve(0.42, 0, 1, 1); // ease-in
    const par = new Animation([
      { target: v2, translate: { x: 100 }, duration: 200, curve: bezier },
      { target: v3, opacity: 1, duration: 200, curve: AnimationCurve.linear },
    ]);
    const parPromise = par.play();
    stepCompatAnimations(100);
    expect(v2.translateX).toBeLessThan(40); // ease-in lags linear midpoint (50)
    expect(v3.opacity).toBeCloseTo(0.5, 4);
    stepCompatAnimations(100);
    await parPromise;
    expect(v2.translateX).toBe(100);
    expect(v3.opacity).toBe(1);

    // Underdamped spring overshoots 100 before settling
    const vSpring = new View();
    vSpring.translateX = 0;
    const springPromise = vSpring.animate({
      translate: { x: 100 },
      curve: { kind: 'spring', tension: 180, friction: 8, mass: 1, velocity: 0 },
    });
    let sawOvershoot = false;
    for (let i = 0; i < 120; i++) {
      stepCompatAnimations(32);
      if (vSpring.translateX > 102) {
        sawOvershoot = true;
      }
    }
    await springPromise;
    expect(sawOvershoot).toBe(true);
    expect(vSpring.translateX).toBe(100);

    // Cancel without commitOnCancel keeps mid-flight value; with commitOnCancel snaps to final
    const vCancel = new View();
    vCancel.opacity = 1;
    const c1 = vCancel.animate({ opacity: 0, duration: 200, curve: AnimationCurve.linear });
    stepCompatAnimations(50);
    expect(vCancel.opacity).toBeCloseTo(0.75, 4);
    c1.cancel();
    await c1;
    expect(vCancel.opacity).toBeCloseTo(0.75, 4);

    const c2 = vCancel.animate({
      opacity: 0,
      duration: 200,
      curve: AnimationCurve.linear,
      commitOnCancel: true,
    });
    stepCompatAnimations(50);
    c2.cancel();
    await c2;
    expect(vCancel.opacity).toBe(0);
  });

  it('copies raw binary bytes via StandardSabRing.pushBytes and emits byte-accurate "NSA1" programs with lifecycle round-trip', async () => {
    const ring = StandardSabRing.create({ capacity: 16, slabCapacity: 1024 });
    const raw = new Uint8Array([0x00, 0x31, 0x80, 0xfe, 0xff, 0x4e, 0x53, 0x41]);
    expect(ring.pushBytes(StandardKernelOpcode.HOST_ANIM_SUBMIT, 7, AnimKind.TIMING, raw)).toBe(true);
    const slabOffset = ring.slabOffset;
    expect(ring.bytes.slice(slabOffset, slabOffset + raw.length)).toEqual(raw);

    const { session, commands, flushAll } = createRecordingSabSession();
    installStandardSabSession(session);

    const box = new View();
    box.opacity = 1;
    box.translateX = 0;
    box.backgroundColor = new CompatColor('#FF0000');
    box._setupUI(null);
    flushAll();
    commands.length = 0;

    // originX/originY default to 0.5 and emit HOST_SET_TRANSFORM (0x67)
    expect(box.originX).toBe(0.5);
    expect(box.originY).toBe(0.5);
    box.originX = 0.25;
    box.originY = 0.75;
    flushAll();
    expect(commands.filter((c) => c.opcode === StandardKernelOpcode.HOST_SET_TRANSFORM)).toEqual([
      expect.objectContaining({ propId: TransformProp.ORIGIN_X, nodeId: box._sabNodeId }),
      expect.objectContaining({ propId: TransformProp.ORIGIN_Y, nodeId: box._sabNodeId }),
    ]);
    commands.length = 0;

    // Submit animation with color + translate + opacity
    const p1 = box.animate({
      opacity: 0.2,
      translate: { x: 80 },
      backgroundColor: '#0000FF',
      duration: 250,
      delay: 40,
      curve: AnimationCurve.cubicBezier(0.1, 0.2, 0.3, 0.9),
    });
    flushAll();

    const submitCmd = commands.find((c) => c.opcode === StandardKernelOpcode.HOST_ANIM_SUBMIT);
    expect(submitCmd).toBeDefined();
    expect(submitCmd!.propId).toBe(AnimKind.TIMING);
    expect(submitCmd!.nodeId).toBe(box._sabNodeId);
    const decoded = decodeNsa1(submitCmd!.slabBytes!);
    expect(decoded.magic).toBe(ANIM_PROGRAM_MAGIC);
    expect(decoded.version).toBe(ANIM_PROGRAM_VERSION);
    expect(decoded.kind).toBe(AnimKind.TIMING);
    expect(decoded.flags).toBe(AnimFlag.FILL_FORWARDS | AnimFlag.INTERRUPT_EXISTING);
    expect(decoded.durationMs).toBeCloseTo(250, 3);
    expect(decoded.delayMs).toBeCloseTo(40, 3);
    expect(decoded.iterations).toBe(1);
    expect(decoded.curveKind).toBe(AnimCurveKind.CUBIC_BEZIER);
    expect(decoded.p0).toBeCloseTo(0.1, 4);
    expect(decoded.p1).toBeCloseTo(0.2, 4);
    expect(decoded.p2).toBeCloseTo(0.3, 4);
    expect(decoded.p3).toBeCloseTo(0.9, 4);
    expect(decoded.trackCount).toBe(3);
    const colorTrack = decoded.tracks.find((t) => t.propId === AnimTrackProp.BACKGROUND_COLOR)!;
    // Canonical NSA1 wire format packs colors as 0xRRGGBBAA (red = 0xFF0000FF, blue = 0x0000FFFF)
    expect(colorTrack.stops[0]!.value).toBe(0xff0000ff);
    expect(colorTrack.stops[1]!.value).toBe(0x0000ffff);
    expect(colorTrack.stops[0]!.segCurve).toBe(0xffffffff);

    // Native anim:start -> anim:finish commits JS properties
    session.dispatchUiEvent(box._sabNodeId, 'anim:start', String(decoded.animId));
    expect(box.opacity).toBe(1);
    session.dispatchUiEvent(box._sabNodeId, 'anim:finish', String(decoded.animId));
    await p1;
    expect(box.opacity).toBe(0.2);
    expect(box.translateX).toBe(80);
    expect((box.backgroundColor as CompatColor).argb >>> 0).toBe(0xff0000ff);

    // Cancel emits HOST_ANIM_CONTROL (0x69) CANCEL
    commands.length = 0;
    const p2 = box.animate({ opacity: 1, duration: 300 });
    flushAll();
    const submit2 = commands.find((c) => c.opcode === StandardKernelOpcode.HOST_ANIM_SUBMIT)!;
    const animId2 = decodeNsa1(submit2.slabBytes!).animId;
    p2.cancel();
    flushAll();
    await p2;
    expect(commands).toContainEqual(
      expect.objectContaining({
        opcode: StandardKernelOpcode.HOST_ANIM_CONTROL,
        propId: AnimControlOp.CANCEL,
        nodeId: box._sabNodeId,
        arg0: animId2,
      }),
    );

    // Native anim:cancel resolves cleanly
    commands.length = 0;
    const p3 = box.animate({ opacity: 0.9, duration: 300 });
    flushAll();
    const animId3 = decodeNsa1(
      commands.find((c) => c.opcode === StandardKernelOpcode.HOST_ANIM_SUBMIT)!.slabBytes!,
    ).animId;
    session.dispatchUiEvent(box._sabNodeId, 'anim:cancel', String(animId3));
    await p3;
    expect(box.opacity).toBe(0.2);
  });
});

describe('Real interpolated CSS @keyframes & CSS transition', () => {
  it('interpolates multi-stop @keyframes with per-keyframe curves, alternate, forwards, and cancel restore', async () => {
    const scope = new CssScope(`
      @keyframes bounceFade {
        0% { opacity: 0; translate-x: 0; animation-timing-function: linear; }
        50% { opacity: 1; translate-x: 100; animation-timing-function: ease-in; }
        100% { opacity: 0.2; translate-x: 200; }
      }
      .run {
        animation-name: bounceFade;
        animation-duration: 200ms;
        animation-iteration-count: 2;
        animation-direction: alternate;
        animation-fill-mode: forwards;
      }
    `);

    const label = new Label();
    label.className = 'run';
    const sel = scope.query(label as any)[0]!;
    const animInfo = scope.getAnimations(sel.ruleset)![0]!;
    expect(animInfo.direction).toBe('alternate');
    expect(animInfo.fillMode).toBe('forwards');

    const kf = KeyframeAnimation.keyframeAnimationFromInfo(animInfo)!;
    const promise = kf.play(label);
    stepCompatAnimations(50); // t=0.25 (halfway between 0% and 50%, linear)
    expect(label.opacity).toBeCloseTo(0.5, 3);
    expect(label.translateX).toBeCloseTo(50, 3);

    stepCompatAnimations(50); // t=0.5
    expect(label.opacity).toBeCloseTo(1, 3);
    expect(label.translateX).toBeCloseTo(100, 3);

    stepCompatAnimations(150); // iter 1 (alternate reverse), t=0.25 -> localProgress=0.75 (ease-in)
    expect(label.translateX).toBeGreaterThan(100);
    expect(label.translateX).toBeLessThan(150);

    stepCompatAnimations(150); // complete iter 1 -> ends at offset 0 (alternate)
    await promise;
    expect(label.opacity).toBe(0);
    expect(label.translateX).toBe(0);

    // Cancel restores CssAnimationProperty local value cleanly
    class PropBox extends View {
      declare customGlow: number;
    }
    const customGlow = new CssAnimationProperty<PropBox, number>({
      name: 'customGlow',
      cssName: 'custom-glow',
      defaultValue: 0,
      valueConverter: (v) => Number.parseFloat(v),
    });
    customGlow.register(PropBox);

    const glowScope = new CssScope(`
      @keyframes glow {
        from { custom-glow: 10; }
        to { custom-glow: 100; }
      }
      .g { animation: glow 200ms linear; }
    `);
    const pb = new PropBox();
    pb.className = 'g';
    customGlow.setCssValue(pb, 2);
    pb.customGlow = 5;
    const glowInfo = glowScope.getAnimations(glowScope.query(pb as any)[0]!.ruleset)![0]!;
    const glowKf = KeyframeAnimation.keyframeAnimationFromInfo(glowInfo)!;
    const gp = glowKf.play(pb);
    stepCompatAnimations(100);
    expect(pb.customGlow).toBeCloseTo(55, 2);
    glowKf.cancel();
    await gp;
    expect(pb.customGlow).toBe(5);
  });

  it('offloads CSS @keyframes to SAB "NSA1" with AnimKind.KEYFRAMES and direction/fill flags', async () => {
    const { session, commands, flushAll } = createRecordingSabSession();
    installStandardSabSession(session);

    const scope = new CssScope(`
      @keyframes pulse {
        from { opacity: 0.2; }
        to { opacity: 1; }
      }
      .p {
        animation: pulse 150ms ease-out 2 alternate both;
      }
    `);
    const lbl = new Label();
    lbl.className = 'p';
    lbl._setupUI(null);
    flushAll();
    commands.length = 0;

    const info = scope.getAnimations(scope.query(lbl as any)[0]!.ruleset)![0]!;
    const kf = KeyframeAnimation.keyframeAnimationFromInfo(info)!;
    const p = kf.play(lbl);
    flushAll();

    const submit = commands.find((c) => c.opcode === StandardKernelOpcode.HOST_ANIM_SUBMIT)!;
    expect(submit.propId).toBe(AnimKind.KEYFRAMES);
    const decoded = decodeNsa1(submit.slabBytes!);
    expect(decoded.kind).toBe(AnimKind.KEYFRAMES);
    expect(decoded.flags & AnimFlag.DIRECTION_ALTERNATE).toBe(AnimFlag.DIRECTION_ALTERNATE);
    expect(decoded.flags & AnimFlag.FILL_FORWARDS).toBe(AnimFlag.FILL_FORWARDS);
    expect(decoded.flags & AnimFlag.FILL_BACKWARDS).toBe(AnimFlag.FILL_BACKWARDS);

    session.dispatchUiEvent(lbl._sabNodeId, 'anim:finish', String(decoded.animId));
    await p;
    expect(lbl.opacity).toBe(0.2); // 2nd iteration alternates back to 0
  });

  it('parses CSS transition shorthand/longhand and retargets mid-flight on class toggle and :pressed', () => {
    const parsed = parseTransitionDeclarations(
      new Map([
        ['transition', 'opacity 200ms linear, background-color 400ms ease-in 50ms'],
      ]),
    );
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ property: 'opacity', durationMs: 200, delayMs: 0 });
    expect(parsed[1]).toMatchObject({ property: 'background-color', durationMs: 400, delayMs: 50 });

    const longhand = parseTransitionDeclarations(
      new Map([
        ['transition-property', 'opacity, transform'],
        ['transition-duration', '100ms, 300ms'],
        ['transition-timing-function', 'linear'],
        ['transition-delay', '0ms, 20ms'],
      ]),
    );
    expect(longhand).toHaveLength(2);
    expect(longhand[1]).toMatchObject({ property: 'transform', durationMs: 300, delayMs: 20 });

    const scope = new CssScope(`
      .card {
        opacity: 1;
        background-color: #FF0000;
        transform: translateX(0);
        transition: opacity 200ms linear, background-color 200ms linear, transform 200ms linear;
      }
      .card.dim {
        opacity: 0;
        background-color: #0000FF;
        transform: translateX(100);
      }
      .card:pressed {
        opacity: 0.5;
      }
    `);

    const card = new Button();
    card.className = 'card';
    scope.apply(card);
    expect(card.opacity).toBe(1);
    expect(card.translateX).toBe(0);

    // Trigger class toggle transition
    card.className = 'card dim';
    scope.apply(card);
    expect(card.opacity).toBe(1); // holds old value before first frame tick

    stepCompatAnimations(100);
    expect(card.opacity).toBeCloseTo(0.5, 3);
    expect(card.translateX).toBeCloseTo(50, 3);
    const midBg = card.backgroundColor as CompatColor;
    expect(midBg.r).toBeCloseTo(128, 0);
    expect(midBg.b).toBeCloseTo(128, 0);

    // Mid-flight retarget via removing class back toward opacity 1 / translateX 0
    card.className = 'card';
    scope.apply(card);
    expect(card.opacity).toBeCloseTo(0.5, 3); // starts from live mid-flight value!
    expect(card.translateX).toBeCloseTo(50, 3);

    stepCompatAnimations(100);
    expect(card.opacity).toBeCloseTo(0.75, 3);
    expect(card.translateX).toBeCloseTo(25, 3);

    stepCompatAnimations(100);
    expect(card.opacity).toBe(1);
    expect(card.translateX).toBe(0);

    // :pressed visual state triggers transition automatically
    card._addVisualState('pressed');
    stepCompatAnimations(100);
    expect(card.opacity).toBeCloseTo(0.75, 3);
    stepCompatAnimations(100);
    expect(card.opacity).toBe(0.5);

    // Cancel clears active transitions cleanly
    card._removeVisualState('pressed');
    expect(CssTransitionManager.hasActiveTransitions(card)).toBe(true);
    scope.reset(card);
    expect(CssTransitionManager.hasActiveTransitions(card)).toBe(false);
  });
});

describe('Animated Page Transitions & Real FLIP SharedTransition', () => {
  it('runs FadeTransition, SlideTransition, FlipTransition, ModalTransition, and Frame navigation transitions', async () => {
    const fromPage = new Page();
    const toPage = new Page();
    fromPage.layout(0, 0, 300, 600);
    toPage.layout(0, 0, 300, 600);

    // Fade
    const fade = runPageTransition(fromPage, toPage, new FadeTransition(200, 'linear'), false);
    stepCompatAnimations(100);
    expect(toPage.opacity).toBeCloseTo(0.5, 3);
    expect(fromPage.opacity).toBeCloseTo(0.5, 3);
    stepCompatAnimations(100);
    await fade;
    expect(toPage.opacity).toBe(1);
    expect(fromPage.opacity).toBe(1); // reset after exit

    // Slide left (forward & back)
    const slide = runPageTransition(fromPage, toPage, new SlideTransition('left', 200, 'linear'), false);
    stepCompatAnimations(100);
    expect(toPage.translateX).toBeCloseTo(150, 3);
    expect(fromPage.translateX).toBeCloseTo(-150, 3);
    stepCompatAnimations(100);
    await slide;
    expect(toPage.translateX).toBe(0);
    expect(fromPage.translateX).toBe(0);

    // Flip right
    const flip = runPageTransition(fromPage, toPage, new FlipTransition('right', 200, 'linear'), false);
    stepCompatAnimations(100);
    expect(toPage.rotateY).toBeCloseTo(45, 3);
    expect(fromPage.rotateY).toBeCloseTo(-45, 3);
    stepCompatAnimations(100);
    await flip;
    expect(toPage.rotateY).toBe(0);
    expect(fromPage.rotateY).toBe(0);

    // Modal
    const modal = runPageTransition(fromPage, toPage, new ModalTransition(200, 'linear'), false);
    stepCompatAnimations(100);
    expect(toPage.translateY).toBeCloseTo(300, 3);
    stepCompatAnimations(100);
    await modal;
    expect(toPage.translateY).toBe(0);

    // Frame.navigate with transition config
    const frame = new Frame();
    const p1 = new Page();
    const p2 = new Page();
    frame.navigate(() => p1);
    frame.navigate({ create: () => p2, transition: { name: 'fade', duration: 200, curve: 'linear' } });
    stepCompatAnimations(100);
    expect(p2.opacity).toBeCloseTo(0.5, 3);
    stepCompatAnimations(100);
    expect(p2.opacity).toBe(1);
  });

  it('computes real FLIP deltas (with zero-size guard), animates hero pairs, supports interactive scrubbing & cancel, and emits SAB auxNodeId', async () => {
    const events: Array<{ name: string; percent?: number | undefined }> = [];
    SharedTransition.events().on(SharedTransition.startedEvent, (e) =>
      events.push({ name: e.eventName, percent: e.data.percent }),
    );
    SharedTransition.events().on(SharedTransition.interactiveUpdateEvent, (e) =>
      events.push({ name: e.eventName, percent: e.data.percent }),
    );
    SharedTransition.events().on(SharedTransition.finishedEvent, (e) =>
      events.push({ name: e.eventName, percent: e.data.percent }),
    );
    SharedTransition.events().on(SharedTransition.interactiveCancelledEvent, (e) =>
      events.push({ name: e.eventName, percent: e.data.percent }),
    );

    const makePageWithHero = (x: number, y: number, w: number, h: number) => {
      const page = new Page();
      const wrap = new StackLayout();
      const hero = new Label();
      (hero as unknown as { sharedTransitionTag: string }).sharedTransitionTag = 'hero-card';
      wrap.addChild(hero);
      page.content = wrap;
      page.layout(0, 0, 400, 800);
      hero.layout(x, y, x + w, y + h);
      return { page, hero };
    };

    const src = makePageWithHero(20, 40, 100, 50);
    const dst = makePageWithHero(120, 240, 200, 200);

    const trans = new PageTransition(200, 'linear');
    SharedTransition.custom(trans, {
      pageStart: { x: 400, y: 0, width: 400, height: 800 },
      pageEnd: { x: 0, y: 0, width: 400, height: 800, duration: 200 },
    });
    SharedTransition.updateState(trans.id, {
      page: src.page,
      toPage: dst.page,
      activeType: SharedTransitionAnimationType.present,
    });
    const state = SharedTransition.getState(trans.id)!;

    let completedFlag: boolean | undefined;
    const animPromise = SharedTransitionHelper.animate(
      state,
      { completeTransition: (ok: boolean) => { completedFlag = ok; } },
      'page',
    );

    // At t=0: dx=20-120=-100, dy=40-240=-200, sx=100/200=0.5, sy=50/200=0.25
    expect(dst.hero.translateX).toBeCloseTo(-100, 3);
    expect(dst.hero.translateY).toBeCloseTo(-200, 3);
    expect(dst.hero.scaleX).toBeCloseTo(0.5, 3);
    expect(dst.hero.scaleY).toBeCloseTo(0.25, 3);

    stepCompatAnimations(100);
    expect(dst.hero.translateX).toBeCloseTo(-50, 3);
    expect(dst.hero.translateY).toBeCloseTo(-100, 3);
    expect(dst.hero.scaleX).toBeCloseTo(0.75, 3);
    expect(dst.hero.scaleY).toBeCloseTo(0.625, 3);

    stepCompatAnimations(100);
    await animPromise;
    expect(completedFlag).toBe(true);
    expect(dst.hero.translateX).toBe(0);
    expect(dst.hero.translateY).toBe(0);
    expect(dst.hero.scaleX).toBe(1);
    expect(dst.hero.scaleY).toBe(1);
    expect(events.map((e) => e.name)).toEqual([
      SharedTransition.startedEvent,
      SharedTransition.finishedEvent,
    ]);

    // Zero-size guard (scale stays 1, never NaN/Infinity)
    const zeroSrc = makePageWithHero(0, 0, 0, 0);
    const zeroDst = makePageWithHero(50, 50, 100, 100);
    const zeroTrans = new PageTransition(100, 'linear');
    SharedTransition.custom(zeroTrans, { pageEnd: { duration: 100 } });
    SharedTransition.updateState(zeroTrans.id, { page: zeroSrc.page, toPage: zeroDst.page });
    const zeroP = SharedTransitionHelper.animate(SharedTransition.getState(zeroTrans.id)!, undefined, 'page');
    expect(Number.isFinite(zeroDst.hero.scaleX)).toBe(true);
    expect(zeroDst.hero.scaleX).toBe(1);
    expect(zeroDst.hero.scaleY).toBe(1);
    stepCompatAnimations(100);
    await zeroP;

    // Interactive scrubbing: 0 -> 0.5 -> 1 -> finish, then cancel path
    events.length = 0;
    const ctrl = SharedTransitionHelper.beginInteractive(state, undefined, 'page');
    expect(ctrl.percent).toBe(0);
    ctrl.seek(0.5);
    expect(ctrl.percent).toBe(0.5);
    expect(dst.hero.translateX).toBeCloseTo(-50, 3);
    ctrl.seek(1);
    await ctrl.finish();
    expect(dst.hero.translateX).toBe(0);
    expect(events.map((e) => e.name)).toEqual([
      SharedTransition.startedEvent,
      SharedTransition.interactiveUpdateEvent,
      SharedTransition.interactiveUpdateEvent,
      SharedTransition.finishedEvent,
    ]);

    events.length = 0;
    let cancelResult: boolean | undefined;
    const ctrlCancel = SharedTransitionHelper.beginInteractive(
      state,
      { completeTransition: (ok: boolean) => { cancelResult = ok; } },
      'page',
    );
    ctrlCancel.seek(0.4);
    ctrlCancel.cancel();
    expect(cancelResult).toBe(false);
    expect(dst.hero.translateX).toBeCloseTo(-100, 3);
    expect(events.map((e) => e.name)).toEqual([
      SharedTransition.startedEvent,
      SharedTransition.interactiveUpdateEvent,
      SharedTransition.interactiveCancelledEvent,
    ]);

    // SAB SharedTransition emits AnimKind.SHARED_ELEMENT with auxNodeId = src.hero._sabNodeId
    const { session, commands, flushAll } = createRecordingSabSession();
    installStandardSabSession(session);
    const sabSrc = makePageWithHero(10, 20, 80, 40);
    const sabDst = makePageWithHero(90, 120, 160, 80);
    sabSrc.page._setupUI(null);
    sabDst.page._setupUI(null);
    flushAll();
    commands.length = 0;

    const sabTrans = new PageTransition(250, 'easeOut');
    SharedTransition.custom(sabTrans, { pageEnd: { duration: 250 } });
    SharedTransition.updateState(sabTrans.id, { page: sabSrc.page, toPage: sabDst.page });
    const sabP = SharedTransitionHelper.animate(SharedTransition.getState(sabTrans.id)!, undefined, 'page');
    flushAll();

    const heroSubmit = commands.find(
      (c) =>
        c.opcode === StandardKernelOpcode.HOST_ANIM_SUBMIT &&
        c.nodeId === sabDst.hero._sabNodeId,
    )!;
    expect(heroSubmit).toBeDefined();
    expect(heroSubmit.propId).toBe(AnimKind.SHARED_ELEMENT);
    const heroDecoded = decodeNsa1(heroSubmit.slabBytes!);
    expect(heroDecoded.kind).toBe(AnimKind.SHARED_ELEMENT);
    expect(heroDecoded.auxNodeId).toBe(sabSrc.hero._sabNodeId);

    // Finish all emitted SAB animations so promise resolves cleanly
    for (const cmd of commands.filter((c) => c.opcode === StandardKernelOpcode.HOST_ANIM_SUBMIT)) {
      const dec = decodeNsa1(cmd.slabBytes!);
      session.dispatchUiEvent(cmd.nodeId, 'anim:finish', String(dec.animId));
    }
    await sabP;

    SharedTransition.finishState(trans.id);
    SharedTransition.finishState(zeroTrans.id);
    SharedTransition.finishState(sabTrans.id);
  });
});
