import type { DynamicCommandTarget, NodeId } from '@ns-experiment/kernel';
import {
  createDynamicWidget,
  type CoreWidgetBaseOptions,
  type DynamicWidgetInstance,
} from './dynamic-widget.js';
import {
  BottomSheetWidget,
  WebViewWidget,
  registerActiveCoreWidget,
  unregisterActiveCoreWidget,
} from './widget-defs.js';

/* ============================================================================
 * 4. WebViewController ("ns/WebView")
 * ============================================================================ */

export interface WebViewLoadError {
  readonly url: string;
  readonly code: number;
  readonly message: string;
}

export interface WebViewOptions extends CoreWidgetBaseOptions {
  readonly src?: string | undefined;
  readonly html?: string | undefined;
  readonly javascriptEnabled?: boolean | undefined;
  readonly onLoadStarted?: ((url: string) => void) | undefined;
  readonly onLoadFinished?: ((url: string) => void) | undefined;
  readonly onLoadError?: ((error: WebViewLoadError) => void) | undefined;
}

export class WebViewController {
  readonly nodeId: NodeId;
  readonly headless: boolean;
  private readonly widget: DynamicWidgetInstance<typeof WebViewWidget.schema.props>;
  private readonly loadStartedListeners = new Set<(url: string) => void>();
  private readonly loadFinishedListeners = new Set<(url: string) => void>();
  private readonly loadErrorListeners = new Set<(error: WebViewLoadError) => void>();
  private currentSrc = '';
  private goBackSeq = 0;
  private goForwardSeq = 0;
  private reloadSeq = 0;
  private destroyed = false;

  constructor(
    producer?: DynamicCommandTarget | null,
    options: WebViewOptions = {},
  ) {
    this.widget = createDynamicWidget(producer, WebViewWidget, {
      ...options,
      onValueEvent: (eventName, rawValue) => {
        this.handleNativeEvent(eventName, rawValue);
      },
    });
    this.nodeId = this.widget.nodeId;
    this.headless = this.widget.headless;
    registerActiveCoreWidget(this.nodeId, this);

    if (options.onLoadStarted) this.loadStartedListeners.add(options.onLoadStarted);
    if (options.onLoadFinished) this.loadFinishedListeners.add(options.onLoadFinished);
    if (options.onLoadError) this.loadErrorListeners.add(options.onLoadError);

    if (options.javascriptEnabled !== undefined) {
      this.setJavascriptEnabled(options.javascriptEnabled);
    }
    if (options.src !== undefined) {
      this.setSrc(options.src);
    } else if (options.html !== undefined) {
      this.setHtml(options.html);
    }
  }

  get src(): string {
    return this.currentSrc;
  }

  setSrc(url: string): this {
    if (!this.destroyed) {
      this.currentSrc = url;
      this.widget.set('src', url);
    }
    return this;
  }

  setHtml(html: string): this {
    if (!this.destroyed) {
      this.currentSrc = '';
      this.widget.set('html', html);
    }
    return this;
  }

  setJavascriptEnabled(enabled: boolean): this {
    if (!this.destroyed) this.widget.set('javascriptEnabled', enabled);
    return this;
  }

  goBack(): this {
    if (!this.destroyed) this.widget.set('goBack', ++this.goBackSeq);
    return this;
  }

  goForward(): this {
    if (!this.destroyed) this.widget.set('goForward', ++this.goForwardSeq);
    return this;
  }

  reload(): this {
    if (!this.destroyed) this.widget.set('reload', ++this.reloadSeq);
    return this;
  }

  onLoadStarted(listener: (url: string) => void): () => void {
    this.loadStartedListeners.add(listener);
    return () => {
      this.loadStartedListeners.delete(listener);
    };
  }

  onLoadFinished(listener: (url: string) => void): () => void {
    this.loadFinishedListeners.add(listener);
    return () => {
      this.loadFinishedListeners.delete(listener);
    };
  }

  onLoadError(listener: (error: WebViewLoadError) => void): () => void {
    this.loadErrorListeners.add(listener);
    return () => {
      this.loadErrorListeners.delete(listener);
    };
  }

  handleNativeEvent(eventName: string, rawValue = ''): boolean {
    if (this.destroyed) return false;
    if (eventName === 'loadStarted') {
      if (rawValue) this.currentSrc = rawValue;
      for (const fn of [...this.loadStartedListeners]) fn(rawValue);
      return true;
    }
    if (eventName === 'loadFinished') {
      if (rawValue) this.currentSrc = rawValue;
      for (const fn of [...this.loadFinishedListeners]) fn(rawValue);
      return true;
    }
    if (eventName === 'loadError') {
      let parsed: WebViewLoadError;
      try {
        const obj = JSON.parse(rawValue) as Record<string, unknown>;
        parsed = {
          url: typeof obj['url'] === 'string' ? obj['url'] : '',
          code: typeof obj['code'] === 'number' ? obj['code'] : -1,
          message: typeof obj['message'] === 'string' ? obj['message'] : rawValue,
        };
      } catch {
        parsed = { url: this.currentSrc, code: -1, message: rawValue || 'WebView load error' };
      }
      for (const fn of [...this.loadErrorListeners]) fn(parsed);
      return true;
    }
    return false;
  }

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    unregisterActiveCoreWidget(this.nodeId);
    this.widget.dispose();
    this.loadStartedListeners.clear();
    this.loadFinishedListeners.clear();
    this.loadErrorListeners.clear();
  }
}

