import { colorToAndroidArgb } from '../layouts/index.js';
import { CoercibleProperty, CssProperty, Property, booleanConverter } from '../properties.js';
import {
  StandardSabOpcode,
  StandardWidgetProp,
  mapStandardSabKeyboardType,
  mapStandardSabReturnKeyType,
  markSabBuiltin,
  type StandardSabSession,
} from '../sab-android.js';
import { View, colorProperty } from '../view.js';
import { getAndroidGlobals, getAndroidXWidget } from './shared.js';
import { TextBase, textProperty } from './text-base.js';

/* ============================================================================
 * EditableTextBase, TextField, TextView
 * ============================================================================ */

export const hintProperty = new Property<EditableTextBase, string>({
  name: 'hint',
  defaultValue: '',
});

export const editableProperty = new Property<EditableTextBase, boolean>({
  name: 'editable',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export const keyboardTypeProperty = new Property<EditableTextBase, string | undefined>({
  name: 'keyboardType',
  defaultValue: undefined,
});

export const returnKeyTypeProperty = new Property<EditableTextBase, string | undefined>({
  name: 'returnKeyType',
  defaultValue: undefined,
});

export const updateTextTriggerProperty = new Property<EditableTextBase, string>({
  name: 'updateTextTrigger',
  defaultValue: 'textChanged',
});

export const autocapitalizationTypeProperty = new Property<EditableTextBase, string>({
  name: 'autocapitalizationType',
  defaultValue: 'sentences',
});

export const autocorrectProperty = new Property<EditableTextBase, boolean | undefined>({
  name: 'autocorrect',
  defaultValue: undefined,
  valueConverter: booleanConverter,
});

export const maxLengthProperty = new Property<EditableTextBase, number>({
  name: 'maxLength',
  defaultValue: Number.POSITIVE_INFINITY,
  valueConverter: (v) => Number.parseInt(v, 10),
});

export const placeholderColorProperty = new CssProperty<
  EditableTextBase,
  string | number | undefined
>({
  name: 'placeholderColor',
  cssName: 'placeholder-color',
  defaultValue: undefined,
});

export class EditableTextBase extends TextBase {
  static readonly blurEvent = 'blur';
  static readonly focusEvent = 'focus';
  static readonly textChangeEvent = 'textChange';

  declare hint: string;
  declare editable: boolean;
  declare keyboardType: string | undefined;
  declare returnKeyType: string | undefined;
  declare updateTextTrigger: string;
  declare autocapitalizationType: string;
  declare autocorrect: boolean | undefined;
  declare maxLength: number;
  declare placeholderColor: string | number | undefined;

  private _selectionStart = 0;
  private _selectionStop = 0;
  private _inputType = 1;
  private _savedKeyListener: unknown = undefined;
  private _androidTextWatcher: unknown = undefined;
  private _isSyncingNativeText = false;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidGlobals()?.widget?.EditText;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeTextViewProtected as any;
    const g = globalThis as Record<string, any>;
    if (this.kernelHost === null && native) {
      if (typeof native.getKeyListener === 'function') {
        this._savedKeyListener = native.getKeyListener();
      }
      if (
        typeof native.addTextChangedListener === 'function' &&
        typeof g.android?.text?.TextWatcher === 'function'
      ) {
        const owner = this;
        this._androidTextWatcher = new g.android.text.TextWatcher({
          beforeTextChanged() {
            // no-op
          },
          onTextChanged() {
            // no-op
          },
          afterTextChanged(editable: any) {
            if (owner._isSyncingNativeText || owner._suspendNativeUpdatesCount > 0) return;
            const nextText = editable != null ? String(editable.toString()) : '';
            if (owner.text !== nextText) {
              owner._onNativeTextChange(nextText);
            }
          },
        });
        native.addTextChangedListener(this._androidTextWatcher);
      }
    }
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (!this._sabHosted) {
      session.registerEventTarget(nodeId, this);
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === EditableTextBase.textChangeEvent) {
      const nextText = value ?? '';
      if (this.text !== nextText) {
        this._onNativeTextChange(nextText);
      }
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  override disposeNativeView(): void {
    const native = this._nativeView as any;
    if (native && this._androidTextWatcher && typeof native.removeTextChangedListener === 'function') {
      native.removeTextChangedListener(this._androidTextWatcher);
    }
    this._androidTextWatcher = undefined;
    this._savedKeyListener = undefined;
    super.disposeNativeView();
  }

  focus(): boolean {
    const native = this.nativeTextViewProtected as { requestFocus?: () => boolean } | undefined;
    if (native && typeof native.requestFocus === 'function') {
      return Boolean(native.requestFocus());
    }
    return false;
  }

  dismissSoftInput(): void {
    const native = this.nativeTextViewProtected as { clearFocus?: () => void } | undefined;
    native?.clearFocus?.();
  }

  setSelection(start: number, stop?: number): void {
    this._selectionStart = start;
    this._selectionStop = stop ?? start;
    const native = this.nativeTextViewProtected as
      | { setSelection?: (s: number, e?: number) => void }
      | undefined;
    if (native && typeof native.setSelection === 'function') {
      if (stop !== undefined) {
        native.setSelection(start, stop);
      } else {
        native.setSelection(start);
      }
    }
  }

  get selectionStart(): number {
    return this._selectionStart;
  }

  get selectionStop(): number {
    return this._selectionStop;
  }

  _setInputType(inputType: number): void {
    this._inputType = inputType;
    const native = this.nativeTextViewProtected as { setInputType?: (t: number) => void } | undefined;
    native?.setInputType?.(inputType);
  }

  get _currentInputType(): number {
    return this._inputType;
  }

  _onNativeTextChange(text: string): void {
    textProperty.nativeValueChange(this, text);
  }

  [textProperty.setNative](value: string): void {
    this._isSyncingNativeText = true;
    try {
      super[textProperty.setNative](value);
    } finally {
      this._isSyncingNativeText = false;
    }
  }

  [hintProperty.setNative](value: string): void {
    const str = value === null || value === undefined ? '' : String(value);
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetStr(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.TEXT_FIELD,
        StandardWidgetProp.HINT,
        str,
      );
      return;
    }
    const native = this.nativeTextViewProtected as { setHint?: (h: string) => void } | undefined;
    native?.setHint?.(str);
  }

  [editableProperty.setNative](value: boolean): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.TEXT_FIELD,
        StandardWidgetProp.EDITABLE,
        value ? 1 : 0,
      );
      return;
    }
    const native = this.nativeTextViewProtected as
      | {
          setKeyListener?: (kl: unknown) => void;
          getKeyListener?: () => unknown;
          setFocusable?: (v: boolean) => void;
          setFocusableInTouchMode?: (v: boolean) => void;
        }
      | undefined;
    if (!native) return;
    if (typeof native.setKeyListener === 'function') {
      if (value) {
        if (this._savedKeyListener) {
          native.setKeyListener(this._savedKeyListener);
        }
      } else {
        if (!this._savedKeyListener && typeof native.getKeyListener === 'function') {
          this._savedKeyListener = native.getKeyListener();
        }
        native.setKeyListener(null);
      }
    }
    native.setFocusable?.(value);
    native.setFocusableInTouchMode?.(value);
  }

  [keyboardTypeProperty.setNative](value: string | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.TEXT_FIELD,
        StandardWidgetProp.KEYBOARD_TYPE,
        mapStandardSabKeyboardType(value),
      );
    }
  }

  [returnKeyTypeProperty.setNative](value: string | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.TEXT_FIELD,
        StandardWidgetProp.RETURN_KEY_TYPE,
        mapStandardSabReturnKeyType(value),
      );
    }
  }

  [maxLengthProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      const limit = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.TEXT_FIELD,
        StandardWidgetProp.MAX_LENGTH,
        limit,
      );
    }
  }

  [placeholderColorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          this._standardSabOpcode || StandardSabOpcode.TEXT_FIELD,
          StandardWidgetProp.HINT_COLOR,
          colorToAndroidArgb(value),
        );
      }
      return;
    }
    const native = this.nativeTextViewProtected as { setHintTextColor?: (c: number) => void } | undefined;
    if (native && typeof native.setHintTextColor === 'function' && value !== undefined) {
      native.setHintTextColor(colorToAndroidArgb(value));
    }
  }
}

