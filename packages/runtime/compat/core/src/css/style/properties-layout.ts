/**
 * Sizing, margin, padding, border-width/radius, flexbox, and W3C/Mason shorthand
 * property accessors installed on `Style.prototype`.
 */

import {
  Length,
  PercentLength,
  type LengthType,
  type PercentLengthType,
} from '../../core-types.js';
import { unsetValue, type UnsetValue } from '../../properties.js';
import { expandMasonShorthand } from '../css-shorthands.js';
import { dispatchApplyCssPropertyValue } from '../css-assignable.js';
import {
  expandFourShorthand,
  formatFourFixedLengths,
  formatFourLengths,
  isCssWideKeyword,
  parseLengthOrDefault,
  parsePercentLengthOrDefault,
} from './converters.js';
import type { StyleInternalHost } from './types.js';

export interface StyleLayoutProperties {
  get width(): PercentLengthType;
  set width(value: PercentLengthType | string | UnsetValue | undefined);

  get height(): PercentLengthType;
  set height(value: PercentLengthType | string | UnsetValue | undefined);

  get minWidth(): LengthType;
  set minWidth(value: LengthType | string | UnsetValue | undefined);

  get minHeight(): LengthType;
  set minHeight(value: LengthType | string | UnsetValue | undefined);

  get maxWidth(): PercentLengthType;
  set maxWidth(value: PercentLengthType | string | UnsetValue | undefined);

  get maxHeight(): PercentLengthType;
  set maxHeight(value: PercentLengthType | string | UnsetValue | undefined);

  get marginTop(): PercentLengthType;
  set marginTop(value: PercentLengthType | string | UnsetValue | undefined);

  get marginRight(): PercentLengthType;
  set marginRight(value: PercentLengthType | string | UnsetValue | undefined);

  get marginBottom(): PercentLengthType;
  set marginBottom(value: PercentLengthType | string | UnsetValue | undefined);

  get marginLeft(): PercentLengthType;
  set marginLeft(value: PercentLengthType | string | UnsetValue | undefined);

  get margin(): string | PercentLengthType;
  set margin(value: string | PercentLengthType | UnsetValue | undefined);

  get paddingTop(): LengthType;
  set paddingTop(value: LengthType | string | UnsetValue | undefined);

  get paddingRight(): LengthType;
  set paddingRight(value: LengthType | string | UnsetValue | undefined);

  get paddingBottom(): LengthType;
  set paddingBottom(value: LengthType | string | UnsetValue | undefined);

  get paddingLeft(): LengthType;
  set paddingLeft(value: LengthType | string | UnsetValue | undefined);

  get padding(): string | LengthType;
  set padding(value: string | LengthType | UnsetValue | undefined);

  get borderTopWidth(): LengthType;
  set borderTopWidth(value: LengthType | string | UnsetValue | undefined);

  get borderRightWidth(): LengthType;
  set borderRightWidth(value: LengthType | string | UnsetValue | undefined);

  get borderBottomWidth(): LengthType;
  set borderBottomWidth(value: LengthType | string | UnsetValue | undefined);

  get borderLeftWidth(): LengthType;
  set borderLeftWidth(value: LengthType | string | UnsetValue | undefined);

  get borderWidth(): string | LengthType;
  set borderWidth(value: string | LengthType | UnsetValue | undefined);

  get borderTopLeftRadius(): LengthType;
  set borderTopLeftRadius(value: LengthType | string | UnsetValue | undefined);

  get borderTopRightRadius(): LengthType;
  set borderTopRightRadius(value: LengthType | string | UnsetValue | undefined);

  get borderBottomRightRadius(): LengthType;
  set borderBottomRightRadius(value: LengthType | string | UnsetValue | undefined);

  get borderBottomLeftRadius(): LengthType;
  set borderBottomLeftRadius(value: LengthType | string | UnsetValue | undefined);

