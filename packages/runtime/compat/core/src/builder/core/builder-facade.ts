/**
 * High-level XML component loading (`loadCustomComponent`, `loadInternal`)
 * and public `Builder` facade (`parse`, `parseMultipleTemplates`, `load`,
 * `createViewFromEntry`).
 */

import type { ViewEntry } from '../../navigation/index.js';
import { View, ViewBase } from '../../view.js';
import { getComponentModule } from './component-factory.js';
import { parseInternal } from './component-parser.js';
import {
  applyCssFileToView,
  getPageFactory,
  loadCodeModule,
  loadModuleWithFallback,
  normalizeBuilderModulePath,
  resolveModuleWithFallback,
} from './module-loader.js';
import { getExports, setPropertyValue } from './property-setter.js';
import {
  asBuilderViewHost,
  builderCollections,
  type ComponentModule,
  type KeyedTemplate,
  type LoadOptions,
  type Template,
} from './types.js';

function loadInternal(
  moduleName: string,
  moduleExports: Record<string, unknown> | undefined,
): ComponentModule {
  let componentModule: ComponentModule | null = null;
  const resolvedXmlModule = resolveModuleWithFallback(moduleName, 'xml');

  if (resolvedXmlModule) {
    const cleanKey = resolvedXmlModule.startsWith('./')
      ? resolvedXmlModule.substring(2)
      : resolvedXmlModule;
    const factory = getPageFactory(cleanKey);
    if (factory) {
      componentModule = {
        component: factory(moduleExports, moduleName, resolvedXmlModule),
        exports: moduleExports,
      };
    } else {
      const loaded = loadModuleWithFallback(resolvedXmlModule, true);
      const xmlText =
        typeof loaded === 'string'
          ? loaded
          : loaded &&
              typeof loaded === 'object' &&
              typeof (loaded as { default?: unknown }).default === 'string'
            ? (loaded as { default: string }).default
            : undefined;
      if (typeof xmlText === 'string') {
        componentModule = parseInternal(
          xmlText,
          moduleExports,
          loadCustomComponent,
          resolvedXmlModule,
          moduleName,
        );
      }
    }
  }

  if (!componentModule) {
    throw new Error('Failed to load component from module: ' + moduleName);
  }

  const componentView = componentModule.component;
  if (componentView) {
    if (moduleExports !== undefined && componentView.exports === undefined) {
      componentView.exports = moduleExports;
    }
    componentView._moduleName = moduleName;
  }

  return componentModule;
}

export function loadCustomComponent(
  componentNamespace: string,
  componentName?: string,
  attributes?: Record<string, string>,
  context?: Record<string, unknown>,
  parentPage?: View,
  isRootComponent = true,
  moduleNamePath?: string,
  bindingKey?: string,
): ComponentModule {
  let resolvedParentPage = parentPage;
  if (!resolvedParentPage && context && '_parentPage' in context) {
    resolvedParentPage = context['_parentPage'] as View | undefined;
    delete context['_parentPage'];
  }

  const sanitizedNs = normalizeBuilderModulePath(componentNamespace);
  const moduleName = componentName ? `${sanitizedNs}/${componentName}` : sanitizedNs;
  const resolvedCode = resolveModuleWithFallback(moduleName, '');
  const resolvedXml = resolveModuleWithFallback(moduleName, 'xml');
  let resolvedCss = resolveModuleWithFallback(moduleName, 'css');

  let result: ComponentModule;
  if (resolvedXml) {
    const subExports: Record<string, unknown> =
      (resolvedCode ? loadCodeModule(resolvedCode) : context) ?? {};
    subExports['_parentPage'] = resolvedParentPage;
    result = loadInternal(moduleName, subExports);
    const explicitCss = asBuilderViewHost(result.component)._explicitCssFile;
    if (explicitCss) {
      resolvedCss = explicitCss;
    }
    if (result.component && attributes) {
      for (const attr of Object.keys(attributes)) {
        setPropertyValue(
          result.component,
          subExports,
          context,
          attr,
          attributes[attr],
          bindingKey ? bindingKey + attr : undefined,
        );
      }
    }
  } else {
    result = getComponentModule(
      componentName ?? '',
      sanitizedNs,
      attributes,
      context,
      moduleNamePath,
      isRootComponent,
      bindingKey,
    );
    if (!resolvedCss) {
      resolvedCss = resolveModuleWithFallback(sanitizedNs, 'css');
    }
  }

  if (resolvedCss) {
    if (resolvedParentPage instanceof ViewBase) {
      applyCssFileToView(resolvedParentPage, resolvedCss);
    } else if (isRootComponent && result.component instanceof ViewBase) {
      applyCssFileToView(result.component, resolvedCss);
    }
  }

  return result;
}

