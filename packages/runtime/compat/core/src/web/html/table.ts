/**
 * Structural HTML table elements for Mason:
 * `<table>`, `<caption>`, `<thead>`, `<tbody>`, `<tfoot>`, `<tr>`, `<td>`, `<th>`.
 */

import { applyUaCss } from '../../css/ua-styles.js';
import { MasonView } from '../../mason.js';
import type { ViewBase } from '../../view/view-base.js';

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
    return this._children.find((c): c is MasonCaption => c instanceof MasonCaption) ?? null;
  }

  get tHead(): MasonThead | null {
    return this._children.find((c): c is MasonThead => c instanceof MasonThead) ?? null;
  }

  get tBodies(): MasonTbody[] {
    return this._children.filter((c): c is MasonTbody => c instanceof MasonTbody);
  }

  get tFoot(): MasonTfoot | null {
    return this._children.find((c): c is MasonTfoot => c instanceof MasonTfoot) ?? null;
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
MasonTable.prototype.cssType = 'table';

/** `<caption>`: centered table caption block. */
export class MasonCaption extends MasonView {
  constructor() {
    super();
    applyUaCss(this, { display: 'flex', 'flex-direction': 'row', 'justify-content': 'center', 'text-align': 'center' });
  }
}
MasonCaption.prototype.cssType = 'caption';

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
MasonThead.prototype.cssType = 'thead';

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
MasonTbody.prototype.cssType = 'tbody';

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
MasonTfoot.prototype.cssType = 'tfoot';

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
MasonTr.prototype.cssType = 'tr';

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
MasonTd.prototype.cssType = 'td';

/** `<th>`: bold, centered table header cell. */
export class MasonTh extends MasonTableCell {
  constructor() {
    super({ 'font-weight': 'bold', 'text-align': 'center' });
    this.role = 'columnheader';
  }
}
MasonTh.prototype.cssType = 'th';
