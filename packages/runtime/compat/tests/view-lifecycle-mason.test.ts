import { afterEach, describe, expect, it } from 'vitest';
import { createKernel, type HostAdapter, type Rect } from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  CompatWidgetOpcode,
  Property,
  View,
  clearElementRegistry,
  createElement,
  getElementRegistration,
  hasElement,
  registerElement,
} from '../src/index.js';

afterEach(() => {
  clearElementRegistry();
});

describe('View facade + registerElement + Kernel + MasonKit integration', () => {
  it('mounts a custom legacy plugin View via registerElement inside a MasonKit layout tree with full lifecycle', () => {
    const lifecycle: string[] = [];
    const hostFrames = new Map<number, Rect>();
    const hostBgColors = new Map<number, number>();
    const hostOpacities = new Map<number, number>();
    const hostVisibilities = new Map<number, number>();
    const createdOpcodes = new Map<number, number>();
    const widgetProps: Array<{ nodeId: number; opcode: number; propId: number; value: string }> = [];

    const hostAdapter: HostAdapter = {
      createView(nodeId, widgetOpcode) {
        createdOpcodes.set(nodeId, widgetOpcode);
      },
      destroyView(nodeId) {
        hostFrames.delete(nodeId);
      },
      attachChild() {},
      detachChild() {},
      applyFrame(nodeId, rect) {
        hostFrames.set(nodeId, rect);
      },
      dispatchOp(opcode, nodeId, _propId, arg0) {
        if (opcode === 0x60) {
          hostBgColors.set(nodeId, arg0);
        } else if (opcode === 0x61) {
          const dv = new DataView(new ArrayBuffer(4));
          dv.setUint32(0, arg0, true);
          hostOpacities.set(nodeId, dv.getFloat32(0, true));
        } else if (opcode === 0x62) {
          hostVisibilities.set(nodeId, arg0);
        }
      },
    };

    const chartTitleProperty = new Property<LegacyChartView, string>({
      name: 'chartTitle',
      defaultValue: '',
    });

    class LegacyChartView extends View {
      declare chartTitle: string;
      nativeLabel = '';

      override createNativeView(): unknown {
        lifecycle.push(`createNativeView:${this.nodeId}`);
        return { kind: 'NativeChartWidget', nodeId: this.nodeId };
      }

      override initNativeView(): void {
        lifecycle.push(`initNativeView:${this.nodeId}`);
      }

      override onLoaded(): void {
        lifecycle.push(`onLoaded:${this.nodeId}`);
        super.onLoaded();
      }

      override onUnloaded(): void {
        lifecycle.push(`onUnloaded:${this.nodeId}`);
        super.onUnloaded();
      }

      override disposeNativeView(): void {
        lifecycle.push(`disposeNativeView:${this.nodeId}`);
        super.disposeNativeView();
      }

      [chartTitleProperty.getDefault](): string {
        lifecycle.push('getDefault:chartTitle');
        return '';
      }

      [chartTitleProperty.setNative](value: string): void {
        lifecycle.push(`setNative:chartTitle=${value}`);
        this.nativeLabel = value;
        if (this.kernelHost && this.nodeId !== 0) {
          this.kernelHost.setWidgetStringProp(this.nodeId, this._widgetOpcode, 1, value);
        }
      }
    }
    chartTitleProperty.register(LegacyChartView);

    // Register legacy plugin via registerElement()
    const reg = registerElement('ChartView', () => LegacyChartView);
    expect(reg.widgetOpcode).toBe(CompatWidgetOpcode.PLUGIN_MIN); // 0xA3
    expect(hasElement('chartview')).toBe(true);
    expect(getElementRegistration('CHARTVIEW')?.widgetOpcode).toBe(0xa3);

    const mason = createMasonLayoutEngine();
    const kernel = createKernel({
      layout: mason,
      host: hostAdapter,
      widgets: new Map([
        [
          reg.widgetOpcode,
          (nodeId, propId, _arg0, _arg1, slabBytes) => {
            widgetProps.push({
              nodeId,
              opcode: reg.widgetOpcode,
              propId,
              value: slabBytes ? new TextDecoder().decode(slabBytes) : '',
            });
          },
        ],
      ]),
    });

    // Build legacy View hierarchy BEFORE mounting (properties defer until _setupUI)
    const root = new View();
    root.width = 300;
    root.height = 200;
    root.flexDirection = 'row';
    root.padding = 10;
    root.gap = 20;
    root.backgroundColor = '#112233';

    const leftBox = new View();
    leftBox.width = 80;
    leftBox.height = 100;
    leftBox.opacity = 0.5;
    leftBox.visibility = 'hidden';

    const chart = createElement<LegacyChartView>('ChartView');
    chart.flexGrow = 1;
    chart.height = 100;
    chart.chartTitle = 'Revenue Q4';
    chart.backgroundColor = 'rgba(255, 0, 128, 1)';

    root.addChild(leftBox);
    root.addChild(chart);

    expect(lifecycle).toEqual([]);

    // Mount into kernel + MasonKit
    const rootNodeId = root.mount(kernel);
    expect(rootNodeId).toBeGreaterThan(0);
    expect(chart.nodeId).toBeGreaterThan(0);
    expect(chart.isLoaded).toBe(true);

    // Exact legacy lifecycle ordering on mount
    expect(lifecycle).toEqual([
      `createNativeView:${chart.nodeId}`,
      `initNativeView:${chart.nodeId}`,
      'getDefault:chartTitle',
      'setNative:chartTitle=Revenue Q4',
      `onLoaded:${chart.nodeId}`,
    ]);

    // Trigger MasonKit layout via legacy View.layout()
    root.layout(0, 0, 300, 200);

    // Verify MasonKit computed rects:
    // Root = 300x200 with padding=10 (inner width 280), gap=20, row layout:
    // leftBox = x:10, y:10, w:80, h:100
    // chart   = x:110 (10 + 80 + 20), y:10, w:180 (280 - 80 - 20), h:100
    expect(root.getMeasuredWidth()).toBe(300);
    expect(root.getMeasuredHeight()).toBe(200);
    expect(leftBox.getLocationInWindow()).toEqual({ x: 10, y: 10 });
    expect(leftBox.getActualSize()).toEqual({ width: 80, height: 100 });
    expect(chart.getLocationInWindow()).toEqual({ x: 110, y: 10 });
    expect(chart.getActualSize()).toEqual({ width: 180, height: 100 });

    // Verify kernel dispatched host + widget commands with deterministic plugin opcode
    expect(createdOpcodes.get(chart.nodeId)).toBe(0xa3);
    expect(hostBgColors.get(root.nodeId)).toBe(0x112233ff);
    expect(hostBgColors.get(chart.nodeId)).toBe(0xff0080ff);
    expect(hostOpacities.get(leftBox.nodeId)).toBeCloseTo(0.5, 5);
    // Out-of-range opacity coerces cleanly to [0, 1] and updates host
    leftBox.opacity = 1.5;
    expect(leftBox.opacity).toBe(1.0);
    kernel.flush();
    expect(hostOpacities.get(leftBox.nodeId)).toBeCloseTo(1.0, 5);
    expect(hostVisibilities.get(leftBox.nodeId)).toBe(1);
    expect(hostFrames.get(chart.nodeId)).toEqual({ x: 110, y: 10, width: 180, height: 100 });
    expect(widgetProps).toEqual([
      { nodeId: chart.nodeId, opcode: 0xa3, propId: 1, value: 'Revenue Q4' },
    ]);

    // Unmount and verify teardown lifecycle + kernel cleanup
    const chartNodeIdBeforeUnmount = chart.nodeId;
    root.unmount();
    kernel.flush();

    expect(chart.isLoaded).toBe(false);
    expect(chart.nodeId).toBe(0);
    expect(chart.nativeView).toBeUndefined();
    expect(hostFrames.has(chartNodeIdBeforeUnmount)).toBe(false);
    expect(lifecycle.slice(-2)).toEqual([
      `onUnloaded:${chartNodeIdBeforeUnmount}`,
      `disposeNativeView:${chartNodeIdBeforeUnmount}`,
    ]);

    kernel.destroy();
  });

  it('handles dynamic insertChild, removeChild, and registerElement validation', () => {
    const mason = createMasonLayoutEngine();
    const kernel = createKernel({ layout: mason });

    const root = new View();
    root.width = 200;
    root.height = 100;
    root.flexDirection = 'row';
    root.mount(kernel);

    const a = new View();
    a.width = 50;
    a.height = 40;
    const c = new View();
    c.width = 50;
    c.height = 40;
    const b = new View();
    b.width = 60;
    b.height = 40;

    root.addChild(a);
    root.addChild(c);
    // Insert b before c at index 1 while live
    root.insertChild(b, 1);

    root.layout(0, 0, 200, 100);
    expect(a.getLocationInWindow().x).toBe(0);
    expect(b.getLocationInWindow().x).toBe(50);
    expect(c.getLocationInWindow().x).toBe(110);

    // Removing b shifts c left to x=50
    root.removeChild(b);
    expect(b.parent).toBeUndefined();
    expect(b.nodeId).toBe(0);
    root.layout(0, 0, 200, 100);
    expect(c.getLocationInWindow().x).toBe(50);

    // Registry duplicate & override behavior
    class CustomA extends View {}
    class CustomB extends View {}
    const r1 = registerElement('Badge', () => CustomA);
    expect(() => registerElement('badge', () => CustomB)).toThrow();
    const r2 = registerElement('badge', () => CustomB, { overrides: true });
    expect(r2.widgetOpcode).toBe(r1.widgetOpcode);
    expect(createElement('Badge')).toBeInstanceOf(CustomB);
    expect(() => createElement('UnknownElement')).toThrow();

    root.unmount();
    kernel.destroy();
  });
});
