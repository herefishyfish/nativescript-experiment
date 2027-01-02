import {
  EdgeMask,
  HostVisibility,
  PositionType,
  StyleProp,
  StyleUnit,
  TransformProp,
  f32ToU32,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  DesktopActivityProp,
  DesktopImageProp,
  DesktopInputProp,
  DesktopLayoutOpcode,
  DesktopProgressProp,
  DesktopScrollProp,
  DesktopSliderProp,
  DesktopStyleProp,
  DesktopSwitchProp,
  DesktopTextProp,
  DesktopViewProp,
  DesktopWidgetOpcode,
  parseDesktopColorRgba,
  parseDesktopDim,
  parseDesktopEdgePx,
} from '../protocol.js';
import type { DesktopHostDescriptor, DesktopRuntime } from '../runtime.js';
import {
  isCssExprValue,
  mapAlignContent,
  mapAlignItems,
  mapAlignSelf,
  mapDirection,
  mapDisplay,
  mapDock,
  mapFlexDirection,
  mapFlexWrap,
  mapFontWeight,
  mapHAlign,
  mapImageStretch,
  mapJustify,
  mapJustifyItems,
  mapJustifySelf,
  mapPosition,
  mapTextAlign,
  mapVAlign,
  mapVisibility,
  mapWritingMode,
  readCompatSymbolProps,
  readWebProp,
  setIfChanged,
  viewHasTap,
} from './prop-mappers.js';
import type { CompatViewNode, DesktopThemeFallbacks, SyncedState } from './types.js';
import { collectWebCssBlock } from './web-css.js';

type DesktopProducer = DesktopRuntime['producer'];

