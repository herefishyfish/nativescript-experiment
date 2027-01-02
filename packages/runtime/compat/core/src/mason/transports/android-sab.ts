/**
 * Android legacy SAB (`StandardSabSession` with `BACKEND_MASON`) proxy adapter
 * and Headless fallback adapter.
 *
 * Both adhere strictly to ISP & LSP: unsupported optional capabilities (`tree`,
 * `scroll`, `pointerCapture`, `enableEvents`, `foreignView`, `debug`) are omitted
 * rather than silently faking success or no-oping.
 */

import {
  MasonImageProp,
  MasonInputProp,
  MasonSabOpcode,
  MasonTextProp,
  getActiveStandardSabSession,
} from '../../sab-android.js';
import { MasonDOMRect } from '../dom-geometry.js';
import type { MasonHostAdapter } from '../types.js';

export const ANDROID_SAB_PROXY_ADAPTER: MasonHostAdapter = {
  kind: 'android-sab',
  capabilities: {
    isBatchProtocol: false,
    lazyNativeView: false,
    handlesInlineClipAndFont: false,
    defersTapToTouchGestures: false,
  },
  isAvailable: () => {
    const sab = getActiveStandardSabSession();
    return sab !== null && sab.hasMasonBackend();
  },
  createNode: (v) => v._sabNodeId,
  getNativeView: (v) => v.nativeViewProtected,
  applyCssBlock(v, id, css) {
    v._sabSession?.applyCssBlock(id, css);
  },
  setOpacity(v, id, o) {
    v._sabSession?.setOpacity(id, o);
  },
  setClip(v, id, c) {
    v._sabSession?.setClip(id, c);
  },
  setText(v, id, text) {
    v._sabSession?.setWidgetStr(id, v._standardSabOpcode, MasonTextProp.TEXT, text);
  },
  setFontFamily(v, id, family) {
    v._sabSession?.setWidgetStr(id, v._standardSabOpcode, MasonTextProp.FONT_FAMILY, family);
  },
  setImageSrc(v, id, src) {
    v._sabSession?.setWidgetStr(id, MasonSabOpcode.IMAGE, MasonImageProp.SRC, src);
  },
  setInputProps(v, id, props) {
    v._sabSession?.setWidgetStr(id, MasonSabOpcode.INPUT, MasonInputProp.TEXT, props.text);
    v._sabSession?.setWidgetStr(id, MasonSabOpcode.INPUT, MasonInputProp.HINT, props.hint);
    v._sabSession?.setWidgetProp(
      id,
      MasonSabOpcode.INPUT,
      MasonInputProp.EDITABLE,
      props.editable ? 1 : 0,
    );
    v._sabSession?.setWidgetProp(
      id,
      MasonSabOpcode.INPUT,
      MasonInputProp.SECURE,
      props.secure ? 1 : 0,
    );
  },
  setInputText(v, id, text) {
    v._sabSession?.setWidgetStr(id, MasonSabOpcode.INPUT, MasonInputProp.TEXT, text);
  },
  setInputHint(v, id, hint) {
    v._sabSession?.setWidgetStr(id, MasonSabOpcode.INPUT, MasonInputProp.HINT, hint);
  },
  getBoundingRect(v, id) {
    const session = v._sabSession ?? getActiveStandardSabSession();
    const rect = session?.getRect(id);
    return rect ? MasonDOMRect.fromRect(rect) : null;
  },
};

export const HEADLESS_MASON_ADAPTER: MasonHostAdapter = {
  kind: 'headless',
  capabilities: {
    isBatchProtocol: false,
    lazyNativeView: false,
    handlesInlineClipAndFont: false,
    defersTapToTouchGestures: false,
  },
  isAvailable: () => true,
  createNode: () => 0,
  getNativeView: () => undefined,
  applyCssBlock() {},
  setOpacity() {},
  setClip() {},
  setText() {},
  setFontFamily() {},
  setImageSrc() {},
  setInputProps() {},
  setInputText() {},
  setInputHint() {},
};
