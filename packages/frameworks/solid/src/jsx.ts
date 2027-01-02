import type { JSX } from 'solid-js';
import type { LayoutBackendSpec } from '@ns-experiment/kernel';
import type {
  NsSolidEvent,
  NsSolidGestureEvent,
  NsSolidNode,
  NsSolidScrollEvent,
  NsSolidValueEvent,
} from './renderer.js';
import { createElement, spread } from './universal.js';

export type NsDimension = number | string;

export interface NsSolidStyle {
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
    | 'start'
    | 'flex-end'
    | 'end'
    | 'center'
    | 'baseline'
    | number
    | undefined;
  horizontalAlignment?: 'left' | 'start' | 'center' | 'right' | 'end' | 'stretch' | undefined;
  verticalAlignment?: 'top' | 'start' | 'center' | 'middle' | 'bottom' | 'end' | 'stretch' | undefined;
  dock?: 'left' | 'right' | 'top' | 'bottom' | undefined;
  position?: 'relative' | 'absolute' | number | undefined;
  flex?: number | string | undefined;
  flexGrow?: number | string | undefined;
  flexShrink?: number | string | undefined;
  flexBasis?: NsDimension | undefined;
  aspectRatio?: number | string | undefined;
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
  opacity?: number | string | undefined;
  visibility?: 'visible' | 'hidden' | 'collapse' | 'collapsed' | number | undefined;
  clip?: boolean | undefined;
  orientation?: 'vertical' | 'horizontal' | 'both' | string | undefined;
  left?: number | string | undefined;
  top?: number | string | undefined;
  right?: number | string | undefined;
  bottom?: number | string | undefined;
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
  whiteSpace?: 'normal' | 'nowrap' | 'pre-wrap' | undefined;
  maxLines?: number | undefined;
  bold?: boolean | undefined;
  fontWeight?: 'normal' | 'bold' | 'semibold' | number | string | undefined;
}