/* ============================================================================
 * 5. BottomSheetController ("ns/BottomSheet")
 * ============================================================================ */

export interface BottomSheetAction {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly icon?: string | undefined;
  readonly destructive?: boolean | undefined;
  readonly disabled?: boolean | undefined;
}

export type BottomSheetDismissReason = 'action' | 'cancel' | 'programmatic';

export interface BottomSheetPresentOptions {
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly actions?: readonly BottomSheetAction[] | undefined;
  readonly cancelText?: string | undefined;
  readonly backgroundColor?: number | string | undefined;
  readonly textColor?: number | string | undefined;
  readonly cancelable?: boolean | undefined;
}

export interface BottomSheetOptions extends CoreWidgetBaseOptions, BottomSheetPresentOptions {
  readonly open?: boolean | undefined;
  readonly onActionTap?: ((actionId: string) => void) | undefined;
  readonly onDismiss?: ((reason: BottomSheetDismissReason) => void) | undefined;
}

export class BottomSheetController {
  readonly nodeId: NodeId;
  readonly headless: boolean;
  private readonly widget: DynamicWidgetInstance<typeof BottomSheetWidget.schema.props>;
  private readonly actionListeners = new Set<(actionId: string) => void>();
  private readonly dismissListeners = new Set<(reason: BottomSheetDismissReason) => void>();
  private currentOpen = false;
  private destroyed = false;

  constructor(
    producer?: DynamicCommandTarget | null,
    options: BottomSheetOptions = {},
  ) {
    this.widget = createDynamicWidget(producer, BottomSheetWidget, {
      ...options,
      onValueEvent: (eventName, rawValue) => {
        this.handleNativeEvent(eventName, rawValue);
      },
    });
    this.nodeId = this.widget.nodeId;
    this.headless = this.widget.headless;
    registerActiveCoreWidget(this.nodeId, this);

    if (options.onActionTap) this.actionListeners.add(options.onActionTap);
    if (options.onDismiss) this.dismissListeners.add(options.onDismiss);

    this.applyContentOptions(options);
    if (options.open) {
      this.setOpen(true);
    }
  }

  get isOpen(): boolean {
    return this.currentOpen;
  }

  private applyContentOptions(options: BottomSheetPresentOptions): void {
    if (options.title !== undefined) this.setTitle(options.title);
    if (options.subtitle !== undefined) this.setSubtitle(options.subtitle);
    if (options.actions !== undefined) this.setActions(options.actions);
    if (options.cancelText !== undefined) this.setCancelText(options.cancelText);
    if (options.backgroundColor !== undefined) this.setBackgroundColor(options.backgroundColor);
    if (options.textColor !== undefined) this.setTextColor(options.textColor);
    if (options.cancelable !== undefined) this.setCancelable(options.cancelable);
  }

  setTitle(title: string): this {
    if (!this.destroyed) this.widget.set('title', title);
    return this;
  }

  setSubtitle(subtitle: string): this {
    if (!this.destroyed) this.widget.set('subtitle', subtitle);
    return this;
  }

  setActions(actions: readonly BottomSheetAction[]): this {
    if (!this.destroyed) this.widget.set('actionsJson', actions);
    return this;
  }

  setCancelText(text: string): this {
    if (!this.destroyed) this.widget.set('cancelText', text);
    return this;
  }

  setBackgroundColor(color: number | string): this {
    if (!this.destroyed) this.widget.set('backgroundColor', color);
    return this;
  }

  setTextColor(color: number | string): this {
    if (!this.destroyed) this.widget.set('textColor', color);
    return this;
  }

  setCancelable(cancelable: boolean): this {
    if (!this.destroyed) this.widget.set('cancelable', cancelable);
    return this;
  }

  setOpen(open: boolean): this {
    if (!this.destroyed) {
      this.currentOpen = Boolean(open);
      this.widget.set('open', this.currentOpen);
    }
    return this;
  }

  show(options?: BottomSheetPresentOptions): this {
    if (this.destroyed) return this;
    if (options) this.applyContentOptions(options);
    return this.setOpen(true);
  }

  hide(): this {
    return this.setOpen(false);
  }

  onActionTap(listener: (actionId: string) => void): () => void {
    this.actionListeners.add(listener);
    return () => {
      this.actionListeners.delete(listener);
    };
  }

  onDismiss(listener: (reason: BottomSheetDismissReason) => void): () => void {
    this.dismissListeners.add(listener);
    return () => {
      this.dismissListeners.delete(listener);
    };
  }

  handleNativeEvent(eventName: string, rawValue = ''): boolean {
    if (this.destroyed) return false;
    if (eventName === 'actionTap') {
      for (const fn of [...this.actionListeners]) fn(rawValue);
      return true;
    }
    if (eventName === 'dismiss') {
      this.currentOpen = false;
      const reason: BottomSheetDismissReason =
        rawValue === 'action' || rawValue === 'programmatic' ? rawValue : 'cancel';
      for (const fn of [...this.dismissListeners]) fn(reason);
      return true;
    }
    return false;
  }

  dispose(): void {
    if (this.destroyed) return;
    if (this.currentOpen) {
      this.widget.set('open', false);
      this.currentOpen = false;
    }
    this.destroyed = true;
    unregisterActiveCoreWidget(this.nodeId);
    this.widget.dispose();
    this.actionListeners.clear();
    this.dismissListeners.clear();
  }
}
