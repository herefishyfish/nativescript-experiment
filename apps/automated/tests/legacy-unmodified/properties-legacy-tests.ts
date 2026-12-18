// Legacy @nativescript/core/ui/core/properties compat suite verifying Property,
// CoercibleProperty, CssProperty, InheritedProperty, booleanConverter, and unsetValue.
import {
  CoercibleProperty,
  CssProperty,
  InheritedProperty,
  Property,
  booleanConverter,
  unsetValue,
} from '@nativescript/core/ui/core/properties';
import { View } from '@nativescript/core/ui/core/view';
import * as TKUnit from '../tk-unit';

const enabledProp = new Property<PropTestView, boolean>({
  name: 'isEnabled',
  defaultValue: true,
  valueConverter: booleanConverter,
});

const clampedProp = new CoercibleProperty<PropTestView, number>({
  name: 'progress',
  defaultValue: 0,
  coerceValue: (_target, value) => Math.max(0, Math.min(100, value)),
});

const accentCssProp = new CssProperty<PropTestView, string>({
  name: 'accentColor',
  cssName: 'accent-color',
  defaultValue: '#000000',
});

const themeProp = new InheritedProperty<PropTestView, string>({
  name: 'themeMode',
  defaultValue: 'light',
});

class PropTestView extends View {
  declare isEnabled: boolean;
  declare progress: number;
  declare accentColor: string;
  declare themeMode: string;
  readonly nativeCalls: string[] = [];
}

(PropTestView.prototype as unknown as Record<symbol, (value: unknown) => void>)[
  enabledProp.setNative
] = function (this: PropTestView, value: unknown) {
  this.nativeCalls.push(`isEnabled=${String(value)}`);
};

(PropTestView.prototype as unknown as Record<symbol, (value: unknown) => void>)[
  clampedProp.setNative
] = function (this: PropTestView, value: unknown) {
  this.nativeCalls.push(`progress=${String(value)}`);
};

enabledProp.register(PropTestView);
clampedProp.register(PropTestView);
accentCssProp.register(PropTestView);
themeProp.register(PropTestView);

export function test_Property_booleanConverter_and_unsetValue() {
  const view = new PropTestView();
  TKUnit.assertEqual(view.isEnabled, true);

  (view as unknown as { isEnabled: unknown }).isEnabled = 'false';
  TKUnit.assertEqual(view.isEnabled, false);

  (view as unknown as { isEnabled: unknown }).isEnabled = unsetValue;
  TKUnit.assertEqual(view.isEnabled, true);
}

export function test_CoercibleProperty_clamps_values() {
  const view = new PropTestView();
  view.progress = 250;
  TKUnit.assertEqual(view.progress, 100);

  view.progress = -10;
  TKUnit.assertEqual(view.progress, 0);
}

export function test_CssProperty_and_InheritedProperty_propagation() {
  const parent = new PropTestView();
  const child = new PropTestView();
  parent.addChild(child);

  parent.accentColor = '#336699';
  TKUnit.assertEqual(parent.accentColor, '#336699');
  TKUnit.assertEqual(child.accentColor, '#000000');

  parent.themeMode = 'dark';
  TKUnit.assertEqual(parent.themeMode, 'dark');
  TKUnit.assertEqual(child.themeMode, 'dark');
}
