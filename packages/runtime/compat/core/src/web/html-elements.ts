/**
 * Interactive & structural HTML elements for Mason v2 (`<details>`/`<summary>`,
 * `<table>`/`<thead>`/`<tbody>`/`<tfoot>`/`<tr>`/`<th>`/`<td>`/`<caption>`,
 * `<select>`/`<option>`/`<optgroup>`), plus safe `textContent`, minimal dependency-free
 * HTML fragment parser (`parseSimpleHtmlFragment`), and safe `setInnerHtml` / `getInnerHtml`.
 *
 * ZERO `eval`, ZERO script execution, ZERO external parser dependencies.
 */

import { applyInlineStyle } from '../css/css-tree.js';
import { CONTROL_BORDER, applyUaCss, controlStyle } from '../css/ua-styles.js';
import {
  MasonA,
  MasonB,
  MasonBlockquote,
  MasonBr,
  MasonButton,
  MasonCite,
  MasonCode,
  MasonDd,
  MasonDel,
  MasonDl,
  MasonDt,
  MasonEm,
  MasonFigcaption,
  MasonFigure,
  MasonForm,
  MasonH1,
  MasonH2,
  MasonH3,
  MasonH4,
  MasonH5,
  MasonH6,
  MasonHr,
  MasonI,
  MasonImage,
  MasonInput,
  MasonIns,
  MasonKbd,
  MasonLabel,
  MasonLi,
  MasonMark,
  MasonOl,
  MasonP,
  MasonPre,
  MasonS,
  MasonSamp,
  MasonScroll,
  MasonSmall,
  MasonStrong,
  MasonText,
  MasonTextArea,
  MasonU,
  MasonUl,
  MasonView,
  registerMasonExtraElements,
  registerMasonHtmlHooks,
  type MasonV2ElementDescriptor,
} from '../mason-v2.js';
import { unsetValue } from '../properties.js';
import type { ViewBase } from '../view/view-base.js';
import { setAriaAttribute, setTabIndex } from './aria.js';

/* ============================================================================
 * `<details>` & `<summary>`
 * ============================================================================ */

const detailsGroups = new Map<string, Set<MasonDetails>>();
const hiddenByDetails = new WeakMap<ViewBase, string | undefined>();

function getDetailsGroup(name: string): Set<MasonDetails> {
  let set = detailsGroups.get(name);
  if (!set) {
    set = new Set();
    detailsGroups.set(name, set);
  }
  return set;
}

function hideChildForDetails(child: ViewBase): void {
  if (hiddenByDetails.has(child)) return;
  const c = child as unknown as Record<string, any>;
  hiddenByDetails.set(child, c['display']);
  c['display'] = 'none';
}

function restoreChildForDetails(child: ViewBase): void {
  if (!hiddenByDetails.has(child)) return;
  const prev = hiddenByDetails.get(child);
  hiddenByDetails.delete(child);
  const c = child as unknown as Record<string, any>;
  c['display'] = prev !== undefined ? prev : unsetValue;
}

/**
 * Interactive `<details>` disclosure container.
 * - `open` toggles visibility of all non-`<summary>` children, syncs `:open` pseudo-class,
 *   updates `summary.ariaExpanded`, enforces single-open `name` accordion groups, and emits `'toggle'`.
 */
export class MasonDetails extends MasonView {
  static readonly toggleEvent = 'toggle';

  private _open = false;
  private _name = '';

  constructor() {
    super();
    applyUaCss(this, { display: 'flex', 'flex-direction': 'column' });
  }

  get open(): boolean {
    return this._open;
  }

  set open(value: boolean | string | null | undefined) {
    const next =
      typeof value === 'string'
        ? value === '' || value.trim().toLowerCase() !== 'false'
        : Boolean(value);
    if (next === this._open) return;
    const prev = this._open;
    this._open = next;

    if (next) {
      this.addPseudoClass('open');
      if (this._name) {
        for (const other of getDetailsGroup(this._name)) {
          if (other !== this && other.open) {
            other.open = false;
          }
        }
      }
    } else {
      this.deletePseudoClass('open');
    }

    this._syncDetailsVisibility();
    this.notify({
      eventName: MasonDetails.toggleEvent,
      object: this,
      open: next,
      oldState: prev ? 'open' : 'closed',
      newState: next ? 'open' : 'closed',
    });
  }

  get name(): string {
    return this._name;
  }

