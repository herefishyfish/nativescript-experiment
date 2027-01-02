export * from '@ns-experiment/compat/widgets';
export {
  DATE_PICKER_WIDGET,
  DatePicker,
  LIST_PICKER_WIDGET,
  ListPicker,
  TIME_PICKER_WIDGET,
  TimePicker,
  dateProperty,
  dayProperty,
  hourProperty,
  is24HourViewProperty,
  itemsProperty as listPickerItemsProperty,
  maxDateProperty,
  maxHourProperty,
  maxMinuteProperty,
  minDateProperty,
  minHourProperty,
  minMinuteProperty,
  minuteIntervalProperty,
  minuteProperty,
  monthProperty,
  selectedIndexProperty as listPickerSelectedIndexProperty,
  timeProperty,
  wrapSelectorWheelProperty,
  yearProperty,
} from '@ns-experiment/compat/pickers';
export {
  CustomLayoutView,
  Repeater,
  itemTemplateProperty as repeaterItemTemplateProperty,
  itemTemplatesProperty as repeaterItemTemplatesProperty,
  itemsLayoutProperty,
  itemsProperty as repeaterItemsProperty,
  type RepeaterItemsLayout,
} from '@ns-experiment/compat/repeater';
export {
  SegmentedBar as SegmentedBarBase,
  SegmentedBarItem as SegmentedBarItemBase,
} from '@ns-experiment/compat/widgets';
export {
  colorProperty,
  fontFamilyProperty,
  fontInternalProperty,
  fontSizeProperty,
  fontStyleProperty,
  fontWeightProperty,
  letterSpacingProperty,
  lineHeightProperty,
  textAlignmentProperty,
  textDecorationProperty,
  textOverflowProperty,
  textShadowProperty,
  textTransformProperty,
  whiteSpaceProperty,
} from '@ns-experiment/compat/view';

export function getTransformedText(text: string, textTransform?: string): string {
  if (!text) return '';
  switch (textTransform) {
    case 'uppercase':
      return text.toUpperCase();
    case 'lowercase':
      return text.toLowerCase();
    case 'capitalize':
      return text.replace(/(?:^|\s)\S/g, (ch) => ch.toUpperCase());
    default:
      return text;
  }
}
