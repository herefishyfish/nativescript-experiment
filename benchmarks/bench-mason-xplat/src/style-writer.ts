import { MasonBatchEncoder } from '@ns-experiment/layout-mason';

/**
 * Exact byte offsets into MasonKit's 920-byte shared style buffer
 * (`org.nativescript.mason.masonkit.StyleKeys` / `style-keys.schema`).
 */
export const SK = {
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

  BORDER_LEFT_STYLE: 198,
  BORDER_RIGHT_STYLE: 199,
  BORDER_TOP_STYLE: 200,
  BORDER_BOTTOM_STYLE: 201,

  BORDER_LEFT_COLOR: 202,
  BORDER_RIGHT_COLOR: 206,
  BORDER_TOP_COLOR: 210,
  BORDER_BOTTOM_COLOR: 214,

  BORDER_RADIUS_TOP_LEFT_X_TYPE: 218,
  BORDER_RADIUS_TOP_LEFT_Y_TYPE: 219,
  BORDER_RADIUS_TOP_RIGHT_X_TYPE: 220,
  BORDER_RADIUS_TOP_RIGHT_Y_TYPE: 221,
  BORDER_RADIUS_BOTTOM_RIGHT_X_TYPE: 222,
  BORDER_RADIUS_BOTTOM_RIGHT_Y_TYPE: 223,
  BORDER_RADIUS_BOTTOM_LEFT_X_TYPE: 224,
  BORDER_RADIUS_BOTTOM_LEFT_Y_TYPE: 225,
  BORDER_RADIUS_TOP_LEFT_X_VALUE: 226,
  BORDER_RADIUS_TOP_LEFT_Y_VALUE: 230,
  BORDER_RADIUS_TOP_RIGHT_X_VALUE: 234,
  BORDER_RADIUS_TOP_RIGHT_Y_VALUE: 238,
  BORDER_RADIUS_BOTTOM_RIGHT_X_VALUE: 242,
  BORDER_RADIUS_BOTTOM_RIGHT_Y_VALUE: 246,
  BORDER_RADIUS_BOTTOM_LEFT_X_VALUE: 250,
  BORDER_RADIUS_BOTTOM_LEFT_Y_VALUE: 254,

  // REF_COUNT is 320..323 (reserved, never written)
  FONT_COLOR: 324,
  FONT_COLOR_STATE: 328,
  FONT_SIZE: 329,
  FONT_SIZE_TYPE: 333,
  FONT_SIZE_STATE: 334,
  FONT_WEIGHT: 335,
  FONT_WEIGHT_STATE: 339,

  BACKGROUND_COLOR: 348,
  BACKGROUND_COLOR_STATE: 352,

  LETTER_SPACING: 363,
  LETTER_SPACING_STATE: 367,

  LINE_HEIGHT: 384,
  LINE_HEIGHT_STATE: 388,
  LINE_HEIGHT_TYPE: 389,

  LINE_CLAMP: 593,
  LINE_CLAMP_STATE: 597,
} as const;

/**
 * 128-bit `StateKeys` dirty mask bits (`lowLo: 0..31`, `lowHi: 32..63`, `highLo: 64..95`, `highHi: 96..127`).
 */
export const ST_LOW_LO = {
  DISPLAY: 1 << 0,
  FLEX_DIRECTION: 1 << 3,
  FLEX_WRAP: 1 << 4,
  OVERFLOW_X: 1 << 5,
  OVERFLOW_Y: 1 << 6,
  ALIGN_ITEMS: 1 << 7,
  ALIGN_CONTENT: 1 << 9,
  MARGIN: 1 << 14,
  PADDING: 1 << 15,
  BORDER: 1 << 16,
  FLEX_GROW: 1 << 17,
  FLEX_SHRINK: 1 << 18,
  FLEX_BASIS: 1 << 19,
  SIZE: 1 << 20,
  MIN_SIZE: 1 << 21,
} as const;

