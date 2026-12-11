import {
  HostVisibility,
  NODE_ID_NULL,
  StyleUnit,
  toNodeId,
  type CommandSink,
  type NodeId,
} from '@ns-experiment/kernel';

/** Native compilation targets emitted by `@ns-experiment/aot` for `@nstudio/nativescript-compiler`. */
export type AotTarget = 'swift' | 'kotlin' | 'cpp';

/**
 * Strongly-typed AOT intrinsic IR operation directly referencing `NodeId`s,
 * completely bypassing the `SharedArrayBuffer` ring queue.
 */
export type AotIntrinsicOp =
  | {
      readonly op: 'createNode';
      readonly nodeId: NodeId;
      readonly widgetOpcode: number;
      readonly flags: number;
    }
  | {
      readonly op: 'destroyNode';
      readonly nodeId: NodeId;
    }
  | {
      readonly op: 'appendChild';
      readonly parentId: NodeId;
      readonly childId: NodeId;
    }
  | {
      readonly op: 'insertBefore';
      readonly parentId: NodeId;
      readonly childId: NodeId;
      readonly anchorId: NodeId;
    }
  | {
      readonly op: 'removeChild';
      readonly parentId: NodeId;
      readonly childId: NodeId;
    }
  | {
      readonly op: 'setRoot';
      readonly rootId: NodeId;
    }
  | {
      readonly op: 'markDirty';
      readonly nodeId: NodeId;
    }
  | {
      readonly op: 'setStyleF32';
      readonly nodeId: NodeId;
      readonly propId: number;
      readonly value: number;
      readonly unit: StyleUnit;
    }
  | {
      readonly op: 'setStyleI32';
      readonly nodeId: NodeId;
      readonly propId: number;
      readonly value: number;
    }
  | {
      readonly op: 'setStyleEdgesF32';
      readonly nodeId: NodeId;
      readonly propId: number;
      readonly value: number;
      readonly edgeMask: number;
    }
  | {
      readonly op: 'resetStyle';
      readonly nodeId: NodeId;
    }
  | {
      readonly op: 'computeLayout';
      readonly rootId: NodeId;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly op: 'setHostBgColor';
      readonly nodeId: NodeId;
      readonly rgba: number;
    }
  | {
      readonly op: 'setHostOpacity';
      readonly nodeId: NodeId;
      readonly opacity: number;
    }
  | {
      readonly op: 'setHostVisibility';
      readonly nodeId: NodeId;
      readonly visibility: HostVisibility;
    }
  | {
      readonly op: 'setHostClip';
      readonly nodeId: NodeId;
      readonly clip: boolean;
    }
  | {
      readonly op: 'setWidgetProp';
      readonly nodeId: NodeId;
      readonly widgetOpcode: number;
      readonly propId: number;
      readonly arg0: number;
      readonly arg1: number;
    }
  | {
      readonly op: 'setWidgetPropF32';
      readonly nodeId: NodeId;
      readonly widgetOpcode: number;
      readonly propId: number;
      readonly value: number;
      readonly arg1: number;
    }
  | {
      readonly op: 'setWidgetStringProp';
      readonly nodeId: NodeId;
      readonly widgetOpcode: number;
      readonly propId: number;
      readonly value: string;
    }
  | {
      readonly op: 'setWidgetBytesProp';
      readonly nodeId: NodeId;
      readonly widgetOpcode: number;
      readonly propId: number;
      readonly bytes: Uint8Array;
    };

/** Immutable lowered AOT IR program ready for native code emission or direct execution. */
export interface AotProgram {
  readonly name: string;
  readonly ops: readonly AotIntrinsicOp[];
  readonly allocatedNodeIds: readonly NodeId[];
  readonly rootId: NodeId;
}

export interface AotIrRecorderOptions {
  /** Program/function name used by native code emitters. Default: `'renderScene'`. */
  readonly name?: string | undefined;
  /** Initial `NodeId` counter. Default: `1`. */
  readonly initialNodeId?: number | undefined;
}

/**
 * Records flat `@ns-experiment/kernel`, `@ns-experiment/layout-mason`, and `@ns-experiment/widget-*`
 * intrinsic calls directly into typed `AotIntrinsicOp` IR with zero SAB allocation.
 */
export class AotIrRecorder implements CommandSink<NodeId> {
  readonly name: string;
  private nextNodeId: number;
  private readonly ops: AotIntrinsicOp[] = [];
  private readonly allocated: NodeId[] = [];
  private rootId: NodeId = NODE_ID_NULL;

  constructor(options: AotIrRecorderOptions = {}) {
    this.name = options.name ?? 'renderScene';
    const initial = options.initialNodeId ?? 1;
    if (!Number.isInteger(initial) || initial < 1) {
      throw new RangeError(`initialNodeId must be an integer >= 1, received ${initial}`);
    }
    this.nextNodeId = initial >>> 0;
  }

