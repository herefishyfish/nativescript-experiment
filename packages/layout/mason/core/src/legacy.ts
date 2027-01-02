/**
 * Legacy `ns-mason-core` compatibility barrel.
 *
 * Isolates the legacy C ABI, headless flexbox/grid layout engine, wire protocol helpers,
 * and binary buffer adapters from the modern `batch-protocol`, `color-parser`, and
 * `mason-host-next` entrypoints.
 */

export * from './mason-abi.js';
export * from './mason-engine.js';
export * from './mason-protocol.js';
export * from './mason-adapter.js';
