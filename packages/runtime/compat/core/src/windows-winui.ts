/**
 * WinUI 3 (`@nativescript/windows`) runtime host helpers, `WindowsNativeWindow`,
 * `window-helper` APIs, and WinUI XAML panel/Grid child helpers.
 *
 * All WinRT / `Microsoft.UI.Xaml` accesses are strictly guarded behind runtime
 * detection so this module has zero cost and zero side effects on Android, iOS,
 * Linux, macOS, or headless Node/Vitest.
 */

import { Observable } from './observable.js';
import { registerViewWinUIHooks } from './view/platform-registry.js';

function getWinGlobals(): Record<string, any> {
  return globalThis as unknown as Record<string, any>;
}

/** True when running inside the `@nativescript/windows` WinUI 3 runtime. */
export function isWindowsWinUIRuntime(): boolean {
  const g = getWinGlobals();
  return typeof g['Microsoft']?.UI?.Xaml !== 'undefined';
}

export function getWinUIControls(): Record<string, any> | null {
  const g = getWinGlobals();
  return (g['Microsoft']?.UI?.Xaml?.Controls as Record<string, any> | undefined) ?? null;
}

export function createWinUIGrid(): unknown {
  const Grid = getWinUIControls()?.['Grid'];
  if (typeof Grid === 'function') {
    return new Grid();
  }
  return undefined;
}

export function createWinUIStackPanel(orientation?: string): unknown {
  const controls = getWinUIControls();
  const StackPanel = controls?.['StackPanel'];
  if (typeof StackPanel === 'function') {
    const panel = new StackPanel();
    try {
      const Orientation = controls?.['Orientation'];
      if (Orientation && orientation) {
        panel.Orientation =
          orientation.toLowerCase() === 'horizontal'
            ? Orientation.Horizontal
            : Orientation.Vertical;
      }
    } catch {
      // ignore if enum unavailable
    }
    return panel;
  }
  return createWinUIGrid();
}

export function isWinUIPanel(native: unknown): native is {
  Children: {
    Size: number;
    GetAt(i: number): unknown;
    Append(el: unknown): void;
    InsertAt(i: number, el: unknown): void;
    RemoveAt(i: number): void;
    IndexOf?(el: unknown): { index: number; returnValue: boolean } | number;
  };
} {
  if (!native || typeof native !== 'object') return false;
  const children = (native as Record<string, unknown>)['Children'];
  return (
    children !== null &&
    children !== undefined &&
    typeof children === 'object' &&
    typeof (children as Record<string, unknown>)['Append'] === 'function'
  );
}

function findWinUIChildIndex(
  children: {
    Size: number;
    GetAt(i: number): unknown;
    IndexOf?(el: unknown): unknown;
  },
  child: unknown,
): number {
  const size = Number(children.Size ?? 0);
  if (typeof children.IndexOf === 'function') {
    try {
      const res = children.IndexOf(child) as
        | number
        | { index?: number; returnValue?: boolean }
        | undefined;
      if (typeof res === 'number' && res >= 0 && res < size) {
        return res;
      }
      if (res && typeof res === 'object' && res.returnValue && typeof res.index === 'number') {
        return res.index;
      }
    } catch {
      // fall back to linear scan
    }
  }
  for (let i = 0; i < size; i++) {
    try {
      if (children.GetAt(i) === child) {
        return i;
      }
    } catch {
      // continue
    }
  }
  return -1;
}

export function attachWinUIChild(
  parentNative: unknown,
  childNative: unknown,
  atIndex?: number,
): boolean {
  if (!isWinUIPanel(parentNative) || childNative === null || childNative === undefined) {
    return false;
  }
  const children = parentNative.Children;
  try {
    // Avoid WinRT duplicate-child throw if already present
    const existing = findWinUIChildIndex(children, childNative);
    if (existing !== -1) {
      return true;
    }
    const size = Number(children.Size ?? 0);
    if (atIndex !== undefined && atIndex >= 0 && atIndex < size && typeof children.InsertAt === 'function') {
      children.InsertAt(atIndex, childNative);
    } else {
      children.Append(childNative);
    }
    return true;
  } catch {
    return false;
  }
}

