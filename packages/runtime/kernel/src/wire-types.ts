import type { NodeId } from './abi.js';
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

export interface ResetWireRegistryOptions {
  /** Keep `defineNativeWidget()` schema registrations when resetting the active handshake. Default: `false`. */
  readonly keepSchemas?: boolean | undefined;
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

export const VALID_PROP_TYPES: ReadonlySet<string> = new Set<string>([
  'i32',
  'f32',
  'bool',
  'color',
  'str',
  'json',
]);

export function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function assertValidWireId(id: number, label: string): number {
  if (!Number.isInteger(id) || id < WIRE_ID_MIN || id > WIRE_ID_MAX) {
    throw new RangeError(`${label} must be an integer in 1..65535, received ${id}`);
  }
  return id;
}

export function createNullProtoRecord<V, K extends PropertyKey = string>(): Record<K, V> {
  return Object.create(null) as Record<K, V>;
}
