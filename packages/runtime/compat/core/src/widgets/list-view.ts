/**
 * `@nativescript/core/ui/list-view`-compatible `ListView` widget.
 *
 * Thin barrel re-exporting focused modules under `./list-view/`.
 */

export {
  setListViewTemplateParsers,
  type ItemEventData,
  type ItemsSource,
} from './list-view/types.js';

export {
  ListView,
  itemTemplateProperty,
  itemTemplatesProperty,
  listViewItemsProperty,
  rowHeightProperty,
  sectionedProperty,
  separatorColorProperty,
  stickyHeaderHeightProperty,
  stickyHeaderProperty,
  stickyHeaderTemplateProperty,
} from './list-view/list-view-class.js';