export function syncLayoutProps(
  producer: DesktopProducer,
  id: NodeId,
  op: number,
  view: CompatViewNode,
  st: SyncedState,
): void {
  // 1. Dimensions & min/max
  const emitDim = (key: string, prop: number, raw: unknown): void => {
    if (isCssExprValue(raw)) return; // Evaluated natively by Rust CSS block (0x25)
    const d = parseDesktopDim(raw);
    const sig = `${d.unit}:${d.value}`;
    setIfChanged(st, key, sig, () => producer.setStyleF32(id, prop, d.value, d.unit), '0:0');
  };
  emitDim('w', StyleProp.WIDTH, view.width);
  emitDim('h', StyleProp.HEIGHT, view.height);
  emitDim('minW', StyleProp.MIN_WIDTH, view.minWidth);
  emitDim('minH', StyleProp.MIN_HEIGHT, view.minHeight);
  emitDim('maxW', StyleProp.MAX_WIDTH, view.maxWidth);
  emitDim('maxH', StyleProp.MAX_HEIGHT, view.maxHeight);

  // 2. Margins & padding
  const mT = parseDesktopEdgePx(view.marginTop);
  const mR = parseDesktopEdgePx(view.marginRight);
  const mB = parseDesktopEdgePx(view.marginBottom);
  const mL = parseDesktopEdgePx(view.marginLeft);
  setIfChanged(st, 'mT', mT, () => producer.setStyleEdgesF32(id, StyleProp.MARGIN, mT, EdgeMask.TOP), 0);
  setIfChanged(st, 'mR', mR, () => producer.setStyleEdgesF32(id, StyleProp.MARGIN, mR, EdgeMask.RIGHT), 0);
  setIfChanged(st, 'mB', mB, () => producer.setStyleEdgesF32(id, StyleProp.MARGIN, mB, EdgeMask.BOTTOM), 0);
  setIfChanged(st, 'mL', mL, () => producer.setStyleEdgesF32(id, StyleProp.MARGIN, mL, EdgeMask.LEFT), 0);

  const pT = parseDesktopEdgePx(view.paddingTop);
  const pR = parseDesktopEdgePx(view.paddingRight);
  const pB = parseDesktopEdgePx(view.paddingBottom);
  const pL = parseDesktopEdgePx(view.paddingLeft);
  setIfChanged(st, 'pT', pT, () => producer.setStyleEdgesF32(id, StyleProp.PADDING, pT, EdgeMask.TOP), 0);
  setIfChanged(st, 'pR', pR, () => producer.setStyleEdgesF32(id, StyleProp.PADDING, pR, EdgeMask.RIGHT), 0);
  setIfChanged(st, 'pB', pB, () => producer.setStyleEdgesF32(id, StyleProp.PADDING, pB, EdgeMask.BOTTOM), 0);
  setIfChanged(st, 'pL', pL, () => producer.setStyleEdgesF32(id, StyleProp.PADDING, pL, EdgeMask.LEFT), 0);

  // 3. Alignment & container-specific layout props
  const hA = mapHAlign(view.horizontalAlignment);
  const vA = mapVAlign(view.verticalAlignment);
  setIfChanged(st, 'hA', hA, () => producer.setStyleI32(id, DesktopStyleProp.HORIZONTAL_ALIGNMENT, hA), 0);
  setIfChanged(st, 'vA', vA, () => producer.setStyleI32(id, DesktopStyleProp.VERTICAL_ALIGNMENT, vA), 0);

  const gap = Number(view.gap) || 0;
  const rGap = Number(view.rowGap) || 0;
  const cGap = Number(view.columnGap) || 0;
  setIfChanged(st, 'gap', gap, () => producer.setStyleF32(id, StyleProp.GAP, gap), 0);
  setIfChanged(st, 'rGap', rGap, () => producer.setStyleF32(id, StyleProp.ROW_GAP, rGap), 0);
  setIfChanged(st, 'cGap', cGap, () => producer.setStyleF32(id, StyleProp.COLUMN_GAP, cGap), 0);

  if (op === DesktopWidgetOpcode.STACK_LAYOUT || op === DesktopWidgetOpcode.WRAP_LAYOUT) {
    const defHoriz = op === DesktopWidgetOpcode.WRAP_LAYOUT;
    const orient = view.orientation ? (view.orientation === 'horizontal' ? 1 : 0) : defHoriz ? 1 : 0;
    setIfChanged(
      st,
      'orient',
      orient,
      () => producer.setStyleI32(id, DesktopStyleProp.ORIENTATION, orient),
      defHoriz ? 1 : 0,
    );
  }
  if (op === DesktopWidgetOpcode.WRAP_LAYOUT) {
    const iw = view.itemWidth !== undefined && view.itemWidth !== 'auto' ? parseDesktopEdgePx(view.itemWidth) : -1;
    const ih = view.itemHeight !== undefined && view.itemHeight !== 'auto' ? parseDesktopEdgePx(view.itemHeight) : -1;
    setIfChanged(st, 'wiW', iw, () => producer.setStyleF32(id, DesktopStyleProp.WRAP_ITEM_WIDTH, iw), -1);
    setIfChanged(st, 'wiH', ih, () => producer.setStyleF32(id, DesktopStyleProp.WRAP_ITEM_HEIGHT, ih), -1);
  }
  if (op === DesktopWidgetOpcode.GRID_LAYOUT) {
    const rowsStr = view.rows || view.getRows?.().map((s) => s.toSpecString()).join(',') || '';
    const colsStr = view.columns || view.getColumns?.().map((s) => s.toSpecString()).join(',') || '';
    setIfChanged(
      st,
      'gRows',
      rowsStr,
      () => producer.setWidgetStringProp(id, DesktopWidgetOpcode.VIEW, DesktopViewProp.GRID_ROWS_SPEC, rowsStr),
      '',
    );
    setIfChanged(
      st,
      'gCols',
      colsStr,
      () => producer.setWidgetStringProp(id, DesktopWidgetOpcode.VIEW, DesktopViewProp.GRID_COLS_SPEC, colsStr),
      '',
    );
  }
  if (op === DesktopWidgetOpcode.FLEXBOX_LAYOUT || op === DesktopWidgetOpcode.VIEW) {
    const fd = mapFlexDirection(view.flexDirection);
    const fw = mapFlexWrap(view.flexWrap);
    const jc = mapJustify(view.justifyContent);
    const ai = mapAlignItems(view.alignItems);
    setIfChanged(st, 'fd', fd, () => producer.setStyleI32(id, StyleProp.FLEX_DIRECTION, fd), 0);
    setIfChanged(st, 'fw', fw, () => producer.setStyleI32(id, StyleProp.FLEX_WRAP, fw), 0);
    setIfChanged(st, 'jc', jc, () => producer.setStyleI32(id, StyleProp.JUSTIFY_CONTENT, jc), 0);
    setIfChanged(st, 'ai', ai, () => producer.setStyleI32(id, StyleProp.ALIGN_ITEMS, ai), 0);
  }
  if (op === DesktopWidgetOpcode.DOCK_LAYOUT) {
    const slc = view.stretchLastChild !== false ? 1 : 0;
    setIfChanged(st, 'slc', slc, () => producer.setStyleI32(id, DesktopStyleProp.STRETCH_LAST_CHILD, slc), 1);
  }

  // Child attached layout props (Grid/Flex/Dock/Absolute)
  const gRow = Number(view.row) || 0;
  const gCol = Number(view.col) || 0;
  const gRS = Math.max(1, Number(view.rowSpan) || 1);
  const gCS = Math.max(1, Number(view.colSpan) || 1);
  setIfChanged(st, 'gR', gRow, () => producer.setStyleI32(id, DesktopStyleProp.GRID_ROW, gRow), 0);
  setIfChanged(st, 'gC', gCol, () => producer.setStyleI32(id, DesktopStyleProp.GRID_COL, gCol), 0);
  setIfChanged(st, 'gRS', gRS, () => producer.setStyleI32(id, DesktopStyleProp.GRID_ROW_SPAN, gRS), 1);
  setIfChanged(st, 'gCS', gCS, () => producer.setStyleI32(id, DesktopStyleProp.GRID_COL_SPAN, gCS), 1);

  const fg = Number(view.flexGrow) || 0;
  const fs = view.flexShrink !== undefined ? Number(view.flexShrink) : 1;
  const aSelf = mapAlignSelf(view.alignSelf);
  const fOrd = Number(view.order) || 0;
  setIfChanged(st, 'fg', fg, () => producer.setStyleF32(id, StyleProp.FLEX_GROW, fg), 0);
  setIfChanged(st, 'fs', fs, () => producer.setStyleF32(id, StyleProp.FLEX_SHRINK, fs), 1);
  emitDim('fb', StyleProp.FLEX_BASIS, view.flexBasis);
  setIfChanged(st, 'aSelf', aSelf, () => producer.setStyleI32(id, StyleProp.ALIGN_SELF, aSelf), 0);
  setIfChanged(st, 'fOrd', fOrd, () => producer.setStyleI32(id, DesktopStyleProp.FLEX_ORDER, fOrd), 0);

  const dk = mapDock(view.dock);
  setIfChanged(st, 'dk', dk, () => producer.setStyleI32(id, DesktopStyleProp.DOCK, dk), 0);
  const aL = parseDesktopEdgePx(view.left);
  const aT = parseDesktopEdgePx(view.top);
  setIfChanged(st, 'aL', aL, () => producer.setStyleF32(id, DesktopStyleProp.ABS_LEFT, aL), 0);
  setIfChanged(st, 'aT', aT, () => producer.setStyleF32(id, DesktopStyleProp.ABS_TOP, aT), 0);

  // 3b. Web / CSS Grid & Mason layout props
  const symProps = readCompatSymbolProps(view);
  const rawDisplay = readWebProp<string>(view, 'display');
  const dispVal = mapDisplay(rawDisplay);
  if (dispVal !== null) {
    setIfChanged(st, 'disp', dispVal, () => producer.setStyleI32(id, StyleProp.DISPLAY, dispVal), -1);
  }

  const rawPos = readWebProp<string>(view, 'position');
  const posVal = mapPosition(rawPos);
  setIfChanged(st, 'pos', posVal, () => producer.setStyleI32(id, StyleProp.POSITION_TYPE, posVal), 0);

  const hasExplicitProp = (key: string, val: unknown): boolean => {
    if (val === undefined || val === null || val === 'auto') return false;
    if (val !== 0 && val !== '') return true;
    return (
      Object.prototype.hasOwnProperty.call(view, key) ||
      Boolean(symProps?.has(key)) ||
      (view.style !== undefined && Object.prototype.hasOwnProperty.call(view.style, key))
    );
  };
  const rawTop = readWebProp(view, 'top');
  const rawRight = readWebProp(view, 'right');
  const rawBottom = readWebProp(view, 'bottom');
  const rawLeft = readWebProp(view, 'left');
  if (posVal === PositionType.ABSOLUTE || rawRight !== undefined || rawBottom !== undefined) {
    if (hasExplicitProp('top', rawTop)) {
      const v = parseDesktopEdgePx(rawTop);
      setIfChanged(st, 'inT', v, () => producer.setStyleEdgesF32(id, StyleProp.INSET, v, EdgeMask.TOP), NaN);
    }
    if (hasExplicitProp('right', rawRight)) {
      const v = parseDesktopEdgePx(rawRight);
      setIfChanged(st, 'inR', v, () => producer.setStyleEdgesF32(id, StyleProp.INSET, v, EdgeMask.RIGHT), NaN);
    }
    if (hasExplicitProp('bottom', rawBottom)) {
      const v = parseDesktopEdgePx(rawBottom);
      setIfChanged(st, 'inB', v, () => producer.setStyleEdgesF32(id, StyleProp.INSET, v, EdgeMask.BOTTOM), NaN);
    }
    if (hasExplicitProp('left', rawLeft)) {
      const v = parseDesktopEdgePx(rawLeft);
      setIfChanged(st, 'inL', v, () => producer.setStyleEdgesF32(id, StyleProp.INSET, v, EdgeMask.LEFT), NaN);
    }
  }

  const rawAspect = readWebProp<number>(view, 'aspectRatio');
  const aspect = typeof rawAspect === 'number' && Number.isFinite(rawAspect) && rawAspect > 0 ? rawAspect : 0;
  setIfChanged(
    st,
    'ar',
    aspect,
    () => producer.setStyleF32(id, StyleProp.ASPECT_RATIO, aspect, StyleUnit.POINTS),
    0,
  );

  const emitLayoutStr = (key: string, propId: number, raw: unknown): void => {
    if (raw === undefined || raw === null) return;
    const str = String(raw).trim();
    setIfChanged(
      st,
      key,
      str,
      () => producer.setWidgetStringProp(id, DesktopLayoutOpcode.LAYOUT_SET_STR, propId, str),
      '',
    );
  };

  emitLayoutStr('gtc', DesktopStyleProp.GRID_TEMPLATE_COLS, readWebProp(view, 'gridTemplateColumns'));
  emitLayoutStr('gtr', DesktopStyleProp.GRID_TEMPLATE_ROWS, readWebProp(view, 'gridTemplateRows'));
  emitLayoutStr('gac', DesktopStyleProp.GRID_AUTO_COLS, readWebProp(view, 'gridAutoColumns'));
  emitLayoutStr('gar', DesktopStyleProp.GRID_AUTO_ROWS, readWebProp(view, 'gridAutoRows'));
  emitLayoutStr('gaf', DesktopStyleProp.GRID_AUTO_FLOW, readWebProp(view, 'gridAutoFlow'));
  emitLayoutStr('gcol', DesktopStyleProp.GRID_COLUMN, readWebProp(view, 'gridColumn'));
  emitLayoutStr('grow', DesktopStyleProp.GRID_ROW_SHORTHAND, readWebProp(view, 'gridRow'));
  emitLayoutStr('gcs', DesktopStyleProp.GRID_COL_START, readWebProp(view, 'gridColumnStart'));
  emitLayoutStr('gce', DesktopStyleProp.GRID_COL_END, readWebProp(view, 'gridColumnEnd'));
  emitLayoutStr('grs', DesktopStyleProp.GRID_ROW_START, readWebProp(view, 'gridRowStart'));
  emitLayoutStr('gre', DesktopStyleProp.GRID_ROW_END, readWebProp(view, 'gridRowEnd'));
  emitLayoutStr('gta', DesktopStyleProp.GRID_TEMPLATE_AREAS, readWebProp(view, 'gridTemplateAreas'));
  emitLayoutStr('ga', DesktopStyleProp.GRID_AREA, readWebProp(view, 'gridArea'));

  const dirVal = mapDirection(readWebProp<string>(view, 'direction'));
  if (dirVal !== null) {
    setIfChanged(st, 'dir', dirVal, () => producer.setStyleI32(id, DesktopStyleProp.DIRECTION, dirVal), 0);
  }
  const wmVal = mapWritingMode(readWebProp<string>(view, 'writingMode'));
  if (wmVal !== null) {
    setIfChanged(st, 'wm', wmVal, () => producer.setStyleI32(id, DesktopStyleProp.WRITING_MODE, wmVal), 0);
  }
  const rawZ = readWebProp<number | string>(view, 'zIndex');
  if (rawZ !== undefined && rawZ !== null && rawZ !== '' && rawZ !== 'auto') {
    const zNum = typeof rawZ === 'number' ? rawZ : Number.parseInt(String(rawZ), 10);
    if (Number.isFinite(zNum)) {
      setIfChanged(
        st,
        'zi',
        Math.round(zNum),
        () => producer.setStyleI32(id, DesktopStyleProp.Z_INDEX, Math.round(zNum)),
        0,
      );
    }
  }

  const ac = mapAlignContent(readWebProp<string>(view, 'alignContent'));
  if (ac !== null) {
    setIfChanged(st, 'ac', ac, () => producer.setStyleI32(id, DesktopStyleProp.ALIGN_CONTENT, ac), -1);
  }
  const ji = mapJustifyItems(readWebProp<string>(view, 'justifyItems'));
  if (ji !== null) {
    setIfChanged(st, 'ji', ji, () => producer.setStyleI32(id, DesktopStyleProp.JUSTIFY_ITEMS, ji), -1);
  }
  const js = mapJustifySelf(readWebProp<string>(view, 'justifySelf'));
  if (js !== null) {
    setIfChanged(st, 'js', js, () => producer.setStyleI32(id, DesktopStyleProp.JUSTIFY_SELF, js), -1);
  }

  // 3c. Mason.1 full Web CSS declaration block (`NS_MASON_RING_OP_APPLY_CSS_BLOCK = 0x25`)
  const cssBlock = collectWebCssBlock(view, st.props.has('cssBlk'), symProps);
  if (cssBlock.length > 0 || st.props.has('cssBlk')) {
    setIfChanged(
      st,
      'cssBlk',
      cssBlock,
      () => producer.setWidgetStringProp(id, DesktopLayoutOpcode.APPLY_CSS_BLOCK, 0, cssBlock),
      '',
    );
  }
}

