import { getAndroidCompatHelpers } from '../layouts/android-legacy.js';
import { colorToAndroidArgb, getAndroidNamespace } from '../layouts/index.js';
import type { SelectedIndexChangedEventData } from '../navigation/tab-view.js';
import type { EventData } from '../observable.js';
import { CoercibleProperty, CssProperty, Property, booleanConverter } from '../properties.js';
import {
  StandardSabOpcode,
  StandardWidgetProp,
  markSabBuiltin,
  type StandardSabSession,
} from '../sab-android.js';
import { AndroidHelper, View, ViewBase, colorProperty, fontSizeProperty } from '../view.js';
import { getAndroidGlobals, getAndroidXWidget, type CompatColorValue } from './shared.js';

/* ============================================================================
 * HtmlView & WebView
 * ============================================================================ */

export const htmlProperty = new Property<HtmlView, string>({
  name: 'html',
  defaultValue: '',
  affectsLayout: true,
});

export class HtmlView extends View {
  declare html: string;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidNamespace()?.widget?.TextView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  [htmlProperty.setNative](value: string): void {
    const native = this.nativeViewProtected as { setText?: (t: unknown) => void } | undefined;
    if (!native || typeof native.setText !== 'function') {
      return;
    }
    const htmlHelper = getAndroidGlobals()?.text?.Html;
    if (htmlHelper && typeof htmlHelper.fromHtml === 'function') {
      native.setText(htmlHelper.fromHtml(value ?? ''));
    } else {
      native.setText(value ?? '');
    }
  }
}

htmlProperty.register(HtmlView);

export interface LoadEventData extends EventData {
  url: string;
  navigationType?: string | undefined;
  error?: string | undefined;
}

export const webViewSrcProperty = new Property<WebView, string>({
  name: 'src',
  defaultValue: '',
});

