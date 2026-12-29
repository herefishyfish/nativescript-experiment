import { ensureViewBaseBindingSupport } from '../builder/binding-builder.js';
import { CompatWidgetOpcode } from '../kernel-host.js';
import {
  AbsoluteLayout,
  ContentView,
  DockLayout,
  FlexboxLayout,
  GridLayout,
  LayoutBase,
  StackLayout,
  WrapLayout,
} from '../layouts/index.js';
import { DatePicker, ListPicker, TimePicker } from '../pickers.js';
import { SplitView } from '../navigation/split-view.js';
import { registerElement } from '../registry.js';
import { View } from '../view.js';
import { FormattedString, Span } from './formatted-string.js';
import { Button, Label } from './text-base.js';
import { Slider, Switch, TextField, TextView } from './inputs.js';
import { ActivityIndicator, Progress } from './indicators.js';
import { ListView } from './list-view.js';
import {
  HtmlView,
  SearchBar,
  SegmentedBar,
  SegmentedBarItem,
  WebView,
} from './web-and-bars.js';
import { Image } from './image.js';
import { ScrollView } from './scroll-view.js';

ensureViewBaseBindingSupport();

export { ensureViewBaseBindingSupport };

/**
 * Opt-in helper registering all core compat layout containers and UI facades
 * into the `registerElement` registry with their canonical opcodes.
 */
export function registerCoreElements(): void {
  const layoutMeta = { widgetOpcode: CompatWidgetOpcode.VIEW, overrides: true } as const;
  const viewWidgetMeta = {
    widgetOpcode: CompatWidgetOpcode.VIEW,
    overrides: true,
    allowSharedOpcode: true,
  } as const;
  const textWidgetMeta = {
    widgetOpcode: CompatWidgetOpcode.TEXT,
    overrides: true,
    allowSharedOpcode: true,
  } as const;

  registerElement('View', () => View, layoutMeta);
  registerElement('LayoutBase', () => LayoutBase, layoutMeta);
  registerElement('ContentView', () => ContentView, layoutMeta);
  registerElement('StackLayout', () => StackLayout, layoutMeta);
  registerElement('GridLayout', () => GridLayout, layoutMeta);
  registerElement('FlexboxLayout', () => FlexboxLayout, layoutMeta);
  registerElement('DockLayout', () => DockLayout, layoutMeta);
  registerElement('WrapLayout', () => WrapLayout, layoutMeta);
  registerElement('AbsoluteLayout', () => AbsoluteLayout, layoutMeta);
  registerElement('SplitView', () => SplitView, layoutMeta);

  registerElement('Label', () => Label, {
    widgetOpcode: CompatWidgetOpcode.TEXT,
    overrides: true,
  });
  registerElement('Image', () => Image, {
    widgetOpcode: CompatWidgetOpcode.IMAGE,
    overrides: true,
  });
  registerElement('ScrollView', () => ScrollView, {
    widgetOpcode: CompatWidgetOpcode.SCROLL,
    overrides: true,
    allowSharedOpcode: true,
  });
  registerElement('Button', () => Button, {
    widgetOpcode: CompatWidgetOpcode.BUTTON,
    overrides: true,
    allowSharedOpcode: true,
  });

  registerElement('TextField', () => TextField, textWidgetMeta);
  registerElement('TextView', () => TextView, textWidgetMeta);
  registerElement('Switch', () => Switch, viewWidgetMeta);
  registerElement('Slider', () => Slider, viewWidgetMeta);
  registerElement('ListView', () => ListView, viewWidgetMeta);
  registerElement('ActivityIndicator', () => ActivityIndicator, viewWidgetMeta);
  registerElement('Progress', () => Progress, viewWidgetMeta);
  registerElement('HtmlView', () => HtmlView, textWidgetMeta);
  registerElement('WebView', () => WebView, viewWidgetMeta);
  registerElement('SearchBar', () => SearchBar, viewWidgetMeta);
  registerElement('SegmentedBar', () => SegmentedBar, viewWidgetMeta);
  registerElement('SegmentedBarItem', () => SegmentedBarItem, viewWidgetMeta);
  registerElement('FormattedString', () => FormattedString, viewWidgetMeta);
  registerElement('Span', () => Span, viewWidgetMeta);
  registerElement('ListPicker', () => ListPicker, viewWidgetMeta);
  registerElement('DatePicker', () => DatePicker, viewWidgetMeta);
  registerElement('TimePicker', () => TimePicker, viewWidgetMeta);
}