hintProperty.register(EditableTextBase);
editableProperty.register(EditableTextBase);
keyboardTypeProperty.register(EditableTextBase);
returnKeyTypeProperty.register(EditableTextBase);
updateTextTriggerProperty.register(EditableTextBase);
autocapitalizationTypeProperty.register(EditableTextBase);
autocorrectProperty.register(EditableTextBase);
maxLengthProperty.register(EditableTextBase);
placeholderColorProperty.register(EditableTextBase);
markSabBuiltin(EditableTextBase.prototype.createNativeView);
markSabBuiltin(EditableTextBase.prototype.initNativeView);

export const secureProperty = new Property<TextField, boolean>({
  name: 'secure',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const closeOnReturnProperty = new Property<TextField, boolean>({
  name: 'closeOnReturn',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export class TextField extends EditableTextBase {
  static readonly returnPressEvent = 'returnPress';

  declare secure: boolean;
  declare closeOnReturn: boolean;
  secureWithoutAutofill = false;
  private _androidEditorActionListener: unknown = undefined;

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeTextViewProtected as any;
    const g = globalThis as Record<string, any>;
    native?.setSingleLine?.(true);
    if (
      this.kernelHost === null &&
      native &&
      typeof native.setOnEditorActionListener === 'function' &&
      typeof g.android?.widget?.TextView?.OnEditorActionListener === 'function'
    ) {
      const owner = this;
      this._androidEditorActionListener = new g.android.widget.TextView.OnEditorActionListener({
        onEditorAction(_textView: any, actionId: number): boolean {
          const EditorInfo = g.android?.view?.inputmethod?.EditorInfo;
          const id = Number(actionId);
          const isImeAction =
            id === (EditorInfo?.IME_ACTION_DONE ?? 6) ||
            id === (EditorInfo?.IME_ACTION_NEXT ?? 5) ||
            id === (EditorInfo?.IME_ACTION_PREVIOUS ?? 7) ||
            id === (EditorInfo?.IME_ACTION_GO ?? 2) ||
            id === (EditorInfo?.IME_ACTION_SEARCH ?? 3) ||
            id === (EditorInfo?.IME_ACTION_SEND ?? 4) ||
            id === (EditorInfo?.IME_NULL ?? 0);
          if (isImeAction) {
            owner._emitReturnPress();
          }
          // Return false so Android EditText still performs default IME focus movement (NEXT/PREVIOUS)
          return false;
        },
      });
      native.setOnEditorActionListener(this._androidEditorActionListener);
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === TextField.returnPressEvent) {
      this._emitReturnPress();
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  override disposeNativeView(): void {
    const native = this._nativeView as any;
    if (native && typeof native.setOnEditorActionListener === 'function') {
      native.setOnEditorActionListener(null);
    }
    this._androidEditorActionListener = undefined;
    super.disposeNativeView();
  }

  [secureProperty.setNative](value: boolean): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.TEXT_FIELD,
        StandardWidgetProp.SECURE,
        value ? 1 : 0,
      );
      return;
    }
    // Android InputType: TYPE_CLASS_TEXT (0x1) | TYPE_TEXT_VARIATION_PASSWORD (0x80) = 0x81
    this._setInputType(value ? 0x81 : 0x01);
  }

  _emitReturnPress(): void {
    this.notify({
      eventName: TextField.returnPressEvent,
      object: this,
    });
  }
}

secureProperty.register(TextField);
closeOnReturnProperty.register(TextField);
(TextField.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.TEXT_FIELD;
markSabBuiltin(TextField.prototype.initNativeView);

export class TextView extends EditableTextBase {
  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeTextViewProtected as { setSingleLine?: (v: boolean) => void } | undefined;
    native?.setSingleLine?.(false);
  }
}

(TextView.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.TEXT_VIEW;
markSabBuiltin(TextView.prototype.initNativeView);

/* ============================================================================
 * Switch
 * ============================================================================ */

export const checkedProperty = new Property<Switch, boolean>({
  name: 'checked',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const offBackgroundColorProperty = new CssProperty<Switch, string | number | undefined>({
  name: 'offBackgroundColor',
  cssName: 'off-background-color',
  defaultValue: undefined,
});

export class Switch extends View {
  static readonly checkedChangeEvent = 'checkedChange';

  declare checked: boolean;
  declare offBackgroundColor: string | number | undefined;

  private _suppressNativeChecked = false;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const SwitchCompatCtor = getAndroidXWidget()?.SwitchCompat;
      if (typeof SwitchCompatCtor === 'function') {
        return new SwitchCompatCtor(this._context);
      }
      const SwitchCtor = getAndroidGlobals()?.widget?.Switch;
      if (typeof SwitchCtor === 'function') {
        return new SwitchCtor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeViewProtected as
      | {
          setOnCheckedChangeListener?: (listener: unknown) => void;
          setChecked?: (v: boolean) => void;
        }
      | undefined;
    if (native && typeof native.setOnCheckedChangeListener === 'function') {
      const ListenerCtor = getAndroidGlobals()?.widget?.CompoundButton?.OnCheckedChangeListener;
      const impl = {
        onCheckedChanged: (_view: unknown, isChecked: boolean) => {
          if (!this._suppressNativeChecked) {
            this._onNativeCheckedChange(Boolean(isChecked));
          }
        },
      };
      native.setOnCheckedChangeListener(
        typeof ListenerCtor === 'function' ? new ListenerCtor(impl) : impl,
      );
    }
    if (native && typeof native.setChecked === 'function') {
      this._suppressNativeChecked = true;
      try {
        native.setChecked(Boolean(this.checked));
      } finally {
        this._suppressNativeChecked = false;
      }
    }
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (!this._sabHosted) {
      session.registerEventTarget(nodeId, this);
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === Switch.checkedChangeEvent) {
      this._onNativeCheckedChange(value === 'true' || value === '1');
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  _onNativeCheckedChange(isChecked: boolean): void {
    checkedProperty.nativeValueChange(this, isChecked);
  }

  [checkedProperty.getDefault](): boolean {
    return false;
  }

  [checkedProperty.setNative](value: boolean): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.SWITCH,
        StandardWidgetProp.CHECKED,
        value ? 1 : 0,
      );
      return;
    }
    const native = this.nativeViewProtected as { setChecked?: (v: boolean) => void } | undefined;
    if (native && typeof native.setChecked === 'function') {
      this._suppressNativeChecked = true;
      try {
        native.setChecked(value);
      } finally {
        this._suppressNativeChecked = false;
      }
    }
  }

  [offBackgroundColorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.SWITCH,
          StandardWidgetProp.OFF_BACKGROUND_COLOR,
          colorToAndroidArgb(value),
        );
      }
    }
  }

  [colorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.SWITCH,
          StandardWidgetProp.COLOR_TINT,
          colorToAndroidArgb(value),
        );
      }
    }
  }
}