export const ST_LOW_HI = {
  BORDER_STYLE: 1 << (40 - 32),
  BORDER_RADIUS: 1 << (41 - 32),
  BORDER_COLOR: 1 << (42 - 32),
  FONT_COLOR: 1 << (50 - 32),
  BACKGROUND_COLOR: 1 << (55 - 32),
  FONT_SIZE: 1 << (56 - 32),
} as const;

export const ST_HIGH_LO = {
  FONT_WEIGHT: 1 << (64 - 64),
  LINE_HEIGHT: 1 << (65 - 64),
  LETTER_SPACING: 1 << (70 - 64),
  LINE_CLAMP: 1 << (80 - 64),
} as const;

export const MDisplay = {
  None: 0,
  Flex: 1,
  Grid: 2,
  Block: 3,
} as const;

export const MFlexDirection = {
  Row: 0,
  Column: 1,
} as const;

export const MFlexWrap = {
  NoWrap: 0,
  Wrap: 1,
} as const;

export const MAlignItems = {
  Normal: -1,
  Start: 0,
  End: 1,
  Center: 2,
  Baseline: 3,
  Stretch: 4,
  FlexStart: 5,
  FlexEnd: 6,
} as const;

export const MAlignContent = {
  Normal: -1,
  Start: 0,
  End: 1,
  Center: 2,
  Stretch: 3,
  FlexStart: 7,
  FlexEnd: 8,
} as const;

export const MBorderStyle = {
  None: 0,
  Solid: 4,
} as const;

export const MOverflow = {
  Visible: 0,
  Hidden: 1,
  Scroll: 2,
  Clip: 3,
  Auto: 4,
} as const;

/** `LengthPercentage.Kind` (used for padding, border width, border radius). */
export const LP = {
  Points: 0,
  Percent: 1,
} as const;

/** `LengthPercentageAuto.Kind` / `Dimension.Kind` (used for margin, width, height, min/max size, flex-basis). */
export const DIM = {
  Auto: 0,
  Points: 1,
  Percent: 2,
} as const;

const STYLE_STATE_SET = 1;

/** Converts CSS `#RRGGBB` into Android `0xAARRGGBB` signed 32-bit ColorInt. */
export function hexToArgb(hex: string): number {
  const raw = hex.startsWith('#') ? hex.slice(1) : hex;
  const rgb = Number.parseInt(raw, 16) & 0xffffff;
  return (0xff000000 | rgb) | 0;
}

/**
 * Reusable zero-allocation binary writer for MasonKit's 920-byte style buffer via
 * `OP_WRITE_STYLE_BYTES` + `OP_COMMIT_STYLE`. Eliminates CSS string formatting & parsing
 * for all standard layout, box-model, border, background, and text properties.
 */
export class MasonStyleWriter {
  private readonly scratchBuf = new ArrayBuffer(64);
  private readonly u8 = new Uint8Array(this.scratchBuf);
  private readonly dv = new DataView(this.scratchBuf);

  // Pre-sliced views of fixed lengths to avoid `.subarray()` object churn on hot paths
  private readonly s1 = this.u8.subarray(0, 1);
  private readonly s2 = this.u8.subarray(0, 2);
  private readonly s4 = this.u8.subarray(0, 4);
  private readonly s5 = this.u8.subarray(0, 5);
  private readonly s6 = this.u8.subarray(0, 6);
  private readonly s7 = this.u8.subarray(0, 7);
  private readonly s10 = this.u8.subarray(0, 10);
  private readonly s11 = this.u8.subarray(0, 11);
  private readonly s13 = this.u8.subarray(0, 13);
  private readonly s16 = this.u8.subarray(0, 16);
  private readonly s20 = this.u8.subarray(0, 20);
  private readonly s40 = this.u8.subarray(0, 40);

  private nodeId = 0;
  private lowLo = 0;
  private lowHi = 0;
  private highLo = 0;
  private highHi = 0;

