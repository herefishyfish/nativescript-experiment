import { describe, expect, it } from 'vitest';
import {
  DisplayMode,
  EdgeMask,
  FlexDirection,
  HostVisibility,
  StyleUnit,
  type CommandSink,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  createMasonLayoutEngine,
  setDisplay,
  setFlexDirection,
  setGap,
  setHeight,
  setMargin,
  setPadding,
  setWidth,
} from '@ns-experiment/layout-mason';
import { createView, setViewBorder, setViewCornerRadius } from '@ns-experiment/widget-view';
import {
  TextAlign,
  createText,
  setTextAlign,
  setTextColor,
  setTextContent,
  setTextFontSize,
  setTextMaxLines,
} from '@ns-experiment/widget-text';
import {
  ImageStretch,
  createImage,
  setImageSrc,
  setImageStretch,
  setImageTintColor,
} from '@ns-experiment/widget-image';
import {
  AotExecutionEngine,
  CORE_AOT_LOWERING_RULES,
  buildCompilerManifest,
  emitAot,
  emitCpp,
  emitKotlin,
  emitSwift,
  lookupLoweringRule,
  recordAotProgram,
  verifyDualModeParity,
} from '../src/index.js';

function buildStandardCardScene(sink: CommandSink<NodeId>): readonly NodeId[] {
  const root = createView(sink);
  setDisplay(sink, root, DisplayMode.FLEX);
  setFlexDirection(sink, root, FlexDirection.COLUMN);
  setWidth(sink, root, 360, StyleUnit.POINTS);
  setHeight(sink, root, 640, StyleUnit.POINTS);
  setPadding(sink, root, 16, EdgeMask.ALL);
  setGap(sink, root, 12);
  sink.setHostBgColor(root, 0x0f172aff);
  sink.setHostVisibility(root, HostVisibility.VISIBLE);

  const card = createView(sink);
  setDisplay(sink, card, DisplayMode.FLEX);
  setFlexDirection(sink, card, FlexDirection.COLUMN);
  setHeight(sink, card, 100, StyleUnit.POINTS);
  setPadding(sink, card, 12, EdgeMask.ALL);
  setGap(sink, card, 8);
  sink.setHostBgColor(card, 0x1e293bff);
  setViewCornerRadius(sink, card, 10);
  setViewBorder(sink, card, 2, 0x38bdf8ff);

  const title = createText(sink);
  setHeight(sink, title, 32, StyleUnit.POINTS);
  setTextContent(sink, title, 'Hello AOT World');
  setTextFontSize(sink, title, 20);
  setTextColor(sink, title, 0xf8fafcff);
  setTextAlign(sink, title, TextAlign.CENTER);
  setTextMaxLines(sink, title, 2);

  const hero = createImage(sink);
  setWidth(sink, hero, 120, StyleUnit.POINTS);
  setHeight(sink, hero, 120, StyleUnit.POINTS);
  setMargin(sink, hero, 4, EdgeMask.TOP);
  setImageSrc(sink, hero, 'res://ns_experiment_logo');
  setImageStretch(sink, hero, ImageStretch.ASPECT_FIT);
  setImageTintColor(sink, hero, 0x38bdf8ff);

  sink.appendChild(card, title);
  sink.appendChild(root, card);
  sink.appendChild(root, hero);
  sink.setRoot(root);
  sink.computeLayout(root, 360, 640);

  return [root, card, title, hero];
}

