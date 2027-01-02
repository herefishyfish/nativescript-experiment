/**
 * `@nativescript/core`-compatible `Frame` navigation container, global frame stack
 * (`Frame.topmost()`, `Frame.getFrameById()`, `Frame.goBack()`, `Frame._stack()`),
 * backStack management (`clearHistory`, `backstackVisible`, `replacePage`), and
 * Page lifecycle event orchestration.
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { ensureViewBaseBindingSupport } from '../builder/binding-builder.js';
import { sanitizeModuleName } from '../builder/module-name-resolver.js';
import { getAndroidExperimentNamespace } from '../layouts/android-legacy.js';
import type { EventData } from '../observable.js';
import { Property } from '../properties.js';
import { StandardSabOpcode, markSabBuiltin } from '../sab-android.js';
import { View, type ViewBase } from '../view.js';
import { attachWinUIChild, clearWinUIChildren, isWinUIPanel } from '../windows-winui.js';
import { Page } from './page.js';
import {
  SharedTransition,
  SharedTransitionAnimationType,
  SharedTransitionHelper,
  resolveNavigationTransition,
  runPageTransition,
  type Transition,
} from './transition.js';

ensureViewBaseBindingSupport();

export const FRAME_SYMBOL = Symbol('isFrame');

export const NavigationType = {
  back: 0,
  forward: 1,
  replace: 2,
} as const;

export type NavigationTypeValue = (typeof NavigationType)[keyof typeof NavigationType];

export interface NavigationTransition {
  name?: string | undefined;
  instance?: unknown;
  duration?: number | undefined;
  curve?: unknown;
}

export interface ViewEntry {
  moduleName?: string | undefined;
  create?: (() => View) | undefined;
}

export interface NavigationEntry extends ViewEntry {
  context?: unknown;
  bindingContext?: unknown;
  animated?: boolean | undefined;
  transition?: NavigationTransition | undefined;
  transitioniOS?: NavigationTransition | undefined;
  transitionAndroid?: NavigationTransition | undefined;
  backstackVisible?: boolean | undefined;
  clearHistory?: boolean | undefined;
}

export interface BackstackEntry {
  entry: NavigationEntry;
  resolvedPage: Page;
  navDepth?: number | undefined;
  fragmentTag?: string | undefined;
  frameId?: number | undefined;
}

export interface NavigationContext {
  entry?: BackstackEntry | undefined;
  isBackNavigation: boolean;
  navigationType: NavigationTypeValue;
}

export interface NavigationData extends EventData {
  isBack: boolean;
  entry: BackstackEntry;
  fromEntry: BackstackEntry | null;
}

export type FramePageFactory = (entry: ViewEntry) => View;

let registeredPageFactory: FramePageFactory | null = null;

/**
 * Internal hook wired by `Builder` so `Frame.navigate({ moduleName })` can resolve
 * XML/module pages without introducing a circular module import.
 */
export function setFramePageFactory(factory: FramePageFactory | null): void {
  registeredPageFactory = factory;
}

function createPageFromEntry(entry: NavigationEntry): Page {
  if (registeredPageFactory) {
    const view = registeredPageFactory(entry);
    if (!(view instanceof Page)) {
      throw new Error('Frame navigation entry must resolve to a Page instance.');
    }
    return view;
  }
  if (entry.create) {
    const view = entry.create();
    if (!view) {
      throw new Error('Failed to create View with entry.create() function.');
    }
    if (!(view instanceof Page)) {
      throw new Error('Frame navigation entry must resolve to a Page instance.');
    }
    return view;
  }
  throw new Error(`Failed to load page for module: ${String(entry.moduleName)}`);
}

function buildEntryFromArgs(arg: string | (() => Page) | NavigationEntry): NavigationEntry {
  if (typeof arg === 'string') {
    return { moduleName: arg };
  }
  if (typeof arg === 'function') {
    return { create: arg };
  }
  return arg;
}

