/**
 * XML -> View tree state machine (`ComponentParser`, `parseInternal`):
 * consumes `XmlParser` events, filters platform tags, wires child/complex
 * properties, and delegates template blocks to `TemplateParser`/`MultiTemplateParser`.
 */

import { ContentView, LayoutBase } from '../../layouts/index.js';
import { Page } from '../../navigation/index.js';
import type { View, ViewBase } from '../../view.js';
import {
  ParserEventType,
  XmlParser,
  type ParserEvent,
  type Position,
} from '../xml-parser.js';
import { getComponentModule } from './component-factory.js';
import { isCurrentPlatform, isPlatformName } from './module-loader.js';
import { getExports } from './property-setter.js';
import {
  MultiTemplateParser,
  TemplateParser,
  getComplexPropertyName,
  isComplexProperty,
  type ComplexPropertyScope,
  type XmlRootConsumer,
  type XmlStateConsumer,
} from './template-parser.js';
import {
  asBuilderViewHost,
  builderCollections,
  defaultNameSpaceMatcher,
  type ComponentModule,
  type CustomComponentLoader,
} from './types.js';

function attachChildToParent(parent: ViewBase, elementName: string, child: ViewBase): void {
  const parentHost = asBuilderViewHost(parent);
  if (typeof parentHost._addChildFromBuilder === 'function') {
    parentHost._addChildFromBuilder(elementName, child);
    return;
  }
  if (parent instanceof ContentView) {
    parent.content = child;
    return;
  }
  if (parent instanceof LayoutBase || typeof parent.addChild === 'function') {
    parent.addChild(child);
  }
}

export class ComponentParser implements XmlRootConsumer {
  public rootComponentModule: ComponentModule | null = null;

  private _context: Record<string, unknown> | undefined;
  private _currentRootView: View | undefined;
  private readonly _parents: ComponentModule[] = [];
  private readonly _complexProperties: ComplexPropertyScope[] = [];

  constructor(
    context: Record<string, unknown> | undefined,
    private readonly _loadCustomComponent: CustomComponentLoader,
    private readonly _moduleName?: string,
    private readonly _xmlModule?: string,
  ) {
    this._context = context;
  }

  private _buildComponent(args: ParserEvent): ComponentModule {
    const elementName = args.elementName ?? '';
    const cleanXml = this._xmlModule?.startsWith('./')
      ? this._xmlModule.substring(2)
      : this._xmlModule;
    const bindingKey =
      cleanXml && args.position
        ? `${cleanXml}:${args.position.line}:${args.position.column}:`
        : undefined;

    if (args.prefix && args.namespace) {
      return this._loadCustomComponent(
        args.namespace,
        elementName,
        args.attributes,
        this._context,
        this._currentRootView,
        !this._currentRootView,
        this._moduleName,
        bindingKey,
      );
    }

    let namespace = args.namespace;
    if (defaultNameSpaceMatcher.test(namespace || '')) {
      namespace = undefined;
    }

    return getComponentModule(
      elementName,
      namespace,
      args.attributes,
      this._context,
      this._moduleName,
      !this._currentRootView,
      bindingKey,
    );
  }

  private _createChildParser = (
    context: Record<string, unknown> | undefined,
    xmlModule: string | undefined,
  ): XmlRootConsumer => {
    return new ComponentParser(context, this._loadCustomComponent, undefined, xmlModule);
  };

