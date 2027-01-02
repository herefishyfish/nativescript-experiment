import {
  AlignItems,
  AlignSelf,
  DisplayMode,
  FlexDirection,
  FlexWrap,
  JustifyContent,
  PositionType,
  StyleUnit,
} from '@ns-experiment/kernel';

/**
 * MasonKit (`mason-core` / `mason-c`) native C ABI enum values & style buffer offsets.
 * Aligned with `triniwiz/nativescript-mason` `crates/mason-core/src/style/mod.rs`
 * and `tools/scripts/style-keys/style-keys.schema`.
 */

export enum MasonDisplay {
  None = 0,
  Flex = 1,
  Grid = 2,
  Block = 3,
  FlowRoot = 4,
}

export enum MasonPosition {
  Static = 0,
  Relative = 1,
  Absolute = 2,
  Fixed = 3,
  Sticky = 4,
}

export enum MasonFlexDirection {
  Row = 0,
  Column = 1,
  RowReverse = 2,
  ColumnReverse = 3,
}

export enum MasonFlexWrap {
  NoWrap = 0,
  Wrap = 1,
  WrapReverse = 2,
}

export enum MasonAlignItems {
  Normal = -1,
  Start = 0,
  End = 1,
  Center = 2,
  Baseline = 3,
  Stretch = 4,
  FlexStart = 5,
  FlexEnd = 6,
}

export enum MasonJustifyContent {
  Normal = -1,
  Start = 0,
  End = 1,
  Center = 2,
  Stretch = 3,
  SpaceBetween = 4,
  SpaceAround = 5,
  SpaceEvenly = 6,
  FlexStart = 7,
  FlexEnd = 8,
}

export enum MasonDimensionType {
  Auto = 0,
  Points = 1,
  Percent = 2,
}

/** Packed byte offsets into MasonKit's CoW style buffer (matching `style-keys.schema`). */
export const MASON_STYLE_KEYS = Object.freeze({
  DISPLAY: 0,
  POSITION: 1,
  DIRECTION: 2,
  FLEX_DIRECTION: 3,
  FLEX_WRAP: 4,
  OVERFLOW_X: 5,
  OVERFLOW_Y: 6,
  ALIGN_ITEMS: 7,
  ALIGN_SELF: 8,
  ALIGN_CONTENT: 9,
  JUSTIFY_ITEMS: 10,
  JUSTIFY_SELF: 11,
  JUSTIFY_CONTENT: 12,
  INSET_LEFT_TYPE: 13,
  INSET_RIGHT_TYPE: 14,
  INSET_TOP_TYPE: 15,
  INSET_BOTTOM_TYPE: 16,
  INSET_LEFT_VALUE: 17,
  INSET_RIGHT_VALUE: 21,
  INSET_TOP_VALUE: 25,
  INSET_BOTTOM_VALUE: 29,
  MARGIN_LEFT_TYPE: 33,
  MARGIN_RIGHT_TYPE: 34,
  MARGIN_TOP_TYPE: 35,
  MARGIN_BOTTOM_TYPE: 36,
  MARGIN_LEFT_VALUE: 37,
  MARGIN_RIGHT_VALUE: 41,
  MARGIN_TOP_VALUE: 45,
  MARGIN_BOTTOM_VALUE: 49,
  PADDING_LEFT_TYPE: 53,
  PADDING_RIGHT_TYPE: 54,
  PADDING_TOP_TYPE: 55,
  PADDING_BOTTOM_TYPE: 56,
  PADDING_LEFT_VALUE: 57,
  PADDING_RIGHT_VALUE: 61,
  PADDING_TOP_VALUE: 65,
  PADDING_BOTTOM_VALUE: 69,
  BORDER_LEFT_TYPE: 73,
  BORDER_RIGHT_TYPE: 74,
  BORDER_TOP_TYPE: 75,
  BORDER_BOTTOM_TYPE: 76,
  BORDER_LEFT_VALUE: 77,
  BORDER_RIGHT_VALUE: 81,
  BORDER_TOP_VALUE: 85,
  BORDER_BOTTOM_VALUE: 89,
  FLEX_GROW: 93,
  FLEX_SHRINK: 97,
  FLEX_BASIS_TYPE: 101,
  FLEX_BASIS_VALUE: 102,
  WIDTH_TYPE: 106,
  HEIGHT_TYPE: 107,
  WIDTH_VALUE: 108,
  HEIGHT_VALUE: 112,
  MIN_WIDTH_TYPE: 116,
  MIN_HEIGHT_TYPE: 117,
  MIN_WIDTH_VALUE: 118,
  MIN_HEIGHT_VALUE: 122,
  MAX_WIDTH_TYPE: 126,
  MAX_HEIGHT_TYPE: 127,
  MAX_WIDTH_VALUE: 128,
  MAX_HEIGHT_VALUE: 132,
  GAP_ROW_TYPE: 136,
  GAP_COLUMN_TYPE: 137,
  GAP_ROW_VALUE: 138,
  GAP_COLUMN_VALUE: 142,
});

