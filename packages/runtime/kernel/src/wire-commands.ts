import {
  CommandFlag,
  Opcode,
  WidgetOpcode,
  f32ToU32,
  toNodeId,
  type NodeId,
} from './abi.js';
import type { CommandProducer } from './kernel.js';
import type { CommandRingBuffer } from './ring.js';
import { assertValidWireId, type DynamicCommandTarget } from './wire-types.js';

const STRICT_HEX_RE = /^[0-9a-fA-F]+$/;
const RGB_FUNC_RE =
  /^rgba?\(\s*([+-]?\d+(?:\.\d+)?)\s*(?:,\s*|\s+)([+-]?\d+(?:\.\d+)?)\s*(?:,\s*|\s+)([+-]?\d+(?:\.\d+)?)(?:\s*(?:,|\/)\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;

/**
 * Parses a numeric 32-bit ARGB color or CSS/Android color string (`transparent`, `rgb(...)`,
 * `rgba(...)`, `#RGB`, `#ARGB`, `#RRGGBB`, `#AARRGGBB`) into an unsigned 32-bit ARGB integer (`0xAARRGGBB`).
 */
export function parseWireColorToArgb(color: number | string): number {
  if (typeof color === 'number') {
    return color >>> 0;
  }
  const trimmed = color.trim();
  const lower = trimmed.toLowerCase();
  if (lower === 'transparent') {
    return 0x00000000;
  }
  if (lower.startsWith('rgb')) {
    const m = RGB_FUNC_RE.exec(trimmed);
    if (m) {
      const r = Math.max(0, Math.min(255, Math.round(Number(m[1]))));
      const g = Math.max(0, Math.min(255, Math.round(Number(m[2]))));
      const b = Math.max(0, Math.min(255, Math.round(Number(m[3]))));
      let a = 255;
      if (m[4] !== undefined) {
        const rawA = m[4].trim();
        const parsedA = rawA.endsWith('%')
          ? Number(rawA.slice(0, -1)) / 100
          : Number(rawA);
        if (Number.isFinite(parsedA)) {
          a = Math.round(Math.max(0, Math.min(1, parsedA)) * 255);
        }
      }
      return (((a & 0xff) << 24) | ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff)) >>> 0;
    }
  }
  const hex = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  if (!STRICT_HEX_RE.test(hex)) {
    throw new RangeError(`Invalid wire color value: "${color}"`);
  }
  if (hex.length === 6) {
    const rgb = Number.parseInt(hex, 16);
    return (0xff000000 | (rgb & 0xffffff)) >>> 0;
  } else if (hex.length === 8) {
    return Number.parseInt(hex, 16) >>> 0;
  } else if (hex.length === 3) {
    const r = Number.parseInt(hex[0]!, 16);
    const g = Number.parseInt(hex[1]!, 16);
    const b = Number.parseInt(hex[2]!, 16);
    return (0xff000000 | (r * 0x110000) | (g * 0x1100) | (b * 0x11)) >>> 0;
  } else if (hex.length === 4) {
    const a = Number.parseInt(hex[0]!, 16);
    const r = Number.parseInt(hex[1]!, 16);
    const g = Number.parseInt(hex[2]!, 16);
    const b = Number.parseInt(hex[3]!, 16);
    return ((a * 0x11000000) | (r * 0x110000) | (g * 0x1100) | (b * 0x11)) >>> 0;
  }
  throw new RangeError(`Invalid wire color value: "${color}"`);
}

/* ============================================================================
 * Low-level Dynamic Wire SAB Ring Writers (zero allocation on hot path)
 * ============================================================================ */

function isCommandRing(target: DynamicCommandTarget): target is CommandRingBuffer {
  return typeof Reflect.get(target, 'push') === 'function';
}

function hasCreateDynamicWithId(
  target: DynamicCommandTarget,
): target is CommandProducer & {
  createDynamicNodeWithId(
    nodeId: NodeId,
    widgetTypeId: number,
    backendId?: number,
    createFlags?: number,
  ): NodeId;
} {
  return (
    'createDynamicNodeWithId' in target &&
    typeof target.createDynamicNodeWithId === 'function'
  );
}

function hasRingProperty(target: DynamicCommandTarget): target is CommandProducer {
  return (
    'ring' in target &&
    target.ring !== undefined &&
    typeof target.ring.push === 'function'
  );
}

/**
 * Emits an `Opcode.CREATE_DYNAMIC (0x09)` command slot into the 16-byte SAB ring:
 * - `word0`: `opcode = 0x09`, `flags = 0`, `prop_id = widgetTypeId` (`1..65535`)
 * - `node_id`: `nodeId`
 * - `arg0`: `backendId` (`0` = auto/dynamic backend)
 * - `arg1`: `createFlags`
 */
export function createDynamicNode(
  producer: DynamicCommandTarget,
  nodeId: NodeId | number,
  widgetTypeId: number,
  backendId: number = 0,
  createFlags: number = 0,
): NodeId {
  assertValidWireId(widgetTypeId, 'widgetTypeId');
  const id = toNodeId(nodeId);
  if (hasCreateDynamicWithId(producer)) {
    return producer.createDynamicNodeWithId(id, widgetTypeId, backendId, createFlags);
  }
  if (hasRingProperty(producer)) {
    producer.ring.push(
      Opcode.CREATE_DYNAMIC,
      id,
      backendId >>> 0,
      createFlags >>> 0,
      widgetTypeId & 0xffff,
      CommandFlag.NONE,
    );
    return id;
  }
  if (isCommandRing(producer)) {
    producer.push(
      Opcode.CREATE_DYNAMIC,
      id,
      backendId >>> 0,
      createFlags >>> 0,
      widgetTypeId & 0xffff,
      CommandFlag.NONE,
    );
    return id;
  }
  throw new TypeError(
    'createDynamicNode requires a CommandProducer, Kernel, CommandRingBuffer, or CommandSink with createDynamicNodeWithId',
  );
}

/** Emits a signed/unsigned 32-bit integer property via `WidgetOpcode.DYNAMIC (0xFF)`. */
export function setDynamicPropI32(
  producer: DynamicCommandTarget,
  nodeId: NodeId | number,
  propId: number,
  value: number,
  arg1: number = 0,
): void {
  assertValidWireId(propId, 'propId');
  const id = toNodeId(nodeId);
  if (isCommandRing(producer)) {
    producer.push(
      WidgetOpcode.DYNAMIC,
      id,
      (value | 0) >>> 0,
      arg1 >>> 0,
      propId & 0xffff,
      CommandFlag.NONE,
    );
    return;
  }
  producer.setWidgetProp(id, WidgetOpcode.DYNAMIC, propId & 0xffff, value | 0, arg1 >>> 0);
}

/** Emits an IEEE-754 float32 property via `WidgetOpcode.DYNAMIC (0xFF)`. */
export function setDynamicPropF32(
  producer: DynamicCommandTarget,
  nodeId: NodeId | number,
  propId: number,
  value: number,
  arg1: number = 0,
): void {
  assertValidWireId(propId, 'propId');
  const id = toNodeId(nodeId);
  if (isCommandRing(producer)) {
    producer.push(
      WidgetOpcode.DYNAMIC,
      id,
      f32ToU32(value),
      arg1 >>> 0,
      propId & 0xffff,
      CommandFlag.NONE,
    );
    return;
  }
  producer.setWidgetPropF32(id, WidgetOpcode.DYNAMIC, propId & 0xffff, value, arg1 >>> 0);
}

/** Emits a zero-copy UTF-8 string property into the SAB slab via `WidgetOpcode.DYNAMIC (0xFF)`. */
export function setDynamicPropStr(
  producer: DynamicCommandTarget,
  nodeId: NodeId | number,
  propId: number,
  value: string,
): void {
  assertValidWireId(propId, 'propId');
  const id = toNodeId(nodeId);
  if (isCommandRing(producer)) {
    producer.pushString(WidgetOpcode.DYNAMIC, id, propId & 0xffff, value);
    return;
  }
  producer.setWidgetStringProp(id, WidgetOpcode.DYNAMIC, propId & 0xffff, value);
}

/** Emits a boolean property (`0` or `1`) via `WidgetOpcode.DYNAMIC (0xFF)`. */
export function setDynamicPropBool(
  producer: DynamicCommandTarget,
  nodeId: NodeId | number,
  propId: number,
  value: boolean | number,
): void {
  setDynamicPropI32(producer, nodeId, propId, value ? 1 : 0, 0);
}

/** Emits a 32-bit ARGB color property via `WidgetOpcode.DYNAMIC (0xFF)`. */
export function setDynamicPropColor(
  producer: DynamicCommandTarget,
  nodeId: NodeId | number,
  propId: number,
  color: number | string,
): void {
  const argb = parseWireColorToArgb(color);
  assertValidWireId(propId, 'propId');
  const id = toNodeId(nodeId);
  if (isCommandRing(producer)) {
    producer.push(WidgetOpcode.DYNAMIC, id, argb >>> 0, 0, propId & 0xffff, CommandFlag.NONE);
    return;
  }
  producer.setWidgetProp(id, WidgetOpcode.DYNAMIC, propId & 0xffff, argb >>> 0, 0);
}

/** Emits a JSON-encoded UTF-8 string property into the SAB slab via `WidgetOpcode.DYNAMIC (0xFF)`. */
export function setDynamicPropJson(
  producer: DynamicCommandTarget,
  nodeId: NodeId | number,
  propId: number,
  value: unknown,
): void {
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  setDynamicPropStr(producer, nodeId, propId, serialized ?? 'null');
}