  get borderRadius(): string | LengthType;
  set borderRadius(value: string | LengthType | UnsetValue | undefined);

  get flexDirection(): string;
  set flexDirection(value: string | UnsetValue | undefined);

  get flexWrap(): string;
  set flexWrap(value: string | UnsetValue | undefined);

  get justifyContent(): string;
  set justifyContent(value: string | UnsetValue | undefined);

  get alignItems(): string;
  set alignItems(value: string | UnsetValue | undefined);

  get alignContent(): string;
  set alignContent(value: string | UnsetValue | undefined);

  get alignSelf(): string;
  set alignSelf(value: string | UnsetValue | undefined);

  get order(): number;
  set order(value: number | string | UnsetValue | undefined);

  get flexGrow(): number;
  set flexGrow(value: number | string | UnsetValue | undefined);

  get flexShrink(): number;
  set flexShrink(value: number | string | UnsetValue | undefined);

  get flexBasis(): PercentLengthType;
  set flexBasis(value: PercentLengthType | string | UnsetValue | undefined);

  get flexWrapBefore(): boolean;
  set flexWrapBefore(value: boolean | string | UnsetValue | undefined);

  get gap(): LengthType;
  set gap(value: LengthType | string | UnsetValue | undefined);

  get rowGap(): LengthType;
  set rowGap(value: LengthType | string | UnsetValue | undefined);

  get columnGap(): LengthType;
  set columnGap(value: LengthType | string | UnsetValue | undefined);

  get flex(): string;
  set flex(value: string | number | UnsetValue | undefined);

  get flexFlow(): string;
  set flexFlow(value: string | UnsetValue | undefined);

  get inset(): string;
  set inset(value: string | number | UnsetValue | undefined);

  get insetInline(): string;
  set insetInline(value: string | number | UnsetValue | undefined);

  get insetBlock(): string;
  set insetBlock(value: string | number | UnsetValue | undefined);

  get placeItems(): string;
  set placeItems(value: string | UnsetValue | undefined);

  get placeContent(): string;
  set placeContent(value: string | UnsetValue | undefined);

  get placeSelf(): string;
  set placeSelf(value: string | UnsetValue | undefined);

  get marginInline(): string;
  set marginInline(value: string | number | UnsetValue | undefined);

  get marginBlock(): string;
  set marginBlock(value: string | number | UnsetValue | undefined);

  get paddingInline(): string;
  set paddingInline(value: string | number | UnsetValue | undefined);

  get paddingBlock(): string;
  set paddingBlock(value: string | number | UnsetValue | undefined);

  get border(): string;
  set border(value: string | UnsetValue | undefined);

  get borderTop(): string;
  set borderTop(value: string | UnsetValue | undefined);

  get borderRight(): string;
  set borderRight(value: string | UnsetValue | undefined);

  get borderBottom(): string;
  set borderBottom(value: string | UnsetValue | undefined);

  get borderLeft(): string;
  set borderLeft(value: string | UnsetValue | undefined);

  get borderStyle(): string;
  set borderStyle(value: string | UnsetValue | undefined);
}

type LayoutHost = StyleInternalHost & StyleLayoutProperties;

function defineAccessor<G, S>(
  proto: object,
  name: string,
  get: (this: LayoutHost) => G,
  set: (this: LayoutHost, value: S) => void,
): void {
  Object.defineProperty(proto, name, {
    configurable: true,
    enumerable: false,
    get,
    set,
  });
}

