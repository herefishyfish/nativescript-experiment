import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  effect,
  inject,
  input,
  output,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { NS_HOST_CONTEXT, type NsAngularNode } from '@nativescript/angular';
import { WebViewController, type WebViewLoadError } from '@ns-experiment/core';
import { applyPropToKernel } from '@ns-experiment/host';
import {
  WidgetOpcode,
  appendChild,
  destroyNode,
  getActiveWireRegistry,
  removeChild,
} from '@ns-experiment/kernel';

/**
 * Angular wrapper over real native Android `android.webkit.WebView`
 * (`"ns/WebView"` / `WebViewController` / `NsWebViewWidgetPlugin`).
 */
@Component({
  selector: 'ns-web-view',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0; width: 100%;',
  },
  template: '',
})
export class NsWebViewComponent implements OnInit, OnDestroy {
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private readonly elementRef = inject<ElementRef<NsAngularNode>>(ElementRef);

  readonly src = input<string>('');
  readonly html = input<string>('');
  readonly javascriptEnabled = input<boolean>(true);

  readonly loadStarted = output<string>();
  readonly loadFinished = output<string>();
  readonly loadError = output<WebViewLoadError>();

  private controller: WebViewController | null = null;

  get widgetNodeId(): number | null {
    return this.controller ? Number(this.controller.nodeId) : null;
  }

  constructor() {
    effect(() => {
      const ctrl = this.controller;
      if (!ctrl) return;
      ctrl.setJavascriptEnabled(this.javascriptEnabled());
      const nextSrc = this.src();
      const nextHtml = this.html();
      if (nextSrc) {
        ctrl.setSrc(nextSrc);
      } else if (nextHtml) {
        ctrl.setHtml(nextHtml);
      }
      this.host?.kernel.flush();
    });
  }

  ngOnInit(): void {
    const parentNode = this.elementRef.nativeElement;
    if (!this.host || !parentNode) return;
    const reg = getActiveWireRegistry();
    if (
      this.host.platform !== 'android' &&
      (!reg || !Object.prototype.hasOwnProperty.call(reg.widgets, 'ns/WebView'))
    ) {
      this.loadFinished.emit(this.src() || 'about:blank');
      return;
    }

    this.controller = new WebViewController(this.host.kernel, {
      src: this.src() || undefined,
      html: !this.src() && this.html() ? this.html() : undefined,
      javascriptEnabled: this.javascriptEnabled(),
      registerNodeValueListener: (nodeId, cb) =>
        this.host!.registerNodeValueListener(nodeId, cb),
      onLoadStarted: (url) => {
        this.loadStarted.emit(url);
        this.host?.appRef?.tick();
      },
      onLoadFinished: (url) => {
        this.loadFinished.emit(url);
        this.host?.appRef?.tick();
      },
      onLoadError: (err) => {
        this.loadError.emit(err);
        this.host?.appRef?.tick();
      },
    });

    const styles: ReadonlyArray<readonly [string, string | number]> = [
      ['width', '100%'],
      ['height', '100%'],
      ['flexGrow', 1],
    ];
    for (const [k, v] of styles) {
      applyPropToKernel(this.host.kernel, this.controller.nodeId, WidgetOpcode.DYNAMIC, k, v);
    }
    appendChild(this.host.kernel, parentNode.id, this.controller.nodeId);
    this.host.kernel.flush();
  }

  goBack(): void {
    this.controller?.goBack();
    this.host?.kernel.flush();
  }

  goForward(): void {
    this.controller?.goForward();
    this.host?.kernel.flush();
  }

  reload(): void {
    this.controller?.reload();
    this.host?.kernel.flush();
  }

  ngOnDestroy(): void {
    if (this.controller && this.host) {
      const id = this.controller.nodeId;
      const parent = this.elementRef.nativeElement;
      this.controller.dispose();
      this.controller = null;
      if (parent && !parent.destroyed) {
        removeChild(this.host.kernel, parent.id, id);
      }
      destroyNode(this.host.kernel, id);
      this.host.kernel.flush();
    }
  }
}
