import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  effect,
  inject,
  input,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { NS_HOST_CONTEXT, type NsAngularNode } from '@nativescript/angular';
import { ActivityIndicatorController } from '@ns-experiment/core';
import { applyPropToKernel } from '@ns-experiment/host';
import {
  WidgetOpcode,
  appendChild,
  destroyNode,
  getActiveWireRegistry,
  removeChild,
} from '@ns-experiment/kernel';

/**
 * Angular wrapper over native Android indeterminate `"ns/ActivityIndicator"`
 * (`ActivityIndicatorController` / `NsProgressWidgetPlugin`).
 */
@Component({
  selector: 'ns-activity-indicator',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; align-items: center; justify-content: center; width: 22; height: 22; flex-shrink: 0;',
  },
  template: '',
})
export class NsActivityIndicatorComponent implements OnInit, OnDestroy {
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private readonly elementRef = inject<ElementRef<NsAngularNode>>(ElementRef);

  readonly busy = input<boolean>(true);
  readonly color = input<string>('#58A6FF');

  private controller: ActivityIndicatorController | null = null;

  constructor() {
    effect(() => {
      const ctrl = this.controller;
      if (!ctrl) return;
      ctrl.setBusy(this.busy());
      ctrl.setColor(this.color());
      this.host?.kernel.flush();
    });
  }

  ngOnInit(): void {
    const parentNode = this.elementRef.nativeElement;
    if (!this.host || !parentNode) return;
    const reg = getActiveWireRegistry();
    if (
      this.host.platform !== 'android' &&
      (!reg || !Object.prototype.hasOwnProperty.call(reg.widgets, 'ns/ActivityIndicator'))
    ) {
      return;
    }

    this.controller = new ActivityIndicatorController(this.host.kernel, {
      busy: this.busy(),
      color: this.color(),
    });
    applyPropToKernel(this.host.kernel, this.controller.nodeId, WidgetOpcode.DYNAMIC, 'width', 20);
    applyPropToKernel(this.host.kernel, this.controller.nodeId, WidgetOpcode.DYNAMIC, 'height', 20);
    appendChild(this.host.kernel, parentNode.id, this.controller.nodeId);
    this.host.kernel.flush();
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
