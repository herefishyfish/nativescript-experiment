/**
 * `@nativescript/core/ui/split-view`-compatible `SplitView` / `SplitViewBase` container
 * and its split-role / display-mode properties.
 */

import { makeParser, makeValidator } from '../core-types.js';
import { parseCssColorValue, type CssColorLike } from '../css/style.js';
import { LayoutBase } from '../layouts/layout-base.js';
import { Property } from '../properties.js';
import { View, type ViewBase } from '../view.js';

export type SplitRole = 'primary' | 'secondary' | 'supplementary' | 'inspector';
export type SplitDisplayMode =
  | 'automatic'
  | 'secondaryOnly'
  | 'oneBesideSecondary'
  | 'oneOverSecondary'
  | 'twoBesideSecondary'
  | 'twoOverSecondary'
  | 'twoDisplaceSecondary';
export type SplitBehavior = 'automatic' | 'tile' | 'overlay' | 'displace';

const splitRoleConverter = makeParser<SplitRole>(
  makeValidator<SplitRole>('primary', 'secondary', 'supplementary', 'inspector'),
);
const splitDisplayModeConverter = makeParser<SplitDisplayMode>(
  makeValidator<SplitDisplayMode>(
    'automatic',
    'secondaryOnly',
    'oneBesideSecondary',
    'oneOverSecondary',
    'twoBesideSecondary',
    'twoOverSecondary',
    'twoDisplaceSecondary',
  ),
);
const splitBehaviorConverter = makeParser<SplitBehavior>(
  makeValidator<SplitBehavior>('automatic', 'tile', 'overlay', 'displace'),
);

const ROLE_ORDER: readonly SplitRole[] = ['primary', 'secondary', 'supplementary', 'inspector'];

export class SplitViewBase extends LayoutBase {
  declare displayMode: SplitDisplayMode;
  declare splitBehavior: SplitBehavior;
  declare preferredPrimaryColumnWidthFraction: number;
  declare preferredSupplementaryColumnWidthFraction: number;
  declare preferredInspectorColumnWidthFraction: number;
  declare navigationBarTintColor: CssColorLike | string | undefined;

  static getInstance(): SplitViewBase | null {
    return null;
  }

  static getRole(element: ViewBase): SplitRole {
    return ((element as unknown as { splitRole?: SplitRole }).splitRole ?? 'primary');
  }

  static setRole(element: ViewBase, value: SplitRole): void {
    (element as unknown as { splitRole?: SplitRole }).splitRole = value;
  }

  onRoleChanged(_view: ViewBase, _oldValue: SplitRole, _newValue: SplitRole): void {
    this.requestLayout();
  }

  showPrimary(): void {}
  hidePrimary(): void {}
  showSecondary(): void {}
  hideSecondary(): void {}
  showSupplementary(): void {}
  hideSupplementary(): void {}
  showInspector(): void {}
  hideInspector(): void {}
  invalidateChildLayouts(_delay = 0): void {
    this.requestLayout();
  }

  _roleByIndex(index: number): SplitRole {
    return ROLE_ORDER[Math.max(0, Math.min(index, ROLE_ORDER.length - 1))] ?? 'primary';
  }
}

export class SplitView extends SplitViewBase {}

export const splitRoleProperty = new Property<View, SplitRole>({
  name: 'splitRole',
  defaultValue: 'primary',
  valueChanged(target, oldValue, newValue) {
    const parent = target.parent;
    if (parent instanceof SplitViewBase) {
      parent.onRoleChanged(target, oldValue, newValue);
    }
  },
  valueConverter: splitRoleConverter,
});
splitRoleProperty.register(View);

export const displayModeProperty = new Property<SplitViewBase, SplitDisplayMode>({
  name: 'displayMode',
  defaultValue: 'automatic',
  valueConverter: splitDisplayModeConverter,
});
displayModeProperty.register(SplitViewBase);

export const splitBehaviorProperty = new Property<SplitViewBase, SplitBehavior>({
  name: 'splitBehavior',
  defaultValue: 'automatic',
  valueConverter: splitBehaviorConverter,
});
splitBehaviorProperty.register(SplitViewBase);

export const preferredPrimaryColumnWidthFractionProperty = new Property<SplitViewBase, number>({
  name: 'preferredPrimaryColumnWidthFraction',
  defaultValue: 0,
  valueConverter: (v) => Math.max(0, Math.min(1, Number.parseFloat(v) || 0)),
});
preferredPrimaryColumnWidthFractionProperty.register(SplitViewBase);

export const preferredSupplementaryColumnWidthFractionProperty = new Property<SplitViewBase, number>({
  name: 'preferredSupplementaryColumnWidthFraction',
  defaultValue: 0,
  valueConverter: (v) => Math.max(0, Math.min(1, Number.parseFloat(v) || 0)),
});
preferredSupplementaryColumnWidthFractionProperty.register(SplitViewBase);

export const preferredInspectorColumnWidthFractionProperty = new Property<SplitViewBase, number>({
  name: 'preferredInspectorColumnWidthFraction',
  defaultValue: 0,
  valueConverter: (v) => Math.max(0, Math.min(1, Number.parseFloat(v) || 0)),
});
preferredInspectorColumnWidthFractionProperty.register(SplitViewBase);

export const navigationBarTintColorProperty = new Property<
  SplitViewBase,
  CssColorLike | string | undefined
>({
  name: 'navigationBarTintColor',
  defaultValue: undefined,
  valueConverter: (v) => parseCssColorValue(v),
});
navigationBarTintColorProperty.register(SplitViewBase);
