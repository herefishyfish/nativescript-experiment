/**
 * Desktop Node-API SAB (`CompatKernelHost`) Mason host adapter.
 *
 * Segregated via ISP (implements `tree`, omits unsupported `scroll`/`pointerCapture`/
 * `enableEvents`) and fixes `setImageStretch` (integer scale-type enum via
 * `setWidgetProp`) and `setInputProps` (forwards `editable`, `secure`, `multiline`, `rows`).
 */

import type { CompatKernelHost, CompatRect } from '../../kernel-host.js';
import {
  MasonImageProp,
  MasonInputProp,
  MasonSabOpcode,
  MasonTextProp,
} from '../../sab-android.js';
import type { View } from '../../view.js';
import { MasonDOMRect } from '../dom-geometry.js';
import {
  getMasonBinding,
  type MasonHostAdapter,
  type MasonMeasurementCapability,
  type MasonTreeCapability,
  type MasonVisualCapability,
} from '../types.js';

interface DesktopKernelHostLike extends Partial<CompatKernelHost<number>> {
  getNativeView?(nodeId: number): unknown;
  applyCssBlock?(nodeId: number, cssBlock: string): void;
  setStyleStr?(nodeId: number, propId: number, value: string): void;
  setHostTransform?(
    nodeId: number,
    tx: number,
    ty: number,
    sx: number,
    sy: number,
    rotateDeg: number,
  ): void;
  setWidgetStr?(nodeId: number, widgetOpcode: number, propId: number, value: string): void;
  getLayoutRect?(nodeId: number): CompatRect | null | undefined;
}

function hostOf(view: View): DesktopKernelHostLike | null {
  return (view.kernelHost as DesktopKernelHostLike | null) ?? null;
}

function writeWidgetStr(
  host: DesktopKernelHostLike | null,
  nodeId: number,
  opcode: number,
  propId: number,
  value: string,
): void {
  if (!host) return;
  if (typeof host.setWidgetStr === 'function') {
    host.setWidgetStr(nodeId, opcode, propId, value);
  } else if (typeof host.setWidgetStringProp === 'function') {
    host.setWidgetStringProp(nodeId, opcode, propId, value);
  }
}

/** Maps NativeScript `stretch` / CSS `object-fit` to integer `ObjectFit` enum (`NsMasonWidgetProps`). */
export function mapStretchToScaleEnum(stretch: string): number {
  switch (stretch.trim().toLowerCase()) {
    case 'none':
      return 0;
    case 'aspectfill':
    case 'cover':
      return 2;
    case 'fill':
      return 3;
    case 'scale-down':
    case 'scaledown':
      return 4;
    case 'aspectfit':
    case 'contain':
    default:
      return 1;
  }
}

