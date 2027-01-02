/**
 * `@nativescript/core`-compatible `Page` container extending `ContentView`.
 *
 * Supports `actionBar`, `actionBarHidden`, `frame`, `navigationContext`,
 * navigation lifecycle events (`navigatingTo`, `navigatedTo`, `navigatingFrom`,
 * `navigatedFrom`), and page-scoped CSS (`css`, `addCss`, `addCssFile`).
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { ensureViewBaseBindingSupport } from '../builder/binding-builder.js';
import {
  CssScope,
  getApplicationCssVersion,
  loadCssFile,
} from '../css/css-tree.js';
import type { KeyframeAnimationInfo } from '../css/keyframe-animation.js';
import { ContentView } from '../layouts/content-view.js';
import type { EventData } from '../observable.js';
import { Property, booleanConverter } from '../properties.js';
import { markSabBuiltin, type StandardSabSession } from '../sab-android.js';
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
  valueChanged(target) {
    target._updateActionBarVisibility();
  },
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

export class Page extends ContentView {
  static readonly navigatingToEvent = 'navigatingTo';
  static readonly navigatedToEvent = 'navigatedTo';
  static readonly navigatingFromEvent = 'navigatingFrom';
  static readonly navigatedFromEvent = 'navigatedFrom';
  static override readonly showingModallyEvent = 'showingModally';
  static override readonly shownModallyEvent = 'shownModally';

  readonly _isPage = true;

  declare actionBarHidden: boolean;
  declare backgroundSpanUnderStatusBar: boolean;
  declare enableSwipeBackNavigation: boolean;

  hasActionBar = false;
  accessibilityAnnouncePageEnabled = true;

  private _navigationContext: unknown = undefined;
  private _actionBar: ActionBar | undefined;
  private _cssFiles: string[] = [];

  _updateActionBarVisibility(): void {
    this._actionBar?.update();
  }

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

  override get styleScope(): CssScope {
    return this._ensureStyleScope();
  }

  override get css(): string {
    return this._styleScope?.css ?? '';
  }

  override set css(value: string | null | undefined) {
    const scope = this._ensureStyleScope();
    scope.css = value ?? '';
    this._applyCssToSubtree();
  }

  override addCss(cssString: string, cssFileName?: string): void {
    if (!cssString) {
      return;
    }
    const scope = this._ensureStyleScope();
    scope.addCss(cssString, cssFileName);
    this._applyCssToSubtree();
  }

  addCssFile(cssFileName: string): void {
    if (!cssFileName) {
      return;
    }
    this._cssFiles.push(cssFileName);
    const loaded = loadCssFile(cssFileName);
    if (loaded !== null) {
      const scope = this._ensureStyleScope();
      scope.addCss(loaded.content, loaded.resolvedPath);
      this._applyCssToSubtree();
    }
  }

  changeCssFile(cssFileName: string): void {
    this._cssFiles.length = 0;
    const scope = this._ensureStyleScope();
    scope.clearCss();
    if (cssFileName) {
      this._cssFiles.push(cssFileName);
      const loaded = loadCssFile(cssFileName);
      if (loaded !== null) {
        scope.addCss(loaded.content, loaded.resolvedPath);
      }
    }
    this._applyCssToSubtree();
  }

  override getKeyframeAnimationWithName(animationName: string): KeyframeAnimationInfo | null {
    return this._ensureStyleScope().getKeyframeAnimationWithName(animationName);
  }

  getCssFiles(): readonly string[] {
    return this._cssFiles.slice();
  }

  _applyCssToSubtree(playAnimations?: boolean): void {
    if (this._styleScope === undefined && getApplicationCssVersion() === 0) {
      return;
    }
    const scope = this._ensureStyleScope();
    const shouldPlay = playAnimations ?? this.isLoaded;
    scope.apply(
      this,
      shouldPlay ? { playAnimations: true, animationHooks: { immediate: true } } : undefined,
    );
  }

  override _onCssStateChange(): void {
    this._applyCssToSubtree();
  }

  override addChild(child: ViewBase): void {
    super.addChild(child);
    if (this._styleScope !== undefined || getApplicationCssVersion() > 0) {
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

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (!this._sabHosted && this.backgroundColor === undefined) {
      // Match @nativescript/core Android Page default white background (Color.WHITE = -1) via SAB (0 proxies)
      session.setBgColor(nodeId, -1);
    }
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      if (this.backgroundColor === undefined) {
        this._sabSession?.setBgColor(this._sabNodeId, -1);
      }
      return;
    }
    const native = this.nativeViewProtected as
      | { setBackgroundColor?: (argb: number) => void }
      | undefined;
    if (
      this.kernelHost === null &&
      native &&
      typeof native.setBackgroundColor === 'function' &&
      this.backgroundColor === undefined
    ) {
      // Match @nativescript/core Android Page default white background (Color.WHITE = -1)
      native.setBackgroundColor(-1);
    }
  }

  override _setupUI(context?: any, atIndex?: number): void {
    super._setupUI(context, atIndex);
    if (this._actionBar && !this._actionBar._isAddedToNativeVisualTree) {
      this._actionBar._setupUI(this.kernelHost);
    }
  }

  protected override _attachChildNativeView(child: ViewBase, atIndex?: number): void {
    if (this._actionBar && child === this._actionBar) {
      return;
    }
    super._attachChildNativeView(child, atIndex);
  }

  protected override _detachChildNativeView(child: ViewBase): void {
    if (this._actionBar && child === this._actionBar) {
      return;
    }
    super._detachChildNativeView(child);
  }

  override _tearDownUI(force?: boolean): void {
    if (this._actionBar && this._actionBar._isAddedToNativeVisualTree) {
      this._actionBar._tearDownUI(force);
    }
    super._tearDownUI(force);
  }

  override onLoaded(): void {
    if (this.isLoaded) {
      return;
    }
    this._applyCssToSubtree(true);
    // Match `@nativescript/core` Page loaded order: content -> actionBar -> page
    if (this.content && !this.content.isLoaded) {
      this.content.onLoaded();
    }
    if (this._actionBar && !this._actionBar.isLoaded) {
      this._actionBar.onLoaded();
    }
    for (const child of this._children) {
      if (!child.isLoaded) {
        child.onLoaded();
      }
    }
    this.isLoaded = true;
    this.notify({
      eventName: ViewBase.loadedEvent,
      object: this,
    });
  }

  override onUnloaded(): void {
    if (!this.isLoaded) {
      return;
    }
    if (this._actionBar && this._actionBar.isLoaded) {
      this._actionBar.onUnloaded();
    }
    super.onUnloaded();
  }
}

actionBarHiddenProperty.register(Page);
backgroundSpanUnderStatusBarProperty.register(Page);
enableSwipeBackNavigationProperty.register(Page);
markSabBuiltin(Page.prototype.initNativeView);