  set name(value: string) {
    const next = value == null ? '' : String(value).trim();
    if (next === this._name) return;
    if (this._name) getDetailsGroup(this._name).delete(this);
    this._name = next;
    if (this._name) getDetailsGroup(this._name).add(this);
  }

  /** First `<summary>` child controlling this disclosure element. */
  get summary(): MasonSummary | null {
    for (let i = 0; i < this._children.length; i++) {
      const c = this._children[i];
      if (c instanceof MasonSummary) return c;
    }
    return null;
  }

  toggle(): boolean {
    this.open = !this._open;
    return this._open;
  }

  override addChild(view: ViewBase): void {
    super.addChild(view);
    this._syncDetailsVisibility();
  }

  override insertChild(view: ViewBase, atIndex: number): void {
    super.insertChild(view, atIndex);
    this._syncDetailsVisibility();
  }

  override removeChild(view: ViewBase): void {
    restoreChildForDetails(view);
    super.removeChild(view);
    this._syncDetailsVisibility();
  }

  override onLoaded(): void {
    super.onLoaded();
    if (this._name) getDetailsGroup(this._name).add(this);
  }

  override onUnloaded(): void {
    if (this._name) getDetailsGroup(this._name).delete(this);
    super.onUnloaded();
  }

  /** @internal */
  _syncDetailsVisibility(): void {
    const sum = this.summary;
    if (sum) {
      sum.ariaExpanded = this._open ? 'true' : 'false';
    }
    for (let i = 0; i < this._children.length; i++) {
      const child = this._children[i];
      if (!child) continue;
      if (this._open || child === sum) {
        restoreChildForDetails(child);
      } else {
        hideChildForDetails(child);
      }
    }
  }
}
(MasonDetails.prototype as unknown as Record<string, unknown>)['cssType'] = 'details';

/**
 * Interactive `<summary>` heading inside `<details>`.
 * Clicking/tapping toggles its parent `<details>` `open` state.
 */
export class MasonSummary extends MasonView {
  constructor() {
    super();
    applyUaCss(this, { cursor: 'pointer', display: 'flex', 'flex-direction': 'row', 'align-items': 'center' });
    this.role = 'summary';
    this.tabIndex = 0;
    this.on('tap', () => this._activateSummary());
  }

  /** @internal */
  _activateSummary(): void {
    const parent = this.parent;
    if (parent instanceof MasonDetails && parent.summary === this) {
      parent.open = !parent.open;
    }
  }
}
(MasonSummary.prototype as unknown as Record<string, unknown>)['cssType'] = 'summary';

/* ============================================================================
 * Table Elements (`<table>`, `<thead>`, `<tbody>`, `<tfoot>`, `<tr>`, `<th>`, `<td>`)
 * ============================================================================ */

