import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  effect,
  forwardRef,
  inject,
  input,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { NG_VALUE_ACCESSOR, type ControlValueAccessor } from '@angular/forms';
import { NS_HOST_CONTEXT, type NsAngularNode } from '@nativescript/angular';
import { TextViewController } from '@ns-experiment/core';
import { applyPropToKernel } from '@ns-experiment/host';
import { WidgetOpcode, appendChild, destroyNode, removeChild } from '@ns-experiment/kernel';

/**
 * Angular 22 Reactive Forms `ControlValueAccessor` over real native Android multiline
 * `"ns/TextView"` (`TextViewController` / `NsTextViewWidgetPlugin`).
 */
@Component({
  selector: 'ns-text-view',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => NsTextViewComponent),
      multi: true,
    },
  ],
  host: {
    style:
      'display: flex; flex-direction: column; width: 100%; min-height: 96; overflow: hidden;',
  },
  template: '',
})
export class NsTextViewComponent implements ControlValueAccessor, OnInit, OnDestroy {
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private readonly elementRef = inject<ElementRef<NsAngularNode>>(ElementRef);

  readonly hint = input<string>('');
  readonly textColor = input<string>('#F0F6FC');
  readonly hintColor = input<string>('#8B949E');
  readonly backgroundColor = input<string>('#0D1117');
  readonly fontSize = input<number>(14);
  readonly minLines = input<number>(4);
  readonly maxLines = input<number>(8);
  readonly cornerRadius = input<number>(10);

  private controller: TextViewController | null = null;
  private pendingValue = '';
  private isDisabled = false;
  private onChange: (val: string) => void = () => {};
  private onTouched: () => void = () => {};
  private unsubHostValue: (() => void) | null = null;

  get widgetNodeId(): number | null {
    return this.controller ? Number(this.controller.nodeId) : null;
  }

  constructor() {
    effect(() => {
      const ctrl = this.controller;
      if (!ctrl) return;
      ctrl.setHint(this.hint());
      ctrl.setTextColor(this.textColor());
      ctrl.setHintColor(this.hintColor());
      ctrl.setBackgroundColor(this.backgroundColor());
      ctrl.setFontSize(this.fontSize());
      ctrl.setMinLines(this.minLines());
      ctrl.setMaxLines(this.maxLines());
      ctrl.setCornerRadius(this.cornerRadius());
      this.host?.kernel.flush();
    });
  }

  ngOnInit(): void {
    const parentNode = this.elementRef.nativeElement;
    if (!this.host || !parentNode) return;

    this.controller = new TextViewController(this.host.kernel, {
      text: this.pendingValue,
      hint: this.hint(),
      textColor: this.textColor(),
      hintColor: this.hintColor(),
      backgroundColor: this.backgroundColor(),
      fontSize: this.fontSize(),
      minLines: this.minLines(),
      maxLines: this.maxLines(),
      cornerRadius: this.cornerRadius(),
      editable: !this.isDisabled,
      registerNodeValueListener: (nodeId, cb) =>
        this.host!.registerNodeValueListener(nodeId, cb),
      onTextChange: (next) => {
        this.pendingValue = next;
        this.onChange(next);
        this.host?.appRef?.tick();
      },
      onFocusChange: (focused) => {
        if (!focused) {
          this.onTouched();
        }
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

    // Also accept direct textChange/blur dispatched onto the host element (test ergonomics)
    this.unsubHostValue = this.host.registerNodeValueListener(
      parentNode.id,
      (eventName, rawValue) => {
        if (eventName === 'textChange') {
          this.pendingValue = rawValue;
          this.controller?.setText(rawValue);
          this.onChange(rawValue);
          this.host?.appRef?.tick();
        } else if (eventName === 'blur') {
          this.onTouched();
          this.host?.appRef?.tick();
        }
      },
    );
  }

  writeValue(value: string | null | undefined): void {
    const next = value ?? '';
    this.pendingValue = next;
    this.controller?.setText(next);
    this.host?.kernel.flush();
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled = isDisabled;
    this.controller?.setEditable(!isDisabled);
    this.host?.kernel.flush();
  }

  ngOnDestroy(): void {
    this.unsubHostValue?.();
    this.unsubHostValue = null;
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
