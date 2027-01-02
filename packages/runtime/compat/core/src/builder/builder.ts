/**
 * `@nativescript/core/ui/builder`-compatible XML-to-View `Builder`
 * (`parse`, `parseMultipleTemplates`, `createViewFromEntry`, `load`),
 * `loadCustomComponent`, `getComponentModule`, `setPropertyValue`,
 * `registerPageFactory`, and `getExports`.
 *
 * Thin barrel re-exporting focused modules under `./core/` and wiring
 * startup hooks for `ViewBase` bindings, `Frame`, and `ListView`.
 */

import { setFramePageFactory } from '../navigation/index.js';
import { setListViewTemplateParsers } from '../widgets.js';
import { ensureViewBaseBindingSupport } from './binding-builder.js';
import { Builder } from './core/builder-facade.js';

ensureViewBaseBindingSupport();

export {
  defaultNameSpaceMatcher,
  type ComponentModule,
  type KeyedTemplate,
  type LoadOptions,
  type PageFactory,
  type Template,
} from './core/types.js';

export { registerPageFactory } from './core/module-loader.js';
export { getExports, setPropertyValue } from './core/property-setter.js';
export { getComponentModule } from './core/component-factory.js';
export {
  Builder,
  createViewFromEntry,
  load,
  loadCustomComponent,
  parse,
  parseMultipleTemplates,
} from './core/builder-facade.js';

// Wire `Frame.navigate({ moduleName })` to `Builder.createViewFromEntry`.
setFramePageFactory((entry) => Builder.createViewFromEntry(entry));

// Wire `ListView` XML `itemTemplate` / `itemTemplates` parsing to `Builder`.
setListViewTemplateParsers(
  (value, context) => Builder.parse(value, context),
  (value, context) => Builder.parseMultipleTemplates(value, context),
);
