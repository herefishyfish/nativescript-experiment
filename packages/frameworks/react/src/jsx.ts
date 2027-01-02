import type { Key, ReactNode, Ref } from 'react';
import type { LayoutBackendSpec } from '@ns-experiment/kernel';
import type { NsReactInstance } from './reconciler.js';

export type NsDimension = number | string;

export interface NsReactStyle {
  display?:
    | 'flex'
    | 'block'
    | 'none'
    | 'grid'
    | 'inline'
    | 'inline-block'
    | 'inline-flex'
    | 'inline-grid'
    | number
    | undefined;
  flexDirection?: 'row' | 'column' | 'row-reverse' | 'column-reverse' | number | undefined;
  flexWrap?: 'nowrap' | 'no-wrap' | 'wrap' | 'wrap-reverse' | number | undefined;
  justifyContent?:
    | 'flex-start'
    | 'start'
    | 'flex-end'
    | 'end'
    | 'center'
    | 'space-between'
    | 'space-around'
    | 'space-evenly'
    | number
    | undefined;
  alignItems?:
    | 'stretch'
    | 'flex-start'
    | 'start'
    | 'flex-end'
    | 'end'
    | 'center'
    | 'baseline'
    | number
    | undefined;
  alignSelf?:
    | 'auto'
    | 'stretch'
    | 'flex-start'
    | 'flex-end'
    | 'center'
    | 'baseline'
    | number
    | undefined;
  position?: 'relative' | 'absolute' | number | undefined;
  flex?: number | undefined;
  flexGrow?: number | undefined;
  flexShrink?: number | undefined;
  flexBasis?: NsDimension | undefined;
  width?: NsDimension | undefined;
  height?: NsDimension | undefined;
  minWidth?: NsDimension | undefined;
  minHeight?: NsDimension | undefined;
  maxWidth?: NsDimension | undefined;
  maxHeight?: NsDimension | undefined;
  gap?: number | string | undefined;
  rowGap?: number | string | undefined;
  columnGap?: number | string | undefined;
  padding?: number | string | undefined;
  paddingTop?: number | string | undefined;
  paddingRight?: number | string | undefined;
  paddingBottom?: number | string | undefined;
  paddingLeft?: number | string | undefined;
  paddingHorizontal?: number | string | undefined;
  paddingVertical?: number | string | undefined;
  margin?: number | string | undefined;
  marginTop?: number | string | undefined;
  marginRight?: number | string | undefined;
  marginBottom?: number | string | undefined;
  marginLeft?: number | string | undefined;
  marginHorizontal?: number | string | undefined;
  marginVertical?: number | string | undefined;
  gridTemplateColumns?: string | undefined;
  gridTemplateRows?: string | undefined;
  gridColumn?: string | undefined;
  gridRow?: string | undefined;
  gridAutoFlow?: string | undefined;
  gridAutoRows?: string | undefined;
  gridAutoColumns?: string | undefined;
  overflow?: 'visible' | 'hidden' | 'clip' | 'scroll' | 'auto' | string | undefined;
  overflowX?: 'visible' | 'hidden' | 'clip' | 'scroll' | 'auto' | string | undefined;
  overflowY?: 'visible' | 'hidden' | 'clip' | 'scroll' | 'auto' | string | undefined;
  backgroundColor?: string | number | undefined;
  background?: string | number | undefined;
  boxShadow?: string | undefined;
  opacity?: number | undefined;
  visibility?: 'visible' | 'hidden' | 'collapse' | 'collapsed' | number | undefined;
  clip?: boolean | undefined;
  orientation?: 'vertical' | 'horizontal' | 'both' | string | undefined;
  left?: number | string | undefined;
  top?: number | string | undefined;
  right?: number | string | undefined;
  bottom?: number | string | undefined;
  horizontalAlignment?: 'left' | 'start' | 'center' | 'right' | 'end' | 'stretch' | undefined;
  verticalAlignment?: 'top' | 'start' | 'middle' | 'center' | 'bottom' | 'end' | 'stretch' | undefined;
  border?: string | undefined;
  borderRadius?: number | string | undefined;
  cornerRadius?: number | string | undefined;
  borderWidth?: number | string | undefined;
  borderColor?: string | number | undefined;
  fontSize?: number | string | undefined;
  color?: string | number | undefined;
  textAlign?: 'initial' | 'left' | 'start' | 'center' | 'right' | 'end' | number | undefined;
  textAlignment?: 'initial' | 'left' | 'start' | 'center' | 'right' | 'end' | number | undefined;
  textWrap?: boolean | string | undefined;
  maxLines?: number | undefined;
  bold?: boolean | undefined;
  fontWeight?: 'normal' | 'bold' | 'semibold' | number | string | undefined;
  [key: string]: unknown;
}

