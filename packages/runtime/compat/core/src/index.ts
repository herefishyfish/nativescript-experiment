/**
 * Root barrel for `@ns-experiment/compat`.
 *
 * Runs the explicit `bootstrapCompat()` initializer (also importable standalone via
 * `@ns-experiment/compat/bootstrap`) and re-exports domain sub-barrels under
 * `./exports/{views,widgets,navigation,css,mason}.ts`.
 *
 * Consumers seeking minimal bundles should import fine-grained subpath exports
 * directly (e.g. `@ns-experiment/compat/view`, `@ns-experiment/compat/css/css-colors`,
 * `@ns-experiment/compat/mason-web`, `@ns-experiment/compat/observable`).
 */

import './bootstrap.js';

export { bootstrapCompat } from './bootstrap.js';
export * from './exports/views.js';
export * from './exports/widgets.js';
export * from './exports/navigation.js';
export * from './exports/css.js';
export * from './exports/mason.js';