function parseSpanCount(raw: unknown, allowZero = false): number {
  const n = Number.parseInt(String(raw), 10);
  if (allowZero && n === 0) return 0;
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/** `<table>`: vertical flex container with W3C table semantics and row/section helpers. */
export class MasonTable extends MasonView {
  constructor() {
    super();
    applyUaCss(this, { display: 'flex', 'flex-direction': 'column' });
    this.role = 'table';
  }

  get caption(): MasonCaption | null {
    return (this._children.find((c) => c instanceof MasonCaption) as MasonCaption) ?? null;
  }

  get tHead(): MasonThead | null {
    return (this._children.find((c) => c instanceof MasonThead) as MasonThead) ?? null;
  }

  get tBodies(): MasonTbody[] {
    return this._children.filter((c): c is MasonTbody => c instanceof MasonTbody);
  }

  get tFoot(): MasonTfoot | null {
    return (this._children.find((c) => c instanceof MasonTfoot) as MasonTfoot) ?? null;
  }

  get rows(): MasonTr[] {
    const out: MasonTr[] = [];
    const collect = (node: ViewBase): void => {
      for (let i = 0; i < node._children.length; i++) {
        const c = node._children[i];
        if (!c) continue;
        if (c instanceof MasonTr) {
          out.push(c);
        } else if (c instanceof MasonThead || c instanceof MasonTbody || c instanceof MasonTfoot) {
          collect(c);
        }
      }
    };
    collect(this);
    return out;
  }
}
(MasonTable.prototype as unknown as Record<string, unknown>)['cssType'] = 'table';

/** `<caption>`: centered table caption block. */
export class MasonCaption extends MasonView {
  constructor() {
    super();
    applyUaCss(this, { display: 'flex', 'flex-direction': 'row', 'justify-content': 'center', 'text-align': 'center' });
  }
}
(MasonCaption.prototype as unknown as Record<string, unknown>)['cssType'] = 'caption';

/** `<thead>`: table header row group (`flex-direction: column`). */
export class MasonThead extends MasonView {
  constructor() {
    super();
    applyUaCss(this, { display: 'flex', 'flex-direction': 'column' });
    this.role = 'rowgroup';
  }

  get rows(): MasonTr[] {
    return this._children.filter((c): c is MasonTr => c instanceof MasonTr);
  }
}
(MasonThead.prototype as unknown as Record<string, unknown>)['cssType'] = 'thead';

/** `<tbody>`: table body row group (`flex-direction: column`). */
export class MasonTbody extends MasonView {
  constructor() {
    super();
    applyUaCss(this, { display: 'flex', 'flex-direction': 'column' });
    this.role = 'rowgroup';
  }

  get rows(): MasonTr[] {
    return this._children.filter((c): c is MasonTr => c instanceof MasonTr);
  }
}
(MasonTbody.prototype as unknown as Record<string, unknown>)['cssType'] = 'tbody';

/** `<tfoot>`: table footer row group (`flex-direction: column`). */
export class MasonTfoot extends MasonView {
  constructor() {
    super();
    applyUaCss(this, { display: 'flex', 'flex-direction': 'column' });
    this.role = 'rowgroup';
  }

  get rows(): MasonTr[] {
    return this._children.filter((c): c is MasonTr => c instanceof MasonTr);
  }
}
(MasonTfoot.prototype as unknown as Record<string, unknown>)['cssType'] = 'tfoot';

/** `<tr>`: horizontal flex table row (`display: flex; flex-direction: row`). */
export class MasonTr extends MasonView {
  constructor() {
    super();
    applyUaCss(this, { display: 'flex', 'flex-direction': 'row', 'align-items': 'stretch' });
    this.role = 'row';
  }

  get cells(): MasonTableCell[] {
    return this._children.filter((c): c is MasonTableCell => c instanceof MasonTableCell);
  }
}
(MasonTr.prototype as unknown as Record<string, unknown>)['cssType'] = 'tr';

/** Shared base class for `<td>` and `<th>` cells. */
export class MasonTableCell extends MasonView {
  /** @internal */ _tableColSpan = 1;
  /** @internal */ _tableRowSpan = 1;

  constructor(extraUa: Record<string, string | number> = {}) {
    super();
    applyUaCss(this, {
      display: 'flex',
      'flex-direction': 'column',
      'flex-grow': 1,
      'flex-shrink': 1,
      'flex-basis': 0,
      'padding-top': 4,
      'padding-right': 6,
      'padding-bottom': 4,
      'padding-left': 6,
      ...extraUa,
    });
  }

  get colspan(): number {
    return this._tableColSpan;
  }

  set colspan(value: number) {
    this._tableColSpan = parseSpanCount(value, false);
    this.flexGrow = this._tableColSpan;
  }

  get rowspan(): number {
    return this._tableRowSpan;
  }

  set rowspan(value: number) {
    this._tableRowSpan = parseSpanCount(value, true);
  }
}

Object.defineProperty(MasonTableCell.prototype, 'colSpan', {
  configurable: true,
  enumerable: true,
  get(this: MasonTableCell): number {
    return this._tableColSpan;
  },
  set(this: MasonTableCell, value: number) {
    this._tableColSpan = parseSpanCount(value, false);
    this.flexGrow = this._tableColSpan;
  },
});

Object.defineProperty(MasonTableCell.prototype, 'rowSpan', {
  configurable: true,
  enumerable: true,
  get(this: MasonTableCell): number {
    return this._tableRowSpan;
  },
  set(this: MasonTableCell, value: number) {
    this._tableRowSpan = parseSpanCount(value, true);
  },
});

/** `<td>`: standard table data cell. */
export class MasonTd extends MasonTableCell {
  constructor() {
    super();
    this.role = 'cell';
  }
}
(MasonTd.prototype as unknown as Record<string, unknown>)['cssType'] = 'td';

/** `<th>`: bold, centered table header cell. */
export class MasonTh extends MasonTableCell {
  constructor() {
    super({ 'font-weight': 'bold', 'text-align': 'center' });
    this.role = 'columnheader';
  }
}
(MasonTh.prototype as unknown as Record<string, unknown>)['cssType'] = 'th';

/* ============================================================================
 * `<select>`, `<option>`, `<optgroup>`
 * ============================================================================ */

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
(MasonOption.prototype as unknown as Record<string, unknown>)['cssType'] = 'option';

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
(MasonOptGroup.prototype as unknown as Record<string, unknown>)['cssType'] = 'optgroup';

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
(MasonSelect.prototype as unknown as Record<string, unknown>)['cssType'] = 'select';

/* ============================================================================
 * Safe `textContent` & Dependency-Free HTML Fragment Parser (`innerHTML`)
 * ============================================================================ */

export interface SimpleHtmlElement {
  tag: string;
  attrs: Record<string, string>;
  children: SimpleHtmlNode[];
}

export type SimpleHtmlNode = SimpleHtmlElement | string;

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const RAW_TEXT_TAGS = new Set(['style', 'script', 'textarea', 'title']);

/** Tags dropped outright for safety (zero script/style/embed execution). */
const UNSAFE_DROPPED_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'applet',
  'title',
  'head',
  'meta',
  'link',
  'base',
]);