export const disableZoomProperty = new Property<WebView, boolean>({
  name: 'disableZoom',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export class WebView extends View {
  static readonly loadStartedEvent = 'loadStarted';
  static readonly loadFinishedEvent = 'loadFinished';

  declare src: string;
  declare disableZoom: boolean;

  private _history: string[] = [];
  private _historyIndex = -1;
  private _lastLoadedHtml: string | undefined = undefined;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidGlobals()?.webkit?.WebView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  get canGoBack(): boolean {
    const native = this.nativeViewProtected as { canGoBack?: () => boolean } | undefined;
    if (native && typeof native.canGoBack === 'function') {
      return Boolean(native.canGoBack());
    }
    return this._historyIndex > 0;
  }

  get canGoForward(): boolean {
    const native = this.nativeViewProtected as { canGoForward?: () => boolean } | undefined;
    if (native && typeof native.canGoForward === 'function') {
      return Boolean(native.canGoForward());
    }
    return this._historyIndex >= 0 && this._historyIndex < this._history.length - 1;
  }

  get lastLoadedHtml(): string | undefined {
    return this._lastLoadedHtml;
  }

  goBack(): void {
    const native = this.nativeViewProtected as { goBack?: () => void } | undefined;
    if (native && typeof native.goBack === 'function') {
      native.goBack();
      return;
    }
    if (this._historyIndex > 0) {
      this._historyIndex--;
      const url = this._history[this._historyIndex]!;
      this._onLoadStarted(url, 'backForward');
      this._onLoadFinished(url);
    }
  }

  goForward(): void {
    const native = this.nativeViewProtected as { goForward?: () => void } | undefined;
    if (native && typeof native.goForward === 'function') {
      native.goForward();
      return;
    }
    if (this._historyIndex < this._history.length - 1) {
      this._historyIndex++;
      const url = this._history[this._historyIndex]!;
      this._onLoadStarted(url, 'backForward');
      this._onLoadFinished(url);
    }
  }

  reload(): void {
    const native = this.nativeViewProtected as { reload?: () => void } | undefined;
    if (native && typeof native.reload === 'function') {
      native.reload();
      return;
    }
    if (this._historyIndex >= 0) {
      const url = this._history[this._historyIndex]!;
      this._onLoadStarted(url, 'reload');
      this._onLoadFinished(url);
    }
  }

  stopLoading(): void {
    const native = this.nativeViewProtected as { stopLoading?: () => void } | undefined;
    native?.stopLoading?.();
  }

  _onLoadStarted(url: string, navigationType?: string): void {
    this.notify<LoadEventData>({
      eventName: WebView.loadStartedEvent,
      object: this,
      url,
      navigationType,
      error: undefined,
    });
  }

  _onLoadFinished(url: string, error?: string): void {
    this.notify<LoadEventData>({
      eventName: WebView.loadFinishedEvent,
      object: this,
      url,
      navigationType: undefined,
      error,
    });
  }

  _loadUrl(url: string): void {
    this._lastLoadedHtml = undefined;
    this._history = this._history.slice(0, this._historyIndex + 1);
    this._history.push(url);
    this._historyIndex = this._history.length - 1;

    const native = this.nativeViewProtected as { loadUrl?: (u: string) => void } | undefined;
    if (native && typeof native.loadUrl === 'function') {
      native.loadUrl(url);
    }
    this._onLoadStarted(url);
    this._onLoadFinished(url);
  }

  _loadData(html: string): void {
    this._lastLoadedHtml = html;
    const native = this.nativeViewProtected as
      | {
          loadDataWithBaseURL?: (
            baseUrl: string | null,
            data: string,
            mimeType: string,
            encoding: string,
            historyUrl: string | null,
          ) => void;
          loadData?: (data: string, mimeType: string, encoding: string) => void;
        }
      | undefined;
    if (native && typeof native.loadDataWithBaseURL === 'function') {
      native.loadDataWithBaseURL(null, html, 'text/html', 'utf-8', null);
    } else if (native && typeof native.loadData === 'function') {
      native.loadData(html, 'text/html', 'utf-8');
    }
    this._onLoadStarted(html);
    this._onLoadFinished(html);
  }

  [webViewSrcProperty.setNative](src: string): void {
    this.stopLoading();
    if (!src) return;
    const lower = src.toLowerCase();
    if (
      lower.startsWith('http://') ||
      lower.startsWith('https://') ||
      lower.startsWith('file://')
    ) {
      this._loadUrl(src);
    } else {
      this._loadData(src);
    }
  }

  [disableZoomProperty.setNative](value: boolean): void {
    const native = this.nativeViewProtected as
      | { getSettings?: () => { setBuiltInZoomControls?: (v: boolean) => void } | null }
      | undefined;
    native?.getSettings?.()?.setBuiltInZoomControls?.(!value);
  }
}

webViewSrcProperty.register(WebView);
disableZoomProperty.register(WebView);

/* ============================================================================
 * SearchBar
 * ============================================================================ */

export const searchBarTextProperty = new Property<SearchBar, string>({
  name: 'text',
  defaultValue: '',
});

export const searchBarHintProperty = new Property<SearchBar, string>({
  name: 'hint',
  defaultValue: '',
});

export const textFieldBackgroundColorProperty = new Property<
  SearchBar,
  string | number | undefined
>({
  name: 'textFieldBackgroundColor',
  defaultValue: undefined,
});

export const textFieldHintColorProperty = new Property<SearchBar, string | number | undefined>({
  name: 'textFieldHintColor',
  defaultValue: undefined,
});

export const clearButtonColorProperty = new Property<SearchBar, string | number | undefined>({
  name: 'clearButtonColor',
  defaultValue: undefined,
});

export class SearchBar extends View {
  static readonly submitEvent = 'submit';
  static readonly clearEvent = 'clear';

  declare text: string;
  declare hint: string;
  declare textFieldBackgroundColor: string | number | undefined;
  declare textFieldHintColor: string | number | undefined;
  declare clearButtonColor: string | number | undefined;

  private _searchTextView: any = undefined;
  private _searchTextViewNative: unknown = undefined;

  private _getAndroidSearchTextView(): any {
    const native = this.nativeViewProtected as any;
    if (!native || typeof native.findViewById !== 'function') {
      return undefined;
    }
    if (this._searchTextViewNative === native && this._searchTextView !== undefined) {
      return this._searchTextView;
    }
    try {
      const ctx = native.getContext?.();
      const pkg = ctx?.getPackageName?.();
      const res = ctx?.getResources?.();
      let found: any = undefined;
      if (res && pkg) {
        const id = Number(res.getIdentifier('search_src_text', 'id', pkg));
        if (id) {
          found = native.findViewById(id) ?? undefined;
        }
      }
      if (!found) {
        const sysId = Number(res?.getIdentifier?.('search_src_text', 'id', 'android') ?? 0);
        if (sysId) {
          found = native.findViewById(sysId) ?? undefined;
        }
      }
      if (found) {
        this._searchTextView = found;
        this._searchTextViewNative = native;
      }
      return found;
    } catch {
      // ignore
    }
    return undefined;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const appcompat = getAndroidXWidget();
      const widget = getAndroidGlobals()?.widget;
      const Ctor = appcompat?.SearchView ?? widget?.SearchView ?? widget?.EditText;
      if (typeof Ctor === 'function') {
        const sv = new Ctor(this._context);
        sv.setIconified?.(false);
        return sv;
      }
    }
    return super.createNativeView();
  }

  override disposeNativeView(): void {
    this._searchTextView = undefined;
    this._searchTextViewNative = undefined;
    super.disposeNativeView();
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (!this._sabHosted) {
      session.registerEventTarget(nodeId, this);
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === 'textChange') {
      const nextText = value ?? '';
      if (this.text !== nextText) {
        searchBarTextProperty.nativeValueChange(this, nextText);
      }
      return;
    }
    if (eventName === SearchBar.submitEvent) {
      this._emitSubmit();
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  dismissSoftInput(): void {
    const native = this.nativeViewProtected as { clearFocus?: () => void } | undefined;
    native?.clearFocus?.();
  }

  _emitSubmit(): void {
    this.notify({
      eventName: SearchBar.submitEvent,
      object: this,
    });
  }

  _emitClear(): void {
    this.text = '';
    this.notify({
      eventName: SearchBar.clearEvent,
      object: this,
    });
  }

  [searchBarTextProperty.setNative](value: string): void {
    const str = value === null || value === undefined ? '' : String(value);
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetStr(
        this._sabNodeId,
        StandardSabOpcode.SEARCH_BAR,
        StandardWidgetProp.TEXT,
        str,
      );
      return;
    }
    const native = this.nativeViewProtected as
      | { setQuery?: (q: string, submit: boolean) => void; setText?: (t: string) => void }
      | undefined;
    if (typeof native?.setQuery === 'function') {
      native.setQuery(str, false);
    } else {
      native?.setText?.(str);
    }
  }

  [searchBarHintProperty.setNative](value: string): void {
    const str = value === null || value === undefined ? '' : String(value);
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetStr(
        this._sabNodeId,
        StandardSabOpcode.SEARCH_BAR,
        StandardWidgetProp.HINT,
        str,
      );
      return;
    }
    const native = this.nativeViewProtected as
      | { setQueryHint?: (h: string) => void; setHint?: (h: string) => void }
      | undefined;
    if (typeof native?.setQueryHint === 'function') {
      native.setQueryHint(str);
    } else {
      native?.setHint?.(str);
    }
  }

  [fontSizeProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (Number.isFinite(value)) {
        this._sabSession.setWidgetF32(
          this._sabNodeId,
          StandardSabOpcode.SEARCH_BAR,
          StandardWidgetProp.FONT_SIZE,
          value,
        );
      }
      return;
    }
    const tv = this._getAndroidSearchTextView();
    if (tv && typeof tv.setTextSize === 'function' && Number.isFinite(value)) {
      const g = globalThis as Record<string, any>;
      if (g.android?.util?.TypedValue?.COMPLEX_UNIT_DIP !== undefined) {
        tv.setTextSize(g.android.util.TypedValue.COMPLEX_UNIT_DIP, value);
      } else {
        tv.setTextSize(value);
      }
    }
  }

  [colorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.SEARCH_BAR,
          StandardWidgetProp.TEXT_COLOR,
          colorToAndroidArgb(value),
        );
      }
      return;
    }
    const tv = this._getAndroidSearchTextView();
    if (tv && typeof tv.setTextColor === 'function' && value !== undefined) {
      tv.setTextColor(colorToAndroidArgb(value));
    }
  }

  [textFieldHintColorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.SEARCH_BAR,
          StandardWidgetProp.HINT_COLOR,
          colorToAndroidArgb(value),
        );
      }
      return;
    }
    const tv = this._getAndroidSearchTextView();
    if (tv && typeof tv.setHintTextColor === 'function' && value !== undefined) {
      tv.setHintTextColor(colorToAndroidArgb(value));
    }
  }

  [textFieldBackgroundColorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.SEARCH_BAR,
          StandardWidgetProp.TEXT_FIELD_BG_COLOR,
          colorToAndroidArgb(value),
        );
      }
      return;
    }
    const tv = this._getAndroidSearchTextView();
    if (tv && typeof tv.setBackgroundColor === 'function' && value !== undefined) {
      tv.setBackgroundColor(colorToAndroidArgb(value));
    }
  }
}