function definePercentSizeProp(
  proto: object,
  propName: string,
  cssName: string,
  supportCssVars: boolean,
): void {
  const read = (host: LayoutHost): PercentLengthType =>
    parsePercentLengthOrDefault(host._getViewProp(propName), 'auto');
  defineAccessor<PercentLengthType, PercentLengthType | string | UnsetValue | undefined>(
    proto,
    propName,
    function () {
      return read(this);
    },
    function (value) {
      const oldVal = read(this);
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        if (supportCssVars && !this._isReapplyingCssVars) {
          this._clearVarExpr(propName);
        }
        this._setViewProp(propName, cssName, value);
      } else if (supportCssVars) {
        const { resolved, unresolved } = this._resolveCssVarInput(propName, cssName, value);
        if (unresolved) return;
        const parsed = typeof resolved === 'string' ? PercentLength.parse(resolved) : resolved;
        this._setViewProp(propName, cssName, parsed);
      } else {
        const parsed = typeof value === 'string' ? PercentLength.parse(value) : value;
        this._setViewProp(propName, cssName, parsed);
      }
      this._notifyChange(propName, read(this), oldVal);
    },
  );
}

function defineMinLengthProp(proto: object, propName: string, cssName: string): void {
  const read = (host: LayoutHost): LengthType =>
    parseLengthOrDefault(host._getViewProp(propName), 'auto');
  defineAccessor<LengthType, LengthType | string | UnsetValue | undefined>(
    proto,
    propName,
    function () {
      return read(this);
    },
    function (value) {
      const oldVal = read(this);
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        this._setViewProp(propName, cssName, value);
      } else {
        const parsed = typeof value === 'string' ? Length.parse(value) : value;
        this._setViewProp(propName, cssName, parsed);
      }
      this._notifyChange(propName, read(this), oldVal);
    },
  );
}

function defineLengthEdgeProp(proto: object, propName: string, cssName: string): void {
  defineAccessor<LengthType, LengthType | string | UnsetValue | undefined>(
    proto,
    propName,
    function () {
      return this._readLengthEdge(propName);
    },
    function (value) {
      this._writeLengthEdge(propName, cssName, value);
    },
  );
}

function defineFourFixedLengthShorthand(
  proto: object,
  propName: string,
  cssName: string,
  edges: readonly [string, string, string, string],
  clearEdgesOnReset: boolean,
): void {
  const [e0, e1, e2, e3] = edges;
  const read = (host: LayoutHost): string | LengthType =>
    formatFourFixedLengths(
      host._readLengthEdge(e0),
      host._readLengthEdge(e1),
      host._readLengthEdge(e2),
      host._readLengthEdge(e3),
    );

  defineAccessor<string | LengthType, string | LengthType | UnsetValue | undefined>(
    proto,
    propName,
    function () {
      return read(this);
    },
    function (value) {
      const oldVal = read(this);
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        if (clearEdgesOnReset) {
          this._clearPercentEdge(e0);
          this._clearPercentEdge(e1);
          this._clearPercentEdge(e2);
          this._clearPercentEdge(e3);
        }
        this._setViewProp(propName, cssName, value);
        this._notifyChange(propName, read(this), oldVal);
        return;
      }
      this._batchViewUpdate(() => {
        if (typeof value === 'string') {
          const tokens = value.trim().split(/[\s,]+/).filter(Boolean);
          const parsed = tokens.map((t) => Length.parse(t));
          const [v0, v1, v2, v3] = expandFourShorthand(parsed);
          this._writeLengthEdge(e0, toKebabEdge(e0), v0);
          this._writeLengthEdge(e1, toKebabEdge(e1), v1);
          this._writeLengthEdge(e2, toKebabEdge(e2), v2);
          this._writeLengthEdge(e3, toKebabEdge(e3), v3);
        } else {
          this._writeLengthEdge(e0, toKebabEdge(e0), value);
          this._writeLengthEdge(e1, toKebabEdge(e1), value);
          this._writeLengthEdge(e2, toKebabEdge(e2), value);
          this._writeLengthEdge(e3, toKebabEdge(e3), value);
        }
      });
      this._notifyChange(propName, read(this), oldVal);
    },
  );
}

const EDGE_KEBAB_RE = /([A-Z])/g;
function toKebabEdge(name: string): string {
  return name.replace(EDGE_KEBAB_RE, '-$1').toLowerCase();
}