  constructor(
    public readonly encoder: MasonBatchEncoder,
    public density: number,
  ) {}

  px(dp: number): number {
    return dp * this.density;
  }

  begin(nodeId: number): this {
    this.nodeId = nodeId;
    this.lowLo = 0;
    this.lowHi = 0;
    this.highLo = 0;
    this.highHi = 0;
    return this;
  }

  commit(): void {
    if ((this.lowLo | this.lowHi | this.highLo | this.highHi) === 0) return;
    this.encoder.commitStyle(
      this.nodeId,
      this.lowLo >>> 0,
      this.lowHi >>> 0,
      this.highLo >>> 0,
      this.highHi >>> 0,
    );
  }

  /**
   * Standard `MasonUi.box()` base: `display: flex; flex-direction: column; min-width: 0`.
   * Optionally sets `display`, `flexDirection`, `flexWrap`, `overflowX/Y`, `alignItems`, `alignContent`.
   */
  boxLayout(
    display: number = MDisplay.Flex,
    flexDir: number = MFlexDirection.Column,
    flexWrap: number = MFlexWrap.NoWrap,
    overflowHidden = false,
    alignItems: number | null = null,
    alignContent: number | null = null,
  ): this {
    if (overflowHidden) {
      this.u8[0] = display;
      this.u8[1] = 0; // position = Static (default)
      this.u8[2] = 0; // direction = Inherit (default)
      this.u8[3] = flexDir;
      this.u8[4] = flexWrap;
      this.u8[5] = MOverflow.Hidden;
      this.u8[6] = MOverflow.Hidden;
      this.encoder.writeStyleBytes(this.nodeId, SK.DISPLAY, this.s7);
      this.lowLo |=
        ST_LOW_LO.DISPLAY |
        ST_LOW_LO.FLEX_DIRECTION |
        ST_LOW_LO.OVERFLOW_X |
        ST_LOW_LO.OVERFLOW_Y;
      if (flexWrap !== MFlexWrap.NoWrap) this.lowLo |= ST_LOW_LO.FLEX_WRAP;
    } else if (flexWrap !== MFlexWrap.NoWrap) {
      this.u8[0] = display;
      this.u8[1] = 0;
      this.u8[2] = 0;
      this.u8[3] = flexDir;
      this.u8[4] = flexWrap;
      this.encoder.writeStyleBytes(this.nodeId, SK.DISPLAY, this.s5);
      this.lowLo |= ST_LOW_LO.DISPLAY | ST_LOW_LO.FLEX_DIRECTION | ST_LOW_LO.FLEX_WRAP;
    } else {
      this.u8[0] = display;
      this.u8[1] = 0;
      this.u8[2] = 0;
      this.u8[3] = flexDir;
      this.encoder.writeStyleBytes(this.nodeId, SK.DISPLAY, this.s4);
      this.lowLo |= ST_LOW_LO.DISPLAY | ST_LOW_LO.FLEX_DIRECTION;
    }

    if (alignItems !== null) {
      this.dv.setInt8(0, alignItems);
      this.encoder.writeStyleBytes(this.nodeId, SK.ALIGN_ITEMS, this.s1);
      this.lowLo |= ST_LOW_LO.ALIGN_ITEMS;
    }
    if (alignContent !== null) {
      this.dv.setInt8(0, alignContent);
      this.encoder.writeStyleBytes(this.nodeId, SK.ALIGN_CONTENT, this.s1);
      this.lowLo |= ST_LOW_LO.ALIGN_CONTENT;
    }

    // min-width: 0px (MIN_WIDTH_TYPE = 1, MIN_HEIGHT_TYPE = 0 Auto, MIN_WIDTH_VALUE = 0f, MIN_HEIGHT_VALUE = 0f)
    this.u8[0] = DIM.Points;
    this.u8[1] = DIM.Auto;
    this.dv.setFloat32(2, 0, true);
    this.dv.setFloat32(6, 0, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.MIN_WIDTH_TYPE, this.s10);
    this.lowLo |= ST_LOW_LO.MIN_SIZE;
    return this;
  }

