import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  ANIM_PROGRAM_MAGIC,
  ANIM_PROGRAM_VERSION,
  AnimControlOp,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
  AnimTrackProp,
  Opcode,
  SubsystemKind,
  TransformProp,
  WidgetOpcode,
  controlHostAnimation,
  createKernel,
  f32ToU32,
  getOpcodeSubsystem,
  setHostTransform,
  submitHostAnimation,
  u32ToF32,
  type HostAdapter,
  type NodeId,
} from '../src/index.js';

interface RecordedHostOp {
  opcode: number;
  nodeId: NodeId;
  propId: number;
  arg0: number;
  arg1: number;
  slabBytes?: Uint8Array;
}

function readHeaderConstants(): Record<string, number> {
  const here = dirname(fileURLToPath(import.meta.url));
  const headerPath = resolve(here, '../../../../native/kernel/include/ns_kernel.h');
  const src = readFileSync(headerPath, 'utf8');
  const constants: Record<string, number> = {};

  for (const match of src.matchAll(/^#define\s+(NS_ANIM_PROGRAM_\w+)\s+(0x[0-9a-fA-F]+|\d+)u?/gm)) {
    const name = match[1];
    const raw = match[2];
    if (name !== undefined && raw !== undefined) {
      constants[name] = Number(raw);
    }
  }

  for (const match of src.matchAll(
    /^\s*(NS_(?:OP_HOST_(?:SET_TRANSFORM|ANIM_SUBMIT|ANIM_CONTROL)|TRANSFORM_\w+|ANIM_(?:KIND|CTRL|PROP|CURVE|FLAG)_\w+))\s*=\s*(0x[0-9a-fA-F]+|\d+)/gm,
  )) {
    const name = match[1];
    const raw = match[2];
    if (name !== undefined && raw !== undefined) {
      constants[name] = Number(raw);
    }
  }

  return constants;
}

describe('@ns-experiment/kernel host transform & animation ABI (0x67..0x69)', () => {
  it('matches ns_kernel.h constants byte-for-byte', () => {
    const c = readHeaderConstants();

    expect(ANIM_PROGRAM_MAGIC).toBe(c['NS_ANIM_PROGRAM_MAGIC']);
    expect(ANIM_PROGRAM_MAGIC).toBe(0x4e534131);
    expect(ANIM_PROGRAM_VERSION).toBe(c['NS_ANIM_PROGRAM_VERSION']);

    expect(Opcode.HOST_SET_TRANSFORM).toBe(c['NS_OP_HOST_SET_TRANSFORM']);
    expect(Opcode.HOST_ANIM_SUBMIT).toBe(c['NS_OP_HOST_ANIM_SUBMIT']);
    expect(Opcode.HOST_ANIM_CONTROL).toBe(c['NS_OP_HOST_ANIM_CONTROL']);

    expect(getOpcodeSubsystem(Opcode.HOST_SET_TRANSFORM)).toBe(SubsystemKind.HOST);
    expect(getOpcodeSubsystem(Opcode.HOST_ANIM_SUBMIT)).toBe(SubsystemKind.HOST);
    expect(getOpcodeSubsystem(Opcode.HOST_ANIM_CONTROL)).toBe(SubsystemKind.HOST);

    const enumParity: Array<[string, number]> = [
      ['NS_TRANSFORM_TRANSLATE_X', TransformProp.TRANSLATE_X],
      ['NS_TRANSFORM_TRANSLATE_Y', TransformProp.TRANSLATE_Y],
      ['NS_TRANSFORM_SCALE_X', TransformProp.SCALE_X],
      ['NS_TRANSFORM_SCALE_Y', TransformProp.SCALE_Y],
      ['NS_TRANSFORM_ROTATE', TransformProp.ROTATE],
      ['NS_TRANSFORM_ROTATE_X', TransformProp.ROTATE_X],
      ['NS_TRANSFORM_ROTATE_Y', TransformProp.ROTATE_Y],
      ['NS_TRANSFORM_ORIGIN_X', TransformProp.ORIGIN_X],
      ['NS_TRANSFORM_ORIGIN_Y', TransformProp.ORIGIN_Y],
      ['NS_TRANSFORM_RESET', TransformProp.RESET],

      ['NS_ANIM_KIND_TIMING', AnimKind.TIMING],
      ['NS_ANIM_KIND_SPRING', AnimKind.SPRING],
      ['NS_ANIM_KIND_KEYFRAMES', AnimKind.KEYFRAMES],
      ['NS_ANIM_KIND_SHARED_ELEMENT', AnimKind.SHARED_ELEMENT],

      ['NS_ANIM_CTRL_CANCEL', AnimControlOp.CANCEL],
      ['NS_ANIM_CTRL_PAUSE', AnimControlOp.PAUSE],
      ['NS_ANIM_CTRL_RESUME', AnimControlOp.RESUME],
      ['NS_ANIM_CTRL_FINISH', AnimControlOp.FINISH],
      ['NS_ANIM_CTRL_SEEK', AnimControlOp.SEEK],
      ['NS_ANIM_CTRL_CANCEL_NODE', AnimControlOp.CANCEL_NODE],
      ['NS_ANIM_CTRL_SET_PLAYBACK_RATE', AnimControlOp.SET_PLAYBACK_RATE],

      ['NS_ANIM_PROP_TRANSLATE_X', AnimTrackProp.TRANSLATE_X],
      ['NS_ANIM_PROP_TRANSLATE_Y', AnimTrackProp.TRANSLATE_Y],
      ['NS_ANIM_PROP_SCALE_X', AnimTrackProp.SCALE_X],
      ['NS_ANIM_PROP_SCALE_Y', AnimTrackProp.SCALE_Y],
      ['NS_ANIM_PROP_ROTATE', AnimTrackProp.ROTATE],
      ['NS_ANIM_PROP_ROTATE_X', AnimTrackProp.ROTATE_X],
      ['NS_ANIM_PROP_ROTATE_Y', AnimTrackProp.ROTATE_Y],
      ['NS_ANIM_PROP_OPACITY', AnimTrackProp.OPACITY],
      ['NS_ANIM_PROP_BACKGROUND_COLOR', AnimTrackProp.BACKGROUND_COLOR],
      ['NS_ANIM_PROP_WIDTH', AnimTrackProp.WIDTH],
      ['NS_ANIM_PROP_HEIGHT', AnimTrackProp.HEIGHT],
      ['NS_ANIM_PROP_BORDER_RADIUS', AnimTrackProp.BORDER_RADIUS],
      ['NS_ANIM_PROP_ELEVATION', AnimTrackProp.ELEVATION],

      ['NS_ANIM_CURVE_LINEAR', AnimCurveKind.LINEAR],
      ['NS_ANIM_CURVE_EASE', AnimCurveKind.EASE],
      ['NS_ANIM_CURVE_EASE_IN', AnimCurveKind.EASE_IN],
      ['NS_ANIM_CURVE_EASE_OUT', AnimCurveKind.EASE_OUT],
      ['NS_ANIM_CURVE_EASE_IN_OUT', AnimCurveKind.EASE_IN_OUT],
      ['NS_ANIM_CURVE_CUBIC_BEZIER', AnimCurveKind.CUBIC_BEZIER],
      ['NS_ANIM_CURVE_SPRING', AnimCurveKind.SPRING],
      ['NS_ANIM_CURVE_STEPS', AnimCurveKind.STEPS],

      ['NS_ANIM_FLAG_NONE', AnimFlag.NONE],
      ['NS_ANIM_FLAG_FILL_FORWARDS', AnimFlag.FILL_FORWARDS],
      ['NS_ANIM_FLAG_FILL_BACKWARDS', AnimFlag.FILL_BACKWARDS],
      ['NS_ANIM_FLAG_DIRECTION_REVERSE', AnimFlag.DIRECTION_REVERSE],
      ['NS_ANIM_FLAG_DIRECTION_ALTERNATE', AnimFlag.DIRECTION_ALTERNATE],
      ['NS_ANIM_FLAG_COMMIT_ON_CANCEL', AnimFlag.COMMIT_ON_CANCEL],
      ['NS_ANIM_FLAG_INTERRUPT_EXISTING', AnimFlag.INTERRUPT_EXISTING],
    ];

    for (const [cName, tsValue] of enumParity) {
      expect(c[cName], `missing ${cName} in ns_kernel.h`).toBeDefined();
      expect(tsValue, `${cName} mismatch`).toBe(c[cName]);
    }
  });

  it('dispatches transform, NSA1 slab submission, and animation control ops through JsKernelBackend', () => {
    const hostOps: RecordedHostOp[] = [];
    const mockHost: HostAdapter = {
      createView: vi.fn(),
      destroyView: vi.fn(),
      attachChild: vi.fn(),
      detachChild: vi.fn(),
      applyFrame: vi.fn(),
      dispatchOp: (opcode, nodeId, propId, arg0, arg1, slabBytes) => {
        hostOps.push({
          opcode,
          nodeId,
          propId,
          arg0,
          arg1,
          ...(slabBytes !== undefined ? { slabBytes: slabBytes.slice() } : {}),
        });
      },
    };

    const kernel = createKernel({ host: mockHost });
    const node = kernel.createNode(WidgetOpcode.VIEW);

    // Transform via method (default unit = 0) and flat intrinsic (explicit unit = 2)
    kernel.setHostTransform(node, TransformProp.TRANSLATE_X, -18.25);
    setHostTransform(kernel, node, TransformProp.SCALE_Y, 1.5, 2);

    // Binary "NSA1" animation program slab via method and flat intrinsic
    const program = new Uint8Array(16);
    const view = new DataView(program.buffer);
    view.setUint32(0, ANIM_PROGRAM_MAGIC, true);
    view.setUint32(4, ANIM_PROGRAM_VERSION, true);
    view.setUint32(8, AnimKind.SPRING, true);
    view.setUint32(12, AnimFlag.FILL_FORWARDS | AnimFlag.INTERRUPT_EXISTING, true);

    kernel.submitHostAnimation(node, AnimKind.SPRING, program);
    submitHostAnimation(kernel, node, AnimKind.KEYFRAMES, program);

    // All 7 control actions across method and flat intrinsic
    const seekArg = f32ToU32(0.75);
    const rateArg = f32ToU32(2.0);
    kernel.controlHostAnimation(node, AnimControlOp.CANCEL, 10);
    kernel.controlHostAnimation(node, AnimControlOp.PAUSE, 11);
    kernel.controlHostAnimation(node, AnimControlOp.RESUME, 12);
    kernel.controlHostAnimation(node, AnimControlOp.FINISH, 13);
    kernel.controlHostAnimation(node, AnimControlOp.SEEK, 14, seekArg);
    controlHostAnimation(kernel, node, AnimControlOp.CANCEL_NODE, 0);
    controlHostAnimation(kernel, node, AnimControlOp.SET_PLAYBACK_RATE, 15, rateArg);

    expect(kernel.flush()).toBe(12);
    expect(hostOps).toHaveLength(11);

    // Transform checks
    expect(hostOps[0]).toMatchObject({
      opcode: Opcode.HOST_SET_TRANSFORM,
      nodeId: node,
      propId: TransformProp.TRANSLATE_X,
      arg0: f32ToU32(-18.25),
      arg1: 0,
    });
    expect(u32ToF32(hostOps[0]?.arg0 ?? 0)).toBeCloseTo(-18.25, 5);

    expect(hostOps[1]).toMatchObject({
      opcode: Opcode.HOST_SET_TRANSFORM,
      nodeId: node,
      propId: TransformProp.SCALE_Y,
      arg0: f32ToU32(1.5),
      arg1: 2,
    });
    expect(u32ToF32(hostOps[1]?.arg0 ?? 0)).toBeCloseTo(1.5, 5);

    // NSA1 slab checks
    for (const [idx, kind] of [
      [2, AnimKind.SPRING],
      [3, AnimKind.KEYFRAMES],
    ] as const) {
      const op = hostOps[idx];
      expect(op?.opcode).toBe(Opcode.HOST_ANIM_SUBMIT);
      expect(op?.nodeId).toBe(node);
      expect(op?.propId).toBe(kind);
      expect(op?.slabBytes).toEqual(program);
    }

    // Control op checks
    const expectedControls: Array<[AnimControlOp, number, number]> = [
      [AnimControlOp.CANCEL, 10, 0],
      [AnimControlOp.PAUSE, 11, 0],
      [AnimControlOp.RESUME, 12, 0],
      [AnimControlOp.FINISH, 13, 0],
      [AnimControlOp.SEEK, 14, seekArg],
      [AnimControlOp.CANCEL_NODE, 0, 0],
      [AnimControlOp.SET_PLAYBACK_RATE, 15, rateArg],
    ];

    for (let i = 0; i < expectedControls.length; i++) {
      const [action, animId, arg1] = expectedControls[i]!;
      expect(hostOps[4 + i]).toMatchObject({
        opcode: Opcode.HOST_ANIM_CONTROL,
        nodeId: node,
        propId: action,
        arg0: animId,
        arg1,
      });
    }

    kernel.destroy();
  });
});
