/**
 * XML template state machines (`TemplateParser`, `MultiTemplateParser`) and
 * complex-property naming helpers used by `ComponentParser`.
 */

import type { View } from '../../view.js';
import { ParserEventType, type ParserEvent } from '../xml-parser.js';
import type { ComponentModule, KeyedTemplate, Template } from './types.js';

export interface XmlStateConsumer {
  parse(args: ParserEvent): XmlStateConsumer;
}

export interface XmlRootConsumer extends XmlStateConsumer {
  readonly rootComponentModule: ComponentModule | null;
}

export interface ComplexPropertyScope {
  parent: ComponentModule;
  name: string;
  items: unknown[];
  parser?: MultiTemplateParser | undefined;
}

export interface TemplatePropertyConfig {
  context: Record<string, unknown> | undefined;
  parent: ComponentModule;
  name: string;
  elementName: string;
  xmlModule?: string | undefined;
  createComponentParser: (
    context: Record<string, unknown> | undefined,
    xmlModule: string | undefined,
  ) => XmlRootConsumer;
}

export function isComplexProperty(name: string): boolean {
  return typeof name === 'string' && name.indexOf('.') !== -1;
}

export function getComplexPropertyName(fullName: string): string {
  const parts = fullName.split('.');
  return parts[parts.length - 1] ?? fullName;
}

export class TemplateParser implements XmlStateConsumer {
  public key = '';
  private readonly _recorded: ParserEvent[] = [];
  private _nestingLevel = 0;
  private _state: 'expecting' | 'parsing' | 'finished' = 'expecting';

  constructor(
    private readonly _parent: XmlStateConsumer,
    private readonly _config: TemplatePropertyConfig,
    private readonly _setTemplateProperty = true,
  ) {}

  parse(args: ParserEvent): XmlStateConsumer {
    if (args.eventType === ParserEventType.StartElement) {
      if (this._state === 'expecting') {
        this._state = 'parsing';
      } else if (this._state === 'finished') {
        throw new Error(
          'Template must have exactly one root element but multiple elements were found.',
        );
      }
      this._nestingLevel++;
      this._recorded.push(args);
      return this;
    }

    if (args.eventType === ParserEventType.EndElement) {
      if (this._nestingLevel > 0) {
        this._nestingLevel--;
        this._recorded.push(args);
        if (this._nestingLevel === 0) {
          this._state = 'finished';
        }
        return this;
      }

      // Closing delimiter of the enclosing `<X.itemTemplate>` or `<template>`
      if (this._state === 'expecting') {
        throw new Error('Template must have exactly one root element but none was found.');
      }

      if (this._setTemplateProperty) {
        const tpl = this.buildTemplate();
        Reflect.set(this._config.parent.component, this._config.name, tpl);
        return this._parent.parse(args);
      }

      // Inside MultiTemplateParser (`</template>`)
      return this._parent;
    }

    if (this._state === 'parsing') {
      this._recorded.push(args);
    }
    return this;
  }

  buildTemplate(): Template {
    const recorded = this._recorded.slice();
    const context = this._config.context;
    const xmlModule = this._config.xmlModule;
    const createComponentParser = this._config.createComponentParser;
    return (): View => {
      const ui = createComponentParser(context, xmlModule);
      let state: XmlStateConsumer = ui;
      for (const evt of recorded) {
        state = state.parse(evt);
      }
      return ui.rootComponentModule?.component as View;
    };
  }
}

export class MultiTemplateParser implements XmlStateConsumer {
  private readonly _childParsers: TemplateParser[] = [];
  private _value: KeyedTemplate[] = [];

  get value(): KeyedTemplate[] {
    return this._value;
  }

  constructor(
    private readonly _parent: XmlStateConsumer,
    private readonly _config: TemplatePropertyConfig,
  ) {}

  parse(args: ParserEvent): XmlStateConsumer {
    if (args.eventType === ParserEventType.StartElement && args.elementName === 'template') {
      const childParser = new TemplateParser(this, this._config, false);
      childParser.key = args.attributes?.['key'] ?? '';
      this._childParsers.push(childParser);
      return childParser;
    }

    if (args.eventType === ParserEventType.EndElement && args.elementName) {
      const name = getComplexPropertyName(args.elementName);
      if (name === this._config.name) {
        this._value = this._childParsers.map((p) => ({
          key: p.key,
          createView: p.buildTemplate(),
        }));
        return this._parent.parse(args);
      }
    }

    return this;
  }
}
