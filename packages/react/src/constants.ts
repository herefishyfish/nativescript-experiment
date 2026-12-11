import { WidgetOpcode } from '@ns-experiment/kernel';

export const OP_WIDGET_SCROLL = WidgetOpcode.SCROLL;
export const OP_WIDGET_INPUT = WidgetOpcode.INPUT;
export const OP_WIDGET_BUTTON = WidgetOpcode.BUTTON;
export const OP_WIDGET_SWITCH = WidgetOpcode.SWITCH;
export const OP_WIDGET_SLIDER = WidgetOpcode.SLIDER;

export const INPUT_WIDGET_PROPS = Object.freeze({
  TEXT: 1,
  HINT: 2,
  KEYBOARD_TYPE: 3,
  SECURE: 4,
  EDITABLE: 5,
  MAX_LENGTH: 6,
  FOCUS: 7,
  FONT_SIZE: 8,
  COLOR: 9,
  HINT_COLOR: 10,
});

export const SWITCH_WIDGET_PROPS = Object.freeze({
  CHECKED: 1,
  ENABLED: 2,
  COLOR: 3,
  OFF_COLOR: 4,
});

export const SLIDER_WIDGET_PROPS = Object.freeze({
  VALUE: 1,
  MIN_VALUE: 2,
  MAX_VALUE: 3,
  STEP: 4,
  ENABLED: 5,
  COLOR: 6,
});

/**
 * Widget prop IDs on `WidgetOpcode.VIEW` (`0xA0`) synchronized with Android C11/Kotlin
 * Rust MasonKit bridge:
 * - Numeric (`setWidgetProp`): `1=CORNER_RADIUS(f32 dp)`, `2=BORDER_WIDTH(f32 dp)`, `3=BORDER_COLOR(0xRRGGBBAA)`
 * - Universal CSS string props (`setWidgetStringProp`, zero-copy SAB slab): `100..112`
 */
export const MASON_VIEW_STYLE_PROPS = Object.freeze({
  BORDER_RADIUS: 1,
  BORDER_WIDTH: 2,
  BORDER_COLOR: 3,
  GRID_TEMPLATE_COLUMNS: 100,
  GRID_TEMPLATE_ROWS: 101,
  GRID_COLUMN: 102,
  GRID_ROW: 103,
  BOX_SHADOW: 104,
  BACKGROUND: 105,
  BORDER_RADIUS_STR: 106,
  BORDER_STR: 107,
  OVERFLOW_X: 108,
  OVERFLOW_Y: 109,
  GRID_AUTO_FLOW: 110,
  GRID_AUTO_ROWS: 111,
  GRID_AUTO_COLUMNS: 112,
});
