import * as TKUnit from '../tk-unit';
import {
  FlexDirection,
  createKernel,
  type HostAdapter,
  type Rect,
  type WidgetHandler,
} from '@ns-experiment/kernel';
import {
  createMasonLayoutEngine,
  setFlexDirection,
  setFlexGrow,
  setGap,
  setHeight,
  setPadding,
  setWidth,
} from '@ns-experiment/layout-mason';
import {
  VIEW_WIDGET_OPCODE,
  createView,
  setViewBorder,
  setViewCornerRadius,
} from '@ns-experiment/widget-view';
import {
  TEXT_WIDGET_OPCODE,
  TextAlign,
  TextProp,
  createText,
  setTextAlign,
  setTextColor,
  setTextContent,
  setTextFontSize,
} from '@ns-experiment/widget-text';
import {
  IMAGE_WIDGET_OPCODE,
  ImageProp,
  ImageStretch,
  createImage,
  setImageSrc,
  setImageStretch,
} from '@ns-experiment/widget-image';

export function test_view_text_image_mason_layout_and_widget_dispatch() {
  const frames = new Map<number, Rect>();
  const textProps = new Map<number, string>();
  const imageSrcs = new Map<number, string>();

  const host: HostAdapter = {
    createView() {},
    destroyView(nodeId) {
      frames.delete(nodeId);
    },
    attachChild() {},
    detachChild() {},
    applyFrame(nodeId, rect) {
      frames.set(nodeId, rect);
    },
    dispatchOp() {},
  };

  const mason = createMasonLayoutEngine();
  const widgets = new Map<number, WidgetHandler>([
    [VIEW_WIDGET_OPCODE, () => {}],
    [
      TEXT_WIDGET_OPCODE,
      (nodeId, propId, _arg0, _arg1, slabBytes) => {
        if (propId === TextProp.TEXT && slabBytes) {
          textProps.set(nodeId, new TextDecoder().decode(slabBytes));
        }
      },
    ],
    [
      IMAGE_WIDGET_OPCODE,
      (nodeId, propId, _arg0, _arg1, slabBytes) => {
        if (propId === ImageProp.SRC && slabBytes) {
          imageSrcs.set(nodeId, new TextDecoder().decode(slabBytes));
        }
      },
    ],
  ]);

  const kernel = createKernel({
    layout: mason,
    host,
    widgets,
  });

  const root = createView(kernel);
  setViewCornerRadius(kernel, root, 12);
  setViewBorder(kernel, root, 2, 0x336699ff);
  setWidth(kernel, root, 360);
  setHeight(kernel, root, 120);
  setFlexDirection(kernel, root, FlexDirection.ROW);
  setPadding(kernel, root, 10);
  setGap(kernel, root, 12);
  kernel.setRoot(root);

  const avatar = createImage(kernel);
  setImageSrc(kernel, avatar, 'res://avatar.png');
  setImageStretch(kernel, avatar, ImageStretch.ASPECT_FIT);
  setWidth(kernel, avatar, 64);
  setHeight(kernel, avatar, 64);
  kernel.appendChild(root, avatar);

  const title = createText(kernel);
  setTextContent(kernel, title, 'NativeScript Experiment');
  setTextFontSize(kernel, title, 18);
  setTextColor(kernel, title, 0x111111ff);
  setTextAlign(kernel, title, TextAlign.LEFT);
  setFlexGrow(kernel, title, 1);
  setHeight(kernel, title, 64);
  kernel.appendChild(root, title);

  kernel.computeLayout(root, 360, 120);
  kernel.flush();

  // Root = 360x120, padding=10 -> inner width 340, gap=12
  // avatar = (10, 10, 64, 64)
  // title  = (10 + 64 + 12 = 86, 10, 340 - 64 - 12 = 264, 64)
  TKUnit.assertDeepEqual(frames.get(root), { x: 0, y: 0, width: 360, height: 120 });
  TKUnit.assertDeepEqual(frames.get(avatar), { x: 10, y: 10, width: 64, height: 64 });
  TKUnit.assertDeepEqual(frames.get(title), { x: 86, y: 10, width: 264, height: 64 });
  TKUnit.assertEqual(textProps.get(title), 'NativeScript Experiment');
  TKUnit.assertEqual(imageSrcs.get(avatar), 'res://avatar.png');

  kernel.destroy();
}