const CLOSES_P_TAGS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'details',
  'div',
  'dl',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hgroup',
  'hr',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'ul',
]);

const TABLE_GROUPS = ['thead', 'tbody', 'tfoot'];
const CLOSES_IN_TABLE: Readonly<Record<string, readonly string[]>> = {
  td: ['td', 'th', 'caption', 'colgroup'],
  th: ['td', 'th', 'caption', 'colgroup'],
  tr: ['tr', 'caption', 'colgroup'],
  thead: [...TABLE_GROUPS, 'tr', 'caption', 'colgroup'],
  tbody: [...TABLE_GROUPS, 'tr', 'caption', 'colgroup'],
  tfoot: [...TABLE_GROUPS, 'tr', 'caption', 'colgroup'],
  colgroup: [...TABLE_GROUPS, 'caption', 'colgroup'],
};

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  copy: '\u00a9',
  reg: '\u00ae',
  hellip: '\u2026',
  mdash: '\u2014',
  ndash: '\u2013',
  bull: '\u2022',
  middot: '\u00b7',
  laquo: '\u00ab',
  raquo: '\u00bb',
  times: '\u00d7',
  trade: '\u2122',
};

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === '#') {
      const code =
        body[1] === 'x' || body[1] === 'X'
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

function escapeHtmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeHtmlAttr(text: string): string {
  return escapeHtmlText(text).replace(/"/g, '&quot;');
}

function isUnsafeUrl(value: string): boolean {
  const cleaned = value.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  return cleaned.startsWith('javascript:') || cleaned.startsWith('vbscript:') || cleaned.startsWith('data:text/html');
}

function parseTagAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    const rawName = m[1]!;
    if (rawName === '/') continue;
    const name = rawName.toLowerCase();
    // Strip inline DOM event handlers (`onclick`, `onerror`, etc.) for safety
    if (name.startsWith('on') && name.length > 2) continue;
    const val = decodeHtmlEntities(m[2] ?? m[3] ?? m[4] ?? '');
    if ((name === 'href' || name === 'src') && isUnsafeUrl(val)) continue;
    attrs[name] = val;
  }
  return attrs;
}

function collapseHtmlWhitespace(text: string): string {
  return text.replace(/[ \t\n\r\f]+/g, ' ');
}

function findLastStackIndex(stack: SimpleHtmlElement[], predicate: (el: SimpleHtmlElement) => boolean): number {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (predicate(stack[i]!)) return i;
  }
  return -1;
}

/**
 * Minimal, dependency-free, safe HTML fragment parser.
 * Supports nested elements, text nodes, entity decoding, boolean & quoted attributes,
 * and implicit closing rules while stripping `<script>`/`<style>`/`<iframe>`/`on*` handlers
 * and `javascript:` URLs.
 */