export function toMasonDisplay(mode: DisplayMode): MasonDisplay {
  switch (mode) {
    case DisplayMode.NONE:
      return MasonDisplay.None;
    case DisplayMode.BLOCK:
      return MasonDisplay.Block;
    case DisplayMode.GRID:
      return MasonDisplay.Grid;
    case DisplayMode.FLEX:
    default:
      return MasonDisplay.Flex;
  }
}

export function toMasonPosition(pos: PositionType): MasonPosition {
  switch (pos) {
    case PositionType.ABSOLUTE:
      return MasonPosition.Absolute;
    case PositionType.RELATIVE:
    default:
      return MasonPosition.Relative;
  }
}

export function toMasonFlexDirection(dir: FlexDirection): MasonFlexDirection {
  switch (dir) {
    case FlexDirection.COLUMN:
      return MasonFlexDirection.Column;
    case FlexDirection.ROW_REVERSE:
      return MasonFlexDirection.RowReverse;
    case FlexDirection.COLUMN_REVERSE:
      return MasonFlexDirection.ColumnReverse;
    case FlexDirection.ROW:
    default:
      return MasonFlexDirection.Row;
  }
}

export function toMasonFlexWrap(wrap: FlexWrap): MasonFlexWrap {
  switch (wrap) {
    case FlexWrap.WRAP:
      return MasonFlexWrap.Wrap;
    case FlexWrap.WRAP_REVERSE:
      return MasonFlexWrap.WrapReverse;
    case FlexWrap.NO_WRAP:
    default:
      return MasonFlexWrap.NoWrap;
  }
}

export function toMasonJustifyContent(jc: JustifyContent): MasonJustifyContent {
  switch (jc) {
    case JustifyContent.FLEX_END:
      return MasonJustifyContent.FlexEnd;
    case JustifyContent.CENTER:
      return MasonJustifyContent.Center;
    case JustifyContent.SPACE_BETWEEN:
      return MasonJustifyContent.SpaceBetween;
    case JustifyContent.SPACE_AROUND:
      return MasonJustifyContent.SpaceAround;
    case JustifyContent.SPACE_EVENLY:
      return MasonJustifyContent.SpaceEvenly;
    case JustifyContent.FLEX_START:
    default:
      return MasonJustifyContent.FlexStart;
  }
}

export function toMasonAlignItems(ai: AlignItems): MasonAlignItems {
  switch (ai) {
    case AlignItems.FLEX_START:
      return MasonAlignItems.FlexStart;
    case AlignItems.FLEX_END:
      return MasonAlignItems.FlexEnd;
    case AlignItems.CENTER:
      return MasonAlignItems.Center;
    case AlignItems.BASELINE:
      return MasonAlignItems.Baseline;
    case AlignItems.STRETCH:
    default:
      return MasonAlignItems.Stretch;
  }
}

export function toMasonAlignSelf(as: AlignSelf): MasonAlignItems {
  switch (as) {
    case AlignSelf.STRETCH:
      return MasonAlignItems.Stretch;
    case AlignSelf.FLEX_START:
      return MasonAlignItems.FlexStart;
    case AlignSelf.FLEX_END:
      return MasonAlignItems.FlexEnd;
    case AlignSelf.CENTER:
      return MasonAlignItems.Center;
    case AlignSelf.BASELINE:
      return MasonAlignItems.Baseline;
    case AlignSelf.AUTO:
    default:
      return MasonAlignItems.Normal;
  }
}

export function toMasonDimensionType(unit: StyleUnit): MasonDimensionType {
  switch (unit) {
    case StyleUnit.POINTS:
      return MasonDimensionType.Points;
    case StyleUnit.PERCENT:
      return MasonDimensionType.Percent;
    case StyleUnit.AUTO:
    default:
      return MasonDimensionType.Auto;
  }
}
