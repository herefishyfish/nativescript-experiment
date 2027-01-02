import { LayoutBackendId } from './abi.js';
import {
  WIRE_ID_MAX,
  WIRE_ID_MIN,
  WireRegistryError,
  compareCodeUnits,
  createNullProtoRecord,
  type DeterministicWidgetInput,
  type DeterministicWidgetsCollection,
  type RegisteredWidgetSchema,
  type ResetWireRegistryOptions,
  type WireRegistryHandshake,
  type WireRegistryRuntimeTarget,
  type WireWidgetEntry,
} from './wire-types.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function getProperty(target: unknown, key: string): unknown {
  if ((typeof target !== 'object' || target === null) && typeof target !== 'function') {
    return undefined;
  }
  return Reflect.get(target, key);
}

function hasMethod<K extends string>(
  target: unknown,
  key: K,
): target is Record<K, (...args: unknown[]) => unknown> {
  return typeof getProperty(target, key) === 'function';
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value);
}

function extractPropNames(input: DeterministicWidgetInput): string[] {
  if (isStringArray(input)) {
    return Array.from(new Set(input)).sort(compareCodeUnits);
  }
  const propsField = input.props;
  if (isStringArray(propsField)) {
    return Array.from(new Set(propsField)).sort(compareCodeUnits);
  }
  return Object.keys(propsField).sort(compareCodeUnits);
}

