import { toNodeId, type NodeId } from './abi.js';
import type { CommandProducer } from './kernel.js';
import {
  createDynamicNode,
  setDynamicPropBool,
  setDynamicPropColor,
  setDynamicPropF32,
  setDynamicPropI32,
  setDynamicPropJson,
  setDynamicPropStr,
} from './wire-commands.js';
import {
  ensureActiveRegistryForWidget,
  getRegistryEpoch,
  getResolvedBackendId,
  registerWidgetSchema,
} from './wire-handshake.js';
import {
  VALID_PROP_TYPES,
  WireRegistryError,
  assertValidWireId,
  compareCodeUnits,
  createNullProtoRecord,
  type DynamicCommandTarget,
  type NativeWidgetHandle,
  type RegisteredWidgetSchema,
  type ResolvedWireWidget,
  type WirePropSchema,
  type WirePropType,
  type WirePropValueMap,
  type WirePropsValues,
  type WireWidgetSchema,
} from './wire-types.js';

type BoundPropSetter = (
  producer: DynamicCommandTarget,
  nodeId: NodeId | number,
  value: unknown,
) => void;

function hasAllocateNodeId(target: DynamicCommandTarget): target is CommandProducer {
  return 'allocateNodeId' in target && typeof target.allocateNodeId === 'function';
}

function freezeEvents<TEvents extends readonly string[]>(
  events: TEvents | undefined,
): TEvents;
function freezeEvents(events: readonly string[] | undefined): readonly string[] {
  return Object.freeze([...(events ?? [])]);
}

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

  const propKeys = Object.keys(schema.props) as Array<keyof TProps & string>;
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

  const frozenProps: TProps = Object.freeze({ ...schema.props });
  const frozenEvents: TEvents = freezeEvents(schema.events);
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

  registerWidgetSchema(name, registeredEntry);

  // Cached flat hot-path state (rebound only when registryEpoch changes)
  let boundEpoch = 0;
  let cachedWidgetTypeId = 0;
  let cachedBackendId = 0;
  let cachedPropIds: Readonly<Record<keyof TProps, number>> = Object.freeze(
    createNullProtoRecord<number, keyof TProps>(),
  );
  let cachedSetters: Record<string, BoundPropSetter> = createNullProtoRecord<BoundPropSetter>();

  function bind(): void {
    const handshake = ensureActiveRegistryForWidget(name, registeredEntry);
    const entry = handshake.widgets[name];
    if (!entry) {
      const available = Object.keys(handshake.widgets).sort(compareCodeUnits);
      const availStr = available.length > 0 ? available.join(', ') : '(none)';
      throw new WireRegistryError(
        `Native widget "${name}" is not registered in the active wire registry (available native widgets: ${availStr}). Ensure the native plugin AAR/ServiceLoader is bundled in this app build.`,
        name,
      );
    }

    const nextPropIds = createNullProtoRecord<number, keyof TProps>();
    const nextSetters = createNullProtoRecord<BoundPropSetter>();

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
    cachedPropIds = Object.freeze(nextPropIds);
    cachedSetters = nextSetters;
    boundEpoch = getRegistryEpoch();
  }

  const handle: NativeWidgetHandle<TProps, TEvents> = {
    name,
    schema: frozenSchema,
    events: frozenEvents,

    get widgetTypeId(): number {
      if (boundEpoch !== getRegistryEpoch()) {
        bind();
      }
      return cachedWidgetTypeId;
    },

    get backendId(): number {
      if (boundEpoch !== getRegistryEpoch()) {
        bind();
      }
      return cachedBackendId;
    },

    get propIds(): Readonly<Record<keyof TProps, number>> {
      if (boundEpoch !== getRegistryEpoch()) {
        bind();
      }
      return cachedPropIds;
    },

    resolve(): ResolvedWireWidget<TProps> {
      if (boundEpoch !== getRegistryEpoch()) {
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
      if (boundEpoch !== getRegistryEpoch()) {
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
      if (boundEpoch !== getRegistryEpoch()) {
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
      if (boundEpoch !== getRegistryEpoch()) {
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
