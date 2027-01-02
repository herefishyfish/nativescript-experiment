/**
 * `@nativescript/core`-compatible `ActionBar`, `ActionItems`, `ActionItem`,
 * and `NavigationButton`.
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { ensureViewBaseBindingSupport } from '../builder/binding-builder.js';
import { getAndroidExperimentNamespace } from '../layouts/android-legacy.js';
import { Property, booleanConverter } from '../properties.js';
import { View, ViewBase } from '../view.js';

ensureViewBaseBindingSupport();

export interface IOSActionItemSettings {
  position: 'left' | 'right';
  systemIcon?: number | undefined;
}

export interface AndroidActionItemSettings {
  position: 'actionBar' | 'actionBarIfRoom' | 'popup';
  systemIcon?: string | undefined;
}

export interface AndroidActionBarSettings {
  icon?: string | undefined;
  iconVisibility?: 'auto' | 'never' | 'always' | undefined;
}

export const actionItemTextProperty = new Property<ActionItem, string>({
  name: 'text',
  defaultValue: '',
  valueChanged(target) {
    target.actionBar?.update();
  },
});

export const actionItemIconProperty = new Property<ActionItem, string>({
  name: 'icon',
  defaultValue: '',
  valueChanged(target) {
    target.actionBar?.update();
  },
});

export const actionItemVisibilityProperty = new Property<ActionItem, string>({
  name: 'visibility',
  defaultValue: 'visible',
  valueChanged(target, _oldValue, newValue) {
    target._onVisibilityChanged(newValue);
  },
});

export const actionItemAccessibilityLabelProperty = new Property<ActionItem, string>({
  name: 'accessibilityLabel',
  defaultValue: '',
  valueChanged(target) {
    target.actionBar?.update();
  },
});

export const actionItemAccessibilityIdentifierProperty = new Property<ActionItem, string>({
  name: 'accessibilityIdentifier',
  defaultValue: '',
  valueChanged(target) {
    target.actionBar?.update();
  },
});

let nextActionItemId = 1;

export class ActionItem extends ViewBase {
  static readonly tapEvent = 'tap';

  declare text: string;
  declare icon: string;
  declare visibility: string;
  declare accessibilityLabel: string;
  declare accessibilityIdentifier: string;

  get automationText(): string {
    return this.accessibilityIdentifier;
  }

  set automationText(value: string) {
    this.accessibilityIdentifier = value;
  }

  private readonly _itemId = nextActionItemId++;
  private _actionBar: ActionBar | undefined;
  private _actionView: View | undefined;
  private _iosSettings: IOSActionItemSettings = { position: 'left' };
  private _androidSettings: AndroidActionItemSettings = { position: 'actionBar' };

  _getItemId(): number {
    return this._itemId;
  }

  override get ios(): IOSActionItemSettings {
    return this._iosSettings;
  }

  override get android(): AndroidActionItemSettings {
    return this._androidSettings;
  }

  get actionView(): View | undefined {
    return this._actionView;
  }

  set actionView(value: View | undefined) {
    if (this._actionView === value) {
      return;
    }
    if (this._actionView) {
      this._removeView(this._actionView);
    }
    this._actionView = value;
    if (this._actionView) {
      this._addView(this._actionView);
    }
    this._actionBar?.update();
  }

  get actionBar(): ActionBar | undefined {
    return this._actionBar;
  }

  set actionBar(value: ActionBar | undefined) {
    if (value !== this._actionBar) {
      this._actionBar = value;
    }
  }

  override onLoaded(): void {
    if (this._actionView) {
      this._actionView.horizontalAlignment = 'center';
      this._actionView.verticalAlignment = 'middle';
    }
    super.onLoaded();
    if (this._actionView && !this._actionView.isLoaded) {
      this._actionView.onLoaded();
    }
  }

  override onUnloaded(): void {
    if (this._actionView && this._actionView.isLoaded) {
      this._actionView.onUnloaded();
    }
    super.onUnloaded();
  }

  override _setupUI(context?: any, atIndex?: number): void {
    super._setupUI(context, atIndex);
    if (this._actionView && !this._actionView._isAddedToNativeVisualTree) {
      this._actionView._setupUI(this.kernelHost);
    }
  }

  override _tearDownUI(force?: boolean): void {
    if (this._actionView && this._actionView._isAddedToNativeVisualTree) {
      this._actionView._tearDownUI(force);
    }
    super._tearDownUI(force);
  }

  _raiseTap(): void {
    this._emit(ActionItem.tapEvent);
  }

  _getAccessibilityDescription(): string | undefined {
    return this.accessibilityLabel || this.text || this.accessibilityIdentifier || undefined;
  }

  _addChildFromBuilder(_name: string, value: unknown): void {
    if (value instanceof View) {
      this.actionView = value;
    }
  }

  _onVisibilityChanged(_visibility: string): void {
    this._actionBar?.update();
  }

  override eachChild(callback: (child: ViewBase) => boolean): void {
    if (this._actionView) {
      callback(this._actionView);
    }
  }
}

actionItemTextProperty.register(ActionItem);
actionItemIconProperty.register(ActionItem);
actionItemVisibilityProperty.register(ActionItem);
actionItemAccessibilityLabelProperty.register(ActionItem);
actionItemAccessibilityIdentifierProperty.register(ActionItem);

export class NavigationButton extends ActionItem {}

export function isVisible(item: ActionItem): boolean {
  return (item.visibility ?? 'visible') === 'visible';
}

export class ActionItems {
  private readonly _items: ActionItem[] = [];
  private readonly _actionBar: ActionBar;

  constructor(actionBar: ActionBar) {
    this._actionBar = actionBar;
  }

  addItem(item: ActionItem): void {
    if (!item) {
      throw new Error('Cannot add empty item');
    }
    this._items.push(item);
    item.actionBar = this._actionBar;
    this._actionBar._addView(item);
    this._invalidate();
  }

  removeItem(item: ActionItem): void {
    if (!item) {
      throw new Error('Cannot remove empty item');
    }
    const idx = this._items.indexOf(item);
    if (idx < 0) {
      throw new Error('Cannot find item to remove');
    }
    this._items.splice(idx, 1);
    this._actionBar._removeView(item);
    item.actionBar = undefined;
    this._invalidate();
  }

  getItems(): ActionItem[] {
    return this._items.slice();
  }

  getVisibleItems(): ActionItem[] {
    return this._items.filter((item) => isVisible(item));
  }

  getItemAt(index: number): ActionItem | undefined {
    if (index < 0 || index >= this._items.length) {
      return undefined;
    }
    return this._items[index];
  }

  setItems(items: ActionItem[]): void {
    while (this._items.length > 0) {
      this.removeItem(this._items[this._items.length - 1]!);
    }
    for (let i = 0; i < items.length; i++) {
      this.addItem(items[i]!);
    }
    this._invalidate();
  }

  private _invalidate(): void {
    this._actionBar.update();
  }
}

export const titleProperty = new Property<ActionBar, string | undefined>({
  name: 'title',
  defaultValue: undefined,
  valueChanged(target) {
    target._onTitlePropertyChanged();
  },
});

export const flatProperty = new Property<ActionBar, boolean>({
  name: 'flat',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const iosIconRenderingModeProperty = new Property<
  ActionBar,
  'automatic' | 'alwaysOriginal' | 'alwaysTemplate'
>({
  name: 'iosIconRenderingMode',
  defaultValue: 'alwaysOriginal',
});

export const iosLargeTitleProperty = new Property<ActionBar, boolean>({
  name: 'iosLargeTitle',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const iosShadowProperty = new Property<ActionBar, boolean>({
  name: 'iosShadow',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export class ActionBar extends View {
  declare title: string | undefined;
  declare flat: boolean;
  declare iosIconRenderingMode: 'automatic' | 'alwaysOriginal' | 'alwaysTemplate';
  declare iosLargeTitle: boolean;
  declare iosShadow: boolean;

  private readonly _actionItems: ActionItems;
  private _navigationButton: NavigationButton | undefined;
  private _titleView: View | undefined;
  private _androidSettings: AndroidActionBarSettings = { iconVisibility: 'auto' };
  private _androidMenuClickListener: unknown = undefined;
  private _androidNavClickListener: unknown = undefined;
  private _lastNativeTitle: string | undefined = undefined;
  private _lastNativeShown: boolean | undefined = undefined;
  private _lastMenuSignature: string | undefined = undefined;
  private _lastNavIconKey: string | null | undefined = undefined;
  private _lastNavContentDesc: string | null | undefined = undefined;

  constructor() {
    super();
    this._actionItems = new ActionItems(this);
  }

  override get android(): AndroidActionBarSettings {
    return this._androidSettings;
  }

  get navigationButton(): NavigationButton | undefined {
    return this._navigationButton;
  }

  set navigationButton(value: NavigationButton | undefined) {
    if (this._navigationButton === value) {
      return;
    }
    if (this._navigationButton) {
      this._removeView(this._navigationButton);
      this._navigationButton.actionBar = undefined;
    }
    this._navigationButton = value;
    if (this._navigationButton) {
      this._navigationButton.actionBar = this;
      this._addView(this._navigationButton);
    }
    this.update();
  }

  get actionItems(): ActionItems {
    return this._actionItems;
  }

  set actionItems(_value: ActionItems) {
    throw new Error('actionItems property is read-only');
  }

  get titleView(): View | undefined {
    return this._titleView;
  }

  set titleView(value: View | undefined) {
    if (this._titleView === value) {
      return;
    }
    if (this._titleView) {
      this._removeView(this._titleView);
    }
    this._titleView = value;
    if (this._titleView) {
      this._addView(this._titleView);
    }
    this.update();
  }

  get _childrenCount(): number {
    let actionViewsCount = 0;
    for (const item of this._actionItems.getItems()) {
      if (item.actionView) {
        actionViewsCount++;
      }
    }
    return actionViewsCount + (this._titleView ? 1 : 0);
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const g = globalThis as Record<string, any>;
      const ToolbarCtor = g.androidx?.appcompat?.widget?.Toolbar ?? g.android?.widget?.Toolbar;
      if (typeof ToolbarCtor === 'function') {
        return new ToolbarCtor(this._context);
      }
      const Ctor = getAndroidExperimentNamespace()?.NsStackLayout;
      if (typeof Ctor === 'function') {
        const bar = new Ctor(this._context);
        bar.setOrientation(1); // Horizontal
        return bar;
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    const native = this.nativeViewProtected as any;
    const g = globalThis as Record<string, any>;
    if (native && typeof native.setOnMenuItemClickListener === 'function') {
      const ListenerCtor = g.androidx?.appcompat?.widget?.Toolbar?.OnMenuItemClickListener;
      if (typeof ListenerCtor === 'function') {
        const owner = this;
        this._androidMenuClickListener = new ListenerCtor({
          onMenuItemClick(menuItem: any): boolean {
            const id = Number(menuItem?.getItemId?.() ?? -1);
            for (const item of owner._actionItems.getItems()) {
              if (item._getItemId() === id) {
                item._raiseTap();
                return true;
              }
            }
            return false;
          },
        });
        native.setOnMenuItemClickListener(this._androidMenuClickListener);
      }
    }
    if (native && typeof native.setNavigationOnClickListener === 'function') {
      const ClickCtor = g.android?.view?.View?.OnClickListener;
      if (typeof ClickCtor === 'function') {
        const owner = this;
        this._androidNavClickListener = new ClickCtor({
          onClick() {
            owner._navigationButton?._raiseTap();
          },
        });
        native.setNavigationOnClickListener(this._androidNavClickListener);
      }
    }
  }

  override disposeNativeView(): void {
    this._androidMenuClickListener = undefined;
    this._androidNavClickListener = undefined;
    this._lastNativeTitle = undefined;
    this._lastNativeShown = undefined;
    this._lastMenuSignature = undefined;
    this._lastNavIconKey = undefined;
    this._lastNavContentDesc = undefined;
    super.disposeNativeView();
  }

  /** Compute whether this ActionBar is visible per `@nativescript/core` `frame.actionBarVisibility` & `page.actionBarHidden` rules. */
  isActionBarShown(): boolean {
    const parentPage = this.parent as unknown as {
      _isPage?: boolean;
      actionBarHidden?: boolean;
      frame?: { actionBarVisibility?: 'auto' | 'never' | 'always' } | null;
    } | null;
    if (!parentPage || !parentPage._isPage) {
      return true;
    }
    const frameVisibility = parentPage.frame?.actionBarVisibility ?? 'auto';
    if (frameVisibility === 'always') {
      return true;
    }
    if (frameVisibility === 'never') {
      return false;
    }
    return !parentPage.actionBarHidden;
  }

  private _resolveAndroidDrawable(iconPath: string | undefined): unknown {
    if (!iconPath || !this._context) {
      return null;
    }
    const g = globalThis as Record<string, any>;
    try {
      let resolvedPath = iconPath;
      if (iconPath.startsWith('~/')) {
        const filesDir = this._context.getFilesDir?.()?.getAbsolutePath?.();
        if (filesDir) {
          resolvedPath = `${String(filesDir)}/app/${iconPath.slice(2)}`;
        }
      }
      if (g.android?.graphics?.BitmapFactory?.decodeFile) {
        const bmp = g.android.graphics.BitmapFactory.decodeFile(resolvedPath);
        if (bmp && g.android?.graphics?.drawable?.BitmapDrawable) {
          return new g.android.graphics.drawable.BitmapDrawable(this._context.getResources(), bmp);
        }
      }
    } catch {
      // ignore icon load failure
    }
    return null;
  }

  update(): void {
    const native = this.nativeViewProtected as any;
    if (!native) {
      return;
    }
    if (typeof native.setTitle === 'function') {
      const nextTitle = this.title != null ? String(this.title) : '';
      if (nextTitle !== this._lastNativeTitle) {
        this._lastNativeTitle = nextTitle;
        native.setTitle(nextTitle);
      }
    }
    if (typeof native.setVisibility === 'function') {
      // Android View.VISIBLE = 0, View.GONE = 8
      const shown = this.isActionBarShown();
      if (shown !== this._lastNativeShown) {
        this._lastNativeShown = shown;
        native.setVisibility(shown ? 0 : 8);
      }
    }
    if (typeof native.getMenu === 'function') {
      const items = this._actionItems.getItems();
      let menuSig = '';
      for (let i = 0; i < items.length; i++) {
        const item = items[i]!;
        if (!isVisible(item)) {
          continue;
        }
        const desc = item._getAccessibilityDescription() ?? '';
        menuSig += `${item._getItemId()}:${item.text != null ? String(item.text) : ''}:${desc}\u0000`;
      }
      if (menuSig !== this._lastMenuSignature) {
        this._lastMenuSignature = menuSig;
        const menu = native.getMenu();
        if (menu && typeof menu.clear === 'function') {
          menu.clear();
          const menuItemCompat = (globalThis as Record<string, any>).androidx?.core?.view?.MenuItemCompat;
          for (const item of items) {
            if (!isVisible(item)) {
              continue;
            }
            const menuItem = menu.add(0, item._getItemId(), 0, item.text != null ? String(item.text) : '');
            if (menuItem && typeof menuItem.setShowAsAction === 'function') {
              menuItem.setShowAsAction(2); // SHOW_AS_ACTION_ALWAYS
            }
            const desc = item._getAccessibilityDescription();
            if (menuItem && desc) {
              if (menuItemCompat && typeof menuItemCompat.setContentDescription === 'function') {
                menuItemCompat.setContentDescription(menuItem, desc);
              } else if (typeof menuItem.setContentDescription === 'function') {
                menuItem.setContentDescription(desc);
              }
            }
          }
        }
      }
    }
    if (typeof native.setNavigationIcon === 'function') {
      const nav = this._navigationButton;
      if (nav && isVisible(nav)) {
        const iconKey = nav.icon ? String(nav.icon) : '';
        if (iconKey !== this._lastNavIconKey) {
          this._lastNavIconKey = iconKey;
          const drawable = this._resolveAndroidDrawable(nav.icon);
          native.setNavigationIcon(drawable);
        }
        const desc = nav._getAccessibilityDescription() ?? null;
        if (desc !== this._lastNavContentDesc && typeof native.setNavigationContentDescription === 'function') {
          this._lastNavContentDesc = desc;
          native.setNavigationContentDescription(desc);
        }
      } else {
        if (this._lastNavIconKey !== null) {
          this._lastNavIconKey = null;
          native.setNavigationIcon(null);
        }
        if (this._lastNavContentDesc !== null && typeof native.setNavigationContentDescription === 'function') {
          this._lastNavContentDesc = null;
          native.setNavigationContentDescription(null);
        }
      }
    }
  }

  _onTitlePropertyChanged(): void {
    this.update();
  }

  _addArrayFromBuilder(name: string, value: unknown[]): void {
    if (name === 'actionItems') {
      this._actionItems.setItems(value as ActionItem[]);
    }
  }

  _addChildFromBuilder(_name: string, value: unknown): void {
    if (value instanceof NavigationButton) {
      this.navigationButton = value;
    } else if (value instanceof ActionItem) {
      this._actionItems.addItem(value);
    } else if (value instanceof View) {
      this.titleView = value;
    }
  }

  eachChildView(callback: (child: View) => boolean): void {
    if (this._titleView) {
      if (callback(this._titleView) === false) {
        return;
      }
    }
    for (const item of this._actionItems.getItems()) {
      if (item.actionView && callback(item.actionView) === false) {
        return;
      }
    }
  }

  override eachChild(callback: (child: ViewBase) => boolean): void {
    if (this._titleView) {
      if (callback(this._titleView) === false) {
        return;
      }
    }
    if (this._navigationButton) {
      if (callback(this._navigationButton) === false) {
        return;
      }
    }
    for (const item of this._actionItems.getItems()) {
      if (callback(item) === false) {
        return;
      }
    }
  }

  override _setupUI(context?: any, atIndex?: number): void {
    super._setupUI(context, atIndex);
    this.eachChild((child) => {
      if (!child._isAddedToNativeVisualTree) {
        child._setupUI(this.kernelHost);
      }
      return true;
    });
    this.update();
  }

  override _tearDownUI(force?: boolean): void {
    this.eachChild((child) => {
      if (child._isAddedToNativeVisualTree) {
        child._tearDownUI(force);
      }
      return true;
    });
    super._tearDownUI(force);
  }

  override onLoaded(): void {
    super.onLoaded();
    this.eachChild((child) => {
      if (!child.isLoaded) {
        child.onLoaded();
      }
      return true;
    });
  }

  override onUnloaded(): void {
    this.eachChild((child) => {
      if (child.isLoaded) {
        child.onUnloaded();
      }
      return true;
    });
    super.onUnloaded();
  }

  _isEmpty(): boolean {
    if (
      this.title ||
      this._titleView ||
      this._androidSettings.icon ||
      this._navigationButton ||
      this._actionItems.getItems().length > 0
    ) {
      return false;
    }
    return true;
  }
}

titleProperty.register(ActionBar);
flatProperty.register(ActionBar);
iosIconRenderingModeProperty.register(ActionBar);
iosLargeTitleProperty.register(ActionBar);
iosShadowProperty.register(ActionBar);
