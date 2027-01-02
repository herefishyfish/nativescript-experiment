/**
 * Interactive `<details>` & `<summary>` disclosure elements for Mason.
 */

import { applyUaCss } from '../../css/ua-styles.js';
import { MasonView } from '../../mason.js';
import { unsetValue } from '../../properties.js';
import type { ViewBase } from '../../view/view-base.js';

interface DisplayConfigurableView extends ViewBase {
  display?: string | typeof unsetValue | undefined;
}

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
  const target: DisplayConfigurableView = child;
  const prev = target.display;
  hiddenByDetails.set(child, typeof prev === 'string' ? prev : undefined);
  target.display = 'none';
}

function restoreChildForDetails(child: ViewBase): void {
  if (!hiddenByDetails.has(child)) return;
  const prev = hiddenByDetails.get(child);
  hiddenByDetails.delete(child);
  const target: DisplayConfigurableView = child;
  target.display = prev !== undefined ? prev : unsetValue;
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
MasonDetails.prototype.cssType = 'details';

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
MasonSummary.prototype.cssType = 'summary';
