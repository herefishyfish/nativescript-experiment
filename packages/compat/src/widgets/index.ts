/**
 * Zero-MasonKit @nativescript/core-compatible UI widget facades barrel:
 * TextBase, Label, Button, Image, ScrollView, FormattedString, Span,
 * EditableTextBase, TextField, TextView, Switch, Slider, ListView,
 * ActivityIndicator, Progress, HtmlView, WebView, SearchBar,
 * SegmentedBar, SegmentedBarItem.
 */

import { ensureViewBaseBindingSupport } from '../builder/binding-builder.js';

ensureViewBaseBindingSupport();

export { DatePicker, ListPicker, TimePicker } from '../pickers.js';
export type { BindingOptions } from '../builder/binding-builder.js';
export type { KeyedTemplate } from '../builder/builder.js';
export type { SelectedIndexChangedEventData } from '../navigation/tab-view.js';

export {
  getPhysicalTextAlignment,
  getTextAlignmentDirection,
  type CompatColorValue,
  type ImageLoadModeValue,
  type ImageStretchValue,
} from './shared.js';

export { FormattedString, Span } from './formatted-string.js';

export {
  Button,
  Label,
  TextBase,
  ellipsizeProperty,
  formattedTextProperty,
  includeFontPaddingProperty,
  lineSpacingExtraProperty,
  maxLinesProperty,
  textProperty,
  textWrapProperty,
  type TextEllipsizeValue,
} from './text-base.js';

export {
  EditableTextBase,
  Slider,
  Switch,
  TextField,
  TextView,
  autocapitalizationTypeProperty,
  autocorrectProperty,
  checkedProperty,
  closeOnReturnProperty,
  editableProperty,
  hintProperty,
  keyboardTypeProperty,
  maxLengthProperty,
  offBackgroundColorProperty,
  placeholderColorProperty,
  returnKeyTypeProperty,
  secureProperty,
  sliderMaxValueProperty,
  sliderMinValueProperty,
  sliderValueProperty,
  updateTextTriggerProperty,
} from './inputs.js';

export {
  ActivityIndicator,
  Progress,
  busyProperty,
  progressMaxValueProperty,
  progressValueProperty,
} from './indicators.js';

export {
  ListView,
  itemTemplateProperty,
  itemTemplatesProperty,
  listViewItemsProperty,
  rowHeightProperty,
  sectionedProperty,
  separatorColorProperty,
  setListViewTemplateParsers,
  stickyHeaderHeightProperty,
  stickyHeaderProperty,
  stickyHeaderTemplateProperty,
  type ItemEventData,
  type ItemsSource,
} from './list-view.js';

export {
  HtmlView,
  SearchBar,
  SegmentedBar,
  SegmentedBarItem,
  WebView,
  clearButtonColorProperty,
  disableZoomProperty,
  htmlProperty,
  searchBarHintProperty,
  searchBarTextProperty,
  segmentedBarItemsProperty,
  segmentedBarSelectedIndexProperty,
  selectedBackgroundColorProperty,
  selectedTextColorProperty,
  textFieldBackgroundColorProperty,
  textFieldHintColorProperty,
  webViewSrcProperty,
  type LoadEventData,
} from './web-and-bars.js';

export {
  Image,
  imageSourceProperty,
  isLoadingProperty,
  loadModeProperty,
  srcProperty,
  stretchProperty,
  tintColorProperty,
  type ImageSourceLike,
} from './image.js';

export {
  ScrollView,
  iosScrollEdgeEffectProperty,
  scrollBarIndicatorVisibleProperty,
  scrollOrientationProperty,
  type ScrollEdgeEffectValue,
  type ScrollEventData,
} from './scroll-view.js';

export { registerCoreElements } from './register.js';
