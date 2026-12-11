import {
  HostVisibility,
  Opcode,
  WidgetOpcode,
  decodeSlabUtf8,
  u32ToF32,
  type HostAdapter,
  type NodeId,
  type Rect,
  type WidgetHandler,
} from '@ns-experiment/kernel';

export type Gtk4WidgetKind = 'GtkFixed' | 'GtkLabel' | 'GtkPicture';

export interface Gtk4NativeBridge {
  createView(nodeId: number, widgetOpcode: number, flags: number): void;
  destroyView(nodeId: number): void;
  attachChild(parentId: number, childId: number, index: number): void;
  detachChild(parentId: number, childId: number): void;
  applyFrame(nodeId: number, x: number, y: number, width: number, height: number): void;
  dispatchHostOp(opcode: number, nodeId: number, propId: number, arg0: number, arg1: number): void;
  dispatchWidgetProp?(
    opcode: number,
    nodeId: number,
    propId: number,
    arg0: number,
    arg1: number,
  ): void;
  dispatchWidgetStringProp?(opcode: number, nodeId: number, propId: number, value: string): void;
}

export interface Gtk4WidgetState {
  readonly id: NodeId;
  readonly widget: Gtk4WidgetKind;
  readonly widgetOpcode: number;
  frame: Rect;
  children: NodeId[];
  backgroundColor: number;
  opacity: number;
  visibility: HostVisibility;
  overflowHidden: boolean;
  label: string;
  fontSize: number;
  pictureFilename: string;
}

function widgetForOpcode(opcode: number): Gtk4WidgetKind {
  if (opcode === WidgetOpcode.TEXT) return 'GtkLabel';
  if (opcode === WidgetOpcode.IMAGE) return 'GtkPicture';
  return 'GtkFixed';
}

/**
 * Linux GTK4 (`GtkFixed` / `GtkLabel` / `GtkPicture`) `HostAdapter` implementation
 * for `@ns-experiment/kernel`.
 */
export class LinuxGtk4HostAdapter implements HostAdapter {
  readonly platform = 'linux' as const;
  private readonly widgets = new Map<NodeId, Gtk4WidgetState>();
  private readonly bridge: Gtk4NativeBridge | null;

  constructor(bridge?: Gtk4NativeBridge | null) {
    this.bridge = bridge ?? null;
  }

  getWidget(nodeId: NodeId): Gtk4WidgetState | undefined {
    return this.widgets.get(nodeId);
  }

  getWidgetCount(): number {
    return this.widgets.size;
  }

  createView(nodeId: NodeId, widgetOpcode: number, flags: number): void {
    this.widgets.set(nodeId, {
      id: nodeId,
      widget: widgetForOpcode(widgetOpcode),
      widgetOpcode,
      frame: { x: 0, y: 0, width: 0, height: 0 },
      children: [],
      backgroundColor: 0,
      opacity: 1,
      visibility: HostVisibility.VISIBLE,
      overflowHidden: false,
      label: '',
      fontSize: 13,
      pictureFilename: '',
    });
    this.bridge?.createView(nodeId, widgetOpcode, flags);
  }

  destroyView(nodeId: NodeId): void {
    this.widgets.delete(nodeId);
    this.bridge?.destroyView(nodeId);
  }

  attachChild(parentId: NodeId, childId: NodeId, index: number): void {
    const parent = this.widgets.get(parentId);
    if (parent) {
      const existing = parent.children.indexOf(childId);
      if (existing !== -1) parent.children.splice(existing, 1);
      const clamped = Math.max(0, Math.min(index, parent.children.length));
      parent.children.splice(clamped, 0, childId);
    }
    this.bridge?.attachChild(parentId, childId, index);
  }

  detachChild(parentId: NodeId, childId: NodeId): void {
    const parent = this.widgets.get(parentId);
    if (parent) {
      const idx = parent.children.indexOf(childId);
      if (idx !== -1) parent.children.splice(idx, 1);
    }
    this.bridge?.detachChild(parentId, childId);
  }

  applyFrame(nodeId: NodeId, rect: Rect): void {
    const w = this.widgets.get(nodeId);
    if (w) {
      w.frame = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }
    this.bridge?.applyFrame(nodeId, rect.x, rect.y, rect.width, rect.height);
  }

  dispatchOp(opcode: number, nodeId: NodeId, propId: number, arg0: number, arg1: number): void {
    const w = this.widgets.get(nodeId);
    if (w) {
      switch (opcode) {
        case Opcode.HOST_SET_BG_COLOR:
          w.backgroundColor = arg0 >>> 0;
          break;
        case Opcode.HOST_SET_OPACITY:
          w.opacity = u32ToF32(arg0);
          break;
        case Opcode.HOST_SET_VISIBILITY:
          w.visibility = arg0 as HostVisibility;
          break;
        case Opcode.HOST_SET_CLIP:
          w.overflowHidden = arg0 !== 0;
          break;
      }
    }
    this.bridge?.dispatchHostOp(opcode, nodeId, propId, arg0, arg1);
  }

  createWidgetHandlers(): Map<number, WidgetHandler> {
    const handlers = new Map<number, WidgetHandler>();
    handlers.set(WidgetOpcode.TEXT, (nodeId, propId, arg0, arg1, slabBytes) => {
      const w = this.widgets.get(nodeId);
      if (propId === 1 && slabBytes) {
        const str = decodeSlabUtf8(slabBytes);
        if (w) w.label = str;
        this.bridge?.dispatchWidgetStringProp?.(WidgetOpcode.TEXT, nodeId, propId, str);
        return;
      }
      if (w && propId === 2) {
        w.fontSize = u32ToF32(arg0);
      }
      this.bridge?.dispatchWidgetProp?.(WidgetOpcode.TEXT, nodeId, propId, arg0, arg1);
    });
    handlers.set(WidgetOpcode.IMAGE, (nodeId, propId, arg0, arg1, slabBytes) => {
      const w = this.widgets.get(nodeId);
      if (propId === 1 && slabBytes) {
        const str = decodeSlabUtf8(slabBytes);
        if (w) w.pictureFilename = str;
        this.bridge?.dispatchWidgetStringProp?.(WidgetOpcode.IMAGE, nodeId, propId, str);
        return;
      }
      this.bridge?.dispatchWidgetProp?.(WidgetOpcode.IMAGE, nodeId, propId, arg0, arg1);
    });
    return handlers;
  }
}

export function createLinuxHostAdapter(bridge?: Gtk4NativeBridge | null): LinuxGtk4HostAdapter {
  return new LinuxGtk4HostAdapter(bridge);
}
