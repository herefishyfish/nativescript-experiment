/**
 * MasonKit-compatible swappable Flexbox/Grid `LayoutEngine` & kernel style intrinsics barrel.
 */

export type { MasonLayoutOptions, MeasureFunc, MeasureOutput } from './engine/types.js';
export { MasonLayoutEngine, createMasonLayoutEngine } from './engine/layout-engine.js';
export * from './engine/intrinsics.js';