  parse(args: ParserEvent): XmlStateConsumer {
    const parent = this._parents[this._parents.length - 1];
    const complexProperty = this._complexProperties[this._complexProperties.length - 1];

    if (args.eventType === ParserEventType.StartElement) {
      const elementName = args.elementName ?? '';
      if (isComplexProperty(elementName)) {
        const name = getComplexPropertyName(elementName);
        if (!parent) {
          throw new Error(`Complex property "${elementName}" cannot be root element.`);
        }
        const scope: ComplexPropertyScope = {
          parent,
          name,
          items: [],
        };
        this._complexProperties.push(scope);

        if (builderCollections.knownTemplates.has(name)) {
          return new TemplateParser(this, {
            context: getExports(parent.component) ?? this._context,
            parent,
            name,
            elementName,
            xmlModule: this._xmlModule,
            createComponentParser: this._createChildParser,
          });
        }

        if (builderCollections.knownMultiTemplates.has(name)) {
          const parser = new MultiTemplateParser(this, {
            context: getExports(parent.component) ?? this._context,
            parent,
            name,
            elementName,
            xmlModule: this._xmlModule,
            createComponentParser: this._createChildParser,
          });
          scope.parser = parser;
          return parser;
        }
      } else {
        const componentModule = this._buildComponent(args);

        if (parent) {
          if (complexProperty && complexProperty.parent === parent) {
            ComponentParser._addToComplexProperty(parent, complexProperty, componentModule);
          } else {
            attachChildToParent(parent.component, elementName, componentModule.component);
          }
        } else if (this._parents.length === 0) {
          this.rootComponentModule = componentModule;
          this._currentRootView = componentModule.component as View;
          if (this._currentRootView.exports) {
            this._context = this._currentRootView.exports as Record<string, unknown>;
          }
        }

        this._parents.push(componentModule);
      }
    } else if (args.eventType === ParserEventType.EndElement) {
      const elementName = args.elementName ?? '';
      if (isComplexProperty(elementName)) {
        if (complexProperty && parent) {
          if (complexProperty.parser) {
            Reflect.set(parent.component, complexProperty.name, complexProperty.parser.value);
          } else if (builderCollections.knownCollections.has(complexProperty.name)) {
            const parentHost = asBuilderViewHost(parent.component);
            if (typeof parentHost._addArrayFromBuilder === 'function') {
              parentHost._addArrayFromBuilder(complexProperty.name, complexProperty.items);
            } else {
              Reflect.set(parent.component, complexProperty.name, complexProperty.items);
            }
            complexProperty.items = [];
          }
        }
        this._complexProperties.pop();
      } else {
        this._parents.pop();
        if (this._parents.length === 0 && this._currentRootView) {
          if (this._currentRootView instanceof Page) {
            this._currentRootView._applyCssToSubtree();
          } else {
            this._currentRootView._onCssStateChange();
          }
        }
      }
    }

    return this;
  }

  private static _addToComplexProperty(
    parent: ComponentModule,
    complexProperty: ComplexPropertyScope,
    elementModule: ComponentModule,
  ): void {
    const parentHost = asBuilderViewHost(parent.component);
    if (builderCollections.knownCollections.has(complexProperty.name)) {
      complexProperty.items.push(elementModule.component);
    } else if (Reflect.has(parent.component, complexProperty.name)) {
      Reflect.set(parent.component, complexProperty.name, elementModule.component);
    } else if (typeof parentHost._addChildFromBuilder === 'function') {
      parentHost._addChildFromBuilder(complexProperty.name, elementModule.component);
    } else {
      Reflect.set(parent.component, complexProperty.name, elementModule.component);
    }
  }
}

export function parseInternal(
  value: string,
  context: Record<string, unknown> | undefined,
  loadCustomComponent: CustomComponentLoader,
  xmlModule?: string,
  moduleName?: string,
): ComponentModule | null {
  const ui = new ComponentParser(context, loadCustomComponent, moduleName, xmlModule);
  let state: XmlStateConsumer = ui;
  let currentPlatformContext: string | undefined;

  const formatPos = (e: unknown, p: Position): Error => {
    const base = e instanceof Error ? e : new Error(String(e));
    const err = new Error(`Parsing XML at ${p.line}:${p.column}: ${base.message}`);
    (err as { cause?: unknown }).cause = base;
    return err;
  };

  const parser = new XmlParser(
    (event: ParserEvent) => {
      try {
        if (event.eventType === ParserEventType.StartElement && isPlatformName(event.elementName)) {
          if (currentPlatformContext) {
            throw new Error(
              `Already in '${currentPlatformContext}' platform context and cannot switch to '${event.elementName}' platform! Platform tags cannot be nested.`,
            );
          }
          currentPlatformContext = event.elementName;
          return;
        }
        if (event.eventType === ParserEventType.EndElement && isPlatformName(event.elementName)) {
          currentPlatformContext = undefined;
          return;
        }
        if (currentPlatformContext && !isCurrentPlatform(currentPlatformContext)) {
          return;
        }
        state = state.parse(event);
      } catch (e) {
        throw formatPos(e, event.position);
      }
    },
    (error: Error, pos: Position) => {
      throw formatPos(error, pos);
    },
    true,
  );

  parser.parse(value);
  return ui.rootComponentModule;
}
