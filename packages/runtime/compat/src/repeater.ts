/**
 * `@nativescript/core/ui/repeater`-compatible `Repeater` container extending
 * `CustomLayoutView` (`View`) with `items`, `itemTemplate`, `itemTemplates`,
 * `itemTemplateSelector`, `itemsLayout` (default vertical `StackLayout`),
 * `refresh()`, `ObservableArray` auto-refresh via weak event listeners, and
 * item `bindingContext` propagation.
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { ensureViewBaseBindingSupport } from './builder/binding-builder.js';
import { Builder, type KeyedTemplate, type Template } from './builder/builder.js';
import { ensureViewGestureSupport } from './gestures.js';
import { LayoutBase } from './layouts/layout-base.js';
import { alignChildX, alignChildY, clampMinMax, isViewCollapsed } from './layouts/layout-utils.js';
import { StackLayout } from './layouts/stack-layout.js';
import { ObservableArray, type ChangedData } from './observable.js';
import { Property } from './properties.js';
import { View, ViewBase, resolveDimensionPx } from './view.js';
import { addWeakEventListener, removeWeakEventListener } from './weak-event-listener.js';

ensureViewBaseBindingSupport();
ensureViewGestureSupport();

export interface ItemsSource {
  length: number;
  getItem(index: number): any;
}
export type RepeaterItemsLayout = LayoutBase;

export class CustomLayoutView extends View {}

export class Repeater extends CustomLayoutView {
  public static knownFunctions = ['itemTemplateSelector'];

  declare items: any[] | ItemsSource | null | undefined;
  declare itemTemplate: string | Template | undefined;
  declare itemTemplates: string | Array<KeyedTemplate> | undefined;
  declare itemsLayout: RepeaterItemsLayout;

  public override recycleNativeView: 'auto' | 'always' | 'never' = 'auto';

  private _isDirty = false;
  private _itemTemplateSelector:
    | ((item: any, index: number, items: any) => string)
    | undefined;
  private _itemTemplateSelectorBindable: ViewBase | undefined;

  constructor() {
    super();
    this.itemsLayout = new StackLayout();
  }

  public override onLoaded(): void {
    if (this._isDirty) {
      this.refresh();
    }
    super.onLoaded();
  }

  public get itemTemplateSelector():
    | string
    | ((item: any, index: number, items: any) => string)
    | undefined {
    return this._itemTemplateSelector;
  }

  public set itemTemplateSelector(
    value: string | ((item: any, index: number, items: any) => string) | undefined,
  ) {
    if (typeof value === 'string') {
      if (!this._itemTemplateSelectorBindable) {
        this._itemTemplateSelectorBindable = new ViewBase();
      }

      this._itemTemplateSelectorBindable.bind({
        sourceProperty: null as unknown as string,
        targetProperty: 'templateKey',
        expression: value,
      });

      this._itemTemplateSelector = (item: any, index: number, _items: any): string => {
        if (item !== null && item !== undefined && typeof item === 'object') {
          item['$index'] = index;
        }
        const bindable = this._itemTemplateSelectorBindable!;
        if (bindable.bindingContext === item) {
          bindable.bindingContext = null;
        }
        bindable.bindingContext = item;
        return bindable.get('templateKey');
      };
    } else if (typeof value === 'function') {
      this._itemTemplateSelector = value;
    } else {
      this._itemTemplateSelector = undefined;
    }

    if (this.items) {
      this._requestRefresh();
    }
  }

  public _requestRefresh(): void {
    this._isDirty = true;
    this.isLayoutValid = false;
    if (this.isLoaded) {
      this.refresh();
    }
  }

  public refresh(): void {
    if (this.itemsLayout) {
      this.itemsLayout.removeChildren();
    }

    this._isDirty = false;
    this.isLayoutValid = true;

    if (!this.items || !this.itemsLayout) {
      return;
    }

    const length = this.items.length;
    for (let i = 0; i < length; i++) {
      const dataItem = this._getDataItem(i);
      let viewToAdd: View | null = null;

      if (this._itemTemplateSelector && Array.isArray(this.itemTemplates)) {
        const key = this._itemTemplateSelector(dataItem, i, this.items);
        for (let j = 0; j < this.itemTemplates.length; j++) {
          const template = this.itemTemplates[j]!;
          if (template.key === key) {
            viewToAdd = template.createView();
            break;
          }
        }
      }

      if (!viewToAdd) {
        if (this.itemTemplate) {
          viewToAdd =
            typeof this.itemTemplate === 'function'
              ? this.itemTemplate()
              : Builder.parse(this.itemTemplate, this);
        } else {
          viewToAdd = this._getDefaultItemContent(i);
        }
      }

      if (viewToAdd) {
        viewToAdd.bindingContext = dataItem;
        this.itemsLayout.addChild(viewToAdd);
      }
    }
  }

  public _onItemsChanged(_data: ChangedData<any>): void {
    this._requestRefresh();
  }

  public _getDefaultItemContent(_index: number): View {
    const lbl = Builder.parse('<Label />');
    lbl.bind({
      targetProperty: 'text',
      sourceProperty: '$value',
    });
    return lbl;
  }

  private _getDataItem(index: number): any {
    const items = this.items as ItemsSource & Record<number, unknown>;
    return typeof items.getItem === 'function' ? items.getItem(index) : items[index];
  }

  public get _childrenCount(): number {
    return this.itemsLayout ? 1 : 0;
  }

  public eachChildView(callback: (child: View) => boolean): void {
    if (this.itemsLayout) {
      callback(this.itemsLayout);
    }
  }

  protected override _measureContent(
    availW: number,
    availH: number,
  ): { width: number; height: number } {
    const child = this.itemsLayout;
    if (!(child instanceof View) || isViewCollapsed(child)) {
      return { width: 0, height: 0 };
    }
    const measured = child._measure(
      Number.isFinite(availW)
        ? Math.max(0, availW - child.marginLeft - child.marginRight)
        : Number.NaN,
      Number.isFinite(availH)
        ? Math.max(0, availH - child.marginTop - child.marginBottom)
        : Number.NaN,
    );
    return {
      width: measured.width + child.marginLeft + child.marginRight,
      height: measured.height + child.marginTop + child.marginBottom,
    };
  }

  protected override _layoutChildren(width: number, height: number): void {
    const child = this.itemsLayout;
    if (!(child instanceof View)) {
      return;
    }
    if (isViewCollapsed(child)) {
      child._zeroSubtreeRects();
      return;
    }

    const padL = this.paddingLeft;
    const padT = this.paddingTop;
    const innerW = Math.max(0, width - padL - this.paddingRight);
    const innerH = Math.max(0, height - padT - this.paddingBottom);

    const availW = Math.max(0, innerW - child.marginLeft - child.marginRight);
    const availH = Math.max(0, innerH - child.marginTop - child.marginBottom);

    const explicitW = resolveDimensionPx(child.width, availW);
    const explicitH = resolveDimensionPx(child.height, availH);

    const measured =
      explicitW === null || explicitH === null
        ? child._measure(explicitW ?? availW, explicitH ?? availH)
        : null;

    const childW =
      explicitW !== null
        ? clampMinMax(explicitW, child.minWidth, child.maxWidth, availW)
        : child.horizontalAlignment === 'stretch'
          ? clampMinMax(availW, child.minWidth, child.maxWidth, availW)
          : (measured?.width ?? 0);

    const childH =
      explicitH !== null
        ? clampMinMax(explicitH, child.minHeight, child.maxHeight, availH)
        : child.verticalAlignment === 'stretch'
          ? clampMinMax(availH, child.minHeight, child.maxHeight, availH)
          : (measured?.height ?? 0);

    const x = alignChildX(
      padL,
      innerW,
      childW,
      child.marginLeft,
      child.marginRight,
      child.horizontalAlignment,
    );
    const y = alignChildY(
      padT,
      innerH,
      childH,
      child.marginTop,
      child.marginBottom,
      child.verticalAlignment,
    );
    child._arrange(x, y, childW, childH);
  }
}

export const itemTemplateProperty = new Property<Repeater, string | Template | undefined>({
  name: 'itemTemplate',
  affectsLayout: true,
  valueChanged: (target) => {
    target._requestRefresh();
  },
});
itemTemplateProperty.register(Repeater);

export const itemTemplatesProperty = new Property<
  Repeater,
  string | Array<KeyedTemplate> | undefined
>({
  name: 'itemTemplates',
  affectsLayout: true,
  valueConverter: function (this: Repeater, value: string): Array<KeyedTemplate> {
    return Builder.parseMultipleTemplates(value, this);
  },
  valueChanged: (target) => {
    target._requestRefresh();
  },
});
itemTemplatesProperty.register(Repeater);

export const itemsProperty = new Property<Repeater, any[] | ItemsSource | null | undefined>({
  name: 'items',
  affectsLayout: true,
  valueChanged: (target, oldValue, newValue) => {
    if (oldValue instanceof ObservableArray) {
      removeWeakEventListener(
        oldValue,
        ObservableArray.changeEvent,
        target._onItemsChanged,
        target,
      );
    }

    if (newValue instanceof ObservableArray) {
      addWeakEventListener(
        newValue,
        ObservableArray.changeEvent,
        target._onItemsChanged,
        target,
      );
    }

    target._requestRefresh();
  },
});
itemsProperty.register(Repeater);

export const itemsLayoutProperty = new Property<Repeater, RepeaterItemsLayout>({
  name: 'itemsLayout',
  affectsLayout: true,
  valueChanged: (target, oldValue, newValue) => {
    if (oldValue) {
      oldValue.removeChildren();
      target.removeChild(oldValue);
    }

    if (newValue) {
      target.addChild(newValue);
    }

    target._requestRefresh();
  },
});
itemsLayoutProperty.register(Repeater);