export function isFrame(view: unknown): view is Frame {
  return Boolean(
    view &&
      typeof view === 'object' &&
      ((view as Record<symbol, unknown>)[FRAME_SYMBOL] === true ||
        (view as { _isFrame?: boolean })._isFrame === true),
  );
}

/* ============================================================================
 * Global Frame Stack
 * ============================================================================ */

export const frameStack: Frame[] = [];

function isPresented(view: ViewBase): boolean {
  let current: ViewBase = view;
  while (current.parent) {
    const parent = current.parent as ViewBase & {
      _isChildPresented?: (child: ViewBase) => boolean;
    };
    if (typeof parent._isChildPresented === 'function' && !parent._isChildPresented(current)) {
      return false;
    }
    current = parent;
  }
  return true;
}

export function _isFrameStackEmpty(): boolean {
  return frameStack.length === 0;
}

export function _pushInFrameStack(frame: Frame): void {
  if (frame._isInFrameStack && frameStack[frameStack.length - 1] === frame) {
    return;
  }
  if (frame._isInFrameStack) {
    const idx = frameStack.indexOf(frame);
    if (idx !== -1) {
      frameStack.splice(idx, 1);
    }
  }
  frameStack.push(frame);
  frame._isInFrameStack = true;
}

export function _insertAtFrameStackBottom(frame: Frame): void {
  if (frame._isInFrameStack) {
    return;
  }
  frameStack.unshift(frame);
  frame._isInFrameStack = true;
}

export function _popFromFrameStack(frame: Frame): void {
  if (!frame._isInFrameStack) {
    return;
  }
  if (frameStack[frameStack.length - 1] !== frame) {
    throw new Error('Cannot pop a Frame which is not at the top of the navigation stack.');
  }
  frameStack.pop();
  frame._isInFrameStack = false;
}

export function _removeFromFrameStack(frame: Frame): void {
  if (!frame._isInFrameStack) {
    return;
  }
  const idx = frameStack.indexOf(frame);
  if (idx !== -1) {
    frameStack.splice(idx, 1);
  }
  frame._isInFrameStack = false;
}

function findAncestorFrame(view: ViewBase): Frame | undefined {
  let cursor = view.parent;
  while (cursor) {
    if (isFrame(cursor)) {
      return cursor;
    }
    cursor = cursor.parent;
  }
  return undefined;
}

/* ============================================================================
 * Frame Class & Properties
 * ============================================================================ */

export const defaultPageProperty = new Property<Frame, string | undefined>({
  name: 'defaultPage',
  defaultValue: undefined,
  valueChanged(frame, _oldValue, newValue) {
    if (newValue) {
      frame.navigate({ moduleName: newValue });
    }
  },
});

export const actionBarVisibilityProperty = new Property<Frame, 'auto' | 'never' | 'always'>({
  name: 'actionBarVisibility',
  defaultValue: 'auto',
  valueChanged(frame) {
    frame.currentPage?._updateActionBarVisibility();
  },
});

export class Frame extends View {
  static readonly navigatingToEvent = 'navigatingTo';
  static readonly navigatedToEvent = 'navigatedTo';

  static defaultAnimatedNavigation = true;
  static defaultTransition: NavigationTransition | undefined = undefined;

  readonly _isFrame = true;
  readonly [FRAME_SYMBOL] = true;

  declare defaultPage: string | undefined;
  declare actionBarVisibility: 'auto' | 'never' | 'always';

  private _animated: boolean | undefined;
  private _transition: NavigationTransition | undefined;
  private readonly _backStack: BackstackEntry[] = [];
  private readonly _navigationQueue: NavigationContext[] = [];

  _currentEntry: BackstackEntry | null = null;
  _resolvedPage: Page | null = null;
  _executingContext: NavigationContext | null = null;
  _isInFrameStack = false;
  private _hasFiredLoadedNavigation = false;
  private _sabActivePageId = 0;

  static topmost(): Frame | undefined {
    return frameStack[frameStack.length - 1];
  }

  static getFrameById(id: string): Frame | undefined {
    return frameStack.find((frame) => frame.id && frame.id === id);
  }

