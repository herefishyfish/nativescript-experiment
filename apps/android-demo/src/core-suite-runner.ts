import {
  DisplayMode,
  EdgeMask,
  FlexDirection,
  HostVisibility,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  type NativeKernelAddon,
} from '@ns-experiment/kernel';
import {
  createMasonLayoutEngine,
  setDisplay,
  setFlexDirection,
  setGap,
  setHeight,
  setPadding,
  setWidth,
} from '@ns-experiment/layout-mason';
import { createView, setViewBorder, setViewCornerRadius, ViewProp } from '@ns-experiment/widget-view';
import {
  TextAlign,
  TextProp,
  createText,
  setTextAlign,
  setTextColor,
  setTextContent,
  setTextFontSize,
} from '@ns-experiment/widget-text';
import {
  ImageProp,
  ImageStretch,
  createImage,
  setImageSrc,
  setImageStretch,
  setImageTintColor,
} from '@ns-experiment/widget-image';

export interface CoreSuiteCaseResult {
  readonly name: string;
  readonly passed: boolean;
  readonly error?: string;
}

export interface CoreSuiteReport {
  readonly passed: number;
  readonly failed: number;
  readonly results: readonly CoreSuiteCaseResult[];
}

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

/**
 * Runs the on-device `@ns-experiment` core verification suite directly inside
 * `@nativescript/android` (or headlessly in Vitest) without requiring a Node test runner.
 */
