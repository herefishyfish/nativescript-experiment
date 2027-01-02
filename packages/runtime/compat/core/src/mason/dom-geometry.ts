/**
 * DOM-compatible geometry (`MasonDOMRect`) and bounding rectangle measurement for Mason views.
 */

import type { View } from '../view.js';
import { getMasonBinding } from './types.js';

export interface MasonRectInit {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  left?: number;
  top?: number;
  right?: number;
  bottom?: number;
}

/** DOM-compatible bounding rectangle in DIPs / CSS pixels. */
export class MasonDOMRect {
  constructor(
    public x = 0,
    public y = 0,
    public width = 0,
    public height = 0,
  ) {}

  static fromRect(rect: MasonRectInit = {}): MasonDOMRect {
    const x = rect.x ?? rect.left ?? 0;
    const y = rect.y ?? rect.top ?? 0;
    const width =
      rect.width ?? (rect.right !== undefined ? Math.max(0, rect.right - x) : 0);
    const height =
      rect.height ?? (rect.bottom !== undefined ? Math.max(0, rect.bottom - y) : 0);
    return new MasonDOMRect(x, y, width, height);
  }

  get left(): number {
    return Math.min(this.x, this.x + this.width);
  }

  get top(): number {
    return Math.min(this.y, this.y + this.height);
  }

  get right(): number {
    return Math.max(this.x, this.x + this.width);
  }

  get bottom(): number {
    return Math.max(this.y, this.y + this.height);
  }

  toJSON(): {
    x: number;
    y: number;
    width: number;
    height: number;
    top: number;
    right: number;
    bottom: number;
    left: number;
  } {
    const { x, y, width, height, top, right, bottom, left } = this;
    return { x, y, width, height, top, right, bottom, left };
  }
}

export function measureMasonBoundingRect(view: View): MasonDOMRect {
  const b = getMasonBinding(view);
  if (b && b.nodeId !== 0 && b.adapter.measurement) {
    const nativeRect = b.adapter.measurement.getBoundingRect(view, b.nodeId);
    if (nativeRect) return nativeRect;
  }

  let left = 0;
  let top = 0;
  if (typeof view.getLocationInWindow === 'function') {
    const loc = view.getLocationInWindow();
    if (loc) {
      left = Number(loc.x) || 0;
      top = Number(loc.y) || 0;
    }
  }

  if (typeof view._getCurrentLayoutBounds === 'function') {
    const bounds = view._getCurrentLayoutBounds();
    if (bounds) {
      const width = Math.max(0, (bounds.right ?? 0) - (bounds.left ?? 0));
      const height = Math.max(0, (bounds.bottom ?? 0) - (bounds.top ?? 0));
      if (width > 0 || height > 0) {
        return new MasonDOMRect(left || bounds.left || 0, top || bounds.top || 0, width, height);
      }
    }
  }

  const actual = typeof view.getActualSize === 'function' ? view.getActualSize() : undefined;
  const width =
    (actual && Number.isFinite(actual.width) && actual.width > 0 ? actual.width : 0) ||
    (typeof view.getMeasuredWidth === 'function' ? view.getMeasuredWidth() : 0) ||
    0;
  const height =
    (actual && Number.isFinite(actual.height) && actual.height > 0 ? actual.height : 0) ||
    (typeof view.getMeasuredHeight === 'function' ? view.getMeasuredHeight() : 0) ||
    0;
  return new MasonDOMRect(left, top, width, height);
}