function defineSimpleLayoutProp<T>(
  proto: object,
  propName: string,
  cssName: string,
  fallback: T,
): void {
  const read = (host: LayoutHost): T => (host._getViewProp(propName) ?? fallback) as T;
  defineAccessor<T, unknown>(
    proto,
    propName,
    function () {
      return read(this);
    },
    function (value) {
      const oldVal = read(this);
      this._setViewProp(propName, cssName, value);
      this._notifyChange(propName, read(this), oldVal);
    },
  );
}

function defineLocalShorthand(
  proto: object,
  propName: string,
  cssName: string,
  getter: (this: LayoutHost) => string,
): void {
  defineAccessor<string, string | number | UnsetValue | undefined>(
    proto,
    propName,
    getter,
    function (value) {
      this._applyShorthandLocal(cssName, value);
    },
  );
}

export function installLayoutProperties(proto: object): void {
  /* ---- Sizing ---- */
  definePercentSizeProp(proto, 'width', 'width', true);
  definePercentSizeProp(proto, 'height', 'height', true);
  defineMinLengthProp(proto, 'minWidth', 'min-width');
  defineMinLengthProp(proto, 'minHeight', 'min-height');
  definePercentSizeProp(proto, 'maxWidth', 'max-width', false);
  definePercentSizeProp(proto, 'maxHeight', 'max-height', false);

  /* ---- Margin ---- */
  for (const [propName, cssName] of [
    ['marginTop', 'margin-top'],
    ['marginRight', 'margin-right'],
    ['marginBottom', 'margin-bottom'],
    ['marginLeft', 'margin-left'],
  ] as const) {
    defineAccessor<PercentLengthType, PercentLengthType | string | UnsetValue | undefined>(
      proto,
      propName,
      function () {
        return this._readMarginEdge(propName);
      },
      function (value) {
        this._writeMarginEdge(propName, cssName, value);
      },
    );
  }

  defineAccessor<string | PercentLengthType, string | PercentLengthType | UnsetValue | undefined>(
    proto,
    'margin',
    function () {
      return formatFourLengths(
        this.marginTop,
        this.marginRight,
        this.marginBottom,
        this.marginLeft,
      );
    },
    function (value) {
      const oldVal = this.margin;
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        this._clearPercentEdge('marginTop');
        this._clearPercentEdge('marginRight');
        this._clearPercentEdge('marginBottom');
        this._clearPercentEdge('marginLeft');
        this._setViewProp('margin', 'margin', value);
        this._notifyChange('margin', this.margin, oldVal);
        return;
      }
      this._batchViewUpdate(() => {
        if (typeof value === 'string') {
          const tokens = value.trim().split(/[\s,]+/).filter(Boolean);
          const parsed = tokens.map((t) => PercentLength.parse(t));
          const [t, r, b, l] = expandFourShorthand(parsed);
          this.marginTop = t;
          this.marginRight = r;
          this.marginBottom = b;
          this.marginLeft = l;
        } else {
          this.marginTop = value;
          this.marginRight = value;
          this.marginBottom = value;
          this.marginLeft = value;
        }
      });
      this._notifyChange('margin', this.margin, oldVal);
    },
  );

  /* ---- Padding ---- */
  defineLengthEdgeProp(proto, 'paddingTop', 'padding-top');
  defineLengthEdgeProp(proto, 'paddingRight', 'padding-right');
  defineLengthEdgeProp(proto, 'paddingBottom', 'padding-bottom');
  defineLengthEdgeProp(proto, 'paddingLeft', 'padding-left');
  defineFourFixedLengthShorthand(
    proto,
    'padding',
    'padding',
    ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'],
    true,
  );

  /* ---- Border Width & Radius ---- */
  defineLengthEdgeProp(proto, 'borderTopWidth', 'border-top-width');
  defineLengthEdgeProp(proto, 'borderRightWidth', 'border-right-width');
  defineLengthEdgeProp(proto, 'borderBottomWidth', 'border-bottom-width');
  defineLengthEdgeProp(proto, 'borderLeftWidth', 'border-left-width');
  defineFourFixedLengthShorthand(
    proto,
    'borderWidth',
    'border-width',
    ['borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'],
    false,
  );

  defineLengthEdgeProp(proto, 'borderTopLeftRadius', 'border-top-left-radius');
  defineLengthEdgeProp(proto, 'borderTopRightRadius', 'border-top-right-radius');
  defineLengthEdgeProp(proto, 'borderBottomRightRadius', 'border-bottom-right-radius');
  defineLengthEdgeProp(proto, 'borderBottomLeftRadius', 'border-bottom-left-radius');
  defineFourFixedLengthShorthand(
    proto,
    'borderRadius',
    'border-radius',
    [
      'borderTopLeftRadius',
      'borderTopRightRadius',
      'borderBottomRightRadius',
      'borderBottomLeftRadius',
    ],
    false,
  );

  /* ---- Flexbox ---- */
  defineSimpleLayoutProp<string>(proto, 'flexDirection', 'flex-direction', 'column');
  defineSimpleLayoutProp<string>(proto, 'flexWrap', 'flex-wrap', 'nowrap');
  defineSimpleLayoutProp<string>(proto, 'justifyContent', 'justify-content', 'flex-start');
  defineSimpleLayoutProp<string>(proto, 'alignItems', 'align-items', 'stretch');
  defineSimpleLayoutProp<string>(proto, 'alignContent', 'align-content', 'stretch');
  defineSimpleLayoutProp<string>(proto, 'alignSelf', 'align-self', 'auto');
  defineSimpleLayoutProp<number>(proto, 'order', 'order', 0);
  defineSimpleLayoutProp<number>(proto, 'flexGrow', 'flex-grow', 0);
  defineSimpleLayoutProp<number>(proto, 'flexShrink', 'flex-shrink', 1);

  defineAccessor<PercentLengthType, PercentLengthType | string | UnsetValue | undefined>(
    proto,
    'flexBasis',
    function () {
      return parsePercentLengthOrDefault(this._getViewProp('flexBasis'), 'auto');
    },
    function (value) {
      const oldVal = this.flexBasis;
      this._setViewProp('flexBasis', 'flex-basis', value);
      this._notifyChange('flexBasis', this.flexBasis, oldVal);
    },
  );

  defineAccessor<boolean, boolean | string | UnsetValue | undefined>(
    proto,
    'flexWrapBefore',
    function () {
      return Boolean(this._getViewProp('flexWrapBefore'));
    },
    function (value) {
      const oldVal = this.flexWrapBefore;
      this._setViewProp('flexWrapBefore', 'flex-wrap-before', value);
      this._notifyChange('flexWrapBefore', this.flexWrapBefore, oldVal);
    },
  );

  defineAccessor<LengthType, LengthType | string | UnsetValue | undefined>(
    proto,
    'gap',
    function () {
      return this._readLengthEdge('gap');
    },
    function (value) {
      if (typeof value === 'string') {
        const expanded = expandMasonShorthand('gap', value);
        if (expanded && this.view) {
          const targetView = this.view;
          this._batchViewUpdate(() => {
            for (const [subProp, subVal] of expanded) {
              dispatchApplyCssPropertyValue(targetView, subProp, subVal, 'local');
            }
          });
          return;
        }
      }
      this._writeLengthEdge('gap', 'gap', value);
    },
  );
  defineLengthEdgeProp(proto, 'rowGap', 'row-gap');
  defineLengthEdgeProp(proto, 'columnGap', 'column-gap');

  /* ---- W3C / Mason CSS Shorthands ---- */
  defineLocalShorthand(proto, 'flex', 'flex', function () {
    return `${this.flexGrow} ${this.flexShrink} ${typeof this.flexBasis === 'string' ? this.flexBasis : 'auto'}`;
  });
  defineLocalShorthand(proto, 'flexFlow', 'flex-flow', function () {
    return `${this.flexDirection} ${this.flexWrap}`;
  });
  defineLocalShorthand(proto, 'inset', 'inset', function () {
    return `${this._getViewProp('top') ?? 'auto'} ${this._getViewProp('right') ?? 'auto'} ${this._getViewProp('bottom') ?? 'auto'} ${this._getViewProp('left') ?? 'auto'}`;
  });
  defineLocalShorthand(proto, 'insetInline', 'inset-inline', function () {
    return `${this._getViewProp('left') ?? 'auto'} ${this._getViewProp('right') ?? 'auto'}`;
  });
  defineLocalShorthand(proto, 'insetBlock', 'inset-block', function () {
    return `${this._getViewProp('top') ?? 'auto'} ${this._getViewProp('bottom') ?? 'auto'}`;
  });
  defineLocalShorthand(proto, 'placeItems', 'place-items', function () {
    return `${this.alignItems} ${this._getViewProp('justifyItems') ?? 'stretch'}`;
  });
  defineLocalShorthand(proto, 'placeContent', 'place-content', function () {
    return `${this.alignContent} ${this.justifyContent}`;
  });
  defineLocalShorthand(proto, 'placeSelf', 'place-self', function () {
    return `${this.alignSelf} ${this._getViewProp('justifySelf') ?? 'auto'}`;
  });
  defineLocalShorthand(proto, 'marginInline', 'margin-inline', function () {
    return `${this._getViewProp('marginLeft') ?? 0} ${this._getViewProp('marginRight') ?? 0}`;
  });
  defineLocalShorthand(proto, 'marginBlock', 'margin-block', function () {
    return `${this._getViewProp('marginTop') ?? 0} ${this._getViewProp('marginBottom') ?? 0}`;
  });
  defineLocalShorthand(proto, 'paddingInline', 'padding-inline', function () {
    return `${this._getViewProp('paddingLeft') ?? 0} ${this._getViewProp('paddingRight') ?? 0}`;
  });
  defineLocalShorthand(proto, 'paddingBlock', 'padding-block', function () {
    return `${this._getViewProp('paddingTop') ?? 0} ${this._getViewProp('paddingBottom') ?? 0}`;
  });
  defineLocalShorthand(proto, 'border', 'border', function () {
    return `${this.borderTopWidth} ${this._getViewProp('borderTopStyle') ?? 'solid'} ${this._readColor('borderTopColor')?.hex ?? ''}`.trim();
  });
  defineLocalShorthand(proto, 'borderTop', 'border-top', function () {
    return `${this.borderTopWidth} ${this._getViewProp('borderTopStyle') ?? 'solid'} ${this._readColor('borderTopColor')?.hex ?? ''}`.trim();
  });
  defineLocalShorthand(proto, 'borderRight', 'border-right', function () {
    return `${this.borderRightWidth} ${this._getViewProp('borderRightStyle') ?? 'solid'} ${this._readColor('borderRightColor')?.hex ?? ''}`.trim();
  });
  defineLocalShorthand(proto, 'borderBottom', 'border-bottom', function () {
    return `${this.borderBottomWidth} ${this._getViewProp('borderBottomStyle') ?? 'solid'} ${this._readColor('borderBottomColor')?.hex ?? ''}`.trim();
  });
  defineLocalShorthand(proto, 'borderLeft', 'border-left', function () {
    return `${this.borderLeftWidth} ${this._getViewProp('borderLeftStyle') ?? 'solid'} ${this._readColor('borderLeftColor')?.hex ?? ''}`.trim();
  });
  defineLocalShorthand(proto, 'borderStyle', 'border-style', function () {
    return String(this._getViewProp('borderTopStyle') ?? 'none');
  });
}
