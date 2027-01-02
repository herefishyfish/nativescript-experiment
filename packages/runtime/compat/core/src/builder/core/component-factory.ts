/**
 * Component instantiation (`createComponentInstance`, `getComponentModule`):
 * resolves built-in elements, `registerElement` overrides, and custom
 * namespaces, then applies `codeFile`, `cssFile`, and XML attributes.
 */

import { getElementRegistration } from '../../registry.js';
import type { ViewBase } from '../../view.js';
import { sanitizeModuleName } from '../module-name-resolver.js';
import {
  LEGACY_SHORT_BARRELS,
  applyCssFileToView,
  getCoreElements,
  loadModuleWithFallback,
  normalizeBuilderModulePath,
  resolveModuleWithFallback,
  toPascalCase,
  type ViewCtor,
} from './module-loader.js';
import { applyComponentAttributes } from './property-setter.js';
import {
  CODE_FILE,
  CSS_FILE,
  IMPORT,
  asBuilderViewHost,
  type ComponentModule,
} from './types.js';

export function createComponentInstance(
  elementName: string,
  namespace: string | undefined,
): { instance: ViewBase; instanceModule: Record<string, unknown> } {
  const pascalName = toPascalCase(elementName);

  if (typeof namespace === 'string' && !LEGACY_SHORT_BARRELS.has(namespace)) {
    const cleanNs = normalizeBuilderModulePath(namespace);
    const candidates: string[] = [cleanNs];
    if (elementName) {
      const byElement = `${cleanNs}/${elementName}`;
      if (!candidates.includes(byElement)) {
        candidates.push(byElement);
      }
    }
    if (pascalName && pascalName !== elementName) {
      const byPascal = `${cleanNs}/${pascalName}`;
      if (!candidates.includes(byPascal)) {
        candidates.push(byPascal);
      }
    }
    candidates.push(`${cleanNs}/index`);

    // Support directory package.json "main" entry (e.g., ui/root-view/mymodule/package.json)
    const pkgRaw = loadModuleWithFallback(`${cleanNs}/package.json`, true);
    if (pkgRaw) {
      try {
        const pkg =
          typeof pkgRaw === 'string'
            ? (JSON.parse(pkgRaw) as { main?: string })
            : (pkgRaw as { main?: string });
        if (pkg && typeof pkg.main === 'string' && pkg.main.trim()) {
          const mainEntry = normalizeBuilderModulePath(`${cleanNs}/${pkg.main}`);
          if (mainEntry && !candidates.includes(mainEntry)) {
            candidates.unshift(mainEntry);
          }
        }
      } catch {
        // Ignore malformed package.json
      }
    }

    let lastResolved: string | null = null;
    for (const candidate of candidates) {
      const resolved = resolveModuleWithFallback(candidate, '');
      if (resolved) {
        lastResolved = resolved;
      }
      const mod = (
        resolved
          ? loadModuleWithFallback(resolved, false)
          : loadModuleWithFallback(candidate, false)
      ) as Record<string, unknown> | undefined;
      if (!mod || typeof mod !== 'object') {
        continue;
      }
      const ctor =
        mod[pascalName] ??
        mod[elementName] ??
        (typeof mod['default'] === 'function' ? mod['default'] : undefined);
      if (typeof ctor === 'function') {
        return {
          instance: new (ctor as ViewCtor)(),
          instanceModule: mod,
        };
      }
    }

    throw new Error(
      `Module '${lastResolved || namespace}' not found for element '${namespace}:${elementName}'.`,
    );
  }

  // Prefer user-registered element overrides via `registerElement`, then built-in CORE_ELEMENTS
  const registration =
    getElementRegistration(elementName) ?? getElementRegistration(pascalName);
  if (registration) {
    const Ctor = registration.resolver();
    const instance = new Ctor();
    instance._widgetOpcode = registration.widgetOpcode;
    return {
      instance,
      instanceModule: { [pascalName]: Ctor },
    };
  }

  const coreElements = getCoreElements();
  const BuiltinCtor = coreElements[pascalName];
  if (BuiltinCtor) {
    return {
      instance: new BuiltinCtor(),
      instanceModule: coreElements,
    };
  }

  // Fallback: check global `loadModule('@nativescript/core/ui')` if installed by a host
  const uiBarrel = loadModuleWithFallback('@nativescript/core/ui', false) as
    | Record<string, unknown>
    | undefined;
  const barrelCtor = uiBarrel?.[pascalName];
  if (typeof barrelCtor === 'function') {
    return {
      instance: new (barrelCtor as ViewCtor)(),
      instanceModule: uiBarrel!,
    };
  }

  throw new Error(`Module '${elementName}' not found for element '${elementName}'.`);
}

export function getComponentModule(
  elementName: string,
  namespace: string | undefined,
  attributes: Record<string, string> | undefined,
  moduleExports: Record<string, unknown> | undefined,
  moduleNamePath?: string,
  isRootComponent = false,
  bindingKey?: string,
): ComponentModule {
  const { instance, instanceModule } = createComponentInstance(elementName, namespace);

  let effectiveExports = moduleExports;
  if (attributes) {
    const codeFileAttr = attributes[CODE_FILE] || attributes[IMPORT];
    if (codeFileAttr) {
      const resolvedCode = resolveModuleWithFallback(sanitizeModuleName(codeFileAttr), '');
      if (resolvedCode) {
        effectiveExports = loadModuleWithFallback(resolvedCode, false) as Record<string, unknown>;
        instance.exports = effectiveExports;
      } else {
        throw new Error(`Code file with path "${codeFileAttr}" cannot be found!`);
      }
    }
  }

  if (isRootComponent) {
    let cssApplied = false;
    if (attributes && attributes[CSS_FILE]) {
      const resolvedCss = resolveModuleWithFallback(
        normalizeBuilderModulePath(attributes[CSS_FILE]),
        'css',
      );
      if (resolvedCss) {
        asBuilderViewHost(instance)._explicitCssFile = resolvedCss;
        applyCssFileToView(instance, resolvedCss);
        cssApplied = true;
      } else {
        throw new Error(`Css file with path "${attributes[CSS_FILE]}" cannot be found!`);
      }
    }
    if (moduleNamePath && !cssApplied) {
      const resolvedCss = resolveModuleWithFallback(
        normalizeBuilderModulePath(moduleNamePath),
        'css',
      );
      if (resolvedCss) {
        applyCssFileToView(instance, resolvedCss);
      }
    }
  }

  applyComponentAttributes(instance, instanceModule, effectiveExports, attributes, bindingKey);

  return { component: instance, exports: instanceModule };
}