  createNode(widgetOpcode: number, flags: number = 0): NodeId {
    const nodeId = toNodeId(this.nextNodeId);
    this.nextNodeId = (this.nextNodeId + 1) >>> 0;
    if (this.nextNodeId === 0) {
      this.nextNodeId = 1;
    }
    this.allocated.push(nodeId);
    this.ops.push({
      op: 'createNode',
      nodeId,
      widgetOpcode: widgetOpcode & 0xff,
      flags: flags >>> 0,
    });
    return nodeId;
  }

  destroyNode(nodeId: NodeId): void {
    this.ops.push({ op: 'destroyNode', nodeId });
  }

  appendChild(parentId: NodeId, childId: NodeId): void {
    this.ops.push({ op: 'appendChild', parentId, childId });
  }

  insertBefore(parentId: NodeId, childId: NodeId, anchorId: NodeId): void {
    this.ops.push({ op: 'insertBefore', parentId, childId, anchorId });
  }

  removeChild(parentId: NodeId, childId: NodeId): void {
    this.ops.push({ op: 'removeChild', parentId, childId });
  }

  setRoot(rootId: NodeId): void {
    this.rootId = rootId;
    this.ops.push({ op: 'setRoot', rootId });
  }

  markDirty(nodeId: NodeId): void {
    this.ops.push({ op: 'markDirty', nodeId });
  }

  setStyleF32(
    nodeId: NodeId,
    propId: number,
    value: number,
    unit: StyleUnit = StyleUnit.POINTS,
  ): void {
    this.ops.push({
      op: 'setStyleF32',
      nodeId,
      propId: propId & 0xffff,
      value: Math.fround(value),
      unit,
    });
  }

  setStyleI32(nodeId: NodeId, propId: number, value: number): void {
    this.ops.push({
      op: 'setStyleI32',
      nodeId,
      propId: propId & 0xffff,
      value: value | 0,
    });
  }

  setStyleEdgesF32(nodeId: NodeId, propId: number, value: number, edgeMask: number): void {
    this.ops.push({
      op: 'setStyleEdgesF32',
      nodeId,
      propId: propId & 0xffff,
      value: Math.fround(value),
      edgeMask: edgeMask >>> 0,
    });
  }

  resetStyle(nodeId: NodeId): void {
    this.ops.push({ op: 'resetStyle', nodeId });
  }

  computeLayout(rootId: NodeId, width: number, height: number): void {
    this.ops.push({
      op: 'computeLayout',
      rootId,
      width: Math.fround(width),
      height: Math.fround(height),
    });
  }

  setHostBgColor(nodeId: NodeId, rgba: number): void {
    this.ops.push({ op: 'setHostBgColor', nodeId, rgba: rgba >>> 0 });
  }

  setHostOpacity(nodeId: NodeId, opacity: number): void {
    this.ops.push({ op: 'setHostOpacity', nodeId, opacity: Math.fround(opacity) });
  }

  setHostVisibility(nodeId: NodeId, visibility: HostVisibility): void {
    this.ops.push({ op: 'setHostVisibility', nodeId, visibility });
  }

  setHostClip(nodeId: NodeId, clip: boolean): void {
    this.ops.push({ op: 'setHostClip', nodeId, clip });
  }

  setWidgetProp(
    nodeId: NodeId,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1: number = 0,
  ): void {
    this.ops.push({
      op: 'setWidgetProp',
      nodeId,
      widgetOpcode: widgetOpcode & 0xff,
      propId: propId & 0xffff,
      arg0: arg0 >>> 0,
      arg1: arg1 >>> 0,
    });
  }

  setWidgetPropF32(
    nodeId: NodeId,
    widgetOpcode: number,
    propId: number,
    value: number,
    arg1: number = 0,
  ): void {
    this.ops.push({
      op: 'setWidgetPropF32',
      nodeId,
      widgetOpcode: widgetOpcode & 0xff,
      propId: propId & 0xffff,
      value: Math.fround(value),
      arg1: arg1 >>> 0,
    });
  }

  setWidgetStringProp(nodeId: NodeId, widgetOpcode: number, propId: number, value: string): void {
    this.ops.push({
      op: 'setWidgetStringProp',
      nodeId,
      widgetOpcode: widgetOpcode & 0xff,
      propId: propId & 0xffff,
      value,
    });
  }

  setWidgetBytesProp(
    nodeId: NodeId,
    widgetOpcode: number,
    propId: number,
    bytes: Uint8Array,
  ): void {
    this.ops.push({
      op: 'setWidgetBytesProp',
      nodeId,
      widgetOpcode: widgetOpcode & 0xff,
      propId: propId & 0xffff,
      bytes: bytes.slice(),
    });
  }

  /** Freeze and return the recorded `AotProgram`. */
  build(): AotProgram {
    return Object.freeze({
      name: this.name,
      ops: Object.freeze(this.ops.slice()),
      allocatedNodeIds: Object.freeze(this.allocated.slice()),
      rootId: this.rootId,
    });
  }
}

/** Convenience helper to record a scene builder function into an `AotProgram`. */
export function recordAotProgram(
  name: string,
  builder: (sink: CommandSink<NodeId>) => void,
  options: Omit<AotIrRecorderOptions, 'name'> = {},
): AotProgram {
  const recorder = new AotIrRecorder({ ...options, name });
  builder(recorder);
  return recorder.build();
}