searchBarTextProperty.register(SearchBar);
searchBarHintProperty.register(SearchBar);
textFieldBackgroundColorProperty.register(SearchBar);
textFieldHintColorProperty.register(SearchBar);
clearButtonColorProperty.register(SearchBar);
(SearchBar.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.SEARCH_BAR;
markSabBuiltin(SearchBar.prototype.createNativeView);

/* ============================================================================
 * SegmentedBar & SegmentedBarItem
 * ============================================================================ */

export class SegmentedBarItem extends ViewBase {
  private _title = '';

  get title(): string {
    return this._title;
  }

  set title(value: string) {
    const strValue = value !== null && value !== undefined ? String(value) : '';
    if (this._title !== strValue) {
      const old = this._title;
      this._title = strValue;
      this._update();
      this.notifyPropertyChange('title', strValue, old);
    }
  }

  _update(): void {
    const parent = this.parent as SegmentedBar | null;
    parent?._onItemUpdated?.(this);
  }
}

export const segmentedBarSelectedIndexProperty = new CoercibleProperty<SegmentedBar, number>({
  name: 'selectedIndex',
  defaultValue: -1,
  valueChanged: (target, oldValue, newValue) => {
    target.notify<SelectedIndexChangedEventData>({
      eventName: SegmentedBar.selectedIndexChangedEvent,
      object: target,
      oldIndex: oldValue,
      newIndex: newValue,
    });
  },
  coerceValue: (target, value) => {
    const items = target.items;
    if (items && items.length > 0) {
      const max = items.length - 1;
      if (value < 0) return 0;
      if (value > max) return max;
      return value;
    }
    return -1;
  },
  valueConverter: (v) => Number.parseInt(v, 10),
});

export const segmentedBarItemsProperty = new Property<
  SegmentedBar,
  SegmentedBarItem[] | undefined
>({
  name: 'items',
  defaultValue: undefined,
  valueChanged(target, oldValue, newValue) {
    target.onItemsChanged(oldValue, newValue);
    segmentedBarSelectedIndexProperty.coerce(target);
  },
});

export const selectedBackgroundColorProperty = new CssProperty<
  SegmentedBar,
  CompatColorValue | undefined
>({
  name: 'selectedBackgroundColor',
  cssName: 'selected-background-color',
  defaultValue: undefined,
});

export const selectedTextColorProperty = new CssProperty<
  SegmentedBar,
  CompatColorValue | undefined
>({
  name: 'selectedTextColor',
  cssName: 'selected-text-color',
  defaultValue: undefined,
});

export class SegmentedBar extends View {
  static readonly selectedIndexChangedEvent = 'selectedIndexChanged';

  declare selectedIndex: number;
  declare items: SegmentedBarItem[] | undefined;
  declare selectedBackgroundColor: CompatColorValue | undefined;
  declare selectedTextColor: CompatColorValue | undefined;

  private _androidTabChangeListener: unknown = undefined;
  private _androidTabContentFactory: unknown = undefined;
  private _suppressTabChange = false;

  protected override _attachChildNativeView(_child: ViewBase, _atIndex?: number): void {
    // SegmentedBar manages tab indicator TextViews via TabHost.addTab(), never direct addView().
  }

  protected override _detachChildNativeView(_child: ViewBase): void {
    // SegmentedBar clears tabs via TabHost.clearAllTabs(), never direct removeView().
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const g = globalThis as Record<string, any>;
      const widget = g.android?.widget;
      const R = g.android?.R;
      if (typeof widget?.TabHost === 'function' && typeof widget?.TabWidget === 'function') {
        const tabHost = new widget.TabHost(this._context, null);
        const linearLayout = new widget.LinearLayout(this._context);
        linearLayout.setOrientation(widget.LinearLayout.VERTICAL);

        const tabWidget = new widget.TabWidget(this._context);
        tabWidget.setId(R.id.tabs);
        linearLayout.addView(tabWidget);

        const frameLayout = new widget.FrameLayout(this._context);
        frameLayout.setId(R.id.tabcontent);
        frameLayout.setVisibility(8); // View.GONE
        linearLayout.addView(frameLayout);

        tabHost.addView(linearLayout);
        tabHost.setup();
        return tabHost;
      }
      const Ctor = widget?.TabHost ?? widget?.RadioGroup ?? widget?.LinearLayout;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    const native = this.nativeViewProtected as any;
    const g = globalThis as Record<string, any>;
    if (this.kernelHost === null && native && typeof native.setOnTabChangedListener === 'function') {
      const TabHost = g.android?.widget?.TabHost;
      if (typeof TabHost?.OnTabChangeListener === 'function') {
        const owner = this;
        this._androidTabChangeListener = new TabHost.OnTabChangeListener({
          onTabChanged(tabId: string) {
            if (owner._suppressTabChange) return;
            const idx = Number.parseInt(String(tabId), 10);
            if (Number.isFinite(idx) && idx >= 0) {
              segmentedBarSelectedIndexProperty.nativeValueChange(owner, idx);
              owner._syncAndroidTabColors();
            }
          },
        });
        native.setOnTabChangedListener(this._androidTabChangeListener);
      }
      if (typeof TabHost?.TabContentFactory === 'function') {
        const ctx = this._context;
        this._androidTabContentFactory = new TabHost.TabContentFactory({
          createTabContent() {
            const v = new g.android.view.View(ctx);
            v.setVisibility(8);
            return v;
          },
        });
      }
    }
  }

  override disposeNativeView(): void {
    const native = this.nativeViewProtected as any;
    if (native && typeof native.setOnTabChangedListener === 'function') {
      native.setOnTabChangedListener(null);
    }
    this._androidTabChangeListener = undefined;
    this._androidTabContentFactory = undefined;
    super.disposeNativeView();
  }

  private _syncAndroidTabs(items: SegmentedBarItem[] | undefined): void {
    const native = this.nativeViewProtected as any;
    if (this.kernelHost !== null || !native || typeof native.clearAllTabs !== 'function') {
      return;
    }
    const helpers = getAndroidCompatHelpers();
    if (helpers && typeof helpers.applySegmentedBarItems === 'function') {
      const titles = items ? items.map((it) => it.title ?? '') : [];
      const targetIdx =
        items && items.length > 0
          ? this.selectedIndex >= 0 && this.selectedIndex < items.length
            ? this.selectedIndex
            : 0
          : -1;
      const hasSelBg = this.selectedBackgroundColor !== undefined;
      const selBg = hasSelBg ? colorToAndroidArgb(this.selectedBackgroundColor) : 0;
      const hasTextColor = this.color !== undefined;
      const textColor = hasTextColor ? colorToAndroidArgb(this.color) : 0;
      this._suppressTabChange = true;
      try {
        const indicatorViews = helpers.applySegmentedBarItems(
          native,
          titles,
          targetIdx,
          selBg,
          hasSelBg,
          textColor,
          hasTextColor,
        );
        if (items && indicatorViews) {
          const count = Math.min(items.length, Number(indicatorViews.length) || 0);
          for (let i = 0; i < count; i++) {
            const tv = indicatorViews[i];
            if (tv != null) {
              items[i]!.nativeViewProtected = tv;
            }
          }
          if (
            this.selectedTextColor !== undefined &&
            targetIdx >= 0 &&
            targetIdx < count &&
            typeof indicatorViews[targetIdx]?.setTextColor === 'function'
          ) {
            indicatorViews[targetIdx].setTextColor(colorToAndroidArgb(this.selectedTextColor));
          }
        }
      } finally {
        this._suppressTabChange = false;
      }
      return;
    }
    const g = globalThis as Record<string, any>;
    this._suppressTabChange = true;
    try {
      native.clearAllTabs();
      const tabWidget = typeof native.getTabWidget === 'function' ? native.getTabWidget() : null;
      if (tabWidget && typeof tabWidget.removeAllViews === 'function') {
        tabWidget.removeAllViews();
      }
      const tabContent = typeof native.getTabContentView === 'function' ? native.getTabContentView() : null;
      if (tabContent && typeof tabContent.removeAllViews === 'function') {
        tabContent.removeAllViews();
      }
      if (items && items.length > 0 && this._context) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i]!;
          const tv = new g.android.widget.TextView(this._context);
          tv.setText(item.title ?? '');
          tv.setGravity(g.android?.view?.Gravity?.CENTER ?? 17);
          item.nativeViewProtected = tv;

          const spec = native.newTabSpec(String(i));
          spec.setIndicator(tv);
          if (this._androidTabContentFactory) {
            spec.setContent(this._androidTabContentFactory);
          }
          native.addTab(spec);
        }
        const targetIdx =
          this.selectedIndex >= 0 && this.selectedIndex < items.length ? this.selectedIndex : 0;
        native.setCurrentTab(targetIdx);
        this._syncAndroidTabColors();
      }
    } finally {
      this._suppressTabChange = false;
    }
  }

  private _syncAndroidTabColors(): void {
    const native = this.nativeViewProtected as any;
    const items = this.items;
    if (this.kernelHost !== null || !native || !items || typeof native.getTabWidget !== 'function') {
      return;
    }
    const g = globalThis as Record<string, any>;
    const tabWidget = native.getTabWidget();
    const baseColor = this.color;
    const selTextColor = this.selectedTextColor;
    const selBgColor = this.selectedBackgroundColor;

    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      const tv = item.nativeViewProtected as any;
      const isSelected = i === this.selectedIndex;
      if (tv && typeof tv.setTextColor === 'function') {
        if (isSelected && selTextColor !== undefined) {
          tv.setTextColor(colorToAndroidArgb(selTextColor));
        } else if (baseColor !== undefined) {
          tv.setTextColor(colorToAndroidArgb(baseColor));
        }
      }
      if (tabWidget && typeof tabWidget.getChildTabViewAt === 'function') {
        const tabView = tabWidget.getChildTabViewAt(i);
        if (tabView && isSelected && selBgColor !== undefined) {
          const bg = tabView.getBackground?.();
          if (bg && g.android?.graphics?.Paint) {
            const copy = AndroidHelper.getCopyOrDrawable(bg, tabView.getResources?.());
            copy.setColorFilter(new g.android.graphics.Paint(colorToAndroidArgb(selBgColor)).getColorFilter());
            tabView.setBackground(copy);
          }
        }
      }
    }
  }

  _addArrayFromBuilder(name: string, value: SegmentedBarItem[]): void {
    if (name === 'items') {
      this.items = value;
    }
  }

  _addChildFromBuilder(name: string, value: unknown): void {
    if (name === 'SegmentedBarItem' || value instanceof SegmentedBarItem) {
      const item = value as SegmentedBarItem;
      const current = this.items ? this.items.slice() : [];
      current.push(item);
      this.items = current;
    }
  }

  onItemsChanged(
    oldItems: SegmentedBarItem[] | undefined,
    newItems: SegmentedBarItem[] | undefined,
  ): void {
    if (oldItems) {
      for (const item of oldItems) {
        if (item.parent === this) {
          this.removeChild(item);
        }
      }
    }
    if (newItems) {
      for (const item of newItems) {
        if (item.parent !== this) {
          this.addChild(item);
        }
      }
    }
  }

  _onItemUpdated(item: SegmentedBarItem): void {
    const tv = item.nativeViewProtected as { setText?: (t: string) => void } | undefined;
    if (tv && typeof tv.setText === 'function') {
      tv.setText(item.title ?? '');
    } else if (this.items) {
      this._syncAndroidTabs(this.items);
    }
  }

  override eachChild(callback: (child: ViewBase) => boolean): void {
    if (this.items) {
      for (const item of this.items) {
        if (callback(item) === false) {
          break;
        }
      }
    }
  }

  [segmentedBarItemsProperty.setNative](value: SegmentedBarItem[] | undefined): void {
    this._syncAndroidTabs(value);
  }

  [colorProperty.setNative](_value: CompatColorValue | undefined): void {
    this._syncAndroidTabColors();
  }

  [selectedTextColorProperty.setNative](_value: CompatColorValue | undefined): void {
    this._syncAndroidTabColors();
  }

  [selectedBackgroundColorProperty.setNative](_value: string | number | undefined): void {
    this._syncAndroidTabColors();
  }

  [segmentedBarSelectedIndexProperty.setNative](value: number): void {
    const native = this.nativeViewProtected as
      | { setCurrentTab?: (index: number) => void }
      | undefined;
    if (value >= 0) {
      this._suppressTabChange = true;
      try {
        native?.setCurrentTab?.(value);
      } finally {
        this._suppressTabChange = false;
      }
      this._syncAndroidTabColors();
    }
  }
}

segmentedBarSelectedIndexProperty.register(SegmentedBar);
segmentedBarItemsProperty.register(SegmentedBar);
selectedBackgroundColorProperty.register(SegmentedBar);
selectedTextColorProperty.register(SegmentedBar);