  /** `flex: 1 1 0` -> FLEX_GROW=1, FLEX_SHRINK=1, FLEX_BASIS=Points(0). */
  flex1(): this {
    this.dv.setFloat32(0, 1, true);
    this.dv.setFloat32(4, 1, true);
    this.u8[8] = DIM.Points;
    this.dv.setFloat32(9, 0, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.FLEX_GROW, this.s13);
    this.lowLo |= ST_LOW_LO.FLEX_GROW | ST_LOW_LO.FLEX_SHRINK | ST_LOW_LO.FLEX_BASIS;
    return this;
  }

  flexShrink0(): this {
    this.dv.setFloat32(0, 0, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.FLEX_SHRINK, this.s4);
    this.lowLo |= ST_LOW_LO.FLEX_SHRINK;
    return this;
  }

  /** Sets both width & height in one 10-byte write. Percent values are fractions (0..1). */
  size(wType: number, wVal: number, hType: number, hVal: number): this {
    this.u8[0] = wType;
    this.u8[1] = hType;
    this.dv.setFloat32(2, wType === DIM.Points ? wVal * this.density : wVal, true);
    this.dv.setFloat32(6, hType === DIM.Points ? hVal * this.density : hVal, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.WIDTH_TYPE, this.s10);
    this.lowLo |= ST_LOW_LO.SIZE;
    return this;
  }

  widthDp(dp: number): this {
    this.u8[0] = DIM.Points;
    this.encoder.writeStyleBytes(this.nodeId, SK.WIDTH_TYPE, this.s1);
    this.dv.setFloat32(0, dp * this.density, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.WIDTH_VALUE, this.s4);
    this.lowLo |= ST_LOW_LO.SIZE;
    return this;
  }

  widthPercent(fraction: number): this {
    this.u8[0] = DIM.Percent;
    this.encoder.writeStyleBytes(this.nodeId, SK.WIDTH_TYPE, this.s1);
    this.dv.setFloat32(0, fraction, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.WIDTH_VALUE, this.s4);
    this.lowLo |= ST_LOW_LO.SIZE;
    return this;
  }

  heightDp(dp: number): this {
    this.u8[0] = DIM.Points;
    this.encoder.writeStyleBytes(this.nodeId, SK.HEIGHT_TYPE, this.s1);
    this.dv.setFloat32(0, dp * this.density, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.HEIGHT_VALUE, this.s4);
    this.lowLo |= ST_LOW_LO.SIZE;
    return this;
  }

  /** Sets all 4 padding sides in dp in ONE 20-byte write (buffer order: L, R, T, B). */
  pad(topDp: number, rightDp: number, bottomDp: number, leftDp: number): this {
    const d = this.density;
    this.u8[0] = LP.Points;
    this.u8[1] = LP.Points;
    this.u8[2] = LP.Points;
    this.u8[3] = LP.Points;
    this.dv.setFloat32(4, leftDp * d, true);
    this.dv.setFloat32(8, rightDp * d, true);
    this.dv.setFloat32(12, topDp * d, true);
    this.dv.setFloat32(16, bottomDp * d, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.PADDING_LEFT_TYPE, this.s20);
    this.lowLo |= ST_LOW_LO.PADDING;
    return this;
  }

  padAll(dp: number): this {
    return this.pad(dp, dp, dp, dp);
  }

  /** Sets all 4 margin sides in dp in ONE 20-byte write (buffer order: L, R, T, B). */
  margin(topDp: number, rightDp: number, bottomDp: number, leftDp: number): this {
    const d = this.density;
    this.u8[0] = DIM.Points;
    this.u8[1] = DIM.Points;
    this.u8[2] = DIM.Points;
    this.u8[3] = DIM.Points;
    this.dv.setFloat32(4, leftDp * d, true);
    this.dv.setFloat32(8, rightDp * d, true);
    this.dv.setFloat32(12, topDp * d, true);
    this.dv.setFloat32(16, bottomDp * d, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.MARGIN_LEFT_TYPE, this.s20);
    this.lowLo |= ST_LOW_LO.MARGIN;
    return this;
  }

