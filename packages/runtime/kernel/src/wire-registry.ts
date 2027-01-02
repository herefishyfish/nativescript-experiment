import {
  CommandFlag,
  LayoutBackendId,
  Opcode,
  WidgetOpcode,
  f32ToU32,
  toNodeId,
  type NodeId,
} from './abi.js';
import type { CommandProducer, CommandSink } from './kernel.js';
import type { CommandRingBuffer } from './ring.js';

export const WIRE_ID_MIN = 1 as const;
export const WIRE_ID_MAX = 0xffff as const;

/** Supported property wire types for `defineNativeWidget()` schemas. */
export type WirePropType = 'i32' | 'f32' | 'bool' | 'color' | 'str' | 'json';

/** TypeScript value types accepted by `NativeWidgetHandle.set()` for each `WirePropType`. */
export interface WirePropValueMap {
  readonly i32: number;
  readonly f32: number;
  readonly bool: boolean | number;
  readonly color: number | string;
  readonly str: string;
  readonly json: unknown;
}

export type WirePropSchema = Readonly<Record<string, WirePropType>>;

export type WirePropsValues<TProps extends WirePropSchema> = {
  [K in keyof TProps]: WirePropValueMap[TProps[K]];
};

export interface WireWidgetSchema<
  TProps extends WirePropSchema = WirePropSchema,
  TEvents extends readonly string[] = readonly string[],
> {
  readonly props: TProps;
  readonly events?: TEvents | undefined;
  /** Optional default backend name (resolved via handshake `backends`) or numeric ID (`0` = auto/dynamic). */
  readonly backend?: string | number | undefined;
  /** Optional explicit numeric backend ID (`0` = auto/dynamic). */
  readonly backendId?: number | undefined;
}

/** Exact per-widget wire table entry exported by Kotlin `NsAndroidRuntime.getWireRegistryJson()`. */
export interface WireWidgetEntry {
  readonly id: number; // 1..65535
  readonly backendId?: number;
  readonly props: Readonly<Record<string, number>>; // propName -> 1..65535
}

/** Exact 1-call boot handshake JSON schema exported by Kotlin `NsAndroidRuntime.getWireRegistryJson()`. */
export interface WireRegistryHandshake {
  readonly version: 1;
  readonly backends: Readonly<Record<string, number>>;
  readonly widgets: Readonly<Record<string, WireWidgetEntry>>;
}

export interface WireRegistryRuntimeTarget {
  getWireRegistryJson(): string | null | undefined;
}

export interface RegisteredWidgetSchema {
  readonly qualifiedName: string;
  readonly props: WirePropSchema;
  readonly events: readonly string[];
  readonly backendId?: number;
}

export interface ResolvedWireWidget<TProps extends WirePropSchema = WirePropSchema> {
  readonly widgetTypeId: number;
  readonly backendId: number;
  readonly propIds: Readonly<Record<keyof TProps, number>>;
}

/** Command target accepted by dynamic wire producer helpers (Kernel, CommandProducer, CommandSink, or CommandRingBuffer). */
export type DynamicCommandTarget =
  | CommandProducer
  | CommandSink<NodeId>
  | CommandRingBuffer;

/** Thrown when a dynamic widget or prop cannot be resolved against the active native wire registry. */
export class WireRegistryError extends Error {
  readonly widgetName: string | undefined;
  readonly propName: string | undefined;

  constructor(message: string, widgetName?: string, propName?: string) {
    super(message);
    this.name = 'WireRegistryError';
    this.widgetName = widgetName;
    this.propName = propName;
  }
}

interface AndroidWireRuntimeClass {
  getWireRegistryJson?(): string | null | undefined;
  getInstanceOrNull?(): WireRegistryRuntimeTarget | null | undefined;
  getInstance?(context: unknown): WireRegistryRuntimeTarget | null | undefined;
}

interface AndroidWireGlobal {
  com?: {
    tns?: {
      NativeScriptApplication?: { getInstance?(): unknown };
    };
  };
  org?: {
    nativescript?: {
      experiment?: {
        NsAndroidRuntime?: AndroidWireRuntimeClass;
      };
    };
  };
}