export interface NsSolidA11yProps {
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

export interface NsSolidCommonProps extends NsSolidStyle, NsSolidA11yProps {
  ref?: ((el: NsSolidNode) => void) | undefined;
  backend?: LayoutBackendSpec | undefined;
  enabled?: boolean | undefined;
  isEnabled?: boolean | undefined;
  disabled?: boolean | undefined;
  isDisabled?: boolean | undefined;
  children?: JSX.Element;
  style?: NsSolidStyle | string | undefined;
  onTap?: ((event: NsSolidEvent) => void) | undefined;
  onClick?: ((event: NsSolidEvent) => void) | undefined;
  tap?: ((event: NsSolidEvent) => void) | undefined;
  onGestureTap?: ((event: NsSolidGestureEvent) => void) | undefined;
  onDoubleTap?: ((event: NsSolidGestureEvent) => void) | undefined;
  onLongPress?: ((event: NsSolidGestureEvent) => void) | undefined;
  onPan?: ((event: NsSolidGestureEvent) => void) | undefined;
  onPinch?: ((event: NsSolidGestureEvent) => void) | undefined;
  onSwipe?: ((event: NsSolidGestureEvent) => void) | undefined;
  onRotation?: ((event: NsSolidGestureEvent) => void) | undefined;
}

export interface NsSolidViewProps extends NsSolidCommonProps {}

export interface NsSolidScrollProps extends NsSolidCommonProps {
  orientation?: 'vertical' | 'horizontal' | 'both' | undefined;
  onScroll?: ((event: NsSolidScrollEvent) => void) | undefined;
}

export interface NsSolidTextProps extends NsSolidCommonProps {
  text?: string | undefined;
  textContent?: string | undefined;
}

export interface NsSolidButtonProps extends NsSolidTextProps {}

export interface NsSolidImageProps extends NsSolidCommonProps {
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
  objectFit?: NsSolidImageProps['stretch'];
  tintColor?: string | number | undefined;
}

export interface NsSolidInputProps extends NsSolidCommonProps {
  text?: string | undefined;
  value?: string | undefined;
  hint?: string | undefined;
  placeholder?: string | undefined;
  keyboardType?: 'default' | 'text' | 'email' | 'number' | 'phone' | 'url' | 'decimal' | number | undefined;
  secure?: boolean | undefined;
  editable?: boolean | undefined;
  maxLength?: number | undefined;
  focus?: boolean | undefined;
  placeholderColor?: string | number | undefined;
  hintColor?: string | number | undefined;
  onTextChange?: ((event: NsSolidValueEvent<string>) => void) | undefined;
  onInput?: ((event: NsSolidValueEvent<string>) => void) | undefined;
  onReturn?: ((event: NsSolidValueEvent<string>) => void) | undefined;
  onReturnPress?: ((event: NsSolidValueEvent<string>) => void) | undefined;
  onSubmit?: ((event: NsSolidValueEvent<string>) => void) | undefined;
}

export interface NsSolidSwitchProps extends NsSolidCommonProps {
  checked?: boolean | undefined;
  color?: string | number | undefined;
  offBackgroundColor?: string | number | undefined;
  offColor?: string | number | undefined;
  onCheckedChange?: ((event: NsSolidValueEvent<boolean>) => void) | undefined;
}

export interface NsSolidSliderProps extends NsSolidCommonProps {
  value?: number | undefined;
  minValue?: number | undefined;
  min?: number | undefined;
  maxValue?: number | undefined;
  max?: number | undefined;
  step?: number | undefined;
  color?: string | number | undefined;
  onValueChange?: ((event: NsSolidValueEvent<number>) => void) | undefined;
}

export interface NsSolidCanvasProps extends NsSolidCommonProps {
  pixelRatio?: number | undefined;
  contextType?: '2d' | 'webgl' | 'webgl2' | number | undefined;
}

function makeNsComponent<P extends NsSolidCommonProps>(tag: string) {
  return function NsSolidComponent(props: P): JSX.Element {
    const el = createElement(tag);
    spread(el, props);
    return el as unknown as JSX.Element;
  };
}

export const View = makeNsComponent<NsSolidViewProps>('view');
export const Text = makeNsComponent<NsSolidTextProps>('text');
export const Label = makeNsComponent<NsSolidTextProps>('Label');
export const Image = makeNsComponent<NsSolidImageProps>('image');
export const Scroll = makeNsComponent<NsSolidScrollProps>('scroll');
export const ScrollView = makeNsComponent<NsSolidScrollProps>('ScrollView');
export const Button = makeNsComponent<NsSolidButtonProps>('button');
export const TextField = makeNsComponent<NsSolidInputProps>('TextField');
export const Switch = makeNsComponent<NsSolidSwitchProps>('Switch');
export const Slider = makeNsComponent<NsSolidSliderProps>('Slider');
export const Canvas = makeNsComponent<NsSolidCanvasProps>('canvas');
export const StackLayout = makeNsComponent<NsSolidViewProps>('StackLayout');
export const FlexboxLayout = makeNsComponent<NsSolidViewProps>('FlexboxLayout');
export const GridLayout = makeNsComponent<NsSolidViewProps>('GridLayout');

/**
 * Intrinsic NativeScript elements that do not collide with HTML/SVG tags in `solid-js`.
 * Use these directly in JSX (`<ns-view>`, `<ns-text>`, `<scroll>`, `<text-field>`, `<ns-canvas>`, etc.)
 * or use the PascalCase component exports (`<View>`, `<Text>`, `<Button>`, `<TextField>`, `<Slider>`, `<Switch>`, `<Canvas>`).
 */
export interface NsSolidIntrinsicElements {
  scroll: NsSolidScrollProps;
  'scroll-view': NsSolidScrollProps;
  'text-field': NsSolidInputProps;
  slider: NsSolidSliderProps;
  'ns-view': NsSolidViewProps;
  'ns-text': NsSolidTextProps;
  'ns-image': NsSolidImageProps;
  'ns-scroll': NsSolidScrollProps;
  'ns-input': NsSolidInputProps;
  'ns-button': NsSolidButtonProps;
  'ns-switch': NsSolidSwitchProps;
  'ns-slider': NsSolidSliderProps;
  'ns-canvas': NsSolidCanvasProps;
  'ns-dynamic': NsSolidViewProps;
}

declare module 'solid-js' {
  namespace JSX {
    interface IntrinsicElements extends NsSolidIntrinsicElements {}
  }
}