export function createDesktopKernelMasonAdapter(): MasonHostAdapter {
  const tree: MasonTreeCapability = {
    destroyNode(view, nodeId) {
      hostOf(view)?.destroyNode?.(nodeId);
    },
    appendChild(parent, parentId, _child, childId) {
      hostOf(parent)?.appendChild?.(parentId, childId);
    },
    insertChild(parent, parentId, _child, childId, index) {
      const h = hostOf(parent);
      if (!h) return;
      const existing = parent._children[index];
      const beforeId = existing ? (getMasonBinding(existing)?.nodeId ?? existing.nodeId) : 0;
      if (beforeId && typeof h.insertBefore === 'function') {
        h.insertBefore(parentId, childId, beforeId);
      } else {
        h.appendChild?.(parentId, childId);
      }
    },
    removeChild(parent, parentId, _child, childId) {
      hostOf(parent)?.removeChild?.(parentId, childId);
    },
  };

  const visual: MasonVisualCapability = {
    setTransform(view, nodeId, tx, ty, sx, sy, rot) {
      hostOf(view)?.setHostTransform?.(nodeId, tx, ty, sx, sy, rot);
    },
    setImageStretch(view, nodeId, stretch) {
      const h = hostOf(view);
      if (!h || !stretch) return;
      h.setWidgetProp?.(
        nodeId,
        MasonSabOpcode.IMAGE,
        MasonImageProp.SCALE_TYPE,
        mapStretchToScaleEnum(stretch),
      );
    },
  };

  const measurement: MasonMeasurementCapability = {
    getBoundingRect(view, nodeId) {
      const h = hostOf(view);
      const rect = h?.getLayoutRect?.(nodeId) ?? h?.getBoundingClientRect?.(nodeId);
      return rect ? MasonDOMRect.fromRect(rect) : null;
    },
  };

  return {
    kind: 'desktop-kernel',
    capabilities: {
      isBatchProtocol: false,
      lazyNativeView: false,
      handlesInlineClipAndFont: false,
      defersTapToTouchGestures: false,
    },
    tree,
    visual,
    measurement,
    isAvailable: () => true,
    createNode(view, opcode) {
      const host = hostOf(view);
      if (!host || typeof host.createNode !== 'function') {
        throw new Error(
          'MasonHostAdapter("desktop-kernel").createNode() requires a mounted CompatKernelHost with createNode().',
        );
      }
      if (view.nodeId !== 0) return view.nodeId;
      const id = host.createNode(opcode);
      if (id === 0) {
        throw new Error(
          'MasonHostAdapter("desktop-kernel").createNode() received invalid node ID 0 from kernel host.',
        );
      }
      view.nodeId = id;
      return id;
    },
    getNativeView(view, nodeId) {
      return hostOf(view)?.getNativeView?.(nodeId);
    },
    applyCssBlock(view, nodeId, css) {
      const h = hostOf(view);
      if (!h) return;
      if (typeof h.applyCssBlock === 'function') {
        h.applyCssBlock(nodeId, css);
      } else if (typeof h.setStyleStr === 'function') {
        h.setStyleStr(nodeId, 0, css);
      }
    },
    setOpacity(view, nodeId, opacity) {
      hostOf(view)?.setHostOpacity?.(nodeId, opacity);
    },
    setClip(view, nodeId, clip) {
      hostOf(view)?.setHostClip?.(nodeId, clip);
    },
    setText(view, nodeId, text) {
      writeWidgetStr(hostOf(view), nodeId, view._standardSabOpcode, MasonTextProp.TEXT, text);
    },
    setFontFamily(view, nodeId, family) {
      writeWidgetStr(
        hostOf(view),
        nodeId,
        view._standardSabOpcode,
        MasonTextProp.FONT_FAMILY,
        family,
      );
    },
    setImageSrc(view, nodeId, src) {
      writeWidgetStr(hostOf(view), nodeId, MasonSabOpcode.IMAGE, MasonImageProp.SRC, src);
    },
    setInputProps(view, nodeId, props) {
      const h = hostOf(view);
      if (!h) return;
      writeWidgetStr(h, nodeId, MasonSabOpcode.INPUT, MasonInputProp.TEXT, props.text);
      writeWidgetStr(h, nodeId, MasonSabOpcode.INPUT, MasonInputProp.HINT, props.hint);
      h.setWidgetProp?.(nodeId, MasonSabOpcode.INPUT, MasonInputProp.EDITABLE, props.editable ? 1 : 0);
      h.setWidgetProp?.(nodeId, MasonSabOpcode.INPUT, MasonInputProp.SECURE, props.secure ? 1 : 0);
      h.setWidgetProp?.(
        nodeId,
        MasonSabOpcode.INPUT,
        MasonInputProp.MULTILINE,
        props.multiline ? 1 : 0,
      );
      h.setWidgetProp?.(
        nodeId,
        MasonSabOpcode.INPUT,
        MasonInputProp.ROWS,
        Math.max(1, Math.trunc(props.rows || 1)),
      );
    },
    setInputText(view, nodeId, text) {
      writeWidgetStr(hostOf(view), nodeId, MasonSabOpcode.INPUT, MasonInputProp.TEXT, text);
    },
    setInputHint(view, nodeId, hint) {
      writeWidgetStr(hostOf(view), nodeId, MasonSabOpcode.INPUT, MasonInputProp.HINT, hint);
    },
  };
}