export interface NsReactEvent {
  readonly nodeId: number;
  readonly eventName: string;
}

export interface NsReactValueEvent<T = string | number | boolean> extends NsReactEvent {
  readonly value: T;
  readonly text: string;
  readonly target: { readonly value: T };
}

export interface NsReactA11yProps {
  accessible?: boolean | undefined;
  accessibilityEnabled?: boolean | undefined;
  accessibilityHidden?: boolean | undefined;
  ariaHidden?: boolean | undefined;
  'aria-hidden'?: boolean | undefined;
  role?: string | number | undefined;
  accessibilityRole?: string | number | undefined;
  accessibilityState?: string | number | undefined;
  ariaLive?: 'none' | 'off' | 'polite' | 'assertive' | number | undefined;
  'aria-live'?: 'none' | 'off' | 'polite' | 'assertive' | number | undefined;
  accessibilityLiveRegion?: 'none' | 'off' | 'polite' | 'assertive' | number | undefined;
  accessibilityHeading?: boolean | undefined;
  ariaLabel?: string | undefined;
  'aria-label'?: string | undefined;
  accessibilityLabel?: string | undefined;
  accessibilityHint?: string | undefined;
  accessibilityValue?: string | undefined;
  testId?: string | undefined;
  testID?: string | undefined;
  accessibilityIdentifier?: string | undefined;
}

export interface NsReactCommonProps extends NsReactStyle, NsReactA11yProps {
  key?: Key | null | undefined;
  ref?: Ref<NsReactInstance> | undefined;
  /** Optional per-element layout/view backend override (`'standard'`, `'mason'`, `'yoga'`, or numeric ID). */
  backend?: LayoutBackendSpec | undefined;
  children?: ReactNode | undefined;
  style?: NsReactStyle | undefined;
  row?: number | string | undefined;
  col?: number | string | undefined;
  column?: number | string | undefined;
  rowSpan?: number | string | undefined;
  colSpan?: number | string | undefined;
  columnSpan?: number | string | undefined;
  dock?: 'left' | 'top' | 'right' | 'bottom' | undefined;
  onTap?: ((event: NsReactEvent) => void) | undefined;
  onClick?: ((event: NsReactEvent) => void) | undefined;
  tap?: ((event: NsReactEvent) => void) | undefined;
}

export interface NsReactViewProps extends NsReactCommonProps {}

export interface NsReactStackLayoutProps extends NsReactViewProps {
  orientation?: 'vertical' | 'horizontal' | undefined;
}

export interface NsReactFlexboxLayoutProps extends NsReactViewProps {}

export interface NsReactGridLayoutProps extends NsReactViewProps {
  rows?: string | undefined;
  columns?: string | undefined;
}

export interface NsReactWrapLayoutProps extends NsReactViewProps {
  orientation?: 'horizontal' | 'vertical' | undefined;
  itemWidth?: NsDimension | undefined;
  itemHeight?: NsDimension | undefined;
}

export interface NsReactDockLayoutProps extends NsReactViewProps {
  stretchLastChild?: boolean | undefined;
}

