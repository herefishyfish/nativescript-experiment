/**
 * NativeScript Mason Core v2 (ns-mason-core) — TypeScript Protocol Barrel.
 *
 * 1-to-1 mirror of `packages/layout/mason/core/native/ns_mason.h`.
 * Zero drift is enforced by `tests/mason.spec.ts`.
 */

export * from './protocol/constants.js';
export * from './protocol/visual-enums.js';
export * from './protocol/structs.js';
export * from './protocol/style-types.js';
export {
  resolveBoxSizing,
  resolveClear,
  resolveDirection,
  resolveFloat,
  resolveGridAutoFlow,
  resolveLayoutMode,
  resolveOverflow,
  resolvePosition,
  resolveWebDimension,
  resolveWebDisplay,
  resolveWritingMode,
} from './protocol/resolvers.js';
export {
  applyCssBlock,
  setAspectRatio,
  setBoxSizing,
  setClear,
  setDirection,
  setFloat,
  setGridArea,
  setGridAutoColumns,
  setGridAutoFlow,
  setGridAutoRows,
  setGridPlacement,
  setGridTemplateAreas,
  setGridTemplateColumns,
  setGridTemplateRows,
  setLayoutMode,
  setLayoutOnlyHint,
  setLogicalInsets,
  setLogicalMargins,
  setLogicalPaddings,
  setOverflow,
  setPosition,
  setPositionFixed,
  setPositionSticky,
  setStyleStr,
  setWebDisplay,
  setWritingMode,
  setZIndex,
  type MasonCommandSink,
} from './protocol/commands.js';
export { applyWebStyleToKernel } from './protocol/apply-style.js';