export function syncVisualAndTransformProps(
  producer: DesktopProducer,
  id: NodeId,
  op: number,
  view: CompatViewNode,
  st: SyncedState,
): { isSwitch: boolean; isProgress: boolean; rawBg: number } {
  const isSwitch = op === DesktopWidgetOpcode.STD_SWITCH || op === DesktopWidgetOpcode.SWITCH;
  const isProgress = op === DesktopWidgetOpcode.STD_PROGRESS || op === DesktopWidgetOpcode.PROGRESS;
  const rawBg = parseDesktopColorRgba(view.backgroundColor, 0);
  const hostBg = isSwitch || isProgress ? 0 : rawBg;
  setIfChanged(st, 'bg', hostBg, () => producer.setHostBgColor(id, hostBg), 0);

  const opacity = typeof view.opacity === 'number' && Number.isFinite(view.opacity) ? view.opacity : 1;
  setIfChanged(st, 'op', opacity, () => producer.setHostOpacity(id, opacity), 1);

  const vis = mapVisibility(view.visibility);
  setIfChanged(st, 'vis', vis, () => producer.setHostVisibility(id, vis), HostVisibility.VISIBLE);

  const radius = Number(view.borderTopLeftRadius) || 0;
  const bWidth = Number(view.borderTopWidth) || 0;
  const bColor = parseDesktopColorRgba(view.borderTopColor, 0);

  const hasSurfacePaint = hostBg !== 0 || radius > 0 || (bWidth > 0 && bColor !== 0);
  const clip = Boolean(view.clipToOutline || (view.clipToBounds && hasSurfacePaint));
  setIfChanged(st, 'clip', clip, () => producer.setHostClip(id, clip), false);
  setIfChanged(
    st,
    'rad',
    radius,
    () => producer.setWidgetProp(id, DesktopWidgetOpcode.VIEW, DesktopViewProp.CORNER_RADIUS, f32ToU32(radius)),
    0,
  );
  setIfChanged(
    st,
    'bw',
    bWidth,
    () => producer.setWidgetProp(id, DesktopWidgetOpcode.VIEW, DesktopViewProp.BORDER_WIDTH, f32ToU32(bWidth)),
    0,
  );
  setIfChanged(
    st,
    'bc',
    bColor,
    () => producer.setWidgetProp(id, DesktopWidgetOpcode.VIEW, DesktopViewProp.BORDER_COLOR, bColor),
    0,
  );

  const tx = Number(view.translateX) || 0;
  const ty = Number(view.translateY) || 0;
  const sx = view.scaleX !== undefined && Number.isFinite(view.scaleX) ? view.scaleX : 1;
  const sy = view.scaleY !== undefined && Number.isFinite(view.scaleY) ? view.scaleY : 1;
  const rot = Number(view.rotate) || 0;
  const ox = view.originX !== undefined && Number.isFinite(view.originX) ? view.originX : 0.5;
  const oy = view.originY !== undefined && Number.isFinite(view.originY) ? view.originY : 0.5;
  setIfChanged(st, 'tx', tx, () => producer.setHostTransform(id, TransformProp.TRANSLATE_X, tx), 0);
  setIfChanged(st, 'ty', ty, () => producer.setHostTransform(id, TransformProp.TRANSLATE_Y, ty), 0);
  setIfChanged(st, 'sx', sx, () => producer.setHostTransform(id, TransformProp.SCALE_X, sx), 1);
  setIfChanged(st, 'sy', sy, () => producer.setHostTransform(id, TransformProp.SCALE_Y, sy), 1);
  setIfChanged(st, 'rot', rot, () => producer.setHostTransform(id, TransformProp.ROTATE, rot), 0);
  setIfChanged(st, 'ox', ox, () => producer.setHostTransform(id, TransformProp.ORIGIN_X, ox), 0.5);
  setIfChanged(st, 'oy', oy, () => producer.setHostTransform(id, TransformProp.ORIGIN_Y, oy), 0.5);

  const isBtnOp = op === DesktopWidgetOpcode.STD_BUTTON || op === DesktopWidgetOpcode.BUTTON;
  const tapEnabled = viewHasTap(view) || isBtnOp;
  setIfChanged(
    st,
    'tap',
    tapEnabled,
    () => producer.setWidgetProp(id, DesktopWidgetOpcode.VIEW, DesktopViewProp.TAP_ENABLED, tapEnabled ? 1 : 0),
    isBtnOp,
  );

  return { isSwitch, isProgress, rawBg };
}