export interface NsReactAbsoluteLayoutProps extends NsReactViewProps {}

export interface NsReactContentViewProps extends NsReactViewProps {}

export interface NsReactPageProps extends NsReactViewProps {
  actionBarHidden?: boolean | undefined;
}

export interface NsReactActionBarProps extends NsReactViewProps {
  title?: string | undefined;
}

export interface NsReactScrollProps extends NsReactCommonProps {
  orientation?: 'vertical' | 'horizontal' | 'both' | undefined;
}

export interface NsReactTextProps extends NsReactCommonProps {
  text?: string | undefined;
  textContent?: string | undefined;
}

export interface NsReactButtonProps extends NsReactTextProps {}

export interface NsReactImageProps extends NsReactCommonProps {
  src?: string | undefined;
  stretch?:
    | 'none'
    | 'aspectFit'
    | 'aspect-fit'
    | 'contain'
    | 'aspectFill'
    | 'aspect-fill'
    | 'cover'
    | 'fill'
    | 'scale-down'
    | 'scaleDown'
    | number
    | undefined;
  objectFit?: NsReactImageProps['stretch'];
  tintColor?: string | number | undefined;
}

export interface NsReactInputProps extends NsReactCommonProps {
  text?: string | undefined;
  value?: string | undefined;
  hint?: string | undefined;
  placeholder?: string | undefined;
  keyboardType?: 'default' | 'text' | 'email' | 'number' | 'phone' | 'url' | 'decimal' | number | undefined;
  secure?: boolean | undefined;
  editable?: boolean | undefined;
  enabled?: boolean | undefined;
  isEnabled?: boolean | undefined;
  maxLength?: number | undefined;
  focus?: boolean | undefined;
  placeholderColor?: string | number | undefined;
  hintColor?: string | number | undefined;
  onTextChange?: ((event: NsReactValueEvent<string>) => void) | undefined;
  onInput?: ((event: NsReactValueEvent<string>) => void) | undefined;
  onReturnPress?: ((event: NsReactValueEvent<string>) => void) | undefined;
}

export interface NsReactSwitchProps extends NsReactCommonProps {
  checked?: boolean | undefined;
  enabled?: boolean | undefined;
  isEnabled?: boolean | undefined;
  color?: string | number | undefined;
  offBackgroundColor?: string | number | undefined;
  offColor?: string | number | undefined;
  onCheckedChange?: ((event: NsReactValueEvent<boolean>) => void) | undefined;
}

export interface NsReactSliderProps extends NsReactCommonProps {
  value?: number | undefined;
  minValue?: number | undefined;
  min?: number | undefined;
  maxValue?: number | undefined;
  max?: number | undefined;
  step?: number | undefined;
  enabled?: boolean | undefined;
  isEnabled?: boolean | undefined;
  color?: string | number | undefined;
  onValueChange?: ((event: NsReactValueEvent<number>) => void) | undefined;
}