export function runCoreVerificationSuite(nativeAddon?: NativeKernelAddon | null): CoreSuiteReport {
  const results: CoreSuiteCaseResult[] = [];

  const runCase = (name: string, fn: () => void): void => {
    try {
      fn();
      results.push({ name, passed: true });
    } catch (err) {
      results.push({
        name,
        passed: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  runCase('minimal_kernel_boot_zero_layout_zero_widgets', () => {
    const kernel = createKernel();
    const root = kernel.createNode(WidgetOpcode.VIEW);
    kernel.setRoot(root);
    kernel.computeLayout(root, 320, 480);
    const drained = kernel.flush();
    assert(drained === 3, `Expected 3 commands drained, got ${drained}`);
    const rect = kernel.getBoundingClientRect(root);
    assert(rect.width === 0 && rect.height === 0, 'Zero-layout kernel must return zero rect');
    kernel.destroy();
  });

  runCase('sab_ring_utf8_slab_zero_copy_roundtrip', () => {
    let receivedText = '';
    let receivedSrc = '';
    const kernel = createKernel({
      widgets: {
        [WidgetOpcode.TEXT]: (_id, propId, _a0, _a1, slab) => {
          if (propId === TextProp.TEXT && slab) {
            receivedText = decodeSlabUtf8(slab);
          }
        },
        [WidgetOpcode.IMAGE]: (_id, propId, _a0, _a1, slab) => {
          if (propId === ImageProp.SRC && slab) {
            receivedSrc = decodeSlabUtf8(slab);
          }
        },
      },
    });
    const t = createText(kernel);
    const img = createImage(kernel);
    setTextContent(kernel, t, 'Hello Android SAB 🚀');
    setImageSrc(kernel, img, 'res://ns_experiment_logo');
    const drained = kernel.flush();
    assert(drained === 4, `Expected 4 commands drained, got ${drained}`);
    assert(receivedText === 'Hello Android SAB 🚀', `Unexpected UTF-8 text: ${receivedText}`);
    assert(receivedSrc === 'res://ns_experiment_logo', `Unexpected image src: ${receivedSrc}`);
    assert(kernel.ring.slabUsed === 0, 'Slab cursor must reset after ring drains empty');
    kernel.destroy();
  });

  runCase('mason_flexbox_layout_and_widget_props', () => {
    const seenProps: string[] = [];
    const mason = createMasonLayoutEngine();
    const kernel = createKernel({
      layout: mason,
      widgets: {
        [WidgetOpcode.VIEW]: (_id, propId) => {
          if (propId === ViewProp.CORNER_RADIUS) seenProps.push('view:cornerRadius');
          if (propId === ViewProp.BORDER_WIDTH) seenProps.push('view:borderWidth');
          if (propId === ViewProp.BORDER_COLOR) seenProps.push('view:borderColor');
        },
        [WidgetOpcode.TEXT]: (_id, propId) => {
          if (propId === TextProp.FONT_SIZE) seenProps.push('text:fontSize');
          if (propId === TextProp.COLOR) seenProps.push('text:color');
          if (propId === TextProp.TEXT_ALIGN) seenProps.push('text:align');
        },
        [WidgetOpcode.IMAGE]: (_id, propId) => {
          if (propId === ImageProp.STRETCH) seenProps.push('image:stretch');
          if (propId === ImageProp.TINT_COLOR) seenProps.push('image:tint');
        },
      },
    });

    const root = createView(kernel);
    setDisplay(kernel, root, DisplayMode.FLEX);
    setFlexDirection(kernel, root, FlexDirection.COLUMN);
    setWidth(kernel, root, 360, StyleUnit.POINTS);
    setHeight(kernel, root, 640, StyleUnit.POINTS);
    setPadding(kernel, root, 16, EdgeMask.ALL);
    setGap(kernel, root, 12);
    setViewCornerRadius(kernel, root, 8);
    setViewBorder(kernel, root, 2, 0x38bdf8ff);

    const txt = createText(kernel);
    setHeight(kernel, txt, 40, StyleUnit.POINTS);
    setTextFontSize(kernel, txt, 18);
    setTextColor(kernel, txt, 0xffffffff);
    setTextAlign(kernel, txt, TextAlign.CENTER);

    const img = createImage(kernel);
    setWidth(kernel, img, 100, StyleUnit.POINTS);
    setHeight(kernel, img, 100, StyleUnit.POINTS);
    setImageStretch(kernel, img, ImageStretch.ASPECT_FIT);
    setImageTintColor(kernel, img, 0x38bdf8ff);

    kernel.appendChild(root, txt);
    kernel.appendChild(root, img);
    kernel.setRoot(root);
    kernel.setHostVisibility(root, HostVisibility.VISIBLE);
    kernel.computeLayout(root, 360, 640);
    kernel.flush();

    const rootRect = kernel.getBoundingClientRect(root);
    const txtRect = kernel.getBoundingClientRect(txt);
    const imgRect = kernel.getBoundingClientRect(img);

    assert(rootRect.width === 360 && rootRect.height === 640, 'Root rect must be 360x640');
    assert(txtRect.x === 16 && txtRect.y === 16 && txtRect.width === 328 && txtRect.height === 40,
      `Unexpected text rect: ${JSON.stringify(txtRect)}`);
    assert(imgRect.x === 16 && imgRect.y === 68 && imgRect.width === 100 && imgRect.height === 100,
      `Unexpected image rect: ${JSON.stringify(imgRect)}`);
    assert(seenProps.length === 8, `Expected 8 widget props dispatched, got ${seenProps.length}`);
    kernel.destroy();
  });

  if (nativeAddon) {
    runCase('native_napi_c11_kernel_zero_copy_flush', () => {
      // Use a disjoint NodeId range (1000+) so destroying the test kernel does not collide with the live demo scene (1..6).
      const kernel = createKernel({ nativeAddon, initialNodeId: 1000 });
      const root = createView(kernel);
      kernel.setStyleF32(root, StyleProp.WIDTH, 360, StyleUnit.POINTS);
      kernel.setStyleF32(root, StyleProp.HEIGHT, 640, StyleUnit.POINTS);
      kernel.setRoot(root);
      kernel.computeLayout(root, 360, 640);
      const drained = kernel.flush();
      assert(drained === 5, `Expected 5 native C11 commands drained, got ${drained}`);
      const rect = kernel.getBoundingClientRect(root);
      assert(rect.width === 360 && rect.height === 640,
        `Unexpected native C11 rect: ${JSON.stringify(rect)}`);
      kernel.destroy();
    });
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.length - passed;
  return { passed, failed, results };
}