const VALID_PROP_TYPES = new Set<string>(['i32', 'f32', 'bool', 'color', 'str', 'json']);

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function assertValidWireId(id: number, label: string): number {
  if (!Number.isInteger(id) || id < WIRE_ID_MIN || id > WIRE_ID_MAX) {
    throw new RangeError(`${label} must be an integer in 1..65535, received ${id}`);
  }
  return id;
}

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
  return typeof (target as CommandRingBuffer).push === 'function';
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
  return typeof (target as CommandProducer).createDynamicNodeWithId === 'function';
}

function hasRingProperty(target: DynamicCommandTarget): target is CommandProducer {
  const ring = (target as CommandProducer).ring;
  return ring !== undefined && typeof ring.push === 'function';
}

function hasAllocateNodeId(target: DynamicCommandTarget): target is CommandProducer {
  return typeof (target as CommandProducer).allocateNodeId === 'function';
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

/* ============================================================================
 * Deterministic Compile-Time / Headless ID Assignment & Registry State
 * ============================================================================ */

export type DeterministicWidgetInput =
  | WireWidgetSchema
  | RegisteredWidgetSchema
  | readonly string[]
  | {
      readonly props: WirePropSchema | readonly string[];
      readonly backend?: string | number | undefined;
      readonly backendId?: number | undefined;
    };

export type DeterministicWidgetsCollection =
  | Readonly<Record<string, DeterministicWidgetInput>>
  | readonly RegisteredWidgetSchema[]
  | ReadonlyMap<string, DeterministicWidgetInput>;

function extractPropNames(input: DeterministicWidgetInput): string[] {
  if (Array.isArray(input)) {
    return Array.from(new Set(input as readonly string[])).sort(compareCodeUnits);
  }
  const propsField = (input as { readonly props: WirePropSchema | readonly string[] }).props;
  if (Array.isArray(propsField)) {
    return Array.from(new Set(propsField as readonly string[])).sort(compareCodeUnits);
  }
  return Object.keys(propsField).sort(compareCodeUnits);
}

function extractOptionalBackendId(
  input: DeterministicWidgetInput,
  backends: Readonly<Record<string, number>>,
): number | undefined {
  if (Array.isArray(input)) {
    return undefined;
  }
  const obj = input as {
    readonly backendId?: number | undefined;
    readonly backend?: string | number | undefined;
  };
  if (typeof obj.backendId === 'number' && Number.isInteger(obj.backendId) && obj.backendId >= 0) {
    return obj.backendId;
  }
  if (typeof obj.backend === 'number' && Number.isInteger(obj.backend) && obj.backend >= 0) {
    return obj.backend;
  }
  if (typeof obj.backend === 'string') {
    const resolved = backends[obj.backend] ?? backends[obj.backend.trim().toLowerCase()];
    if (typeof resolved === 'number') {
      return resolved;
    }
  }
  return undefined;
}

/**
 * Deterministically assigns wire IDs (`1..65535`) for widgets and their properties
 * using code-unit lexicographic sorting so AOT builds, Worker threads, and headless tests
 * always produce bit-identical ID tables regardless of module evaluation order.
 */
export function assignDeterministicWireIds(
  widgets: DeterministicWidgetsCollection,
  backends: Readonly<Record<string, number>> = {},
): WireRegistryHandshake {
  const entries = new Map<string, DeterministicWidgetInput>();

  if (Array.isArray(widgets)) {
    for (const item of widgets as readonly RegisteredWidgetSchema[]) {
      entries.set(item.qualifiedName, item);
    }
  } else if (widgets instanceof Map) {
    for (const [name, spec] of widgets) {
      entries.set(name, spec);
    }
  } else {
    for (const [name, spec] of Object.entries(
      widgets as Readonly<Record<string, DeterministicWidgetInput>>,
    )) {
      entries.set(name, spec);
    }
  }

  const sortedWidgetNames = Array.from(entries.keys()).sort(compareCodeUnits);
  if (sortedWidgetNames.length > WIRE_ID_MAX) {
    throw new RangeError(
      `Cannot assign deterministic wire IDs: ${sortedWidgetNames.length} widgets exceed the 16-bit limit (${WIRE_ID_MAX})`,
    );
  }

  const normalizedBackends: Record<string, number> = Object.create(null) as Record<string, number>;
  for (const key of Object.keys(backends).sort(compareCodeUnits)) {
    const val = backends[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      normalizedBackends[key] = Math.trunc(val);
    }
  }

  const resolvedWidgets: Record<string, WireWidgetEntry> = Object.create(null) as Record<
    string,
    WireWidgetEntry
  >;

  for (let i = 0; i < sortedWidgetNames.length; i++) {
    const qualifiedName = sortedWidgetNames[i]!;
    const spec = entries.get(qualifiedName)!;
    const propNames = extractPropNames(spec);
    if (propNames.length > WIRE_ID_MAX) {
      throw new RangeError(
        `Widget "${qualifiedName}" defines ${propNames.length} props, exceeding the 16-bit limit (${WIRE_ID_MAX})`,
      );
    }

    const propsMap: Record<string, number> = Object.create(null) as Record<string, number>;
    for (let p = 0; p < propNames.length; p++) {
      propsMap[propNames[p]!] = p + 1;
    }

    const backendId = extractOptionalBackendId(spec, normalizedBackends);
    const widgetEntry: WireWidgetEntry =
      backendId !== undefined
        ? Object.freeze({ id: i + 1, backendId, props: Object.freeze(propsMap) })
        : Object.freeze({ id: i + 1, props: Object.freeze(propsMap) });

    resolvedWidgets[qualifiedName] = widgetEntry;
  }

  return Object.freeze({
    version: 1 as const,
    backends: Object.freeze(normalizedBackends),
    widgets: Object.freeze(resolvedWidgets),
  });
}

function validateHandshake(raw: unknown): WireRegistryHandshake {
  if (typeof raw !== 'object' || raw === null) {
    throw new WireRegistryError('Invalid WireRegistryHandshake: expected a JSON object');
  }
  const obj = raw as Record<string, unknown>;
  if (obj['version'] !== 1) {
    throw new WireRegistryError(
      `Unsupported WireRegistryHandshake version: expected 1, received ${String(obj['version'])}`,
    );
  }
  const rawBackends = obj['backends'];
  if (rawBackends !== undefined && (typeof rawBackends !== 'object' || rawBackends === null)) {
    throw new WireRegistryError('Invalid WireRegistryHandshake: "backends" must be an object');
  }
  const rawWidgets = obj['widgets'];
  if (typeof rawWidgets !== 'object' || rawWidgets === null) {
    throw new WireRegistryError('Invalid WireRegistryHandshake: "widgets" must be an object');
  }

  const backends: Record<string, number> = Object.create(null) as Record<string, number>;
  if (rawBackends && typeof rawBackends === 'object') {
    for (const [k, v] of Object.entries(rawBackends as Record<string, unknown>)) {
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
        throw new WireRegistryError(
          `Invalid backend ID for "${k}" in WireRegistryHandshake: expected non-negative integer, received ${String(v)}`,
        );
      }
      backends[k] = v;
    }
  }

  const widgets: Record<string, WireWidgetEntry> = Object.create(null) as Record<
    string,
    WireWidgetEntry
  >;
  for (const [widgetName, entryRaw] of Object.entries(rawWidgets as Record<string, unknown>)) {
    if (typeof entryRaw !== 'object' || entryRaw === null) {
      throw new WireRegistryError(
        `Invalid widget entry for "${widgetName}" in WireRegistryHandshake`,
        widgetName,
      );
    }
    const entryObj = entryRaw as Record<string, unknown>;
    const id = entryObj['id'];
    if (typeof id !== 'number' || !Number.isInteger(id) || id < WIRE_ID_MIN || id > WIRE_ID_MAX) {
      throw new WireRegistryError(
        `Invalid wire widget ID for "${widgetName}": expected integer in 1..65535, received ${String(id)}`,
        widgetName,
      );
    }

    const backendIdRaw = entryObj['backendId'];
    if (
      backendIdRaw !== undefined &&
      (typeof backendIdRaw !== 'number' || !Number.isInteger(backendIdRaw) || backendIdRaw < 0)
    ) {
      throw new WireRegistryError(
        `Invalid backendId for "${widgetName}": expected non-negative integer, received ${String(backendIdRaw)}`,
        widgetName,
      );
    }

    const propsRaw = entryObj['props'];
    if (typeof propsRaw !== 'object' || propsRaw === null) {
      throw new WireRegistryError(
        `Invalid props map for "${widgetName}" in WireRegistryHandshake`,
        widgetName,
      );
    }

    const props: Record<string, number> = Object.create(null) as Record<string, number>;
    for (const [propName, propId] of Object.entries(propsRaw as Record<string, unknown>)) {
      if (
        typeof propId !== 'number' ||
        !Number.isInteger(propId) ||
        propId < WIRE_ID_MIN ||
        propId > WIRE_ID_MAX
      ) {
        throw new WireRegistryError(
          `Invalid wire prop ID for "${widgetName}.${propName}": expected integer in 1..65535, received ${String(propId)}`,
          widgetName,
          propName,
        );
      }
      props[propName] = propId;
    }

    widgets[widgetName] =
      backendIdRaw !== undefined
        ? Object.freeze({ id, backendId: backendIdRaw, props: Object.freeze(props) })
        : Object.freeze({ id, props: Object.freeze(props) });
  }

  return Object.freeze({
    version: 1 as const,
    backends: Object.freeze(backends),
    widgets: Object.freeze(widgets),
  });
}

