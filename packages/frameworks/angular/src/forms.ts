import {
  ElementRef,
  Renderer2,
  forwardRef,
  inject,
  ɵɵProvidersFeature,
  ɵɵdefineDirective,
  ɵɵlistener,
  type Type,
  type ɵɵDirectiveDeclaration,
  type ɵɵFactoryDeclaration,
} from '@angular/core';
import { NG_VALUE_ACCESSOR, type ControlValueAccessor } from '@angular/forms';
import {
  extractBooleanValue,
  extractNumberValue,
  extractTextValue,
} from '@ns-experiment/host';

interface NsValueAccessorConfig<T> {
  readonly prop: string;
  readonly event: string;
  readonly disabledProp: 'editable' | 'enabled';
  readonly normalize: (value: unknown) => T | null;
  readonly parse: (event: unknown) => T | null;
  readonly touchOnChange?: boolean;
  readonly trackFocusClass?: boolean;
}

abstract class NsBaseValueAccessor<T> implements ControlValueAccessor {
  private readonly el = inject(ElementRef);
  private readonly renderer = inject(Renderer2);
  private onChange: (value: T) => void = () => {};
  private onTouched: () => void = () => {};
  private isDisabled = false;

  constructor(private readonly config: NsValueAccessorConfig<T>) {}

  writeValue(value: unknown): void {
    const normalized = this.config.normalize(value);
    if (normalized !== null) {
      this.renderer.setProperty(this.el.nativeElement, this.config.prop, normalized);
    }
  }

  registerOnChange(fn: (value: T) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled = isDisabled;
    this.renderer.setProperty(this.el.nativeElement, this.config.disabledProp, !isDisabled);
    if (isDisabled) {
      this.renderer.addClass(this.el.nativeElement, 'ns-disabled');
    } else {
      this.renderer.removeClass(this.el.nativeElement, 'ns-disabled');
    }
  }

  handleChange(event: unknown): void {
    if (this.isDisabled) return;
    const parsed = this.config.parse(event);
    if (parsed !== null) {
      this.onChange(parsed);
      if (this.config.touchOnChange) {
        this.onTouched();
      }
    }
  }

  handleFocus(): void {
    if (this.isDisabled || !this.config.trackFocusClass) return;
    this.renderer.addClass(this.el.nativeElement, 'ns-focused');
  }

  handleBlur(): void {
    if (this.config.trackFocusClass) {
      this.renderer.removeClass(this.el.nativeElement, 'ns-focused');
    }
    this.onTouched();
  }
}

function makeSelectors(tags: readonly string[]): string[][] {
  const attrs = ['formControlName', 'formControl', 'ngModel'] as const;
  const out: string[][] = [];
  for (const tag of tags) {
    for (const attr of attrs) {
      out.push([tag, attr, '']);
    }
  }
  return out;
}

function defineValueAccessorDir<
  T extends {
    handleChange(event: unknown): void;
    handleFocus(): void;
    handleBlur(): void;
  },
>(
  type: Type<T>,
  tags: readonly string[],
  event: string,
  listenFocus = false,
) {
  return ɵɵdefineDirective({
    type,
    selectors: makeSelectors(tags),
    features: [
      ɵɵProvidersFeature([
        {
          provide: NG_VALUE_ACCESSOR,
          useExisting: forwardRef(() => type),
          multi: true,
        },
      ]),
    ],
    hostBindings: (rf: number, ctx: T) => {
      if (rf & 1) {
        ɵɵlistener(event, ($event: unknown) => ctx.handleChange($event));
        if (listenFocus) {
          ɵɵlistener('focus', () => ctx.handleFocus());
        }
        ɵɵlistener('blur', () => ctx.handleBlur());
      }
    },
    standalone: true,
  });
}

