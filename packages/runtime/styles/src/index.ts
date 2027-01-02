/**
 * Build-time CSS and Tailwind utility compiler lowering style declarations into
 * packed numeric `Uint32Array` slabs aligned byte-for-byte with `@ns-experiment/kernel`'s
 * `StyleProp`, `StyleUnit`, `EdgeMask`, and `HostVisibility` enums.
 *
 * At runtime, `applyStyleSlab()` replays raw numeric tuples with zero CSS string parsing.
 */

export {
  AlignItems,
  AlignSelf,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  HostVisibility,
  JustifyContent,
  PositionType,
  SLAB_STRIDE_WORDS,
  SlabOpKind,
  StyleProp,
  StyleUnit,
  TransformProp,
  applyStyleSlab,
  f32ToU32,
  u32ToF32,
  type SlabOpKindValue,
  type StyleCommandSink,
  type StyleSlab,
  type TransformPropValue,
} from './slab.js';

export { parseCssColorToRgba } from './parsers.js';

export {
  compileCssDeclarationsToSlab,
  compileCssToStyleSlab,
} from './css-compiler.js';

export { compileTailwindClasses } from './tailwind-compiler.js';

export {
  compileCssTransitionMetadata,
  compileTransitionClasses,
  type CompiledTransitionSpec,
  type TransitionTimingCurve,
} from './transitions.js';
