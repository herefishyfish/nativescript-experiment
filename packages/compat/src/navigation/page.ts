/**
 * `@nativescript/core`-compatible `Page` container extending `ContentView`.
 *
 * Supports `actionBar`, `actionBarHidden`, `frame`, `navigationContext`,
 * navigation lifecycle events (`navigatingTo`, `navigatedTo`, `navigatingFrom`,
 * `navigatedFrom`), and page-scoped CSS (`css`, `addCss`, `addCssFile`).
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { ensureViewBaseBindingSupport } from '../builder/binding-builder.js';
import { loadRegisteredModule } from '../builder/module-name-resolver.js';
import { ContentView } from '../layouts/content-view.js';
import type { EventData } from '../observable.js';
import { CssProperty, Property, booleanConverter, getRegisteredProperties } from '../properties.js';
import { View, ViewBase } from '../view.js';
import { ActionBar } from './action-bar.js';
import type { Frame } from './frame.js';

ensureViewBaseBindingSupport();

export interface NavigatedData extends EventData {
  context: unknown;
  isBackNavigation: boolean;
}

export const actionBarHiddenProperty = new Property<Page, boolean>({
  name: 'actionBarHidden',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const backgroundSpanUnderStatusBarProperty = new Property<Page, boolean>({
  name: 'backgroundSpanUnderStatusBar',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const enableSwipeBackNavigationProperty = new Property<Page, boolean>({
  name: 'enableSwipeBackNavigation',
  defaultValue: true,
  valueConverter: booleanConverter,
});

interface ParsedCssRule {
  selector: string;
  declarations: Array<[string, string]>;
}

function parseSimpleCss(cssText: string): ParsedCssRule[] {
  const cleaned = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: ParsedCssRule[] = [];
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(cleaned)) !== null) {
    const rawSelectors = match[1]!.split(',');
    const body = match[2]!;
    const declarations: Array<[string, string]> = [];
    for (const part of body.split(';')) {
      const colonIdx = part.indexOf(':');
      if (colonIdx === -1) {
        continue;
      }
      const prop = part.slice(0, colonIdx).trim().toLowerCase();
      const val = part.slice(colonIdx + 1).trim();
      if (prop && val) {
        declarations.push([prop, val]);
      }
    }
    if (declarations.length === 0) {
      continue;
    }
    for (const rawSel of rawSelectors) {
      const selector = rawSel.trim();
      if (selector) {
        rules.push({ selector, declarations });
      }
    }
  }
  return rules;
}

function matchesSimpleSelector(view: ViewBase, selector: string): boolean {
  if (selector.startsWith('.')) {
    const cls = selector.slice(1);
    const classes = (view.className ?? '').split(/\s+/).filter(Boolean);
    return classes.includes(cls);
  }
  if (selector.startsWith('#')) {
    return view.id === selector.slice(1);
  }
  return view.constructor?.name.toLowerCase() === selector.toLowerCase();
}

function applyCssRuleToView(view: ViewBase, declarations: readonly [string, string][]): void {
  const registered = getRegisteredProperties(view);
  for (const [cssName, rawValue] of declarations) {
    let applied = false;
    for (const prop of registered) {
      if (prop instanceof CssProperty && (prop.cssName === cssName || prop.name === cssName)) {
        prop.setCssValue(view, rawValue);
        applied = true;
        break;
      }
    }
    if (!applied) {
      const camel = cssName.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      if (camel in view) {
        (view as unknown as Record<string, unknown>)[camel] = rawValue;
      }
    }
  }
}

export class Page extends ContentView {
  static readonly navigatingToEvent = 'navigatingTo';
  static readonly navigatedToEvent = 'navigatedTo';
  static readonly navigatingFromEvent = 'navigatingFrom';
  static readonly navigatedFromEvent = 'navigatedFrom';
  static readonly showingModallyEvent = 'showingModally';
  static readonly shownModallyEvent = 'shownModally';

  readonly _isPage = true;

  declare actionBarHidden: boolean;
  declare backgroundSpanUnderStatusBar: boolean;
  declare enableSwipeBackNavigation: boolean;

  hasActionBar = false;
  accessibilityAnnouncePageEnabled = true;

  private _navigationContext: unknown = undefined;
  private _actionBar: ActionBar | undefined;
  private _cssText = '';
  private _cssRules: ParsedCssRule[] = [];
  private _cssFiles: string[] = [];

  get navigationContext(): unknown {
    return this._navigationContext;
  }

  get actionBar(): ActionBar {
    if (!this._actionBar) {
      this.hasActionBar = true;
      this._actionBar = new ActionBar();
      this._addView(this._actionBar);
    }
    return this._actionBar;
  }

  set actionBar(value: ActionBar) {
    if (!value) {
      throw new Error('ActionBar cannot be null or undefined.');
    }
    if (this._actionBar !== value) {
      if (this._actionBar) {
        this._removeView(this._actionBar);
      }
      this.hasActionBar = true;
      this._actionBar = value;
      this._addView(this._actionBar);
    }
  }

  override get page(): Page {
    return this;
  }

  get frame(): Frame | null {
    const p = this.parent as unknown as { _isFrame?: boolean } | null;
    if (p && p._isFrame) {
      return p as unknown as Frame;
    }
    return null;
  }

  get css(): string {
    return this._cssText;
  }

  set css(value: string) {
    this._cssText = value ?? '';
    this._cssRules = parseSimpleCss(this._cssText);
    this._applyCssToSubtree();
  }

  addCss(cssString: string): void {
    if (!cssString) {
      return;
    }
    this._cssText = this._cssText ? `${this._cssText}\n${cssString}` : cssString;
    this._cssRules.push(...parseSimpleCss(cssString));
    this._applyCssToSubtree();
  }

  addCssFile(cssFileName: string): void {
    if (!cssFileName) {
      return;
    }
    this._cssFiles.push(cssFileName);
    const loaded = loadRegisteredModule(cssFileName);
    if (typeof loaded === 'string') {
      this.addCss(loaded);
    } else if (
      loaded &&
      typeof loaded === 'object' &&
      typeof (loaded as { default?: unknown }).default === 'string'
    ) {
      this.addCss((loaded as { default: string }).default);
    }
  }

  getCssFiles(): readonly string[] {
    return this._cssFiles.slice();
  }

  _applyCssToSubtree(): void {
    if (this._cssRules.length === 0) {
      return;
    }
    const applyToNode = (node: ViewBase): void => {
      for (const rule of this._cssRules) {
        if (matchesSimpleSelector(node, rule.selector)) {
          applyCssRuleToView(node, rule.declarations);
        }
      }
    };
    applyToNode(this);
    this.eachDescendant((desc) => {
      applyToNode(desc);
      return true;
    });
  }

  override addChild(child: ViewBase): void {
    super.addChild(child);
    if (this._cssRules.length > 0) {
      this._applyCssToSubtree();
    }
  }

  private _createNavigatedData(eventName: string, isBackNavigation: boolean): NavigatedData {
    return {
      eventName,
      object: this,
      context: this._navigationContext,
      isBackNavigation,
    };
  }

  onNavigatingTo(context: unknown, isBackNavigation: boolean, bindingContext?: unknown): void {
    this._navigationContext = context;
    if (!isBackNavigation && bindingContext !== undefined && bindingContext !== null) {
      this.bindingContext = bindingContext;
    }
    this._applyCssToSubtree();
    this.notify(this._createNavigatedData(Page.navigatingToEvent, isBackNavigation));
  }

  onNavigatedTo(isBackNavigation: boolean): void {
    this.notify(this._createNavigatedData(Page.navigatedToEvent, isBackNavigation));
  }

  onNavigatingFrom(isBackNavigation: boolean): void {
    this.notify(this._createNavigatedData(Page.navigatingFromEvent, isBackNavigation));
  }

  onNavigatedFrom(isBackNavigation: boolean): void {
    this.notify(this._createNavigatedData(Page.navigatedFromEvent, isBackNavigation));
    this._navigationContext = undefined;
  }

  _addChildFromBuilder(_name: string, value: unknown): void {
    if (value instanceof ActionBar) {
      this.actionBar = value;
    } else if (value instanceof ViewBase) {
      this.content = value;
    }
  }

  override eachChild(callback: (child: ViewBase) => boolean): void {
    for (const child of this._children) {
      if (callback(child) === false) {
        return;
      }
    }
    if (this._actionBar) {
      callback(this._actionBar);
    }
  }

  eachChildView(callback: (child: View) => boolean): void {
    if (this.content instanceof View) {
      if (callback(this.content) === false) {
        return;
      }
    }
    if (this._actionBar) {
      callback(this._actionBar);
    }
  }

  get _childrenCount(): number {
    return (this.content ? 1 : 0) + (this._actionBar ? 1 : 0);
  }

  override _setupUI(context?: any, atIndex?: number): void {
    super._setupUI(context, atIndex);
    if (this._actionBar && !this._actionBar._isAddedToNativeVisualTree) {
      this._actionBar._setupUI(this.kernelHost);
    }
  }

  override _tearDownUI(force?: boolean): void {
    if (this._actionBar && this._actionBar._isAddedToNativeVisualTree) {
      this._actionBar._tearDownUI(force);
    }
    super._tearDownUI(force);
  }

  override onLoaded(): void {
    this._applyCssToSubtree();
    super.onLoaded();
    if (this._actionBar && !this._actionBar.isLoaded) {
      this._actionBar.onLoaded();
    }
  }

  override onUnloaded(): void {
    if (this._actionBar && this._actionBar.isLoaded) {
      this._actionBar.onUnloaded();
    }
    super.onUnloaded();
  }
}

actionBarHiddenProperty.register(Page);
backgroundSpanUnderStatusBarProperty.register(Page);
enableSwipeBackNavigationProperty.register(Page);