  marginAll(dp: number): this {
    return this.margin(dp, dp, dp, dp);
  }

  /** Sets solid border widths (dp) + styles + colors (ARGB) in TWO 20-byte writes. */
  borders(
    topDp: number,
    rightDp: number,
    bottomDp: number,
    leftDp: number,
    colorTop: number,
    colorRight: number = colorTop,
    colorBottom: number = colorTop,
    colorLeft: number = colorTop,
  ): this {
    const d = this.density;
    this.u8[0] = LP.Points;
    this.u8[1] = LP.Points;
    this.u8[2] = LP.Points;
    this.u8[3] = LP.Points;
    this.dv.setFloat32(4, leftDp * d, true);
    this.dv.setFloat32(8, rightDp * d, true);
    this.dv.setFloat32(12, topDp * d, true);
    this.dv.setFloat32(16, bottomDp * d, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.BORDER_LEFT_TYPE, this.s20);

    // BORDER_LEFT/RIGHT/TOP/BOTTOM_STYLE (198..201) + BORDER_LEFT/RIGHT/TOP/BOTTOM_COLOR (202..217)
    this.u8[0] = MBorderStyle.Solid;
    this.u8[1] = MBorderStyle.Solid;
    this.u8[2] = MBorderStyle.Solid;
    this.u8[3] = MBorderStyle.Solid;
    this.dv.setInt32(4, colorLeft, true);
    this.dv.setInt32(8, colorRight, true);
    this.dv.setInt32(12, colorTop, true);
    this.dv.setInt32(16, colorBottom, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.BORDER_LEFT_STYLE, this.s20);

    this.lowLo |= ST_LOW_LO.BORDER;
    this.lowHi |= ST_LOW_HI.BORDER_STYLE | ST_LOW_HI.BORDER_COLOR;
    return this;
  }

  /** Updates all 4 border colors (ARGB) in ONE 16-byte write (fast path for relayout-style). */
  borderColorAll(argb: number): this {
    this.dv.setInt32(0, argb, true);
    this.dv.setInt32(4, argb, true);
    this.dv.setInt32(8, argb, true);
    this.dv.setInt32(12, argb, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.BORDER_LEFT_COLOR, this.s16);
    this.lowHi |= ST_LOW_HI.BORDER_COLOR;
    return this;
  }

  /** Sets all 4 corner radii (dp) in ONE 40-byte write (exponents default to 1f). */
  radius(tlDp: number, trDp: number = tlDp, brDp: number = tlDp, blDp: number = tlDp): this {
    const d = this.density;
    this.u8[0] = LP.Points;
    this.u8[1] = LP.Points;
    this.u8[2] = LP.Points;
    this.u8[3] = LP.Points;
    this.u8[4] = LP.Points;
    this.u8[5] = LP.Points;
    this.u8[6] = LP.Points;
    this.u8[7] = LP.Points;
    const tl = tlDp * d;
    const tr = trDp * d;
    const br = brDp * d;
    const bl = blDp * d;
    this.dv.setFloat32(8, tl, true);
    this.dv.setFloat32(12, tl, true);
    this.dv.setFloat32(16, tr, true);
    this.dv.setFloat32(20, tr, true);
    this.dv.setFloat32(24, br, true);
    this.dv.setFloat32(28, br, true);
    this.dv.setFloat32(32, bl, true);
    this.dv.setFloat32(36, bl, true);
    this.encoder.writeStyleBytes(this.nodeId, SK.BORDER_RADIUS_TOP_LEFT_X_TYPE, this.s40);
    this.lowHi |= ST_LOW_HI.BORDER_RADIUS;
    return this;
  }