  static goBack(frame?: Frame): boolean {
    const top = frame ?? Frame.topmost();
    if (!top) {
      return false;
    }
    if (top.canGoBack()) {
      top.goBack();
      return true;
    }
    let parentFrame = findAncestorFrame(top);
    while (parentFrame) {
      if (parentFrame.canGoBack()) {
        parentFrame.goBack();
        return true;
      }
      parentFrame = findAncestorFrame(parentFrame);
    }
    return false;
  }

  static _stack(): Frame[] {
    return frameStack;
  }

  static reloadPage(): void {
    const top = Frame.topmost();
    if (top?.currentEntry) {
      top.replacePage(top.currentEntry);
    }
  }

  static _isEntryBackstackVisible(entry: BackstackEntry | null | undefined): boolean {
    if (!entry) {
      return false;
    }
    return entry.entry.backstackVisible !== false;
  }

  get animated(): boolean | undefined {
    return this._animated;
  }

  set animated(value: boolean | undefined) {
    this._animated = value;
  }

  get transition(): NavigationTransition | undefined {
    return this._transition;
  }

  set transition(value: NavigationTransition | undefined) {
    this._transition = value;
  }

  get backStack(): BackstackEntry[] {
    return this._backStack.slice();
  }

  get currentPage(): Page | null {
    return this._currentEntry ? this._currentEntry.resolvedPage : null;
  }

  get currentEntry(): NavigationEntry | null {
    return this._currentEntry ? this._currentEntry.entry : null;
  }

  get navigationBarHeight(): number {
    return 0;
  }

  get _childrenCount(): number {
    return this._resolvedPage ? 1 : 0;
  }

  private _androidFrameHelper:
    | {
        readonly rootViewGroup: unknown;
        readonly activity: unknown;
        readonly currentActivity: unknown;
        fragmentForPage(entry: BackstackEntry | null | undefined): unknown;
      }
    | undefined;