export function parseSimpleHtmlFragment(html: string): SimpleHtmlNode[] {
  const root: SimpleHtmlElement = { tag: '#root', attrs: {}, children: [] };
  const stack: SimpleHtmlElement[] = [root];
  const top = (): SimpleHtmlElement => stack[stack.length - 1]!;
  const inPre = (): boolean => stack.some((e) => e.tag === 'pre' || e.tag === 'textarea');

  const closeTag = (tag: string): void => {
    for (let i = stack.length - 1; i > 0; i--) {
      if (stack[i]!.tag === tag) {
        stack.length = i;
        return;
      }
    }
  };

  const pushText = (raw: string): void => {
    if (!raw) return;
    const text = inPre() ? decodeHtmlEntities(raw) : collapseHtmlWhitespace(decodeHtmlEntities(raw));
    if (!text) return;
    const children = top().children;
    const last = children[children.length - 1];
    if (typeof last === 'string') {
      children[children.length - 1] = last + text;
    } else {
      children.push(text);
    }
  };

  const src = html == null ? '' : String(html);
  let i = 0;

  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt === -1) {
      pushText(src.slice(i));
      break;
    }
    if (lt > i) pushText(src.slice(i, lt));

    if (src.startsWith('<!--', lt)) {
      const end = src.indexOf('-->', lt + 4);
      i = end === -1 ? src.length : end + 3;
      continue;
    }
    if (src[lt + 1] === '!' || src[lt + 1] === '?') {
      const end = src.indexOf('>', lt);
      i = end === -1 ? src.length : end + 1;
      continue;
    }

    const closing = src[lt + 1] === '/';
    const nameMatch = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(src.slice(lt + (closing ? 2 : 1)));
    if (!nameMatch) {
      pushText('<');
      i = lt + 1;
      continue;
    }

    const tag = nameMatch[0].toLowerCase();
    let end = lt + (closing ? 2 : 1) + nameMatch[0].length;
    let quote = '';
    for (; end < src.length; end++) {
      const ch = src[end]!;
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
    }

    const rawAttrs = src.slice(lt + (closing ? 2 : 1) + nameMatch[0].length, end);
    i = end < src.length ? end + 1 : src.length;

    if (closing) {
      if (tag === 'br') {
        top().children.push({ tag: 'br', attrs: {}, children: [] });
        continue;
      }
      closeTag(tag);
      continue;
    }

    if (CLOSES_P_TAGS.has(tag) && stack.some((e) => e.tag === 'p')) {
      closeTag('p');
    }
    if (tag === 'li') {
      const listIdx = findLastStackIndex(stack, (e) => e.tag === 'ul' || e.tag === 'ol');
      const liIdx = findLastStackIndex(stack, (e) => e.tag === 'li');
      if (liIdx > listIdx) stack.length = liIdx;
    }
    if (CLOSES_IN_TABLE[tag]) {
      const tableIdx = findLastStackIndex(stack, (e) => e.tag === 'table');
      if (tableIdx > 0) {
        const openIdx = stack.findIndex(
          (e, idx) => idx > tableIdx && CLOSES_IN_TABLE[tag]!.includes(e.tag),
        );
        if (openIdx > 0) stack.length = openIdx;
      }
    }
    if ((tag === 'dt' || tag === 'dd') && (top().tag === 'dt' || top().tag === 'dd')) {
      stack.pop();
    }
    if (tag === 'option' && top().tag === 'option') {
      stack.pop();
    }

    const element: SimpleHtmlElement = {
      tag,
      attrs: parseTagAttributes(rawAttrs),
      children: [],
    };

    if (RAW_TEXT_TAGS.has(tag)) {
      const closeAt = src.toLowerCase().indexOf(`</${tag}`, i);
      const body = src.slice(i, closeAt === -1 ? src.length : closeAt);
      if (closeAt === -1) {
        i = src.length;
      } else {
        const closeEnd = src.indexOf('>', closeAt);
        i = closeEnd === -1 ? src.length : closeEnd + 1;
      }
      if (UNSAFE_DROPPED_TAGS.has(tag)) continue;
      if (body) element.children.push(decodeHtmlEntities(body));
      top().children.push(element);
      continue;
    }

    if (UNSAFE_DROPPED_TAGS.has(tag)) {
      if (!VOID_TAGS.has(tag) && !/\/\s*$/.test(rawAttrs)) {
        const closeAt = src.toLowerCase().indexOf(`</${tag}`, i);
        if (closeAt !== -1) {
          const closeEnd = src.indexOf('>', closeAt);
          i = closeEnd === -1 ? src.length : closeEnd + 1;
        }
      }
      continue;
    }

    top().children.push(element);
    if (!VOID_TAGS.has(tag) && !/\/\s*$/.test(rawAttrs)) {
      stack.push(element);
    }
  }

  return root.children;
}