export function syncWidgetProps(
  producer: DesktopProducer,
  id: NodeId,
  op: number,
  view: CompatViewNode,
  st: SyncedState,
  isSwitch: boolean,
  isProgress: boolean,
  rawBg: number,
  theme: DesktopThemeFallbacks,
  darkMode: boolean,
  descriptor: DesktopHostDescriptor,
): void {
  const defaultTextCol = darkMode ? theme.darkTextFallback : theme.lightTextFallback;
  const defaultAccent = darkMode ? theme.darkAccentFallback : theme.lightAccentFallback;
  const defaultActivityAccent = parseDesktopColorRgba(
    descriptor.defaultActivityAccentColor,
    theme.isLinux ? defaultAccent : 0x60cdffff,
  );

  if (
    op === DesktopWidgetOpcode.LABEL ||
    op === DesktopWidgetOpcode.TEXT ||
    op === DesktopWidgetOpcode.STD_BUTTON ||
    op === DesktopWidgetOpcode.BUTTON ||
    op === DesktopWidgetOpcode.TEXT_FIELD ||
    op === DesktopWidgetOpcode.TEXT_VIEW ||
    op === DesktopWidgetOpcode.SEARCH_BAR ||
    op === DesktopWidgetOpcode.INPUT
  ) {
    const isBtn = op === DesktopWidgetOpcode.STD_BUTTON || op === DesktopWidgetOpcode.BUTTON;
    const isInp =
      op === DesktopWidgetOpcode.TEXT_FIELD ||
      op === DesktopWidgetOpcode.TEXT_VIEW ||
      op === DesktopWidgetOpcode.SEARCH_BAR ||
      op === DesktopWidgetOpcode.INPUT;
    const wop = isInp
      ? DesktopWidgetOpcode.INPUT
      : isBtn
        ? DesktopWidgetOpcode.BUTTON
        : DesktopWidgetOpcode.TEXT;
    const textVal = view.formattedText ? view.formattedText.toString() : String(view.text ?? '');
    const fontSize = Number.isFinite(view.fontSize) && (view.fontSize ?? 0) > 0 ? view.fontSize! : 14;
    const textCol = parseDesktopColorRgba(view.color, defaultTextCol);
    const tAlign = mapTextAlign(view.textAlignment, isBtn);
    const weight = mapFontWeight(view.fontWeight);
    const italic = view.fontStyle === 'italic';
    const wrap = Boolean(view.textWrap);
    const maxLines = Number(view.maxLines) || 0;
    const family = view.fontFamily ? String(view.fontFamily) : '';

    setIfChanged(st, 'txt', textVal, () => producer.setWidgetStringProp(id, wop, DesktopTextProp.TEXT, textVal));
    setIfChanged(st, 'fsz', fontSize, () => producer.setWidgetPropF32(id, wop, DesktopTextProp.FONT_SIZE, fontSize));
    setIfChanged(st, 'tcol', textCol, () => producer.setWidgetProp(id, wop, DesktopTextProp.COLOR, textCol));
    setIfChanged(st, 'ta', tAlign, () => producer.setWidgetProp(id, wop, DesktopTextProp.TEXT_ALIGN, tAlign));
    setIfChanged(st, 'fwg', weight, () => producer.setWidgetProp(id, wop, DesktopTextProp.FONT_WEIGHT, weight));
    setIfChanged(st, 'fit', italic, () => producer.setWidgetProp(id, wop, DesktopTextProp.FONT_ITALIC, italic ? 1 : 0));
    setIfChanged(st, 'twr', wrap, () => producer.setWidgetProp(id, wop, DesktopTextProp.TEXT_WRAP, wrap ? 1 : 0));
    setIfChanged(st, 'mln', maxLines, () => producer.setWidgetProp(id, wop, DesktopTextProp.MAX_LINES, maxLines));
    if (family) {
      setIfChanged(st, 'ffam', family, () =>
        producer.setWidgetStringProp(id, wop, DesktopTextProp.FONT_FAMILY, family),
      );
    }

    if (isInp) {
      const hint = String(view.hint ?? '');
      const pCol = parseDesktopColorRgba(view.placeholderColor, darkMode ? 0x9ca3afcc : 0x6b7280cc);
      const editable = view.editable !== false;
      const secure = Boolean(view.secure);
      const maxLen = Number.isFinite(view.maxLength) ? Math.max(0, view.maxLength!) : 0;
      setIfChanged(st, 'hint', hint, () => producer.setWidgetStringProp(id, wop, DesktopInputProp.HINT, hint));
      setIfChanged(st, 'pcol', pCol, () => producer.setWidgetProp(id, wop, DesktopInputProp.PLACEHOLDER_COLOR, pCol));
      setIfChanged(st, 'ed', editable, () => producer.setWidgetProp(id, wop, DesktopInputProp.EDITABLE, editable ? 1 : 0));
      setIfChanged(st, 'sec', secure, () => producer.setWidgetProp(id, wop, DesktopInputProp.SECURE, secure ? 1 : 0));
      setIfChanged(st, 'ml', maxLen, () => producer.setWidgetProp(id, wop, DesktopInputProp.MAX_LENGTH, maxLen));
    }
  } else if (isSwitch) {
    const checked = Boolean(view.checked);
    const accent = parseDesktopColorRgba(view.color ?? view.backgroundColor, defaultAccent);
    const offBg = parseDesktopColorRgba(view.offBackgroundColor, 0);
    setIfChanged(st, 'chk', checked, () =>
      producer.setWidgetProp(id, DesktopWidgetOpcode.SWITCH, DesktopSwitchProp.CHECKED, checked ? 1 : 0),
    );
    setIfChanged(st, 'acc', accent, () =>
      producer.setWidgetProp(id, DesktopWidgetOpcode.SWITCH, DesktopSwitchProp.ACCENT_COLOR, accent),
    );
    setIfChanged(st, 'offBg', offBg, () =>
      producer.setWidgetProp(id, DesktopWidgetOpcode.SWITCH, DesktopSwitchProp.OFF_BG_COLOR, offBg),
    );
  } else if (op === DesktopWidgetOpcode.STD_SLIDER || op === DesktopWidgetOpcode.SLIDER) {
    const val = Number(view.value) || 0;
    const minV = Number(view.minValue) || 0;
    const maxV = view.maxValue !== undefined ? Number(view.maxValue) : 100;
    const accent = parseDesktopColorRgba(view.color ?? view.backgroundColor, defaultAccent);
    setIfChanged(st, 'sMin', minV, () =>
      producer.setWidgetPropF32(id, DesktopWidgetOpcode.SLIDER, DesktopSliderProp.MIN_VALUE, minV),
    );
    setIfChanged(st, 'sMax', maxV, () =>
      producer.setWidgetPropF32(id, DesktopWidgetOpcode.SLIDER, DesktopSliderProp.MAX_VALUE, maxV),
    );
    setIfChanged(st, 'sVal', val, () =>
      producer.setWidgetPropF32(id, DesktopWidgetOpcode.SLIDER, DesktopSliderProp.VALUE, val),
    );
    setIfChanged(st, 'acc', accent, () =>
      producer.setWidgetProp(id, DesktopWidgetOpcode.SLIDER, DesktopSliderProp.ACCENT_COLOR, accent),
    );
  } else if (isProgress) {
    const val = Number(view.value) || 0;
    const maxV = view.maxValue !== undefined ? Number(view.maxValue) : 100;
    const accent = parseDesktopColorRgba(view.color, defaultAccent);
    const track = rawBg;
    setIfChanged(st, 'pMax', maxV, () =>
      producer.setWidgetPropF32(id, DesktopWidgetOpcode.PROGRESS, DesktopProgressProp.MAX_VALUE, maxV),
    );
    setIfChanged(st, 'pVal', val, () =>
      producer.setWidgetPropF32(id, DesktopWidgetOpcode.PROGRESS, DesktopProgressProp.VALUE, val),
    );
    setIfChanged(st, 'acc', accent, () =>
      producer.setWidgetProp(id, DesktopWidgetOpcode.PROGRESS, DesktopProgressProp.ACCENT_COLOR, accent),
    );
    setIfChanged(st, 'trk', track, () =>
      producer.setWidgetProp(id, DesktopWidgetOpcode.PROGRESS, DesktopProgressProp.TRACK_COLOR, track),
    );
  } else if (
    op === DesktopWidgetOpcode.STD_ACTIVITY_INDICATOR ||
    op === DesktopWidgetOpcode.ACTIVITY_INDICATOR
  ) {
    const busy = Boolean(view.busy);
    const accent = parseDesktopColorRgba(view.color, defaultActivityAccent);
    setIfChanged(st, 'busy', busy, () =>
      producer.setWidgetProp(id, DesktopWidgetOpcode.ACTIVITY_INDICATOR, DesktopActivityProp.BUSY, busy ? 1 : 0),
    );
    setIfChanged(st, 'acc', accent, () =>
      producer.setWidgetProp(id, DesktopWidgetOpcode.ACTIVITY_INDICATOR, DesktopActivityProp.ACCENT_COLOR, accent),
    );
  } else if (op === DesktopWidgetOpcode.SCROLL_VIEW || op === DesktopWidgetOpcode.SCROLL) {
    const orient = view.orientation === 'horizontal' ? 1 : 0;
    const showBar = view.scrollBarIndicatorVisible !== false ? 1 : 0;
    setIfChanged(st, 'sOri', orient, () =>
      producer.setWidgetProp(id, DesktopWidgetOpcode.SCROLL, DesktopScrollProp.ORIENTATION, orient),
    );
    setIfChanged(st, 'sBar', showBar, () =>
      producer.setWidgetProp(id, DesktopWidgetOpcode.SCROLL, DesktopScrollProp.SHOW_INDICATOR, showBar),
    );
  } else if (op === DesktopWidgetOpcode.STD_IMAGE || op === DesktopWidgetOpcode.IMAGE) {
    const src = typeof view.src === 'string' ? view.src : '';
    const stretch = mapImageStretch(view.stretch);
    setIfChanged(st, 'src', src, () =>
      producer.setWidgetStringProp(id, DesktopWidgetOpcode.IMAGE, DesktopImageProp.SRC, src),
    );
    setIfChanged(st, 'str', stretch, () =>
      producer.setWidgetProp(id, DesktopWidgetOpcode.IMAGE, DesktopImageProp.STRETCH, stretch),
    );
  }
}