function parseHandshakeJson(json: string): WireRegistryHandshake {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    throw new WireRegistryError(
      `Failed to parse WireRegistryHandshake JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return validateHandshake(parsed);
}

function probeGlobalAndroidWireRegistryJson(): string | null {
  try {
    const g = globalThis as unknown as AndroidWireGlobal;
    const runtimeClass = g.org?.nativescript?.experiment?.NsAndroidRuntime;
    if (!runtimeClass) {
      return null;
    }

    if (typeof runtimeClass.getWireRegistryJson === 'function') {
      const json = runtimeClass.getWireRegistryJson();
      if (typeof json === 'string' && json.length > 0) {
        return json;
      }
    }

    let instance: WireRegistryRuntimeTarget | null | undefined = null;
    if (typeof runtimeClass.getInstanceOrNull === 'function') {
      instance = runtimeClass.getInstanceOrNull();
    }
    if (!instance && typeof runtimeClass.getInstance === 'function') {
      const ctx = g.com?.tns?.NativeScriptApplication?.getInstance?.();
      if (ctx) {
        instance = runtimeClass.getInstance(ctx);
      }
    }
    if (instance && typeof instance.getWireRegistryJson === 'function') {
      const json = instance.getWireRegistryJson();
      if (typeof json === 'string' && json.length > 0) {
        return json;
      }
    }
  } catch {
    // Headless Node / runtime without NsAndroidRuntime.getWireRegistryJson()
  }
  return null;
}

const registeredSchemas = new Map<string, RegisteredWidgetSchema>();

let activeHandshake: WireRegistryHandshake | null = null;
let strictNativeHandshake = false;
let androidAutoSyncAttempted = false;
let registryEpoch = 1;

/** Returns the currently active `WireRegistryHandshake`, or `null` if none has been bound yet. */
export function getActiveWireRegistry(): WireRegistryHandshake | null {
  return activeHandshake;
}

/**
 * Synchronizes the active dynamic wire registry table.
 *
 * Accepts:
 * - A `WireRegistryHandshake` object
 * - A JSON string produced by `NsAndroidRuntime.getWireRegistryJson()`
 * - An Android runtime object exposing `getWireRegistryJson()`
 * - Nothing (`undefined`): auto-probes `org.nativescript.experiment.NsAndroidRuntime.getWireRegistryJson()`,
 *   or falls back cleanly to deterministic auto-assigned IDs in headless/AOT mode.
 */
export function syncWireRegistry(
  handshakeOrRuntime?: string | WireRegistryHandshake | WireRegistryRuntimeTarget | null,
): WireRegistryHandshake {
  if (typeof handshakeOrRuntime === 'string') {
    activeHandshake = parseHandshakeJson(handshakeOrRuntime);
    strictNativeHandshake = true;
    androidAutoSyncAttempted = true;
    registryEpoch++;
    return activeHandshake;
  }

  if (handshakeOrRuntime && typeof handshakeOrRuntime === 'object') {
    if (
      'getWireRegistryJson' in handshakeOrRuntime &&
      typeof handshakeOrRuntime.getWireRegistryJson === 'function'
    ) {
      const json = handshakeOrRuntime.getWireRegistryJson();
      if (typeof json !== 'string' || json.length === 0) {
        throw new WireRegistryError(
          'Runtime getWireRegistryJson() returned an empty or non-string payload',
        );
      }
      activeHandshake = parseHandshakeJson(json);
      strictNativeHandshake = true;
      androidAutoSyncAttempted = true;
      registryEpoch++;
      return activeHandshake;
    }

    activeHandshake = validateHandshake(handshakeOrRuntime);
    strictNativeHandshake = true;
    androidAutoSyncAttempted = true;
    registryEpoch++;
    return activeHandshake;
  }

  // No explicit argument: probe Android runtime once
  androidAutoSyncAttempted = true;
  const androidJson = probeGlobalAndroidWireRegistryJson();
  if (androidJson !== null) {
    activeHandshake = parseHandshakeJson(androidJson);
    strictNativeHandshake = true;
    registryEpoch++;
    return activeHandshake;
  }

  // Headless / AOT mode: preserve existing strict handshake if present, else compute deterministic IDs
  if (activeHandshake && strictNativeHandshake) {
    return activeHandshake;
  }
  activeHandshake = assignDeterministicWireIds(listRegisteredWidgetSchemas());
  strictNativeHandshake = false;
  registryEpoch++;
  return activeHandshake;
}

export interface ResetWireRegistryOptions {
  /** Keep `defineNativeWidget()` schema registrations when resetting the active handshake. Default: `false`. */
  readonly keepSchemas?: boolean | undefined;
}

/**
 * Resets the active wire registry state and invalidates cached widget handle bindings.
 * Useful in tests and hot-reload environments.
 */
export function resetWireRegistry(options: ResetWireRegistryOptions = {}): void {
  activeHandshake = null;
  strictNativeHandshake = false;
  androidAutoSyncAttempted = false;
  if (!options.keepSchemas) {
    registeredSchemas.clear();
  }
  registryEpoch++;
}

/** Returns a deterministic sorted snapshot of all registered `defineNativeWidget()` schemas. */
export function listRegisteredWidgetSchemas(): readonly RegisteredWidgetSchema[] {
  const names = Array.from(registeredSchemas.keys()).sort(compareCodeUnits);
  const out: RegisteredWidgetSchema[] = [];
  for (const name of names) {
    const entry = registeredSchemas.get(name);
    if (entry) {
      out.push(entry);
    }
  }
  return Object.freeze(out);
}

/**
 * Resolves a backend name (e.g. `'standard'`, `'mason'`, `'dynamic'`) to its numeric ID
 * from the active wire registry handshake, or built-in canonical IDs in headless mode.
 */
export function getResolvedBackendId(name: string): number | undefined {
  if (!activeHandshake && !androidAutoSyncAttempted) {
    androidAutoSyncAttempted = true;
    const androidJson = probeGlobalAndroidWireRegistryJson();
    if (androidJson !== null) {
      activeHandshake = parseHandshakeJson(androidJson);
      strictNativeHandshake = true;
      registryEpoch++;
    }
  }

  const trimmed = name.trim();
  const normalized = trimmed.toLowerCase();

  if (activeHandshake && strictNativeHandshake) {
    const exact = activeHandshake.backends[trimmed];
    if (exact !== undefined) return exact;
    const lower = activeHandshake.backends[normalized];
    if (lower !== undefined) return lower;
    for (const [key, id] of Object.entries(activeHandshake.backends)) {
      if (key.toLowerCase() === normalized) {
        return id;
      }
    }
    return undefined;
  }

  if (activeHandshake) {
    const exact = activeHandshake.backends[trimmed] ?? activeHandshake.backends[normalized];
    if (exact !== undefined) return exact;
  }

  switch (normalized) {
    case 'default':
    case 'auto':
      return LayoutBackendId.DEFAULT;
    case 'standard':
    case 'legacy':
    case 'compat':
      return LayoutBackendId.STANDARD;
    case 'mason':
    case 'masonkit':
      return LayoutBackendId.MASON;
    case 'yoga':
      return LayoutBackendId.YOGA;
    default:
      return undefined;
  }
}

/* ============================================================================
 * Declarative, Zero-Opcode Developer SDK: defineNativeWidget()
 * ============================================================================ */

type BoundPropSetter = (
  producer: DynamicCommandTarget,
  nodeId: NodeId | number,
  value: unknown,
) => void;

function createBoundPropSetter(propType: WirePropType, propId: number): BoundPropSetter {
  switch (propType) {
    case 'i32':
      return (producer, nodeId, value) =>
        setDynamicPropI32(producer, nodeId, propId, value as number);
    case 'f32':
      return (producer, nodeId, value) =>
        setDynamicPropF32(producer, nodeId, propId, value as number);
    case 'bool':
      return (producer, nodeId, value) =>
        setDynamicPropBool(producer, nodeId, propId, value as boolean | number);
    case 'color':
      return (producer, nodeId, value) =>
        setDynamicPropColor(producer, nodeId, propId, value as number | string);
    case 'str':
      return (producer, nodeId, value) =>
        setDynamicPropStr(producer, nodeId, propId, String(value));
    case 'json':
      return (producer, nodeId, value) => setDynamicPropJson(producer, nodeId, propId, value);
  }
}

export interface NativeWidgetHandle<
  TProps extends WirePropSchema = WirePropSchema,
  TEvents extends readonly string[] = readonly string[],
> {
  readonly name: string;
  readonly schema: WireWidgetSchema<TProps, TEvents>;
  readonly events: TEvents;
  /** Lazily resolved numeric widget type ID (`1..65535`). */
  readonly widgetTypeId: number;
  /** Lazily resolved numeric backend ID (`0` = auto/dynamic). */
  readonly backendId: number;
  /** Lazily resolved flat plain object mapping each schema prop name to its numeric ID (`1..65535`). */
  readonly propIds: Readonly<Record<keyof TProps, number>>;
  /** Forces binding/validation against the active wire registry and returns resolved IDs. */
  resolve(): ResolvedWireWidget<TProps>;
  /**
   * Emits `Opcode.CREATE_DYNAMIC (0x09)` directly into the SAB ring.
   * When `nodeId` is omitted, allocates a new `NodeId` from `producer`.
   */
  create(
    producer: DynamicCommandTarget,
    nodeId?: NodeId | number,
    backendId?: number,
    createFlags?: number,
  ): NodeId;
  /**
   * Emits a typed property mutation via `WidgetOpcode.DYNAMIC (0xFF)`.
   * Hot path performs 0 Map lookups and 0 allocations.
   */
  set<K extends keyof TProps & string>(
    producer: DynamicCommandTarget,
    nodeId: NodeId | number,
    prop: K,
    value: WirePropValueMap[TProps[K]],
  ): void;
  /** Convenience helper applying multiple typed properties in one pass. */
  setProps(
    producer: DynamicCommandTarget,
    nodeId: NodeId | number,
    props: Partial<WirePropsValues<TProps>>,
  ): void;
}

/**
 * Declares a strongly-typed native widget backed by the Dynamic Wire Registry.
 *
 * Developers write **zero numeric opcodes or prop IDs**:
 * - On Android, lazily auto-syncs once with `NsAndroidRuntime.getWireRegistryJson()`.
 * - In headless Node/Vitest or AOT builds, uses deterministic IDs from `assignDeterministicWireIds()`.
 * - Caches resolved `widgetTypeId`, `backendId`, and flat `propIds` / setters so every subsequent
 *   `.create()` and `.set()` executes with **0 string-map lookups and 0 allocations** on the hot path.
 * - Throws actionable `WireRegistryError` diagnostics naming the exact missing widget or prop
 *   if the JS bundle and native binary are out of sync (OTA/AAR version skew protection).
 */
export function defineNativeWidget<
  const TProps extends WirePropSchema,
  const TEvents extends readonly string[] = readonly [],
>(
  qualifiedName: string,
  schema: WireWidgetSchema<TProps, TEvents>,
): NativeWidgetHandle<TProps, TEvents> {
  const name = qualifiedName.trim();
  if (!name) {
    throw new WireRegistryError('defineNativeWidget requires a non-empty qualifiedName');
  }

  const propKeys = Object.keys(schema.props);
  for (const key of propKeys) {
    const kind = schema.props[key];
    if (kind === undefined || !VALID_PROP_TYPES.has(kind)) {
      throw new WireRegistryError(
        `Invalid wire prop type "${String(kind)}" for "${name}.${key}". Expected one of: i32, f32, bool, color, str, json.`,
        name,
        key,
      );
    }
  }

  const frozenProps = Object.freeze({ ...schema.props }) as TProps;
  const frozenEvents = Object.freeze([...(schema.events ?? [])]) as unknown as TEvents;
  const schemaBackendId =
    typeof schema.backendId === 'number'
      ? schema.backendId
      : typeof schema.backend === 'number'
        ? schema.backend
        : undefined;

  const frozenSchema: WireWidgetSchema<TProps, TEvents> = Object.freeze({
    props: frozenProps,
    events: frozenEvents,
    ...(schema.backend !== undefined ? { backend: schema.backend } : {}),
    ...(schemaBackendId !== undefined ? { backendId: schemaBackendId } : {}),
  });

  const registeredEntry: RegisteredWidgetSchema =
    schemaBackendId !== undefined
      ? Object.freeze({
          qualifiedName: name,
          props: frozenProps,
          events: frozenEvents,
          backendId: schemaBackendId,
        })
      : Object.freeze({
          qualifiedName: name,
          props: frozenProps,
          events: frozenEvents,
        });

  registeredSchemas.set(name, registeredEntry);
  if (!strictNativeHandshake) {
    activeHandshake = null;
    registryEpoch++;
  }

  // Cached flat hot-path state (rebound only when registryEpoch changes)
  let boundEpoch = 0;
  let cachedWidgetTypeId = 0;
  let cachedBackendId = 0;
  let cachedPropIds: Readonly<Record<keyof TProps, number>> = Object.freeze(
    Object.create(null) as Record<keyof TProps, number>,
  );
  let cachedSetters: Record<string, BoundPropSetter> = Object.create(null) as Record<
    string,
    BoundPropSetter
  >;

  function ensureActiveRegistry(): WireRegistryHandshake {
    if (activeHandshake && strictNativeHandshake) {
      return activeHandshake;
    }
    if (!androidAutoSyncAttempted) {
      androidAutoSyncAttempted = true;
      const androidJson = probeGlobalAndroidWireRegistryJson();
      if (androidJson !== null) {
        activeHandshake = parseHandshakeJson(androidJson);
        strictNativeHandshake = true;
        registryEpoch++;
        return activeHandshake;
      }
    }
    if (!registeredSchemas.has(name)) {
      registeredSchemas.set(name, registeredEntry);
      activeHandshake = null;
    }
    if (!activeHandshake) {
      activeHandshake = assignDeterministicWireIds(listRegisteredWidgetSchemas());
      strictNativeHandshake = false;
    }
    return activeHandshake;
  }

  function bind(): void {
    const handshake = ensureActiveRegistry();
    const entry = handshake.widgets[name];
    if (!entry) {
      const available = Object.keys(handshake.widgets).sort(compareCodeUnits);
      const availStr = available.length > 0 ? available.join(', ') : '(none)';
      throw new WireRegistryError(
        `Native widget "${name}" is not registered in the active wire registry (available native widgets: ${availStr}). Ensure the native plugin AAR/ServiceLoader is bundled in this app build.`,
        name,
      );
    }

    const nextPropIds = Object.create(null) as Record<string, number>;
    const nextSetters = Object.create(null) as Record<string, BoundPropSetter>;

    for (let i = 0; i < propKeys.length; i++) {
      const propKey = propKeys[i]!;
      const propId = entry.props[propKey];
      if (propId === undefined) {
        const availableProps = Object.keys(entry.props).sort(compareCodeUnits);
        const availStr = availableProps.length > 0 ? availableProps.join(', ') : '(none)';
        throw new WireRegistryError(
          `Native widget "${name}" is missing required property "${propKey}" (available native props: ${availStr}). Check native binary / OTA bundle version compatibility.`,
          name,
          propKey,
        );
      }
      assertValidWireId(propId, `${name}.${propKey}`);
      nextPropIds[propKey] = propId;
      nextSetters[propKey] = createBoundPropSetter(frozenProps[propKey]!, propId);
    }

    let resolvedBackend = entry.backendId;
    if (resolvedBackend === undefined) {
      if (schemaBackendId !== undefined) {
        resolvedBackend = schemaBackendId;
      } else if (typeof schema.backend === 'string') {
        resolvedBackend = getResolvedBackendId(schema.backend) ?? 0;
      } else {
        resolvedBackend = 0;
      }
    }

    cachedWidgetTypeId = entry.id;
    cachedBackendId = resolvedBackend >>> 0;
    cachedPropIds = Object.freeze(nextPropIds) as Readonly<Record<keyof TProps, number>>;
    cachedSetters = nextSetters;
    boundEpoch = registryEpoch;
  }

  const handle: NativeWidgetHandle<TProps, TEvents> = {
    name,
    schema: frozenSchema,
    events: frozenEvents,

    get widgetTypeId(): number {
      if (boundEpoch !== registryEpoch) {
        bind();
      }
      return cachedWidgetTypeId;
    },

    get backendId(): number {
      if (boundEpoch !== registryEpoch) {
        bind();
      }
      return cachedBackendId;
    },

    get propIds(): Readonly<Record<keyof TProps, number>> {
      if (boundEpoch !== registryEpoch) {
        bind();
      }
      return cachedPropIds;
    },

    resolve(): ResolvedWireWidget<TProps> {
      if (boundEpoch !== registryEpoch) {
        bind();
      }
      return {
        widgetTypeId: cachedWidgetTypeId,
        backendId: cachedBackendId,
        propIds: cachedPropIds,
      };
    },

    create(
      producer: DynamicCommandTarget,
      nodeId?: NodeId | number,
      backendId?: number,
      createFlags: number = 0,
    ): NodeId {
      if (boundEpoch !== registryEpoch) {
        bind();
      }
      let targetNodeId: NodeId;
      if (nodeId !== undefined) {
        targetNodeId = toNodeId(nodeId);
      } else if (hasAllocateNodeId(producer)) {
        targetNodeId = producer.allocateNodeId();
      } else {
        throw new TypeError(
          `NativeWidgetHandle("${name}").create() requires an explicit nodeId when targeting a raw CommandRingBuffer`,
        );
      }
      return createDynamicNode(
        producer,
        targetNodeId,
        cachedWidgetTypeId,
        backendId !== undefined ? backendId : cachedBackendId,
        createFlags,
      );
    },

    set<K extends keyof TProps & string>(
      producer: DynamicCommandTarget,
      nodeId: NodeId | number,
      prop: K,
      value: WirePropValueMap[TProps[K]],
    ): void {
      if (boundEpoch !== registryEpoch) {
        bind();
      }
      const setter = cachedSetters[prop];
      if (setter === undefined) {
        const defined = propKeys.length > 0 ? propKeys.join(', ') : '(none)';
        throw new WireRegistryError(
          `Unknown property "${prop}" on widget "${name}" (schema props: ${defined}).`,
          name,
          prop,
        );
      }
      setter(producer, nodeId, value);
    },

    setProps(
      producer: DynamicCommandTarget,
      nodeId: NodeId | number,
      props: Partial<WirePropsValues<TProps>>,
    ): void {
      if (boundEpoch !== registryEpoch) {
        bind();
      }
      for (const [key, value] of Object.entries(props)) {
        if (value === undefined) continue;
        const setter = cachedSetters[key];
        if (setter === undefined) {
          const defined = propKeys.length > 0 ? propKeys.join(', ') : '(none)';
          throw new WireRegistryError(
            `Unknown property "${key}" on widget "${name}" (schema props: ${defined}).`,
            name,
            key,
          );
        }
        setter(producer, nodeId, value);
      }
    },
  };

  return handle;
}