const HTML_TAG_CONSTRUCTORS: Readonly<Record<string, new () => ViewBase>> = {
  div: MasonView,
  main: MasonView,
  section: MasonView,
  header: MasonView,
  footer: MasonView,
  nav: MasonView,
  article: MasonView,
  aside: MasonView,
  ul: MasonUl,
  ol: MasonOl,
  li: MasonLi,
  hr: MasonHr,
  br: MasonBr,
  button: MasonButton,
  form: MasonForm,
  figure: MasonFigure,
  figcaption: MasonFigcaption,
  dl: MasonDl,
  dt: MasonDt,
  dd: MasonDd,
  details: MasonDetails,
  summary: MasonSummary,
  table: MasonTable,
  caption: MasonCaption,
  thead: MasonThead,
  tbody: MasonTbody,
  tfoot: MasonTfoot,
  tr: MasonTr,
  th: MasonTh,
  td: MasonTd,
  select: MasonSelect,
  option: MasonOption,
  optgroup: MasonOptGroup,
  span: MasonText,
  p: MasonP,
  label: MasonLabel,
  a: MasonA,
  h1: MasonH1,
  h2: MasonH2,
  h3: MasonH3,
  h4: MasonH4,
  h5: MasonH5,
  h6: MasonH6,
  code: MasonCode,
  pre: MasonPre,
  b: MasonB,
  strong: MasonStrong,
  em: MasonEm,
  i: MasonI,
  blockquote: MasonBlockquote,
  small: MasonSmall,
  mark: MasonMark,
  u: MasonU,
  s: MasonS,
  del: MasonDel,
  ins: MasonIns,
  kbd: MasonKbd,
  samp: MasonSamp,
  cite: MasonCite,
  img: MasonImage,
  scroll: MasonScroll,
  input: MasonInput,
  textarea: MasonTextArea,
};

function flattenHtmlNodesText(nodes: SimpleHtmlNode[]): string {
  let out = '';
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    out += typeof n === 'string' ? n : flattenHtmlNodesText(n.children);
  }
  return out;
}

function applyParsedAttributes(view: ViewBase, el: SimpleHtmlElement): void {
  const a = el.attrs;
  const v = view as unknown as Record<string, any>;

  if (a['id']) view.id = a['id'];
  if (a['class']) view.className = a['class'];
  if (a['style']) applyInlineStyle(view, a['style']);
  if (a['href'] !== undefined && 'href' in v) v['href'] = a['href'];
  if (a['src'] !== undefined && 'src' in v) v['src'] = a['src'];
  if (a['alt'] !== undefined) v['alt'] = a['alt'];
  if (a['title'] !== undefined) v['title'] = a['title'];
  if (a['type'] !== undefined && 'type' in v) v['type'] = a['type'];
  if (a['placeholder'] !== undefined && 'placeholder' in v) v['placeholder'] = a['placeholder'];
  if (a['name'] !== undefined && 'name' in v) v['name'] = a['name'];
  if (a['label'] !== undefined && 'label' in v) v['label'] = a['label'];
  if (a['value'] !== undefined && 'value' in v) v['value'] = a['value'];
  if (a['colspan'] !== undefined && 'colSpan' in v) v['colSpan'] = Number.parseInt(a['colspan'], 10);
  if (a['rowspan'] !== undefined && 'rowSpan' in v) v['rowSpan'] = Number.parseInt(a['rowspan'], 10);
  if (a['width'] && /^\d+(\.\d+)?$/.test(a['width'])) v['width'] = Number(a['width']);
  if (a['height'] && /^\d+(\.\d+)?$/.test(a['height'])) v['height'] = Number(a['height']);

  if ('disabled' in a) {
    if ('disabled' in v) v['disabled'] = true;
    else if ('isEnabled' in v) v['isEnabled'] = false;
  }
  if ('readonly' in a && 'readonly' in v) v['readonly'] = true;
  if ('open' in a && view instanceof MasonDetails) view.open = true;
  if ('selected' in a && view instanceof MasonOption) view.selected = true;
  if ('hidden' in a) v['display'] = 'none';

  if (a['tabindex'] !== undefined) {
    setTabIndex(view, a['tabindex']);
  }

  for (const attr in a) {
    if (attr === 'role' || attr.startsWith('aria-')) {
      setAriaAttribute(view, attr, a[attr]);
    }
  }
}