  /** Sets background color (ARGB) in ONE 5-byte write. */
  bgColor(argb: number): this {
    this.dv.setInt32(0, argb, true);
    this.u8[4] = STYLE_STATE_SET;
    this.encoder.writeStyleBytes(this.nodeId, SK.BACKGROUND_COLOR, this.s5);
    this.lowHi |= ST_LOW_HI.BACKGROUND_COLOR;
    return this;
  }

  /**
   * Sets `color` (ARGB), `fontSize` (dip), and optionally `fontWeight: 700` (bold)
   * in ONE contiguous write (`324..335` or `324..340`).
   */
  font(sizeDip: number, colorArgb: number, bold = false): this {
    this.dv.setInt32(0, colorArgb, true); // 324..327 FONT_COLOR
    this.u8[4] = STYLE_STATE_SET; // 328 FONT_COLOR_STATE
    this.dv.setFloat32(5, sizeDip, true); // 329..332 FONT_SIZE
    this.u8[9] = 0; // 333 FONT_SIZE_TYPE (0 = dip/px)
    this.u8[10] = STYLE_STATE_SET; // 334 FONT_SIZE_STATE
    if (bold) {
      this.dv.setInt32(11, 700, true); // 335..338 FONT_WEIGHT (Bold = 700)
      this.u8[15] = STYLE_STATE_SET; // 339 FONT_WEIGHT_STATE
      this.encoder.writeStyleBytes(this.nodeId, SK.FONT_COLOR, this.s16);
      this.lowHi |= ST_LOW_HI.FONT_COLOR | ST_LOW_HI.FONT_SIZE;
      this.highLo |= ST_HIGH_LO.FONT_WEIGHT;
    } else {
      this.encoder.writeStyleBytes(this.nodeId, SK.FONT_COLOR, this.s11);
      this.lowHi |= ST_LOW_HI.FONT_COLOR | ST_LOW_HI.FONT_SIZE;
    }
    return this;
  }

  /** Sets absolute `line-height` in dip (`LINE_HEIGHT_TYPE = 1`, matching `Style.setLineHeight(v, false)`). */
  lineHeightDip(dip: number): this {
    this.dv.setFloat32(0, dip, true);
    this.u8[4] = STYLE_STATE_SET;
    this.u8[5] = 1; // 1 = absolute (!isRelative)
    this.encoder.writeStyleBytes(this.nodeId, SK.LINE_HEIGHT, this.s6);
    this.highLo |= ST_HIGH_LO.LINE_HEIGHT;
    return this;
  }

  /** Sets `letter-spacing` in dp (converted to device px, matching `MasonUi.kt`). */
  letterSpacingDp(dp: number): this {
    this.dv.setFloat32(0, dp * this.density, true);
    this.u8[4] = STYLE_STATE_SET;
    this.encoder.writeStyleBytes(this.nodeId, SK.LETTER_SPACING, this.s5);
    this.highLo |= ST_HIGH_LO.LETTER_SPACING;
    return this;
  }

  /** Sets `line-clamp` (max lines) in ONE 5-byte write. */
  lineClamp(maxLines: number): this {
    this.dv.setInt32(0, maxLines, true);
    this.u8[4] = STYLE_STATE_SET;
    this.encoder.writeStyleBytes(this.nodeId, SK.LINE_CLAMP, this.s5);
    this.highLo |= ST_HIGH_LO.LINE_CLAMP;
    return this;
  }

  /** Sets `overflow-x` & `overflow-y` (`0 = visible`, `1 = hidden`). */
  overflow(ox: number, oy: number): this {
    this.u8[0] = ox;
    this.u8[1] = oy;
    this.encoder.writeStyleBytes(this.nodeId, SK.OVERFLOW_X, this.s2);
    this.lowLo |= ST_LOW_LO.OVERFLOW_X | ST_LOW_LO.OVERFLOW_Y;
    return this;
  }
}