checkedProperty.register(Switch);
offBackgroundColorProperty.register(Switch);
(Switch.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.SWITCH;
markSabBuiltin(Switch.prototype.createNativeView);
markSabBuiltin(Switch.prototype.initNativeView);

/* ============================================================================
 * Slider
 * ============================================================================ */

export const sliderValueProperty = new CoercibleProperty<Slider, number>({
  name: 'value',
  defaultValue: 0,
  coerceValue: (target, value) => {
    let clamped = Math.max(value, target.minValue);
    clamped = Math.min(clamped, target.maxValue);
    return clamped;
  },
  valueConverter: (v) => Number.parseFloat(v),
});

export const sliderMaxValueProperty = new CoercibleProperty<Slider, number>({
  name: 'maxValue',
  defaultValue: 100,
  coerceValue: (target, value) => {
    const minValue = target.minValue;
    return value < minValue ? minValue : value;
  },
  valueChanged: (target) => {
    sliderValueProperty.coerce(target);
  },
  valueConverter: (v) => Number.parseFloat(v),
});

export const sliderMinValueProperty = new Property<Slider, number>({
  name: 'minValue',
  defaultValue: 0,
  valueChanged: (target) => {
    sliderMaxValueProperty.coerce(target);
    sliderValueProperty.coerce(target);
  },
  valueConverter: (v) => Number.parseFloat(v),
});

export class Slider extends View {
  static readonly valueChangeEvent = 'valueChange';
  static readonly accessibilityIncrementEvent = 'accessibilityIncrement';
  static readonly accessibilityDecrementEvent = 'accessibilityDecrement';

  declare value: number;
  declare minValue: number;
  declare maxValue: number;

  private _suppressNativeProgress = false;
  private _lastNativeMaxRange = -1;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidGlobals()?.widget?.SeekBar;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeViewProtected as
      | { setOnSeekBarChangeListener?: (listener: unknown) => void }
      | undefined;
    if (native && typeof native.setOnSeekBarChangeListener === 'function') {
      const ListenerCtor = getAndroidGlobals()?.widget?.SeekBar?.OnSeekBarChangeListener;
      const impl = {
        onProgressChanged: (_seekBar: unknown, progress: number, _fromUser: boolean) => {
          if (!this._suppressNativeProgress) {
            this._onNativeProgressChange(progress);
          }
        },
        onStartTrackingTouch: () => {},
        onStopTrackingTouch: () => {},
      };
      native.setOnSeekBarChangeListener(
        typeof ListenerCtor === 'function' ? new ListenerCtor(impl) : impl,
      );
    }
    this._lastNativeMaxRange = -1;
    this._syncNativeSeekBar();
  }

  override disposeNativeView(): void {
    this._lastNativeMaxRange = -1;
    super.disposeNativeView();
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (!this._sabHosted) {
      session.registerEventTarget(nodeId, this);
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === Slider.valueChangeEvent) {
      const num = Number.parseFloat(value ?? '0');
      if (Number.isFinite(num)) {
        sliderValueProperty.nativeValueChange(this, num);
      }
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  _onNativeProgressChange(progress: number): void {
    sliderValueProperty.nativeValueChange(this, progress + this.minValue);
  }

  private _syncNativeSeekBar(): void {
    const native = this.nativeViewProtected as
      | { setMax?: (max: number) => void; setProgress?: (p: number) => void }
      | undefined;
    if (!native) return;
    const range = Math.max(0, this.maxValue - this.minValue);
    const progress = Math.max(0, this.value - this.minValue);
    this._suppressNativeProgress = true;
    try {
      if (range !== this._lastNativeMaxRange) {
        this._lastNativeMaxRange = range;
        native.setMax?.(range);
      }
      native.setProgress?.(progress);
    } finally {
      this._suppressNativeProgress = false;
    }
  }

  [sliderValueProperty.getDefault](): number {
    return 0;
  }

  [sliderMinValueProperty.getDefault](): number {
    return 0;
  }

  [sliderMaxValueProperty.getDefault](): number {
    return 100;
  }

  [sliderValueProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetF32(
        this._sabNodeId,
        StandardSabOpcode.SLIDER,
        StandardWidgetProp.SLIDER_VALUE,
        value,
      );
      return;
    }
    this._syncNativeSeekBar();
  }

  [sliderMinValueProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetF32(
        this._sabNodeId,
        StandardSabOpcode.SLIDER,
        StandardWidgetProp.SLIDER_MIN,
        value,
      );
      return;
    }
    this._syncNativeSeekBar();
  }

  [sliderMaxValueProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetF32(
        this._sabNodeId,
        StandardSabOpcode.SLIDER,
        StandardWidgetProp.SLIDER_MAX,
        value,
      );
      return;
    }
    this._syncNativeSeekBar();
  }

  [colorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.SLIDER,
          StandardWidgetProp.COLOR_TINT,
          colorToAndroidArgb(value),
        );
      }
    }
  }
}

sliderValueProperty.register(Slider);
sliderMinValueProperty.register(Slider);
sliderMaxValueProperty.register(Slider);
(Slider.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.SLIDER;
markSabBuiltin(Slider.prototype.createNativeView);
markSabBuiltin(Slider.prototype.initNativeView);