function createViewFromHtmlElement(el: SimpleHtmlElement): ViewBase {
  const Ctor = HTML_TAG_CONSTRUCTORS[el.tag] ?? MasonView;
  const view = new Ctor();
  if (!(el.tag in HTML_TAG_CONSTRUCTORS)) {
    (view as unknown as Record<string, unknown>)['cssType'] = el.tag;
  }
  applyParsedAttributes(view, el);

  if (view instanceof MasonText) {
    view.text = flattenHtmlNodesText(el.children);
    return view;
  }
  if (view instanceof MasonTextArea) {
    view.value = flattenHtmlNodesText(el.children).replace(/^\n/, '');
    return view;
  }
  if (view instanceof MasonOption) {
    const txt = flattenHtmlNodesText(el.children).trim();
    if (txt) view.text = txt;
    return view;
  }

  appendHtmlNodesToContainer(view, el.children);
  return view;
}

function appendHtmlNodesToContainer(parent: ViewBase, nodes: SimpleHtmlNode[]): void {
  const parentAny = parent as unknown as Record<string, any>;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    if (typeof node === 'string') {
      if (!node.trim()) continue;
      const textView = new MasonText();
      textView.text = node;
      if (typeof parentAny['addChild'] === 'function') {
        parentAny['addChild'](textView);
      }
      continue;
    }
    const childView = createViewFromHtmlElement(node);
    if (typeof parentAny['addChild'] === 'function') {
      parentAny['addChild'](childView);
    }
  }
}

function clearViewChildren(view: ViewBase): void {
  const v = view as unknown as Record<string, any>;
  if (typeof v['removeChildren'] === 'function') {
    v['removeChildren']();
  } else if (typeof v['removeChild'] === 'function') {
    const children = [...view._children];
    for (let i = children.length - 1; i >= 0; i--) {
      const c = children[i];
      if (c) v['removeChild'](c);
    }
  }
  if (view instanceof MasonView && view.text) {
    view.text = '';
  }
}

/** Recursively read all visible text content from a view and its descendants. */
export function getTextContent(view: ViewBase): string {
  if (view instanceof MasonText || view instanceof MasonInput || view instanceof MasonTextArea) {
    return view.text ?? '';
  }
  if (view._children.length > 0) {
    let out = '';
    for (let i = 0; i < view._children.length; i++) {
      const child = view._children[i];
      if (child) out += getTextContent(child);
    }
    return out;
  }
  const v = view as unknown as Record<string, unknown>;
  return typeof v['text'] === 'string' ? v['text'] : '';
}

/** Replace all children of `view` with plain text (matching DOM `Node.textContent` setter). */
export function setTextContent(view: ViewBase, value: string | null | undefined): void {
  const next = value == null ? '' : String(value);
  if (view instanceof MasonText || view instanceof MasonInput || view instanceof MasonTextArea) {
    view.text = next;
    return;
  }
  const v = view as unknown as Record<string, any>;
  if (view._children.length > 0) {
    clearViewChildren(view);
  }
  if ('text' in v) {
    v['text'] = next;
  } else if (next.length > 0 && typeof v['addChild'] === 'function') {
    const t = new MasonText();
    t.text = next;
    v['addChild'](t);
  }
}

/**
 * Safely parse an HTML fragment string and replace `view`'s children with Mason v2 views.
 * Drops `<script>`, `<style>`, `<iframe>`, `on*` event attributes, and `javascript:` URLs.
 */
export function setInnerHtml(view: ViewBase, html: string): void {
  const nodes = parseSimpleHtmlFragment(html);
  if (view instanceof MasonText) {
    view.text = flattenHtmlNodesText(nodes);
    return;
  }
  clearViewChildren(view);
  appendHtmlNodesToContainer(view, nodes);
}

function serializeChildView(view: ViewBase): string {
  const tag = String(view.cssType ?? 'div').toLowerCase();
  const v = view as unknown as Record<string, any>;
  const attrParts: string[] = [];
  if (view.id) attrParts.push(`id="${escapeHtmlAttr(view.id)}"`);
  if (view.className) attrParts.push(`class="${escapeHtmlAttr(view.className)}"`);
  if (view instanceof MasonA && view.href) attrParts.push(`href="${escapeHtmlAttr(view.href)}"`);
  if (view instanceof MasonImage && typeof view.src === 'string' && view.src) {
    attrParts.push(`src="${escapeHtmlAttr(view.src)}"`);
  }
  if (view instanceof MasonDetails && view.open) attrParts.push('open');
  if (view instanceof MasonOption && view.value !== view.textContent.trim()) {
    attrParts.push(`value="${escapeHtmlAttr(view.value)}"`);
  }

  const openTag = attrParts.length > 0 ? `<${tag} ${attrParts.join(' ')}>` : `<${tag}>`;
  if (VOID_TAGS.has(tag)) return openTag;
  if (view instanceof MasonText) {
    return `${openTag}${escapeHtmlText(view.text ?? '')}</${tag}>`;
  }
  const inner = getInnerHtml(view);
  return `${openTag}${inner}</${tag}>`;
}