interface NsIntrinsicElements {
  View: NsReactViewProps;
  Text: NsReactTextProps;
  Label: NsReactTextProps;
  label: NsReactTextProps;
  button: NsReactButtonProps;
  Image: NsReactImageProps;
  image: NsReactImageProps;
  Img: NsReactImageProps;
  scroll: NsReactScrollProps;
  Scroll: NsReactScrollProps;
  ScrollView: NsReactScrollProps;
  scrollView: NsReactScrollProps;
  'scroll-view': NsReactScrollProps;
  Input: NsReactInputProps;
  TextField: NsReactInputProps;
  textField: NsReactInputProps;
  'text-field': NsReactInputProps;
  TextView: NsReactInputProps;
  textView: NsReactInputProps;
  'text-view': NsReactInputProps;
  Button: NsReactButtonProps;
  Switch: NsReactSwitchProps;
  switch: NsReactSwitchProps;
  Slider: NsReactSliderProps;
  slider: NsReactSliderProps;
  progress: NsReactViewProps & { value?: number | undefined; maxValue?: number | undefined };
  activityIndicator: NsReactViewProps & { busy?: boolean | undefined; color?: string | number | undefined };
  searchBar: NsReactInputProps & {
    onSubmit?: ((event: NsReactValueEvent<string>) => void) | undefined;
    onClear?: ((event: NsReactEvent) => void) | undefined;
  };
  segmentedBar: NsReactViewProps & {
    selectedIndex?: number | undefined;
    items?: readonly unknown[] | undefined;
    onSelectedIndexChange?: ((event: NsReactValueEvent<number>) => void) | undefined;
  };
  listPicker: NsReactViewProps & {
    selectedIndex?: number | undefined;
    items?: readonly unknown[] | undefined;
    onSelectedIndexChange?: ((event: NsReactValueEvent<number>) => void) | undefined;
  };
  datePicker: NsReactViewProps & {
    date?: Date | undefined;
    year?: number | undefined;
    month?: number | undefined;
    day?: number | undefined;
    onDateChange?: ((event: NsReactValueEvent<string>) => void) | undefined;
  };
  timePicker: NsReactViewProps & {
    hour?: number | undefined;
    minute?: number | undefined;
    onTimeChange?: ((event: NsReactValueEvent<string>) => void) | undefined;
  };
  frame: NsReactViewProps & { defaultPage?: string | undefined };
  actionItem: NsReactViewProps & { text?: string | undefined; icon?: string | undefined };
  navigationButton: NsReactViewProps & { text?: string | undefined; icon?: string | undefined };
  listView: NsReactViewProps & {
    items?: readonly unknown[] | undefined;
    onItemTap?: ((event: { index: number; item: unknown }) => void) | undefined;
  };
  tabView: NsReactViewProps & {
    selectedIndex?: number | undefined;
    onSelectedIndexChange?: ((event: NsReactValueEvent<number>) => void) | undefined;
  };
  tabViewItem: NsReactViewProps & { title?: string | undefined; iconSource?: string | undefined };
  StackLayout: NsReactStackLayoutProps;
  stackLayout: NsReactStackLayoutProps;
  'stack-layout': NsReactStackLayoutProps;
  FlexboxLayout: NsReactFlexboxLayoutProps;
  flexboxLayout: NsReactFlexboxLayoutProps;
  'flexbox-layout': NsReactFlexboxLayoutProps;
  GridLayout: NsReactGridLayoutProps;
  gridLayout: NsReactGridLayoutProps;
  'grid-layout': NsReactGridLayoutProps;
  WrapLayout: NsReactWrapLayoutProps;
  wrapLayout: NsReactWrapLayoutProps;
  'wrap-layout': NsReactWrapLayoutProps;
  DockLayout: NsReactDockLayoutProps;
  dockLayout: NsReactDockLayoutProps;
  'dock-layout': NsReactDockLayoutProps;
  AbsoluteLayout: NsReactAbsoluteLayoutProps;
  absoluteLayout: NsReactAbsoluteLayoutProps;
  'absolute-layout': NsReactAbsoluteLayoutProps;
  ContentView: NsReactContentViewProps;
  contentView: NsReactContentViewProps;
  'content-view': NsReactContentViewProps;
  Page: NsReactPageProps;
  page: NsReactPageProps;
  ActionBar: NsReactActionBarProps;
  actionBar: NsReactActionBarProps;
  'action-bar': NsReactActionBarProps;
  'ns-view': NsReactViewProps;
  'ns-text': NsReactTextProps;
  'ns-image': NsReactImageProps;
  'ns-scroll': NsReactScrollProps;
  'ns-input': NsReactInputProps;
  'ns-button': NsReactButtonProps;
  'ns-switch': NsReactSwitchProps;
  'ns-slider': NsReactSliderProps;
}

declare global {
  namespace JSX {
    interface IntrinsicElements extends NsIntrinsicElements {}
  }
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements extends NsIntrinsicElements {}
  }
}
