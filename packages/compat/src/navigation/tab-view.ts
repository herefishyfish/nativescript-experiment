/**
 * `@nativescript/core`-compatible `TabView` and `TabViewItem`.
 *
 * Supports `items`, coercible `selectedIndex`, `selectedIndexChangedEvent`,
 * nested `Frame` presentation tracking (`Frame.topmost()` sync), and
 * XML builder integration (`<TabView><TabViewItem><Label/></TabViewItem></TabView>`).
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { ensureViewBaseBindingSupport } from '../builder/binding-builder.js';
import { getAndroidExperimentNamespace } from '../layouts/android-legacy.js';
import type { EventData } from '../observable.js';
import { CoercibleProperty, CssProperty, Property, booleanConverter } from '../properties.js';
import type { CssColorLike } from '../css/style.js';
import { View, ViewBase } from '../view.js';
import { isFrame } from './frame.js';

ensureViewBaseBindingSupport();

export interface SelectedIndexChangedEventData extends EventData {
  oldIndex: number;
  newIndex: number;
}

export class TabViewItem extends ViewBase {
  role: string | undefined;
  iconFontFamily: string | undefined;
  canBeLoaded = true;

  private _title = '';
  private _view: View | undefined;
  private _iconSource: string | undefined;

  get title(): string {
    return this._title;
  }

  set title(value: string) {
    if (this._title !== value) {
      this._title = value;
      this._update();
    }
  }

  get view(): View | undefined {
    return this._view;
  }

  set view(value: View | undefined) {
    if (this._view === value) {
      return;
    }
    if (this._view) {
      throw new Error(
        'Changing the view of an already loaded TabViewItem is not currently supported.',
      );
    }
    this._view = value;
    if (value) {
      this._addView(value);
    }
  }

  get iconSource(): string | undefined {
    return this._iconSource;
  }

  set iconSource(value: string | undefined) {
    if (this._iconSource !== value) {
      this._iconSource = value;
      this._update();
    }
  }

  _addChildFromBuilder(_name: string, value: unknown): void {
    if (value instanceof View) {
      this.view = value;
    }
  }

  override eachChild(callback: (child: ViewBase) => boolean): void {
    if (this._view) {
      callback(this._view);
    }
  }

  override _setupUI(context?: any, atIndex?: number): void {
    super._setupUI(context, atIndex);
    if (this._view && !this._view._isAddedToNativeVisualTree) {
      this._view._setupUI(this.kernelHost);
    }
  }

  override _tearDownUI(force?: boolean): void {
    if (this._view && this._view._isAddedToNativeVisualTree) {
      this._view._tearDownUI(force);
    }
    super._tearDownUI(force);
  }

  override onLoaded(): void {
    super.onLoaded();
    if (this._view && !this._view.isLoaded) {
      this._view.onLoaded();
    }
  }

  override onUnloaded(): void {
    if (this._view && this._view.isLoaded) {
      this._view.onUnloaded();
    }
    super.onUnloaded();
  }

  _update(): void {
    // Hook for platform tab bar title/icon refresh.
  }
}

export const selectedIndexProperty = new CoercibleProperty<TabView, number>({
  name: 'selectedIndex',
  defaultValue: -1,
  valueChanged(target, oldValue, newValue) {
    target.onSelectedIndexChanged(oldValue, newValue);
  },
  coerceValue(target, value) {
    const items = target.items;
    if (items && items.length > 0) {
      const max = items.length - 1;
      if (value < 0) {
        return 0;
      }
      if (value > max) {
        return max;
      }
      return value;
    }
    return -1;
  },
  valueConverter(v) {
    const parsed = Number.parseInt(v, 10);
    return Number.isFinite(parsed) ? parsed : -1;
  },
});

export const itemsProperty = new Property<TabView, TabViewItem[] | undefined>({
  name: 'items',
  defaultValue: undefined,
  valueChanged(target, oldValue, newValue) {
    target.onItemsChanged(oldValue, newValue);
  },
});

export const androidOffscreenTabLimitProperty = new Property<TabView, number>({
  name: 'androidOffscreenTabLimit',
  defaultValue: 1,
  valueConverter: (v) => {
    const parsed = Number.parseInt(v, 10);
    return Number.isFinite(parsed) ? parsed : 1;
  },
});

export const androidTabsPositionProperty = new Property<TabView, 'top' | 'bottom'>({
  name: 'androidTabsPosition',
  defaultValue: 'top',
});

export const androidSwipeEnabledProperty = new Property<TabView, boolean>({
  name: 'androidSwipeEnabled',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export const iosIconRenderingModeProperty = new Property<
  TabView,
  'automatic' | 'alwaysOriginal' | 'alwaysTemplate'
>({
  name: 'iosIconRenderingMode',
  defaultValue: 'automatic',
});

export const androidIconRenderingModeProperty = new Property<
  TabView,
  'alwaysOriginal' | 'alwaysTemplate'
>({
  name: 'androidIconRenderingMode',
  defaultValue: 'alwaysOriginal',
});

export const tabTextColorProperty = new CssProperty<TabView, string | number | CssColorLike | undefined>({
  name: 'tabTextColor',
  cssName: 'tab-text-color',
  defaultValue: undefined,
});

export const tabBackgroundColorProperty = new CssProperty<TabView, string | number | CssColorLike | undefined>({
  name: 'tabBackgroundColor',
  cssName: 'tab-background-color',
  defaultValue: undefined,
});

export const selectedTabTextColorProperty = new CssProperty<TabView, string | number | CssColorLike | undefined>({
  name: 'selectedTabTextColor',
  cssName: 'selected-tab-text-color',
  defaultValue: undefined,
});

export const androidSelectedTabHighlightColorProperty = new CssProperty<
  TabView,
  string | number | CssColorLike | undefined
>({
  name: 'androidSelectedTabHighlightColor',
  cssName: 'android-selected-tab-highlight-color',
  defaultValue: undefined,
});

export class TabView extends View {
  static readonly selectedIndexChangedEvent = 'selectedIndexChanged';

  declare items: TabViewItem[] | undefined;
  declare selectedIndex: number;
  declare androidOffscreenTabLimit: number;
  declare androidTabsPosition: 'top' | 'bottom';
  declare androidSwipeEnabled: boolean;
  declare iosIconRenderingMode: 'automatic' | 'alwaysOriginal' | 'alwaysTemplate';
  declare androidIconRenderingMode: 'alwaysOriginal' | 'alwaysTemplate';
  declare tabTextColor: string | number | CssColorLike | undefined;
  declare tabBackgroundColor: string | number | CssColorLike | undefined;
  declare selectedTabTextColor: string | number | CssColorLike | undefined;
  declare androidSelectedTabHighlightColor: string | number | CssColorLike | undefined;

  get _selectedView(): View | null {
    const idx = this.selectedIndex;
    const items = this.items;
    if (items && idx >= 0 && idx < items.length) {
      return items[idx]?.view ?? null;
    }
    return null;
  }

  get _childrenCount(): number {
    return this.items ? this.items.length : 0;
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

  private _syncNativeSelectedView(): void {
    const native = this.nativeViewProtected as
      | { setContent?: (c: unknown) => void }
      | undefined;
    if (native && typeof native.setContent === 'function') {
      native.setContent(this._selectedView?.nativeViewProtected ?? null);
    }
  }

  _addArrayFromBuilder(name: string, value: unknown[]): void {
    if (name === 'items') {
      this.items = value as TabViewItem[];
    }
  }

  _addChildFromBuilder(_name: string, value: unknown): void {
    if (value instanceof TabViewItem) {
      if (!this.items) {
        this.items = [value];
      } else {
        this.items.push(value);
        this._addView(value);
        selectedIndexProperty.coerce(this);
      }
    }
  }

  override eachChild(callback: (child: ViewBase) => boolean): void {
    const items = this.items;
    if (!items) {
      return;
    }
    for (const item of items) {
      if (callback(item) === false) {
        return;
      }
    }
  }

  eachChildView(callback: (child: View) => boolean): void {
    const items = this.items;
    if (!items) {
      return;
    }
    for (const item of items) {
      if (item.view && callback(item.view) === false) {
        return;
      }
    }
  }

  _isChildPresented(child: ViewBase): boolean {
    const items = this.items;
    return !items || items[this.selectedIndex] === child;
  }

  onItemsChanged(
    oldItems: TabViewItem[] | undefined,
    newItems: TabViewItem[] | undefined,
  ): void {
    if (oldItems) {
      for (const item of oldItems) {
        if (!newItems || newItems.indexOf(item) < 0) {
          this._removeView(item);
        }
      }
    }

    if (newItems) {
      for (const item of newItems) {
        if (item.parent === this) {
          continue;
        }
        if (item.parent) {
          item.parent._removeView(item);
        }
        this._addView(item);
      }
    }

    selectedIndexProperty.coerce(this);
    this._syncSelectedTabFrame();
    this._syncNativeSelectedView();
  }

  onSelectedIndexChanged(oldIndex: number, newIndex: number): void {
    const items = this.items;
    if (this.isLoaded && items) {
      const oldItem = oldIndex >= 0 ? items[oldIndex] : undefined;
      const newItem = newIndex >= 0 ? items[newIndex] : undefined;
      if (oldItem && oldItem !== newItem && oldItem.isLoaded) {
        oldItem.onUnloaded();
      }
      if (newItem) {
        if (this._isAddedToNativeVisualTree && !newItem._isAddedToNativeVisualTree) {
          newItem._setupUI(this.kernelHost);
        }
        if (!newItem.isLoaded) {
          newItem.onLoaded();
        }
      }
    }

    this._syncSelectedTabFrame();
    this._syncNativeSelectedView();

    this.notify<SelectedIndexChangedEventData>({
      eventName: TabView.selectedIndexChangedEvent,
      object: this,
      oldIndex,
      newIndex,
    });
  }

  private _syncSelectedTabFrame(): void {
    const selected = this._selectedView;
    if (selected && isFrame(selected)) {
      selected._pushInFrameStack();
    }
  }

  override _setupUI(context?: any, atIndex?: number): void {
    super._setupUI(context, atIndex);
    const items = this.items;
    if (items && this.selectedIndex >= 0 && items[this.selectedIndex]) {
      const active = items[this.selectedIndex]!;
      if (!active._isAddedToNativeVisualTree) {
        active._setupUI(this.kernelHost);
      }
    }
    this._syncNativeSelectedView();
  }

  override _tearDownUI(force?: boolean): void {
    const items = this.items;
    if (items) {
      for (const item of items) {
        if (item._isAddedToNativeVisualTree) {
          item._tearDownUI(force);
        }
      }
    }
    super._tearDownUI(force);
  }

  override onLoaded(): void {
    super.onLoaded();
    const items = this.items;
    if (items && this.selectedIndex >= 0 && items[this.selectedIndex]) {
      const active = items[this.selectedIndex]!;
      if (!active.isLoaded) {
        active.onLoaded();
      }
    }
    this._syncSelectedTabFrame();
  }

  override onUnloaded(): void {
    const items = this.items;
    if (items) {
      for (const item of items) {
        if (item.isLoaded) {
          item.onUnloaded();
        }
      }
    }
    super.onUnloaded();
  }

  _onRootViewReset(): void {
    const items = this.items;
    if (items) {
      for (const item of items) {
        if (item.view && isFrame(item.view)) {
          item.view._onRootViewReset();
        }
      }
    }
  }

  protected override _measureContent(availW: number, availH: number): { width: number; height: number } {
    const view = this._selectedView;
    if (!view) {
      return { width: 0, height: 0 };
    }
    return view._measure(availW, availH);
  }

  protected override _layoutChildren(width: number, height: number): void {
    const view = this._selectedView;
    if (!view) {
      return;
    }
    view._arrange(0, 0, width, height);
  }
}

selectedIndexProperty.register(TabView);
itemsProperty.register(TabView);
androidOffscreenTabLimitProperty.register(TabView);
androidTabsPositionProperty.register(TabView);
androidSwipeEnabledProperty.register(TabView);
iosIconRenderingModeProperty.register(TabView);
androidIconRenderingModeProperty.register(TabView);
tabTextColorProperty.register(TabView);
tabBackgroundColorProperty.register(TabView);
selectedTabTextColorProperty.register(TabView);
androidSelectedTabHighlightColorProperty.register(TabView);