/** Serialize `view`'s children back to a safe HTML fragment string. */
export function getInnerHtml(view: ViewBase): string {
  if (view instanceof MasonText) {
    return escapeHtmlText(view.text ?? '');
  }
  if (view._children.length === 0) {
    const v = view as unknown as Record<string, unknown>;
    return typeof v['text'] === 'string' ? escapeHtmlText(v['text']) : '';
  }
  let out = '';
  for (let i = 0; i < view._children.length; i++) {
    const child = view._children[i];
    if (child) out += serializeChildView(child);
  }
  return out;
}

/* ============================================================================
 * Element Descriptors & Registration Wiring
 * ============================================================================ */

export const MASON_HTML_ELEMENT_DESCRIPTORS: readonly MasonV2ElementDescriptor[] = [
  // Lowercase HTML tags
  { tag: 'details', ctor: MasonDetails, kind: 'container', group: 'web' },
  { tag: 'summary', ctor: MasonSummary, kind: 'container', group: 'web' },
  { tag: 'table', ctor: MasonTable, kind: 'container', group: 'web' },
  { tag: 'caption', ctor: MasonCaption, kind: 'container', group: 'web' },
  { tag: 'thead', ctor: MasonThead, kind: 'container', group: 'web' },
  { tag: 'tbody', ctor: MasonTbody, kind: 'container', group: 'web' },
  { tag: 'tfoot', ctor: MasonTfoot, kind: 'container', group: 'web' },
  { tag: 'tr', ctor: MasonTr, kind: 'container', group: 'web' },
  { tag: 'th', ctor: MasonTh, kind: 'container', group: 'web' },
  { tag: 'td', ctor: MasonTd, kind: 'container', group: 'web' },
  { tag: 'select', ctor: MasonSelect, kind: 'container', group: 'web' },
  { tag: 'option', ctor: MasonOption, kind: 'container', group: 'web' },
  { tag: 'optgroup', ctor: MasonOptGroup, kind: 'container', group: 'web' },
  // PascalCase Mason aliases
  { tag: 'Details', ctor: MasonDetails, kind: 'container', group: 'mason' },
  { tag: 'Summary', ctor: MasonSummary, kind: 'container', group: 'mason' },
  { tag: 'Table', ctor: MasonTable, kind: 'container', group: 'mason' },
  { tag: 'Caption', ctor: MasonCaption, kind: 'container', group: 'mason' },
  { tag: 'Thead', ctor: MasonThead, kind: 'container', group: 'mason' },
  { tag: 'Tbody', ctor: MasonTbody, kind: 'container', group: 'mason' },
  { tag: 'Tfoot', ctor: MasonTfoot, kind: 'container', group: 'mason' },
  { tag: 'Tr', ctor: MasonTr, kind: 'container', group: 'mason' },
  { tag: 'Th', ctor: MasonTh, kind: 'container', group: 'mason' },
  { tag: 'Td', ctor: MasonTd, kind: 'container', group: 'mason' },
  { tag: 'Select', ctor: MasonSelect, kind: 'container', group: 'mason' },
  { tag: 'Option', ctor: MasonOption, kind: 'container', group: 'mason' },
  { tag: 'OptGroup', ctor: MasonOptGroup, kind: 'container', group: 'mason' },
];

let registeredHtmlElements = false;

/**
 * Register all HTML elements (`details`, `summary`, `table`, `thead`, `tbody`, `tfoot`,
 * `tr`, `th`, `td`, `select`, `option`, `optgroup`, + PascalCase aliases) in `MASON_V2_ELEMENTS`
 * and install `innerHTML` / `textContent` hooks on `MasonView` / `MasonText`. Idempotent.
 */
export function ensureMasonHtmlElementsRegistered(): void {
  if (registeredHtmlElements) return;
  registeredHtmlElements = true;
  registerMasonExtraElements(MASON_HTML_ELEMENT_DESCRIPTORS);
  registerMasonHtmlHooks({
    setInnerHtml,
    getInnerHtml,
    getTextContent,
    setTextContent,
  });
}

ensureMasonHtmlElementsRegistered();
