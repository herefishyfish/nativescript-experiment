import {
  Directive,
  ElementRef,
  inject,
  output,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { NS_HOST_CONTEXT, type NsAngularNode } from '@nativescript/angular';
import {
  attachDoubleTap,
  attachLongPress,
  type GestureEvent,
} from '@ns-experiment/widget-gestures';

/**
 * Attaches real native Android `0xA8` `doubleTap` and `longPress` gesture recognizers
 * onto any NativeScript Angular host node via `@ns-experiment/widget-gestures`.
 */
@Directive({
  selector: '[nsIssueGestures]',
  standalone: true,
})
export class NsIssueGesturesDirective implements OnInit, OnDestroy {
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private readonly elementRef = inject<ElementRef<NsAngularNode>>(ElementRef);

  readonly nsDoubleTap = output<GestureEvent<number>>();
  readonly nsLongPress = output<GestureEvent<number>>();

  private unsubDoubleTap: (() => void) | null = null;
  private unsubLongPress: (() => void) | null = null;

  ngOnInit(): void {
    const node = this.elementRef.nativeElement;
    if (!this.host || !node || node.destroyed) return;

    this.unsubDoubleTap = attachDoubleTap(this.host, node.id, (ev) => {
      this.nsDoubleTap.emit(ev);
      this.host?.appRef?.tick();
    });
    this.unsubLongPress = attachLongPress(this.host, node.id, (ev) => {
      this.nsLongPress.emit(ev);
      this.host?.appRef?.tick();
    });
    this.host.kernel.flush();
  }

  ngOnDestroy(): void {
    this.unsubDoubleTap?.();
    this.unsubDoubleTap = null;
    this.unsubLongPress?.();
    this.unsubLongPress = null;
  }
}