  override get android(): any {
    const native = super.android;
    if (!native) {
      return undefined;
    }
    if (!this._androidFrameHelper) {
      const owner = this;
      this._androidFrameHelper = {
        get rootViewGroup() {
          return owner.nativeViewProtected;
        },
        get activity() {
          return owner._context;
        },
        get currentActivity() {
          return owner._context;
        },
        fragmentForPage(entry: BackstackEntry | null | undefined): unknown {
          const target = entry ?? owner._currentEntry;
          return target?.resolvedPage?.nativeViewProtected ?? target?.resolvedPage ?? null;
        },
      };
    }
    return this._androidFrameHelper;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidExperimentNamespace()?.NsContentView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  private _syncNativeContent(page: Page | null): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      const nextId = page?._sabNodeId ?? 0;
      if (this._sabActivePageId !== 0 && this._sabActivePageId !== nextId) {
        this._sabSession.removeChild(this._sabNodeId, this._sabActivePageId);
        this._sabActivePageId = 0;
      }
      if (nextId !== 0 && this._sabActivePageId !== nextId) {
        this._sabSession.appendChild(this._sabNodeId, nextId);
        this._sabActivePageId = nextId;
      }
      return;
    }
    const native = this._nativeView as
      | { setContent?: (c: unknown) => void }
      | undefined;
    if (native && typeof native.setContent === 'function') {
      native.setContent(page?.nativeViewProtected ?? null);
      return;
    }
    if (native && isWinUIPanel(native)) {
      clearWinUIChildren(native);
      const pageNative = page?.nativeViewProtected;
      if (pageNative) {
        attachWinUIChild(native, pageNative);
      }
    }
  }

  protected override _attachChildNativeView(child: ViewBase, atIndex?: number): void {
    if (this._sabNodeId !== 0 && !this._sabHosted && child._sabNodeId !== 0) {
      return;
    }
    super._attachChildNativeView(child, atIndex);
  }

  protected override _detachChildNativeView(child: ViewBase): void {
    if (this._sabNodeId !== 0 && !this._sabHosted && child._sabNodeId !== 0) {
      return;
    }
    super._detachChildNativeView(child);
  }

  _addChildFromBuilder(_name: string, _value: unknown): void {
    throw new Error(`Frame should not have a view. Use 'defaultPage' property instead.`);
  }

  override _addView(view: ViewBase, atIndex?: number): void {
    super._addView(view, atIndex);
    if (view instanceof Page && this._isAddedToNativeVisualTree) {
      this._syncNativeContent(view);
    }
  }

  override _removeView(view: ViewBase): void {
    if (view instanceof Page && this._resolvedPage === view) {
      this._syncNativeContent(null);
      this._resolvedPage = null;
    }
    super._removeView(view);
  }

  override eachChild(callback: (child: ViewBase) => boolean): void {
    const page = this._resolvedPage ?? this.currentPage;
    if (page) {
      callback(page);
    }
  }

  eachChildView(callback: (child: View) => boolean): void {
    const page = this._resolvedPage ?? this.currentPage;
    if (page) {
      callback(page);
    }
  }

  override _setupUI(context?: any, atIndex?: number): void {
    super._setupUI(context, atIndex);
    const page = this._resolvedPage ?? this.currentPage;
    if (page) {
      if (!page._isAddedToNativeVisualTree) {
        page._setupUI(this.kernelHost);
      }
      this._syncNativeContent(page);
    }
  }

  override _tearDownUI(force?: boolean): void {
    const page = this._resolvedPage ?? this.currentPage;
    if (page && page._isAddedToNativeVisualTree) {
      page._tearDownUI(force);
    }
    for (const entry of this._backStack) {
      if (entry.resolvedPage && entry.resolvedPage._isAddedToNativeVisualTree) {
        entry.resolvedPage._tearDownUI(force);
      }
    }
    this._sabActivePageId = 0;
    this._removeFromFrameStack();
    super._tearDownUI(force);
  }

  _dialogClosed(): void {
    this._removeFromFrameStack();
  }

  _onRootViewReset(): void {
    this._removeFromFrameStack();
  }

  override onLoaded(): void {
    if (this.isLoaded) {
      return;
    }
    const page = this._resolvedPage ?? this.currentPage;
    if (page && this._hasFiredLoadedNavigation) {
      // Returning to an already-navigated frame (e.g. switching back to a previously visited TabView tab):
      // child page fires `loaded` before the frame fires `loaded`.
      if (!page.isLoaded) {
        page.onLoaded();
      }
      this.isLoaded = true;
      this.notify({
        eventName: View.loadedEvent,
        object: this,
      });
      this._processNextNavigationEntry();
      return;
    }

    this.isLoaded = true;
    this.notify({
      eventName: View.loadedEvent,
      object: this,
    });

    if (page && !this._hasFiredLoadedNavigation) {
      this._hasFiredLoadedNavigation = true;
      const currentEntry = this._currentEntry;
      page.onNavigatingTo(currentEntry?.entry.context, false, currentEntry?.entry.bindingContext);
      if (!page.isLoaded) {
        page.onLoaded();
      }
      page.onNavigatedTo(false);
    }
    this._processNextNavigationEntry();
  }

  override onUnloaded(): void {
    const page = this._resolvedPage ?? this.currentPage;
    if (page && page.isLoaded) {
      page.onUnloaded();
    }
    super.onUnloaded();
  }

  canGoBack(): boolean {
    let backstack = this._backStack.length;
    let previousForwardNotInBackstack = false;

    for (const item of this._navigationQueue) {
      const entry = item.entry;
      if (item.navigationType === NavigationType.back) {
        previousForwardNotInBackstack = false;
        if (!entry) {
          backstack--;
        } else {
          const idx = this._backStack.indexOf(entry);
          backstack = idx !== -1 ? idx : backstack - 1;
        }
      } else if (entry?.entry.clearHistory) {
        previousForwardNotInBackstack = false;
        backstack = 0;
      } else {
        backstack++;
        if (previousForwardNotInBackstack) {
          backstack--;
        }
        previousForwardNotInBackstack = entry?.entry.backstackVisible === false;
      }
    }

    if (this._navigationQueue.length > 0 && !this._currentEntry) {
      backstack--;
    }

    return backstack > 0;
  }

  navigate(param: string | (() => Page) | NavigationEntry): void {
    this._pushInFrameStack();

    const entry = buildEntryFromArgs(param);
    const page = createPageFromEntry(entry);

    const backstackEntry: BackstackEntry = {
      entry,
      resolvedPage: page,
    };

    const navigationContext: NavigationContext = {
      entry: backstackEntry,
      isBackNavigation: false,
      navigationType: NavigationType.forward,
    };

    this._navigationQueue.push(navigationContext);
    this._processNextNavigationEntry();
  }

  replacePage(entry: string | NavigationEntry): void {
    const currentBackstackEntry = this._currentEntry;
    const resolvedEntry: NavigationEntry =
      typeof entry === 'string' ? { moduleName: sanitizeModuleName(entry) } : entry;

    const newPage = createPageFromEntry(resolvedEntry);
    const newBackstackEntry: BackstackEntry = {
      entry: currentBackstackEntry
        ? Object.assign({}, currentBackstackEntry.entry, resolvedEntry)
        : resolvedEntry,
      resolvedPage: newPage,
      navDepth: currentBackstackEntry?.navDepth,
      fragmentTag: currentBackstackEntry?.fragmentTag,
      frameId: currentBackstackEntry?.frameId,
    };

    const navigationContext: NavigationContext = {
      entry: newBackstackEntry,
      isBackNavigation: false,
      navigationType: NavigationType.replace,
    };

    this._navigationQueue.push(navigationContext);
    this._processNextNavigationEntry();
  }

  goBack(backstackEntry?: BackstackEntry): void {
    if (!this.canGoBack()) {
      return;
    }

    if (backstackEntry && this._backStack.indexOf(backstackEntry) < 0) {
      return;
    }

    const navigationContext: NavigationContext = {
      entry: backstackEntry,
      isBackNavigation: true,
      navigationType: NavigationType.back,
    };

    this._navigationQueue.push(navigationContext);
    this._processNextNavigationEntry();
  }

  isCurrent(entry: BackstackEntry): boolean {
    return this._currentEntry === entry;
  }

  navigationQueueIsEmpty(): boolean {
    return this._navigationQueue.length === 0;
  }

  _removeEntry(removed: BackstackEntry): void {
    const page = removed.resolvedPage;
    if (page) {
      if (page.parent === this) {
        this._removeView(page);
      } else {
        page._tearDownUI(true);
      }
    }
    (removed as { resolvedPage: Page | null }).resolvedPage = null;
  }

  _pushInFrameStack(): void {
    if (isPresented(this)) {
      _pushInFrameStack(this);
    } else {
      _insertAtFrameStackBottom(this);
    }
  }

  _popFromFrameStack(): void {
    _popFromFrameStack(this);
  }

  _removeFromFrameStack(): void {
    _removeFromFrameStack(this);
  }

  _isFrameStackEmpty(): boolean {
    return _isFrameStackEmpty();
  }

  _getIsAnimatedNavigation(entry?: NavigationEntry): boolean {
    if (entry && entry.animated !== undefined) {
      return entry.animated;
    }
    if (this._animated !== undefined) {
      return this._animated;
    }
    return Frame.defaultAnimatedNavigation;
  }

  _getNavigationTransition(entry?: NavigationEntry): NavigationTransition | undefined {
    if (entry) {
      if (entry.transition !== undefined) {
        return entry.transition;
      }
    }
    if (this._transition !== undefined) {
      return this._transition;
    }
    return Frame.defaultTransition;
  }

  protected _processNextNavigationEntry(): void {
    if (this._executingContext) {
      return;
    }

    while (this._navigationQueue.length > 0) {
      const navigationContext = this._navigationQueue[0]!;
      this._executingContext = navigationContext;

      try {
        if (navigationContext.navigationType === NavigationType.back) {
          this._performGoBack(navigationContext);
        } else {
          this._performNavigation(navigationContext);
        }
      } finally {
        this._navigationQueue.shift();
        this._executingContext = null;
      }
    }
  }

  private _performNavigation(navigationContext: NavigationContext): void {
    const entry = navigationContext.entry;
    if (!entry) {
      return;
    }
    const isReplace = navigationContext.navigationType === NavigationType.replace;
    const fromEntry = this._currentEntry;
    const newPage = entry.resolvedPage;

    // Update SharedTransition state if a shared transition instance is attached
    const fromPage = this.currentPage;
    const navTransition = this._getNavigationTransition(entry.entry);
    const transInst = resolveNavigationTransition(navTransition) ?? (navTransition?.instance as Transition | undefined);
    const isAnimated = this._getIsAnimatedNavigation(entry.entry);
    let sharedState =
      transInst && typeof transInst.id === 'number'
        ? SharedTransition.getState(transInst.id)
        : undefined;
    if (sharedState && transInst) {
      SharedTransition.updateState(transInst.id, {
        page: sharedState.page ?? (fromPage ?? undefined),
        toPage: newPage,
        activeType: SharedTransitionAnimationType.present,
      });
      sharedState = SharedTransition.getState(transInst.id);
    }

    // 1. NavigatingFrom (old) + NavigatingTo (new)
    if (this.currentPage) {
      this.currentPage.onNavigatingFrom(false);
    }
    newPage.onNavigatingTo(entry.entry.context, false, entry.entry.bindingContext);
    this.notify<NavigationData>({
      eventName: Frame.navigatingToEvent,
      object: this,
      isBack: false,
      entry,
      fromEntry,
    });

    // 2. Attach new page (note: `_currentEntry` is still `fromEntry` while `loaded` fires!)
    this._resolvedPage = newPage;
    if (newPage.parent !== this) {
      this._addView(newPage);
    } else if (this._isAddedToNativeVisualTree) {
      this._syncNativeContent(newPage);
      if (this.isLoaded && !newPage.isLoaded) {
        newPage.onLoaded();
      }
    }

    // 3. Unload old page, fire NavigatedFrom, update backStack
    this._updateBackstack(entry, isReplace ? NavigationType.replace : NavigationType.forward);

    // 4. Commit current entry & fire NavigatedTo
    this._currentEntry = entry;
    if (this.isLoaded) {
      this._hasFiredLoadedNavigation = true;
    }
    newPage.onNavigatedTo(false);
    this.notify<NavigationData>({
      eventName: Frame.navigatedToEvent,
      object: this,
      isBack: false,
      entry,
      fromEntry,
    });

    if (isAnimated && transInst) {
      if (sharedState && sharedState.page && sharedState.toPage) {
        void SharedTransitionHelper.animate(sharedState, undefined, 'page');
      } else if (fromPage) {
        void runPageTransition(fromPage, newPage, transInst, false);
      }
    }
  }

  private _performGoBack(navigationContext: NavigationContext): void {
    const targetEntry =
      navigationContext.entry ?? this._backStack[this._backStack.length - 1];
    if (!targetEntry || !targetEntry.resolvedPage) {
      return;
    }
    navigationContext.entry = targetEntry;

    const fromEntry = this._currentEntry;
    const fromPage = fromEntry?.resolvedPage ?? null;
    const targetPage = targetEntry.resolvedPage;
    const navTransition = this._getNavigationTransition(fromEntry?.entry);
    const transInst = resolveNavigationTransition(navTransition) ?? (navTransition?.instance as Transition | undefined);
    const isAnimated = this._getIsAnimatedNavigation(fromEntry?.entry);
    let sharedState =
      transInst && typeof transInst.id === 'number'
        ? SharedTransition.getState(transInst.id)
        : undefined;
    if (sharedState && transInst) {
      SharedTransition.updateState(transInst.id, {
        page: fromPage ?? undefined,
        toPage: targetPage,
        activeType: SharedTransitionAnimationType.dismiss,
      });
      sharedState = SharedTransition.getState(transInst.id);
    }

    // 1. NavigatingFrom (old) + NavigatingTo (target, isBack=true)
    if (this.currentPage) {
      this.currentPage.onNavigatingFrom(true);
    }
    targetPage.onNavigatingTo(targetEntry.entry.context, true);
    this.notify<NavigationData>({
      eventName: Frame.navigatingToEvent,
      object: this,
      isBack: true,
      entry: targetEntry,
      fromEntry,
    });

    // 2. Restore target page into visual tree
    this._resolvedPage = targetPage;
    if (targetPage.parent !== this) {
      this._addView(targetPage);
    } else {
      if (this._isAddedToNativeVisualTree) {
        if (!targetPage._isAddedToNativeVisualTree) {
          targetPage._setupUI(this.kernelHost);
        }
        this._syncNativeContent(targetPage);
      }
      if (this.isLoaded && !targetPage.isLoaded) {
        targetPage.onLoaded();
      }
    }

    // 3. Update backStack & dispose popped entries + old page
    this._updateBackstack(targetEntry, NavigationType.back);

    // 4. Commit current entry & push frame in stack
    this._currentEntry = targetEntry;
    this._pushInFrameStack();

    targetPage.onNavigatedTo(true);
    this.notify<NavigationData>({
      eventName: Frame.navigatedToEvent,
      object: this,
      isBack: true,
      entry: targetEntry,
      fromEntry,
    });

    if (isAnimated && transInst) {
      if (sharedState && sharedState.page && sharedState.toPage) {
        void SharedTransitionHelper.animate(sharedState, undefined, 'page');
      } else if (fromPage) {
        void runPageTransition(fromPage, targetPage, transInst, true);
      }
    }
  }

  _updateBackstack(entry: BackstackEntry, navigationType: NavigationTypeValue): void {
    const isBack = navigationType === NavigationType.back;
    const isReplace = navigationType === NavigationType.replace;
    const current = this._currentEntry;

    if (current?.resolvedPage) {
      const oldPage = current.resolvedPage;
      if (oldPage.isLoaded) {
        oldPage.onUnloaded();
      }
      oldPage.onNavigatedFrom(isBack);
    }

    if (isBack) {
      const index = this._backStack.indexOf(entry);
      if (index !== -1) {
        const dropped = this._backStack.splice(index + 1);
        for (const e of dropped) {
          this._removeEntry(e);
        }
        this._backStack.pop();
      }
    } else if (!isReplace) {
      if (entry.entry.clearHistory) {
        for (const e of this._backStack) {
          if (e !== entry) {
            this._removeEntry(e);
          }
        }
        this._backStack.length = 0;
      } else if (Frame._isEntryBackstackVisible(current)) {
        this._backStack.push(current!);
      }
    }

    if (current && this._backStack.indexOf(current) < 0) {
      this._removeEntry(current);
    }
  }

  protected override _measureContent(availW: number, availH: number): { width: number; height: number } {
    const page = this._resolvedPage ?? this.currentPage;
    if (!page) {
      return { width: 0, height: 0 };
    }
    return page._measure(availW, availH);
  }

  protected override _layoutChildren(width: number, height: number): void {
    const page = this._resolvedPage ?? this.currentPage;
    if (!page) {
      return;
    }
    page._arrange(0, 0, width, height);
  }
}

defaultPageProperty.register(Frame);
actionBarVisibilityProperty.register(Frame);
(Frame.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.CONTENT_VIEW;
markSabBuiltin(Frame.prototype.createNativeView);

export function getFrameById(id: string): Frame | undefined {
  return Frame.getFrameById(id);
}

export function topmost(): Frame | undefined {
  return Frame.topmost();
}

export function goBack(frame?: Frame): boolean {
  return Frame.goBack(frame);
}

export function _stack(): Frame[] {
  return Frame._stack();
}
