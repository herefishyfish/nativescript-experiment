/**
 * `@nativescript/core`-compatible `GridLayout` + `ItemSpec` barrel.
 * Implementation decomposed under `./grid/`.
 */

export {
  ItemSpec,
  parseItemSpecToken,
  parseItemSpecs,
  type GridUnitType,
} from './grid/item-spec.js';
export {
  GridLayout,
  columnsProperty,
  rowsProperty,
} from './grid/grid-layout-class.js';
export {
  columnProperty,
  columnSpanProperty,
  rowProperty,
  rowSpanProperty,
} from '../view.js';
