export {
  WIRE_ID_MAX,
  WIRE_ID_MIN,
  WireRegistryError,
  type DeterministicWidgetInput,
  type DeterministicWidgetsCollection,
  type DynamicCommandTarget,
  type NativeWidgetHandle,
  type RegisteredWidgetSchema,
  type ResetWireRegistryOptions,
  type ResolvedWireWidget,
  type WirePropSchema,
  type WirePropType,
  type WirePropValueMap,
  type WirePropsValues,
  type WireRegistryHandshake,
  type WireRegistryRuntimeTarget,
  type WireWidgetEntry,
  type WireWidgetSchema,
} from './wire-types.js';

export {
  createDynamicNode,
  parseWireColorToArgb,
  setDynamicPropBool,
  setDynamicPropColor,
  setDynamicPropF32,
  setDynamicPropI32,
  setDynamicPropJson,
  setDynamicPropStr,
} from './wire-commands.js';

export {
  assignDeterministicWireIds,
  getActiveWireRegistry,
  getResolvedBackendId,
  listRegisteredWidgetSchemas,
  resetWireRegistry,
  syncWireRegistry,
} from './wire-handshake.js';

export { defineNativeWidget } from './wire-widget.js';