/* ============================================================================
 * Public Builder Facade
 * ============================================================================ */

export class Builder {
  static get knownTemplates(): Set<string> {
    return builderCollections.knownTemplates;
  }

  static set knownTemplates(value: Set<string>) {
    builderCollections.knownTemplates = value;
  }

  static get knownMultiTemplates(): Set<string> {
    return builderCollections.knownMultiTemplates;
  }

  static set knownMultiTemplates(value: Set<string>) {
    builderCollections.knownMultiTemplates = value;
  }

  static get knownCollections(): Set<string> {
    return builderCollections.knownCollections;
  }

  static set knownCollections(value: Set<string>) {
    builderCollections.knownCollections = value;
  }

  static createViewFromEntry(entry: ViewEntry): View {
    if (entry.create) {
      const view = entry.create();
      if (!view) {
        throw new Error('Failed to create View with entry.create() function.');
      }
      return view;
    }

    if (entry.moduleName) {
      const moduleName = normalizeBuilderModulePath(entry.moduleName);
      const resolvedCodeModuleName = resolveModuleWithFallback(moduleName, '');
      const moduleExports = resolvedCodeModuleName
        ? loadCodeModule(resolvedCodeModuleName)
        : undefined;

      if (moduleExports && typeof moduleExports['createPage'] === 'function') {
        const view = (moduleExports['createPage'] as () => View)();
        const resolvedCss = resolveModuleWithFallback(moduleName, 'css');
        if (resolvedCss && view instanceof ViewBase) {
          applyCssFileToView(view, resolvedCss);
        }
        return view;
      }

      const componentModule = loadInternal(moduleName, moduleExports);
      return componentModule.component as View;
    }

    throw new Error('Failed to load page XML file for module: ' + String(entry.moduleName));
  }

  static parse(value: string | Template, context?: unknown): View {
    if (typeof value === 'function') {
      return value();
    }
    const exports = context ? getExports(context) : undefined;
    const componentModule = parseInternal(value, exports, loadCustomComponent);
    return componentModule?.component as View;
  }

  static load(pathOrOptions: string | LoadOptions, context?: Record<string, unknown>): View {
    let componentModule: ComponentModule;
    if (typeof pathOrOptions === 'string') {
      const moduleName = normalizeBuilderModulePath(pathOrOptions);
      componentModule = loadInternal(moduleName, context);
    } else {
      componentModule = loadCustomComponent(
        pathOrOptions.path,
        pathOrOptions.name,
        pathOrOptions.attributes,
        pathOrOptions.exports,
        pathOrOptions.page,
        true,
      );
    }
    return componentModule.component as View;
  }

  static parseMultipleTemplates(value: string, context?: unknown): KeyedTemplate[] {
    const exports = context ? getExports(context) : undefined;
    const dummyComponent = `<View><View.itemTemplates>${value}</View.itemTemplates></View>`;
    const parsed = parseInternal(dummyComponent, exports, loadCustomComponent);
    const templates = parsed?.component
      ? (Reflect.get(parsed.component, 'itemTemplates') as KeyedTemplate[] | undefined)
      : undefined;
    return templates ?? [];
  }
}

export function parse(value: string | Template, context?: unknown): View {
  return Builder.parse(value, context);
}

export function parseMultipleTemplates(value: string, context?: unknown): KeyedTemplate[] {
  return Builder.parseMultipleTemplates(value, context);
}

export function load(pathOrOptions: string | LoadOptions, context?: Record<string, unknown>): View {
  return Builder.load(pathOrOptions, context);
}

export function createViewFromEntry(entry: ViewEntry): View {
  return Builder.createViewFromEntry(entry);
}