function extractOptionalBackendId(
  input: DeterministicWidgetInput,
  backends: Readonly<Record<string, number>>,
): number | undefined {
  if (isStringArray(input)) {
    return undefined;
  }
  if (
    typeof input.backendId === 'number' &&
    Number.isInteger(input.backendId) &&
    input.backendId >= 0
  ) {
    return input.backendId;
  }
  if ('backend' in input) {
    const backend = input.backend;
    if (typeof backend === 'number' && Number.isInteger(backend) && backend >= 0) {
      return backend;
    }
    if (typeof backend === 'string') {
      const resolved = backends[backend] ?? backends[backend.trim().toLowerCase()];
      if (typeof resolved === 'number') {
        return resolved;
      }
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
    for (const item of widgets) {
      entries.set(item.qualifiedName, item);
    }
  } else if (widgets instanceof Map) {
    for (const [name, spec] of widgets) {
      entries.set(name, spec);
    }
  } else {
    for (const [name, spec] of Object.entries(widgets)) {
      entries.set(name, spec);
    }
  }

  const sortedWidgetNames = Array.from(entries.keys()).sort(compareCodeUnits);
  if (sortedWidgetNames.length > WIRE_ID_MAX) {
    throw new RangeError(
      `Cannot assign deterministic wire IDs: ${sortedWidgetNames.length} widgets exceed the 16-bit limit (${WIRE_ID_MAX})`,
    );
  }

  const normalizedBackends = createNullProtoRecord<number>();
  for (const key of Object.keys(backends).sort(compareCodeUnits)) {
    const val = backends[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      normalizedBackends[key] = Math.trunc(val);
    }
  }

  const resolvedWidgets = createNullProtoRecord<WireWidgetEntry>();

  for (let i = 0; i < sortedWidgetNames.length; i++) {
    const qualifiedName = sortedWidgetNames[i]!;
    const spec = entries.get(qualifiedName)!;
    const propNames = extractPropNames(spec);
    if (propNames.length > WIRE_ID_MAX) {
      throw new RangeError(
        `Widget "${qualifiedName}" defines ${propNames.length} props, exceeding the 16-bit limit (${WIRE_ID_MAX})`,
      );
    }

    const propsMap = createNullProtoRecord<number>();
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
  if (!isRecord(raw)) {
    throw new WireRegistryError('Invalid WireRegistryHandshake: expected a JSON object');
  }
  if (raw['version'] !== 1) {
    throw new WireRegistryError(
      `Unsupported WireRegistryHandshake version: expected 1, received ${String(raw['version'])}`,
    );
  }
  const rawBackends = raw['backends'];
  if (rawBackends !== undefined && !isRecord(rawBackends)) {
    throw new WireRegistryError('Invalid WireRegistryHandshake: "backends" must be an object');
  }
  const rawWidgets = raw['widgets'];
  if (!isRecord(rawWidgets)) {
    throw new WireRegistryError('Invalid WireRegistryHandshake: "widgets" must be an object');
  }

  const backends = createNullProtoRecord<number>();
  if (rawBackends) {
    for (const [k, v] of Object.entries(rawBackends)) {
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
        throw new WireRegistryError(
          `Invalid backend ID for "${k}" in WireRegistryHandshake: expected non-negative integer, received ${String(v)}`,
        );
      }
      backends[k] = v;
    }
  }

  const widgets = createNullProtoRecord<WireWidgetEntry>();
  for (const [widgetName, entryRaw] of Object.entries(rawWidgets)) {
    if (!isRecord(entryRaw)) {
      throw new WireRegistryError(
        `Invalid widget entry for "${widgetName}" in WireRegistryHandshake`,
        widgetName,
      );
    }
    const id = entryRaw['id'];
    if (typeof id !== 'number' || !Number.isInteger(id) || id < WIRE_ID_MIN || id > WIRE_ID_MAX) {
      throw new WireRegistryError(
        `Invalid wire widget ID for "${widgetName}": expected integer in 1..65535, received ${String(id)}`,
        widgetName,
      );
    }

    const backendIdRaw = entryRaw['backendId'];
    if (
      backendIdRaw !== undefined &&
      (typeof backendIdRaw !== 'number' || !Number.isInteger(backendIdRaw) || backendIdRaw < 0)
    ) {
      throw new WireRegistryError(
        `Invalid backendId for "${widgetName}": expected non-negative integer, received ${String(backendIdRaw)}`,
        widgetName,
      );
    }

    const propsRaw = entryRaw['props'];
    if (!isRecord(propsRaw)) {
      throw new WireRegistryError(
        `Invalid props map for "${widgetName}" in WireRegistryHandshake`,
        widgetName,
      );
    }

    const props = createNullProtoRecord<number>();
    for (const [propName, propId] of Object.entries(propsRaw)) {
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
    const runtimeClass = getProperty(
      getProperty(getProperty(getProperty(globalThis, 'org'), 'nativescript'), 'experiment'),
      'NsAndroidRuntime',
    );
    if (!runtimeClass) {
      return null;
    }

    if (hasMethod(runtimeClass, 'getWireRegistryJson')) {
      const json = runtimeClass.getWireRegistryJson();
      if (typeof json === 'string' && json.length > 0) {
        return json;
      }
    }

    let instance: unknown = null;
    if (hasMethod(runtimeClass, 'getInstanceOrNull')) {
      instance = runtimeClass.getInstanceOrNull();
    }
    if (!instance && hasMethod(runtimeClass, 'getInstance')) {
      const appClass = getProperty(
        getProperty(getProperty(globalThis, 'com'), 'tns'),
        'NativeScriptApplication',
      );
      const ctx = hasMethod(appClass, 'getInstance') ? appClass.getInstance() : undefined;
      if (ctx) {
        instance = runtimeClass.getInstance(ctx);
      }
    }
    if (hasMethod(instance, 'getWireRegistryJson')) {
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

/** Internal helper for `defineNativeWidget()` to register a schema and bump epoch when in headless mode. */
export function registerWidgetSchema(name: string, entry: RegisteredWidgetSchema): void {
  registeredSchemas.set(name, entry);
  if (!strictNativeHandshake) {
    activeHandshake = null;
    registryEpoch++;
  }
}

/** Internal helper returning the current invalidation epoch for cached widget bindings. */
export function getRegistryEpoch(): number {
  return registryEpoch;
}

/** Internal helper used by `defineNativeWidget()` to ensure an active handshake exists. */
export function ensureActiveRegistryForWidget(
  name: string,
  registeredEntry: RegisteredWidgetSchema,
): WireRegistryHandshake {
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
