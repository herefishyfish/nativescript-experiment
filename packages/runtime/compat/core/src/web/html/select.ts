/**
 * Interactive `<select>`, `<option>`, and `<optgroup>` form control elements for Mason.
 */

import { CONTROL_BORDER, applyUaCss, controlStyle } from '../../css/ua-styles.js';
import { MasonView } from '../../mason.js';
import type { ViewBase } from '../../view/view-base.js';

function findParentSelect(node: ViewBase): MasonSelect | null {
  let cur: ViewBase | null = node.parent;
  while (cur) {
    if (cur instanceof MasonSelect) return cur;
    cur = cur.parent;
  }
  return null;
}

/** `<option>`: selectable choice belonging to a `<select>`. */
export class MasonOption extends MasonView {
  private _explicitValue: string | undefined;
  private _explicitLabel: string | undefined;
  private _disabled = false;
  defaultSelected = false;

  constructor() {
    super();
    this.role = 'option';
  }

  override get text(): string {
    return super.text;
  }

  override set text(value: string) {
    super.text = value;
    findParentSelect(this)?._onOptionsMutated();
  }

  get label(): string {
    return this._explicitLabel ?? this.textContent.trim();
  }

  set label(value: string) {
    this._explicitLabel = value == null ? undefined : String(value);
    findParentSelect(this)?._onOptionsMutated();
  }

  get value(): string {
    return this._explicitValue !== undefined ? this._explicitValue : this.textContent.trim();
  }

  set value(value: string) {
    this._explicitValue = value == null ? undefined : String(value);
    findParentSelect(this)?._onOptionsMutated();
  }

  get disabled(): boolean {
    return this._disabled || (this.parent instanceof MasonOptGroup && this.parent.disabled);
  }

  set disabled(value: boolean) {
    const next = Boolean(value);
    if (next === this._disabled) return;
    this._disabled = next;
    this.isEnabled = !next;
    this.ariaDisabled = next ? 'true' : null;
    findParentSelect(this)?._onOptionsMutated();
  }

  get selected(): boolean {
    const select = findParentSelect(this);
    if (!select) return this.defaultSelected;
    return select.selectedOptions.includes(this);
  }

  set selected(value: boolean) {
    const on = Boolean(value);
    const select = findParentSelect(this);
    if (!select) {
      this.defaultSelected = on;
      this.ariaSelected = on ? 'true' : 'false';
      return;
    }
    select._setOptionSelected(this, on);
  }

  get index(): number {
    const select = findParentSelect(this);
    if (!select) return -1;
    return select.options.indexOf(this);
  }
}
MasonOption.prototype.cssType = 'option';

/** `<optgroup>`: labeled group of `<option>` children inside `<select>`. */
export class MasonOptGroup extends MasonView {
  private _label = '';
  private _disabled = false;

  get label(): string {
    return this._label;
  }

  set label(value: string) {
    this._label = value == null ? '' : String(value);
    findParentSelect(this)?._onOptionsMutated();
  }

  get disabled(): boolean {
    return this._disabled;
  }

  set disabled(value: boolean) {
    this._disabled = Boolean(value);
    this.isEnabled = !this._disabled;
    findParentSelect(this)?._onOptionsMutated();
  }

  override addChild(view: ViewBase): void {
    super.addChild(view);
    findParentSelect(this)?._onOptionsMutated();
  }

  override removeChild(view: ViewBase): void {
    super.removeChild(view);
    findParentSelect(this)?._onOptionsMutated();
  }
}
MasonOptGroup.prototype.cssType = 'optgroup';

const SELECT_UA_STYLE = Object.freeze(
  controlStyle(4, 8, CONTROL_BORDER, 4, '#ffffff'),
);

/**
 * `<select>`: dropdown / picker form control with `value`, `selectedIndex`,
 * `options`, `selectedOptions`, `disabled`, and `'change'` event emission.
 */
export class MasonSelect extends MasonView {
  static readonly changeEvent = 'change';

  name = '';
  multiple = false;

  private _selectedOption: MasonOption | null | undefined = undefined;
  private _pendingValue: string | undefined = undefined;

  constructor() {
    super();
    applyUaCss(this, SELECT_UA_STYLE);
    this.role = 'combobox';
    this.tabIndex = 0;
  }

  get disabled(): boolean {
    return !this.isEnabled;
  }

  set disabled(value: boolean) {
    const next = Boolean(value);
    this.isEnabled = !next;
    this.ariaDisabled = next ? 'true' : null;
  }

  get options(): MasonOption[] {
    const list: MasonOption[] = [];
    for (let i = 0; i < this._children.length; i++) {
      const child = this._children[i];
      if (child instanceof MasonOption) {
        list.push(child);
      } else if (child instanceof MasonOptGroup) {
        for (let j = 0; j < child._children.length; j++) {
          const inner = child._children[j];
          if (inner instanceof MasonOption) {
            list.push(inner);
          }
        }
      }
    }
    return list;
  }

  get length(): number {
    return this.options.length;
  }

