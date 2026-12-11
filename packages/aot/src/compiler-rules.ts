import { Opcode, StyleProp, WidgetOpcode } from '@ns-experiment/kernel';
import { VIEW_AOT_METADATA, ViewProp } from '@ns-experiment/widget-view';
import { TEXT_AOT_METADATA, TextProp } from '@ns-experiment/widget-text';
import { IMAGE_AOT_METADATA, ImageProp } from '@ns-experiment/widget-image';
import type { AotIntrinsicOp } from './ir.js';

export type AotOpKind = AotIntrinsicOp['op'];

/**
 * Single intrinsic lowering rule consumed by `@nstudio/nativescript-compiler`
 * to lower TypeScript calls directly into Swift, Kotlin, or C++ bypassing the SAB ring.
 */
export interface AotLoweringRule {
  readonly packageName: string;
  readonly exportName: string;
  readonly irOp: AotOpKind;
  readonly bypassesSab: true;
  readonly opcode?: number;
  readonly propId?: number;
  readonly templates: Readonly<{
    swift: string;
    kotlin: string;
    cpp: string;
  }>;
}

export interface AotCompilerManifest {
  readonly compilerTarget: '@nstudio/nativescript-compiler';
  readonly schemaVersion: 1;
  readonly rules: readonly AotLoweringRule[];
  readonly widgetMetadata: Readonly<{
    view: typeof VIEW_AOT_METADATA;
    text: typeof TEXT_AOT_METADATA;
    image: typeof IMAGE_AOT_METADATA;
  }>;
}

/**
 * Canonical AOT lowering rules for `@ns-experiment/kernel`, `@ns-experiment/layout-mason`,
 * `@ns-experiment/widget-view`, `@ns-experiment/widget-text`, and `@ns-experiment/widget-image`.
 */