describe('@ns-experiment/aot compiler lowering and emitters', () => {
  it('exposes complete @nstudio/nativescript-compiler lowering manifest with zero SAB usage', () => {
    const manifest = buildCompilerManifest();
    expect(manifest.compilerTarget).toBe('@nstudio/nativescript-compiler');
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.rules.length).toBe(CORE_AOT_LOWERING_RULES.length);
    expect(manifest.rules.every((r) => r.bypassesSab)).toBe(true);

    const textRule = lookupLoweringRule('@ns-experiment/widget-text', 'setTextContent');
    expect(textRule).toBeDefined();
    expect(textRule?.irOp).toBe('setWidgetStringProp');
    expect(textRule?.templates.swift).toContain('setTextContent');
    expect(textRule?.templates.kotlin).toContain('setTextContent');
    expect(textRule?.templates.cpp).toContain('ns_text_set_content');
  });

  it('emits clean Swift, Kotlin, and C++17 code for View + Text + Image with zero SAB or dynamic string keys', () => {
    const program = recordAotProgram('renderCardScene', (sink) => {
      buildStandardCardScene(sink);
    });

    const swift = emitSwift(program);
    expect(swift).toContain('public func renderCardScene(');
    expect(swift).toContain('ns_kernel_create_node_with_id(kernel, 1, 0xA0, 0)');
    expect(swift).toContain('let view_1 = NsViewHost()');
    expect(swift).toContain('let text_3 = NsTextHost()');
    expect(swift).toContain('let image_4 = NsImageHost()');
    expect(swift).toContain('view_2.setCornerRadius(Float(10.0))');
    expect(swift).toContain('view_2.setBorderWidth(Float(2.0))');
    expect(swift).toContain('view_2.setBorderColorRgba(0x38BDF8FF)');
    expect(swift).toContain('text_3.setTextContent("Hello AOT World")');
    expect(swift).toContain('text_3.setFontSize(Float(20.0))');
    expect(swift).toContain('image_4.setImageSrc("res://ns_experiment_logo")');
    expect(swift).toContain('mason_set_style_f32(');
    expect(swift).toContain('ns_kernel_compute_layout(kernel, 1, Float(360.0), Float(640.0))');
    expect(swift).not.toContain('SharedArrayBuffer');
    expect(swift).not.toContain('CommandRing');
    expect(swift).not.toContain('setProperty(');

    const kotlin = emitKotlin(program);
    expect(kotlin).toContain('fun renderCardScene(context: Context, runtime: NsAndroidRuntime): Int');
    expect(kotlin).toContain('val view_1 = NsViewHost(context)');
    expect(kotlin).toContain('val text_3 = NsTextHost(context)');
    expect(kotlin).toContain('val image_4 = NsImageHost(context)');
    expect(kotlin).toContain('view_2.setCornerRadius(10.0f)');
    expect(kotlin).toContain('text_3.setTextContent("Hello AOT World")');
    expect(kotlin).toContain('text_3.setFontSizeSp(20.0f)');
    expect(kotlin).toContain('image_4.setImageSrc("res://ns_experiment_logo")');
    expect(kotlin).toContain('runtime.layoutCompute(1, 360.0f, 640.0f)');
    expect(kotlin).not.toContain('SharedArrayBuffer');
    expect(kotlin).not.toContain('CommandRing');

    const cpp = emitCpp(program);
    expect(cpp).toContain('#include "ns_kernel.h"');
    expect(cpp).toContain('inline ns_node_id_t renderCardScene(');
    expect(cpp).toContain('ns_kernel_create_node_with_id(kernel, 1u, 0xA0u, 0u);');
    expect(cpp).toContain('ns_kernel_append_child(kernel, 1u, 2u);');
    expect(cpp).toContain('ns_kernel_compute_layout(kernel, 1u, 360.0f, 640.0f);');
    expect(cpp).toContain('reinterpret_cast<const uint8_t*>("Hello AOT World")');
    expect(cpp).not.toContain('ns_cmd_ring_push');
    expect(cpp).not.toContain('ns_kernel_flush');

    expect(emitAot(program, 'swift')).toBe(swift);
    expect(emitAot(program, 'kotlin')).toBe(kotlin);
    expect(emitAot(program, 'cpp')).toBe(cpp);
  });

  it('proves 100% dual-mode parity between Dynamic SAB Mode and AOT Direct Mode (zero SAB)', () => {
    const report = verifyDualModeParity(
      'cardSceneParity',
      buildStandardCardScene,
      () => createMasonLayoutEngine(),
    );

    expect(report.mismatches).toEqual([]);
    expect(report.identical).toBe(true);
    expect(report.dynamicEvents).toEqual(report.aotEvents);

    // Verify exact MasonKit rects in both modes
    const [rootId, cardId, titleId, heroId] = report.program.allocatedNodeIds;
    expect(report.aotRects[rootId!]).toEqual({ x: 0, y: 0, width: 360, height: 640 });
    expect(report.aotRects[cardId!]).toEqual({ x: 16, y: 16, width: 328, height: 100 });
    expect(report.aotRects[titleId!]).toEqual({ x: 12, y: 12, width: 304, height: 32 });
    expect(report.aotRects[heroId!]).toEqual({ x: 16, y: 132, width: 120, height: 120 });
    expect(report.dynamicRects).toEqual(report.aotRects);
  });

  it('proves dual-mode parity across dynamic mutations (insertBefore, removeChild, destroyNode, relayout)', () => {
    const report = verifyDualModeParity(
      'mutationParity',
      (sink) => {
        const root = createView(sink);
        setDisplay(sink, root, DisplayMode.FLEX);
        setFlexDirection(sink, root, FlexDirection.ROW);
        setWidth(sink, root, 300, StyleUnit.POINTS);
        setHeight(sink, root, 100, StyleUnit.POINTS);
        setGap(sink, root, 10);

        const a = createView(sink);
        setWidth(sink, a, 50, StyleUnit.POINTS);
        setHeight(sink, a, 50, StyleUnit.POINTS);

        const b = createView(sink);
        setWidth(sink, b, 60, StyleUnit.POINTS);
        setHeight(sink, b, 50, StyleUnit.POINTS);

        const c = createView(sink);
        setWidth(sink, c, 70, StyleUnit.POINTS);
        setHeight(sink, c, 50, StyleUnit.POINTS);

        sink.appendChild(root, a);
        sink.appendChild(root, c);
        sink.insertBefore(root, b, c); // Order: a, b, c
        sink.setRoot(root);
        sink.computeLayout(root, 300, 100);

        // Remove middle child and destroy it, then relayout
        sink.removeChild(root, b);
        sink.destroyNode(b);
        sink.computeLayout(root, 300, 100);

        return [root, a, c];
      },
      () => createMasonLayoutEngine(),
    );

    expect(report.mismatches).toEqual([]);
    expect(report.identical).toBe(true);

    const aotEngine = new AotExecutionEngine({ layout: createMasonLayoutEngine() });
    aotEngine.executeProgram(report.program);
    expect(aotEngine.sabAllocations).toBe(0);
    expect(aotEngine.getNodeCount()).toBe(3); // root, a, c (b destroyed)
    const [rootId, aId, _bId, cId] = report.program.allocatedNodeIds;
    expect(aotEngine.getChildren(rootId!)).toEqual([aId!, cId!]);
    expect(aotEngine.getBoundingClientRect(cId!)).toEqual({ x: 60, y: 0, width: 70, height: 50 });
    aotEngine.destroy();
  });
});