/**
 * Angular `ControlValueAccessor` for native `<TextField>` (`0xA4` EditText).
 *
 * Bridges Reactive Forms (`formControlName`, `[formControl]`) and template-driven
 * `[(ngModel)]` directly onto NativeScript Next `text` / `editable` widget props and
 * `textChange` / `focus` / `blur` events with zero DOM dependency.
 */
export class NsTextFieldValueAccessor extends NsBaseValueAccessor<string> {
  constructor() {
    super({
      prop: 'text',
      event: 'textChange',
      disabledProp: 'editable',
      normalize: (value) => (value === null || value === undefined ? '' : String(value)),
      parse: extractTextValue,
      touchOnChange: false,
      trackFocusClass: true,
    });
  }

  handleTextChange(event: unknown): void {
    this.handleChange(event);
  }

  static ɵfac: ɵɵFactoryDeclaration<NsTextFieldValueAccessor, never> = () =>
    new NsTextFieldValueAccessor();

  static ɵdir: ɵɵDirectiveDeclaration<
    NsTextFieldValueAccessor,
    'TextField[formControlName],TextField[formControl],TextField[ngModel],textfield[formControlName],textfield[formControl],textfield[ngModel],text-field[formControlName],text-field[formControl],text-field[ngModel]',
    never,
    {},
    {},
    never,
    never,
    true,
    never
  > = defineValueAccessorDir(
    NsTextFieldValueAccessor,
    ['TextField', 'textfield', 'text-field'],
    'textChange',
    true,
  );
}

/**
 * Angular `ControlValueAccessor` for native `<Switch>` (`0xAB` SwitchCompat).
 */
export class NsSwitchValueAccessor extends NsBaseValueAccessor<boolean> {
  constructor() {
    super({
      prop: 'checked',
      event: 'checkedChange',
      disabledProp: 'enabled',
      normalize: (value) => Boolean(value),
      parse: extractBooleanValue,
      touchOnChange: true,
    });
  }

  handleCheckedChange(event: unknown): void {
    this.handleChange(event);
  }

  static ɵfac: ɵɵFactoryDeclaration<NsSwitchValueAccessor, never> = () =>
    new NsSwitchValueAccessor();

  static ɵdir: ɵɵDirectiveDeclaration<
    NsSwitchValueAccessor,
    'Switch[formControlName],Switch[formControl],Switch[ngModel],switch[formControlName],switch[formControl],switch[ngModel]',
    never,
    {},
    {},
    never,
    never,
    true,
    never
  > = defineValueAccessorDir(NsSwitchValueAccessor, ['Switch', 'switch'], 'checkedChange');
}

/**
 * Angular `ControlValueAccessor` for native `<Slider>` (`0xAC` SeekBar).
 */
export class NsSliderValueAccessor extends NsBaseValueAccessor<number> {
  constructor() {
    super({
      prop: 'value',
      event: 'valueChange',
      disabledProp: 'enabled',
      normalize: (value) => {
        const numeric =
          value === null || value === undefined || value === '' ? 0 : Number(value);
        return Number.isFinite(numeric) ? numeric : null;
      },
      parse: extractNumberValue,
      touchOnChange: true,
    });
  }

  handleValueChange(event: unknown): void {
    this.handleChange(event);
  }

  static ɵfac: ɵɵFactoryDeclaration<NsSliderValueAccessor, never> = () =>
    new NsSliderValueAccessor();

  static ɵdir: ɵɵDirectiveDeclaration<
    NsSliderValueAccessor,
    'Slider[formControlName],Slider[formControl],Slider[ngModel],slider[formControlName],slider[formControl],slider[ngModel]',
    never,
    {},
    {},
    never,
    never,
    true,
    never
  > = defineValueAccessorDir(NsSliderValueAccessor, ['Slider', 'slider'], 'valueChange');
}

/** Convenience array of all native form ControlValueAccessor standalone directives. */
export const NS_FORMS_DIRECTIVES = [
  NsTextFieldValueAccessor,
  NsSwitchValueAccessor,
  NsSliderValueAccessor,
] as const;