  get selectedIndex(): number {
    const opts = this.options;
    if (opts.length === 0) return -1;

    if (this._pendingValue !== undefined) {
      const idx = opts.findIndex((o) => o.value === this._pendingValue && !o.disabled);
      if (idx >= 0) {
        this._selectedOption = opts[idx]!;
        this._pendingValue = undefined;
        return idx;
      }
      return -1;
    }

    if (this._selectedOption === null) return -1;

    if (this._selectedOption !== undefined) {
      const idx = opts.indexOf(this._selectedOption);
      if (idx >= 0 && !this._selectedOption.disabled) {
        return idx;
      }
      this._selectedOption = undefined;
    }

    // Default: last option with `defaultSelected === true` (and not disabled), else first non-disabled option
    for (let i = opts.length - 1; i >= 0; i--) {
      if (opts[i]!.defaultSelected && !opts[i]!.disabled) {
        return i;
      }
    }
    return opts.findIndex((o) => !o.disabled);
  }

  set selectedIndex(index: number) {
    const opts = this.options;
    const prevIdx = this.selectedIndex;
    const prevVal = prevIdx >= 0 ? (opts[prevIdx]?.value ?? '') : '';

    const n = Math.trunc(Number(index));
    if (!Number.isFinite(n) || n < 0 || n >= opts.length) {
      this._selectedOption = null;
      this._pendingValue = undefined;
    } else {
      const candidate = opts[n]!;
      if (candidate.disabled) {
        return;
      }
      this._selectedOption = candidate;
      this._pendingValue = undefined;
    }

    this._syncOptionAriaStates();
    const nextIdx = this.selectedIndex;
    const nextVal = nextIdx >= 0 ? (opts[nextIdx]?.value ?? '') : '';
    if (nextIdx !== prevIdx || nextVal !== prevVal) {
      this._emitChange(nextIdx, nextVal);
    }
  }

  get selectedOptions(): MasonOption[] {
    const idx = this.selectedIndex;
    const opt = idx >= 0 ? this.options[idx] : undefined;
    return opt ? [opt] : [];
  }

  get value(): string {
    return this.selectedOptions[0]?.value ?? '';
  }

  set value(val: string) {
    const next = val == null ? '' : String(val);
    const opts = this.options;
    const prevIdx = this.selectedIndex;
    const prevVal = prevIdx >= 0 ? (opts[prevIdx]?.value ?? '') : '';

    const matchIdx = opts.findIndex((o) => o.value === next && !o.disabled);
    if (matchIdx >= 0) {
      this._selectedOption = opts[matchIdx]!;
      this._pendingValue = undefined;
    } else {
      this._selectedOption = undefined;
      this._pendingValue = next;
    }

    this._syncOptionAriaStates();
    const nextIdx = this.selectedIndex;
    const nextVal = nextIdx >= 0 ? (opts[nextIdx]?.value ?? '') : '';
    if (nextIdx !== prevIdx || nextVal !== prevVal) {
      this._emitChange(nextIdx, nextVal);
    }
  }

  /** Programmatically select an option by index or `MasonOption` reference, emitting `'change'`. */
  selectOption(optionOrIndex: MasonOption | number): boolean {
    const opts = this.options;
    const idx =
      typeof optionOrIndex === 'number' ? optionOrIndex : opts.indexOf(optionOrIndex);
    if (idx < 0 || idx >= opts.length || opts[idx]!.disabled) {
      return false;
    }
    this.selectedIndex = idx;
    return true;
  }

  override addChild(view: ViewBase): void {
    super.addChild(view);
    this._onOptionsMutated();
  }

  override insertChild(view: ViewBase, atIndex: number): void {
    super.insertChild(view, atIndex);
    this._onOptionsMutated();
  }

  override removeChild(view: ViewBase): void {
    if (view === this._selectedOption) {
      this._selectedOption = undefined;
    }
    super.removeChild(view);
    this._onOptionsMutated();
  }

  /** @internal */
  _setOptionSelected(option: MasonOption, on: boolean): void {
    if (on && option.disabled) return;
    const opts = this.options;
    const prevIdx = this.selectedIndex;
    const prevVal = prevIdx >= 0 ? (opts[prevIdx]?.value ?? '') : '';

    if (on) {
      this._selectedOption = option;
      this._pendingValue = undefined;
    } else if (this._selectedOption === option) {
      this._selectedOption = undefined;
    } else {
      return;
    }

    this._syncOptionAriaStates();
    const nextIdx = this.selectedIndex;
    const nextVal = nextIdx >= 0 ? (opts[nextIdx]?.value ?? '') : '';
    if (nextIdx !== prevIdx || nextVal !== prevVal) {
      this._emitChange(nextIdx, nextVal);
    }
  }

  /** @internal */
  _onOptionsMutated(): void {
    if (this._pendingValue !== undefined) {
      const match = this.options.find((o) => o.value === this._pendingValue && !o.disabled);
      if (match) {
        this._selectedOption = match;
        this._pendingValue = undefined;
      }
    }
    this._syncOptionAriaStates();
  }

  private _syncOptionAriaStates(): void {
    const opts = this.options;
    const activeIdx = this.selectedIndex;
    for (let i = 0; i < opts.length; i++) {
      opts[i]!.ariaSelected = i === activeIdx ? 'true' : 'false';
    }
  }

  private _emitChange(selectedIndex: number, value: string): void {
    const selectedOption = selectedIndex >= 0 ? (this.options[selectedIndex] ?? null) : null;
    this.notify({
      eventName: MasonSelect.changeEvent,
      object: this,
      value,
      selectedIndex,
      selectedOption,
    });
  }
}
MasonSelect.prototype.cssType = 'select';