export const CORE_AOT_LOWERING_RULES: readonly AotLoweringRule[] = Object.freeze([
  // @ns-experiment/kernel topology & lifecycle intrinsics
  {
    packageName: '@ns-experiment/kernel',
    exportName: 'createNode',
    irOp: 'createNode',
    bypassesSab: true,
    opcode: Opcode.CREATE_NODE,
    templates: {
      swift: 'ns_kernel_create_node_with_id(kernel, {nodeId}, {widgetOpcode}, {flags})',
      kotlin: 'runtime.createView({nodeId}, {widgetOpcode}, {flags})',
      cpp: 'ns_kernel_create_node_with_id(kernel, {nodeId}, {widgetOpcode}, {flags})',
    },
  },
  {
    packageName: '@ns-experiment/kernel',
    exportName: 'destroyNode',
    irOp: 'destroyNode',
    bypassesSab: true,
    opcode: Opcode.DESTROY_NODE,
    templates: {
      swift: 'ns_kernel_destroy_node(kernel, {nodeId})',
      kotlin: 'runtime.destroyView({nodeId})',
      cpp: 'ns_kernel_destroy_node(kernel, {nodeId})',
    },
  },
  {
    packageName: '@ns-experiment/kernel',
    exportName: 'appendChild',
    irOp: 'appendChild',
    bypassesSab: true,
    opcode: Opcode.APPEND_CHILD,
    templates: {
      swift: 'ns_kernel_append_child(kernel, {parentId}, {childId})',
      kotlin: 'runtime.attachChild({parentId}, {childId}, -1)',
      cpp: 'ns_kernel_append_child(kernel, {parentId}, {childId})',
    },
  },
  {
    packageName: '@ns-experiment/kernel',
    exportName: 'insertBefore',
    irOp: 'insertBefore',
    bypassesSab: true,
    opcode: Opcode.INSERT_BEFORE,
    templates: {
      swift: 'ns_kernel_insert_before(kernel, {parentId}, {childId}, {anchorId})',
      kotlin: 'runtime.attachChild({parentId}, {childId}, {index})',
      cpp: 'ns_kernel_insert_before(kernel, {parentId}, {childId}, {anchorId})',
    },
  },
  {
    packageName: '@ns-experiment/kernel',
    exportName: 'removeChild',
    irOp: 'removeChild',
    bypassesSab: true,
    opcode: Opcode.REMOVE_CHILD,
    templates: {
      swift: 'ns_kernel_remove_child(kernel, {parentId}, {childId})',
      kotlin: 'runtime.detachChild({parentId}, {childId})',
      cpp: 'ns_kernel_remove_child(kernel, {parentId}, {childId})',
    },
  },
  {
    packageName: '@ns-experiment/kernel',
    exportName: 'setRoot',
    irOp: 'setRoot',
    bypassesSab: true,
    opcode: Opcode.SET_ROOT,
    templates: {
      swift: 'ns_kernel_set_root(kernel, {rootId})',
      kotlin: 'runtime.setRootNodeId({rootId})',
      cpp: 'ns_kernel_set_root(kernel, {rootId})',
    },
  },
  {
    packageName: '@ns-experiment/kernel',
    exportName: 'computeLayout',
    irOp: 'computeLayout',
    bypassesSab: true,
    opcode: Opcode.COMPUTE_LAYOUT,
    templates: {
      swift: 'ns_kernel_compute_layout(kernel, {rootId}, {width}, {height})',
      kotlin: 'runtime.layoutCompute({rootId}, {width}f, {height}f)',
      cpp: 'ns_kernel_compute_layout(kernel, {rootId}, {width}f, {height}f)',
    },
  },
  {
    packageName: '@ns-experiment/kernel',
    exportName: 'setHostBgColor',
    irOp: 'setHostBgColor',
    bypassesSab: true,
    opcode: Opcode.HOST_SET_BG_COLOR,
    templates: {
      swift: '{hostVar}.setBackgroundColorRgba({rgba})',
      kotlin: '{hostVar}.setBackgroundColorRgba({rgba})',
      cpp: 'host->dispatch_op(hostCtx, NS_OP_HOST_SET_BG_COLOR, 0u, {nodeId}, {rgba}, 0u)',
    },
  },

  // @ns-experiment/layout-mason flat style intrinsics
  {
    packageName: '@ns-experiment/layout-mason',
    exportName: 'setDisplay',
    irOp: 'setStyleI32',
    bypassesSab: true,
    opcode: Opcode.LAYOUT_SET_I32,
    propId: StyleProp.DISPLAY,
    templates: {
      swift: 'mason_set_style_i32(masonCtx, {nodeId}, {propId}, {value})',
      kotlin: 'runtime.layoutSetStyleI32({nodeId}, {propId}, {value})',
      cpp: 'layout->set_style_i32(layoutCtx, {nodeId}, {propId}, {value})',
    },
  },
  {
    packageName: '@ns-experiment/layout-mason',
    exportName: 'setFlexDirection',
    irOp: 'setStyleI32',
    bypassesSab: true,
    opcode: Opcode.LAYOUT_SET_I32,
    propId: StyleProp.FLEX_DIRECTION,
    templates: {
      swift: 'mason_set_style_i32(masonCtx, {nodeId}, {propId}, {value})',
      kotlin: 'runtime.layoutSetStyleI32({nodeId}, {propId}, {value})',
      cpp: 'layout->set_style_i32(layoutCtx, {nodeId}, {propId}, {value})',
    },
  },
  {
    packageName: '@ns-experiment/layout-mason',
    exportName: 'setWidth',
    irOp: 'setStyleF32',
    bypassesSab: true,
    opcode: Opcode.LAYOUT_SET_F32,
    propId: StyleProp.WIDTH,
    templates: {
      swift: 'mason_set_style_f32(masonCtx, {nodeId}, {propId}, {value}, {unit})',
      kotlin: 'runtime.layoutSetStyleF32({nodeId}, {propId}, {value}f, {unit})',
      cpp: 'layout->set_style_f32(layoutCtx, {nodeId}, {propId}, {value}f, {unit})',
    },
  },
  {
    packageName: '@ns-experiment/layout-mason',
    exportName: 'setHeight',
    irOp: 'setStyleF32',
    bypassesSab: true,
    opcode: Opcode.LAYOUT_SET_F32,
    propId: StyleProp.HEIGHT,
    templates: {
      swift: 'mason_set_style_f32(masonCtx, {nodeId}, {propId}, {value}, {unit})',
      kotlin: 'runtime.layoutSetStyleF32({nodeId}, {propId}, {value}f, {unit})',
      cpp: 'layout->set_style_f32(layoutCtx, {nodeId}, {propId}, {value}f, {unit})',
    },
  },
  {
    packageName: '@ns-experiment/layout-mason',
    exportName: 'setGap',
    irOp: 'setStyleF32',
    bypassesSab: true,
    opcode: Opcode.LAYOUT_SET_F32,
    propId: StyleProp.GAP,
    templates: {
      swift: 'mason_set_style_f32(masonCtx, {nodeId}, {propId}, {value}, {unit})',
      kotlin: 'runtime.layoutSetStyleF32({nodeId}, {propId}, {value}f, {unit})',
      cpp: 'layout->set_style_f32(layoutCtx, {nodeId}, {propId}, {value}f, {unit})',
    },
  },
  {
    packageName: '@ns-experiment/layout-mason',
    exportName: 'setPadding',
    irOp: 'setStyleEdgesF32',
    bypassesSab: true,
    opcode: Opcode.LAYOUT_SET_EDGES_F32,
    propId: StyleProp.PADDING,
    templates: {
      swift: 'mason_set_style_edges_f32(masonCtx, {nodeId}, {propId}, {value}, {edgeMask})',
      kotlin: 'runtime.layoutSetStyleEdgesF32({nodeId}, {propId}, {value}f, {edgeMask})',
      cpp: 'layout->set_style_edges_f32(layoutCtx, {nodeId}, {propId}, {value}f, {edgeMask})',
    },
  },
  {
    packageName: '@ns-experiment/layout-mason',
    exportName: 'setMargin',
    irOp: 'setStyleEdgesF32',
    bypassesSab: true,
    opcode: Opcode.LAYOUT_SET_EDGES_F32,
    propId: StyleProp.MARGIN,
    templates: {
      swift: 'mason_set_style_edges_f32(masonCtx, {nodeId}, {propId}, {value}, {edgeMask})',
      kotlin: 'runtime.layoutSetStyleEdgesF32({nodeId}, {propId}, {value}f, {edgeMask})',
      cpp: 'layout->set_style_edges_f32(layoutCtx, {nodeId}, {propId}, {value}f, {edgeMask})',
    },
  },

  // @ns-experiment/widget-view (0xA0)
  {
    packageName: '@ns-experiment/widget-view',
    exportName: 'createView',
    irOp: 'createNode',
    bypassesSab: true,
    opcode: WidgetOpcode.VIEW,
    templates: {
      swift: 'let view_{nodeId} = NsViewHost()',
      kotlin: 'val view_{nodeId} = NsViewHost(context)',
      cpp: 'ns_kernel_create_node_with_id(kernel, {nodeId}, NS_OP_WIDGET_VIEW, {flags})',
    },
  },
  {
    packageName: '@ns-experiment/widget-view',
    exportName: 'setViewCornerRadius',
    irOp: 'setWidgetProp',
    bypassesSab: true,
    opcode: WidgetOpcode.VIEW,
    propId: ViewProp.CORNER_RADIUS,
    templates: {
      swift: 'view_{nodeId}.setCornerRadius({value})',
      kotlin: 'view_{nodeId}.setCornerRadius({value}f)',
      cpp: 'ns_view_set_corner_radius(viewCtx, {nodeId}, {value}f)',
    },
  },
  {
    packageName: '@ns-experiment/widget-view',
    exportName: 'setViewBorderWidth',
    irOp: 'setWidgetProp',
    bypassesSab: true,
    opcode: WidgetOpcode.VIEW,
    propId: ViewProp.BORDER_WIDTH,
    templates: {
      swift: 'view_{nodeId}.setBorderWidth({value})',
      kotlin: 'view_{nodeId}.setBorderWidth({value}f)',
      cpp: 'ns_view_set_border_width(viewCtx, {nodeId}, {value}f)',
    },
  },
  {
    packageName: '@ns-experiment/widget-view',
    exportName: 'setViewBorderColor',
    irOp: 'setWidgetProp',
    bypassesSab: true,
    opcode: WidgetOpcode.VIEW,
    propId: ViewProp.BORDER_COLOR,
    templates: {
      swift: 'view_{nodeId}.setBorderColorRgba({rgba})',
      kotlin: 'view_{nodeId}.setBorderColorRgba({rgba})',
      cpp: 'ns_view_set_border_color(viewCtx, {nodeId}, {rgba})',
    },
  },

  // @ns-experiment/widget-text (0xA1)
  {
    packageName: '@ns-experiment/widget-text',
    exportName: 'createText',
    irOp: 'createNode',
    bypassesSab: true,
    opcode: WidgetOpcode.TEXT,
    templates: {
      swift: 'let text_{nodeId} = NsTextHost()',
      kotlin: 'val text_{nodeId} = NsTextHost(context)',
      cpp: 'ns_kernel_create_node_with_id(kernel, {nodeId}, NS_OP_WIDGET_TEXT, {flags})',
    },
  },
  {
    packageName: '@ns-experiment/widget-text',
    exportName: 'setTextContent',
    irOp: 'setWidgetStringProp',
    bypassesSab: true,
    opcode: WidgetOpcode.TEXT,
    propId: TextProp.TEXT,
    templates: {
      swift: 'text_{nodeId}.setTextContent({value})',
      kotlin: 'text_{nodeId}.setTextContent({value})',
      cpp: 'ns_text_set_content(textCtx, {nodeId}, {value}, {byteLen})',
    },
  },
  {
    packageName: '@ns-experiment/widget-text',
    exportName: 'setTextFontSize',
    irOp: 'setWidgetProp',
    bypassesSab: true,
    opcode: WidgetOpcode.TEXT,
    propId: TextProp.FONT_SIZE,
    templates: {
      swift: 'text_{nodeId}.setFontSize({value})',
      kotlin: 'text_{nodeId}.setFontSizeSp({value}f)',
      cpp: 'ns_text_set_font_size(textCtx, {nodeId}, {value}f)',
    },
  },
  {
    packageName: '@ns-experiment/widget-text',
    exportName: 'setTextColor',
    irOp: 'setWidgetProp',
    bypassesSab: true,
    opcode: WidgetOpcode.TEXT,
    propId: TextProp.COLOR,
    templates: {
      swift: 'text_{nodeId}.setTextColorRgba({rgba})',
      kotlin: 'text_{nodeId}.setTextColorRgba({rgba})',
      cpp: 'ns_text_set_color(textCtx, {nodeId}, {rgba})',
    },
  },
  {
    packageName: '@ns-experiment/widget-text',
    exportName: 'setTextAlign',
    irOp: 'setWidgetProp',
    bypassesSab: true,
    opcode: WidgetOpcode.TEXT,
    propId: TextProp.TEXT_ALIGN,
    templates: {
      swift: 'text_{nodeId}.setTextAlign({align})',
      kotlin: 'text_{nodeId}.setTextAlignMode({align})',
      cpp: 'ns_text_set_align(textCtx, {nodeId}, {align})',
    },
  },
  {
    packageName: '@ns-experiment/widget-text',
    exportName: 'setTextMaxLines',
    irOp: 'setWidgetProp',
    bypassesSab: true,
    opcode: WidgetOpcode.TEXT,
    propId: TextProp.MAX_LINES,
    templates: {
      swift: 'text_{nodeId}.setMaxLines({lines})',
      kotlin: 'text_{nodeId}.setMaxLinesCount({lines})',
      cpp: 'ns_text_set_max_lines(textCtx, {nodeId}, {lines})',
    },
  },

  // @ns-experiment/widget-image (0xA2)
  {
    packageName: '@ns-experiment/widget-image',
    exportName: 'createImage',
    irOp: 'createNode',
    bypassesSab: true,
    opcode: WidgetOpcode.IMAGE,
    templates: {
      swift: 'let image_{nodeId} = NsImageHost()',
      kotlin: 'val image_{nodeId} = NsImageHost(context)',
      cpp: 'ns_kernel_create_node_with_id(kernel, {nodeId}, NS_OP_WIDGET_IMAGE, {flags})',
    },
  },
  {
    packageName: '@ns-experiment/widget-image',
    exportName: 'setImageSrc',
    irOp: 'setWidgetStringProp',
    bypassesSab: true,
    opcode: WidgetOpcode.IMAGE,
    propId: ImageProp.SRC,
    templates: {
      swift: 'image_{nodeId}.setImageSrc({value})',
      kotlin: 'image_{nodeId}.setImageSrc({value})',
      cpp: 'ns_image_set_src(imageCtx, {nodeId}, {value}, {byteLen})',
    },
  },
  {
    packageName: '@ns-experiment/widget-image',
    exportName: 'setImageStretch',
    irOp: 'setWidgetProp',
    bypassesSab: true,
    opcode: WidgetOpcode.IMAGE,
    propId: ImageProp.STRETCH,
    templates: {
      swift: 'image_{nodeId}.setStretchMode({stretch})',
      kotlin: 'image_{nodeId}.setStretchMode({stretch})',
      cpp: 'ns_image_set_stretch(imageCtx, {nodeId}, {stretch})',
    },
  },
  {
    packageName: '@ns-experiment/widget-image',
    exportName: 'setImageTintColor',
    irOp: 'setWidgetProp',
    bypassesSab: true,
    opcode: WidgetOpcode.IMAGE,
    propId: ImageProp.TINT_COLOR,
    templates: {
      swift: 'image_{nodeId}.setTintColorRgba({rgba})',
      kotlin: 'image_{nodeId}.setTintColorRgba({rgba})',
      cpp: 'ns_image_set_tint_color(imageCtx, {nodeId}, {rgba})',
    },
  },
]);

export function lookupLoweringRule(
  packageName: string,
  exportName: string,
  rules: readonly AotLoweringRule[] = CORE_AOT_LOWERING_RULES,
): AotLoweringRule | undefined {
  return rules.find((r) => r.packageName === packageName && r.exportName === exportName);
}

export function buildCompilerManifest(
  extraRules: readonly AotLoweringRule[] = [],
): AotCompilerManifest {
  return Object.freeze({
    compilerTarget: '@nstudio/nativescript-compiler',
    schemaVersion: 1,
    rules: Object.freeze([...CORE_AOT_LOWERING_RULES, ...extraRules]),
    widgetMetadata: Object.freeze({
      view: VIEW_AOT_METADATA,
      text: TEXT_AOT_METADATA,
      image: IMAGE_AOT_METADATA,
    }),
  });
}