export function detachWinUIChild(parentNative: unknown, childNative: unknown): boolean {
  if (!isWinUIPanel(parentNative) || childNative === null || childNative === undefined) {
    return false;
  }
  const children = parentNative.Children;
  try {
    const idx = findWinUIChildIndex(children, childNative);
    if (idx >= 0) {
      children.RemoveAt(idx);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function clearWinUIChildren(parentNative: unknown): boolean {
  if (!isWinUIPanel(parentNative)) {
    return false;
  }
  const children = parentNative.Children;
  try {
    const size = Number(children.Size ?? 0);
    for (let i = size - 1; i >= 0; i--) {
      try {
        children.RemoveAt(i);
      } catch {
        // ignore
      }
    }
    return true;
  } catch {
    return false;
  }
}

export interface WinUIGridSpecLike {
  readonly isAuto: boolean;
  readonly isStar: boolean;
  readonly value: number;
}

export function syncWinUIGridSpecs(
  gridNative: unknown,
  rows: readonly WinUIGridSpecLike[],
  cols: readonly WinUIGridSpecLike[],
): void {
  if (!isWindowsWinUIRuntime() || !gridNative || typeof gridNative !== 'object') {
    return;
  }
  const g = getWinGlobals();
  const Xaml = g['Microsoft']?.UI?.Xaml;
  const Controls = Xaml?.Controls;
  const GridLengthHelper = Xaml?.GridLengthHelper;
  const GridUnitType = Xaml?.GridUnitType;
  if (!Controls || !GridLengthHelper || !GridUnitType) {
    return;
  }

  const grid = gridNative as Record<string, any>;
  const makeLength = (spec: WinUIGridSpecLike): unknown => {
    if (spec.isAuto) {
      return GridLengthHelper.FromValueAndType(1, GridUnitType.Auto);
    }
    if (spec.isStar) {
      return GridLengthHelper.FromValueAndType(spec.value || 1, GridUnitType.Star);
    }
    return GridLengthHelper.FromValueAndType(spec.value || 0, GridUnitType.Pixel);
  };

  try {
    const rowDefs = grid['RowDefinitions'];
    if (rowDefs && typeof rowDefs.Clear === 'function' && typeof rowDefs.Append === 'function') {
      rowDefs.Clear();
      for (let i = 0; i < rows.length; i++) {
        const rd = new Controls.RowDefinition();
        rd.Height = makeLength(rows[i]!);
        rowDefs.Append(rd);
      }
    }
  } catch {
    // ignore
  }

  try {
    const colDefs = grid['ColumnDefinitions'];
    if (colDefs && typeof colDefs.Clear === 'function' && typeof colDefs.Append === 'function') {
      colDefs.Clear();
      for (let i = 0; i < cols.length; i++) {
        const cd = new Controls.ColumnDefinition();
        cd.Width = makeLength(cols[i]!);
        colDefs.Append(cd);
      }
    }
  } catch {
    // ignore
  }
}

export function syncWinUIGridChildCell(
  childNative: unknown,
  row: number,
  col: number,
  rowSpan: number,
  colSpan: number,
): void {
  if (!isWindowsWinUIRuntime() || !childNative) {
    return;
  }
  const Grid = getWinUIControls()?.['Grid'];
  if (!Grid) {
    return;
  }
  try {
    Grid.SetRow?.(childNative, Math.max(0, row | 0));
    Grid.SetColumn?.(childNative, Math.max(0, col | 0));
    Grid.SetRowSpan?.(childNative, Math.max(1, rowSpan | 0));
    Grid.SetColumnSpan?.(childNative, Math.max(1, colSpan | 0));
  } catch {
    // ignore
  }
}

export function applyWinUIViewOpacity(native: unknown, opacity: number): boolean {
  if (!isWindowsWinUIRuntime() || !native || typeof native !== 'object') {
    return false;
  }
  try {
    (native as Record<string, unknown>)['Opacity'] = opacity;
    return true;
  } catch {
    return false;
  }
}

export function applyWinUIViewVisibility(native: unknown, value: string): boolean {
  if (!isWindowsWinUIRuntime() || !native || typeof native !== 'object') {
    return false;
  }
  const g = getWinGlobals();
  const Visibility = g['Microsoft']?.UI?.Xaml?.Visibility;
  const el = native as Record<string, unknown>;
  const normalized = (value ?? 'visible').trim().toLowerCase();
  try {
    if (normalized === 'collapse' || normalized === 'collapsed') {
      el['Visibility'] = Visibility?.Collapsed ?? 1;
    } else if (normalized === 'hidden') {
      el['Visibility'] = Visibility?.Visible ?? 0;
      el['Opacity'] = 0;
      try {
        el['IsHitTestVisible'] = false;
      } catch {
        // ignore
      }
    } else {
      el['Visibility'] = Visibility?.Visible ?? 0;
      try {
        el['IsHitTestVisible'] = true;
      } catch {
        // ignore
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function applyWinUIViewBackground(native: unknown, argb: number | null): boolean {
  if (!isWindowsWinUIRuntime() || !native || typeof native !== 'object') {
    return false;
  }
  const g = getWinGlobals();
  const SolidColorBrush = g['Microsoft']?.UI?.Xaml?.Media?.SolidColorBrush;
  if (typeof SolidColorBrush !== 'function') {
    return false;
  }
  try {
    if (argb === null) {
      (native as Record<string, unknown>)['Background'] = null;
      return true;
    }
    const winColor = {
      A: (argb >>> 24) & 0xff,
      R: (argb >>> 16) & 0xff,
      G: (argb >>> 8) & 0xff,
      B: argb & 0xff,
    };
    (native as Record<string, unknown>)['Background'] = new SolidColorBrush(winColor);
    return true;
  } catch {
    return false;
  }
}

/* ============================================================================
 * WinUI 3 `window-helper` APIs (matches `@nativescript/core/application/window-helper`)
 * ============================================================================ */

function getPositiveNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function getBoundsFromSize(size: any): { Width: number; Height: number } | null {
  const width = getPositiveNumber(size?.Width);
  const height = getPositiveNumber(size?.Height);
  if (width === null || height === null) {
    return null;
  }
  return { Width: width, Height: height };
}

let _ownedWindow: any = getWinGlobals()['__nsOwnedWindow'] ?? null;
let _primaryWindow: any = null;
let _activeNativeWindow: WindowsNativeWindow | null = null;
let _cachedScale: number | null = null;
let _scaleWatchWired = false;
let _scaleWatchGeneration = 0;

function resolveCurrentWindow(): any {
  return _primaryWindow || _ownedWindow || getWinGlobals()['__nsOwnedWindow'] || null;
}

function resetScaleWatch(): void {
  _cachedScale = null;
  _scaleWatchWired = false;
  _scaleWatchGeneration++;
}

export function getActiveNativeWindow(): WindowsNativeWindow | null {
  return _activeNativeWindow;
}

export function setActiveNativeWindow(win: WindowsNativeWindow | null): void {
  _activeNativeWindow = win;
}

export function findCurrentWindow(): any {
  return resolveCurrentWindow();
}

export function getCurrentWindow(): any {
  const found = resolveCurrentWindow();
  if (found) {
    return found;
  }
  try {
    const WindowCtor = getWinGlobals()['Microsoft']?.UI?.Xaml?.Window;
    if (typeof WindowCtor === 'function') {
      _ownedWindow = new WindowCtor();
      getWinGlobals()['__nsOwnedWindow'] = _ownedWindow;
    }
  } catch {
    _ownedWindow = null;
  }
  return _ownedWindow;
}

export function setPrimaryWindow(window: any): void {
  if (_primaryWindow === window) {
    return;
  }
  _primaryWindow = window ?? null;
  resetScaleWatch();
}

export function releaseWindow(window: any): void {
  if (_primaryWindow === window) {
    _primaryWindow = null;
    resetScaleWatch();
  }
  if (_ownedWindow === window) {
    _ownedWindow = null;
    getWinGlobals()['__nsOwnedWindow'] = null;
  }
}

export function getCurrentWindowContent(): any {
  return resolveCurrentWindow()?.Content ?? null;
}

export function getActiveWindowContent(): any {
  return (_activeNativeWindow?.windows?.window ?? resolveCurrentWindow())?.Content ?? null;
}

export function getWindowBounds(
  xamlWindow?: any,
  preferredElement?: any,
): { Width: number; Height: number } | null {
  const windowBounds = getBoundsFromSize(xamlWindow?.Bounds);
  if (windowBounds) {
    return windowBounds;
  }
  const content = xamlWindow?.Content ?? preferredElement;
  const contentXamlRootBounds = getBoundsFromSize(content?.XamlRoot?.Size);
  if (contentXamlRootBounds) {
    return contentXamlRootBounds;
  }
  const xamlRootBounds = getBoundsFromSize(preferredElement?.XamlRoot?.Size);
  if (xamlRootBounds) {
    return xamlRootBounds;
  }
  const measured = content ?? xamlWindow?.Content;
  const width = getPositiveNumber(measured?.ActualWidth ?? measured?.Width);
  const height = getPositiveNumber(measured?.ActualHeight ?? measured?.Height);
  if (width === null || height === null) {
    return null;
  }
  return { Width: width, Height: height };
}

export function getCurrentWindowBounds(
  preferredElement?: any,
): { Width: number; Height: number } | null {
  return getWindowBounds(resolveCurrentWindow(), preferredElement);
}

export function getActiveWindowBounds(): { Width: number; Height: number } | null {
  return getWindowBounds(_activeNativeWindow?.windows?.window ?? resolveCurrentWindow());
}

export function invalidateWindowScaleCache(): void {
  _cachedScale = null;
}

export function onPrimaryWindowContentChanged(): void {
  resetScaleWatch();
}

function ensureScaleWatch(xamlRoot: any): boolean {
  if (_scaleWatchWired) {
    return true;
  }
  const g = getWinGlobals();
  const NSWinRT = g['NSWinRT'];
  if (!NSWinRT || typeof NSWinRT.asDelegate !== 'function') {
    return false;
  }
  const generation = _scaleWatchGeneration;
  try {
    const del = NSWinRT.asDelegate(
      'Windows.Foundation.TypedEventHandler`2<Microsoft.UI.Xaml.XamlRoot,Microsoft.UI.Xaml.XamlRootChangedEventArgs>',
      (sender: any) => {
        if (generation !== _scaleWatchGeneration) {
          return;
        }
        const s = sender?.RasterizationScale;
        _cachedScale = typeof s === 'number' && Number.isFinite(s) && s > 0 ? s : null;
      },
    );
    xamlRoot.Changed = del;
    _scaleWatchWired = true;
    return true;
  } catch {
    return false;
  }
}

export function getCurrentWindowScale(preferredElement?: any): number {
  if (_cachedScale !== null) {
    return _cachedScale;
  }
  const window = resolveCurrentWindow();
  const content = window?.Content ?? preferredElement;
  const xamlRoot = content?.XamlRoot;
  const scale = xamlRoot?.RasterizationScale;
  if (typeof scale === 'number' && Number.isFinite(scale) && scale > 0) {
    if (xamlRoot && ensureScaleWatch(xamlRoot)) {
      _cachedScale = scale;
    }
    return scale;
  }
  return 1;
}

export function applyDefaultWindowTitle(window: any, fallbackTitle = ''): void {
  if (!window) return;
  let title = '';
  try {
    title = getWinGlobals()['Windows']?.ApplicationModel?.Package?.Current?.DisplayName || '';
  } catch {
    // Unpackaged apps have no Package.Current
  }
  if (!title && fallbackTitle) {
    title = fallbackTitle;
  }
  if (title) {
    try {
      window.Title = title;
    } catch {
      // ignore
    }
  }
}

export function setWindowTitleBarAppearance(
  window: any,
  appearance: 'light' | 'dark',
): boolean {
  const bar = window?.AppWindow?.TitleBar;
  if (!bar) {
    return false;
  }
  try {
    const TitleBarTheme = getWinGlobals()['Microsoft']?.UI?.Windowing?.TitleBarTheme;
    if (TitleBarTheme?.Dark !== undefined) {
      bar.PreferredTheme = appearance === 'dark' ? TitleBarTheme.Dark : TitleBarTheme.Light;
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function getWindowSystemAppearance(window?: any): 'light' | 'dark' | null {
  try {
    const g = getWinGlobals();
    const Xaml = g['Microsoft']?.UI?.Xaml;
    const content = window?.Content;
    const actualTheme = content?.ActualTheme;
    const ElementTheme = Xaml?.ElementTheme;
    if (typeof actualTheme === 'number' && ElementTheme) {
      if (actualTheme === ElementTheme.Dark) return 'dark';
      if (actualTheme === ElementTheme.Light) return 'light';
    }
    const appTheme = Xaml?.Application?.Current?.RequestedTheme;
    const ApplicationTheme = Xaml?.ApplicationTheme;
    if (ApplicationTheme) {
      if (appTheme === ApplicationTheme.Dark) return 'dark';
      if (appTheme === ApplicationTheme.Light) return 'light';
    }
    const UISettings = g['Windows']?.UI?.ViewManagement?.UISettings;
    const UIColorType = g['Windows']?.UI?.ViewManagement?.UIColorType;
    if (typeof UISettings === 'function' && UIColorType) {
      const ui = new UISettings();
      const fg = ui.GetColorValue(UIColorType.Foreground);
      if (fg && typeof fg.R === 'number') {
        return fg.R > 128 ? 'dark' : 'light';
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export function getWindowLayoutDirection(window?: any): 'ltr' | 'rtl' | null {
  try {
    const content = window?.Content;
    const FlowDirection = getWinGlobals()['Microsoft']?.UI?.Xaml?.FlowDirection;
    if (!content || !FlowDirection) {
      return null;
    }
    return content.FlowDirection === FlowDirection.RightToLeft ? 'rtl' : 'ltr';
  } catch {
    return null;
  }
}

export function getWindowOrientation(window?: any): 'landscape' | 'portrait' | 'unknown' {
  const bounds = getWindowBounds(window);
  if (!bounds || bounds.Width === bounds.Height) {
    return 'unknown';
  }
  return bounds.Width >= bounds.Height ? 'landscape' : 'portrait';
}

export function getClientOriginOnScreen(xamlRoot?: any): { x: number; y: number } | null {
  if (!xamlRoot) {
    return null;
  }
  try {
    const g = getWinGlobals();
    let appWindow: any = null;
    try {
      const id = xamlRoot.ContentIslandEnvironment?.AppWindowId;
      appWindow = id ? g['Microsoft']?.UI?.Windowing?.AppWindow?.GetFromWindowId?.(id) : null;
    } catch {
      // ignore
    }
    appWindow ??= resolveCurrentWindow()?.AppWindow ?? null;
    if (!appWindow) return null;
    const position = appWindow.Position;
    const size = appWindow.Size;
    const client = appWindow.ClientSize;
    const border = Math.max(0, (size.Width - client.Width) / 2);
    const top = Math.max(0, size.Height - client.Height - border);
    const scale = getCurrentWindowScale();
    return { x: (position.X + border) / scale, y: (position.Y + top) / scale };
  } catch {
    return null;
  }
}

/**
 * Lightweight `NativeWindow` wrapper for WinUI 3 (`Microsoft.UI.Xaml.Window`),
 * exposing `.windows.window` as expected by `view.getNativeWindow()?.windows?.window`.
 */
export class WindowsNativeWindow extends Observable {
  readonly id: string;
  readonly isPrimary: boolean;
  rootView: unknown = undefined;
  private _window: any;

  constructor(window: any, id = 'primary', isPrimary = true) {
    super();
    this._window = window;
    this.id = id;
    this.isPrimary = isPrimary;
  }

  get windows(): { readonly window: any } | undefined {
    return this._window ? { window: this._window } : undefined;
  }

  orientation(): 'landscape' | 'portrait' | 'unknown' {
    return getWindowOrientation(this._window);
  }

  systemAppearance(): 'light' | 'dark' | null {
    return getWindowSystemAppearance(this._window);
  }

  layoutDirection(): 'ltr' | 'rtl' | null {
    return getWindowLayoutDirection(this._window);
  }

  close(): void {
    if (!this.isPrimary) {
      this._window?.Close?.();
    }
  }
}

/* ============================================================================
 * Linux GTK layout compatibility stubs (required by `@triniwiz/nativescript-masonkit`
 * static imports on non-Linux bundles)
 * ============================================================================ */

export function ensureGtk(): null {
  return null;
}

export function viewForWidget(_widget?: unknown): undefined {
  return undefined;
}

registerViewWinUIHooks({
  isWindowsWinUIRuntime,
  getActiveNativeWindow,
  createWinUIGrid,
  isWinUIPanel,
  attachWinUIChild,
  detachWinUIChild,
});
