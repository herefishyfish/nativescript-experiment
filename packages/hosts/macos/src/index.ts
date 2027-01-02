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

export { MACOS_HOST_CAPABILITIES } from './capabilities.js';

export type AppKitControlKind = 'NSView' | 'NSTextField' | 'NSImageView';

export interface AppKitNativeBridge {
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

export interface AppKitViewState {
  readonly id: NodeId;
  readonly control: AppKitControlKind;
  readonly widgetOpcode: number;
  readonly isFlipped: true;
  frame: Rect;
  children: NodeId[];
  backgroundColor: number;
  opacity: number;
  visibility: HostVisibility;
  masksToBounds: boolean;
  cornerRadius: number;
  borderWidth: number;
  borderColor: number;
  stringValue: string;
  fontSize: number;
  textColor: number;
  imageSrc: string;
}

function controlForOpcode(opcode: number): AppKitControlKind {
  if (opcode === WidgetOpcode.TEXT) return 'NSTextField';
  if (opcode === WidgetOpcode.IMAGE) return 'NSImageView';
  return 'NSView';
}

/**
 * macOS AppKit (`NSView` / `NSTextField` / `NSImageView`) `HostAdapter` implementation
 * for `@ns-experiment/kernel`. Forwards to the native Swift `NsAppKitHost` bridge when present
 * and maintains deterministic host view state for headless verification.
 */
export class MacOSAppKitHostAdapter implements HostAdapter {
  readonly platform = 'macos' as const;
  private readonly views = new Map<NodeId, AppKitViewState>();
  private readonly bridge: AppKitNativeBridge | null;

  constructor(bridge?: AppKitNativeBridge | null) {
    this.bridge = bridge ?? null;
  }

  getView(nodeId: NodeId): AppKitViewState | undefined {
    return this.views.get(nodeId);
  }

  getViewCount(): number {
    return this.views.size;
  }

  createView(nodeId: NodeId, widgetOpcode: number, flags: number): void {
    this.views.set(nodeId, {
      id: nodeId,
      control: controlForOpcode(widgetOpcode),
      widgetOpcode,
      isFlipped: true,
      frame: { x: 0, y: 0, width: 0, height: 0 },
      children: [],
      backgroundColor: 0,
      opacity: 1,
      visibility: HostVisibility.VISIBLE,
      masksToBounds: false,
      cornerRadius: 0,
      borderWidth: 0,
      borderColor: 0,
      stringValue: '',
      fontSize: 13,
      textColor: 0x000000ff,
      imageSrc: '',
    });
    this.bridge?.createView(nodeId, widgetOpcode, flags);
  }

  destroyView(nodeId: NodeId): void {
    this.views.delete(nodeId);
    this.bridge?.destroyView(nodeId);
  }

  attachChild(parentId: NodeId, childId: NodeId, index: number): void {
    const parent = this.views.get(parentId);
    if (parent) {
      const existing = parent.children.indexOf(childId);
      if (existing !== -1) parent.children.splice(existing, 1);
      const clamped = Math.max(0, Math.min(index, parent.children.length));
      parent.children.splice(clamped, 0, childId);
    }
    this.bridge?.attachChild(parentId, childId, index);
  }

  detachChild(parentId: NodeId, childId: NodeId): void {
    const parent = this.views.get(parentId);
    if (parent) {
      const idx = parent.children.indexOf(childId);
      if (idx !== -1) parent.children.splice(idx, 1);
    }
    this.bridge?.detachChild(parentId, childId);
  }

  applyFrame(nodeId: NodeId, rect: Rect): void {
    const view = this.views.get(nodeId);
    if (view) {
      view.frame = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }
    this.bridge?.applyFrame(nodeId, rect.x, rect.y, rect.width, rect.height);
  }

  dispatchOp(opcode: number, nodeId: NodeId, propId: number, arg0: number, arg1: number): void {
    const view = this.views.get(nodeId);
    if (view) {
      switch (opcode) {
        case Opcode.HOST_SET_BG_COLOR:
          view.backgroundColor = arg0 >>> 0;
          break;
        case Opcode.HOST_SET_OPACITY:
          view.opacity = u32ToF32(arg0);
          break;
        case Opcode.HOST_SET_VISIBILITY:
          view.visibility = arg0 as HostVisibility;
          break;
        case Opcode.HOST_SET_CLIP:
          view.masksToBounds = arg0 !== 0;
          break;
      }
    }
    this.bridge?.dispatchHostOp(opcode, nodeId, propId, arg0, arg1);
  }

  /** Creates built-in `VIEW`, `TEXT`, and `IMAGE` widget handlers wired to this AppKit host. */
  createWidgetHandlers(): Map<number, WidgetHandler> {
    const handlers = new Map<number, WidgetHandler>();
    handlers.set(WidgetOpcode.VIEW, (nodeId, propId, arg0, arg1) => {
      const view = this.views.get(nodeId);
      if (view) {
        if (propId === 1) view.cornerRadius = u32ToF32(arg0);
        else if (propId === 2) view.borderWidth = u32ToF32(arg0);
        else if (propId === 3) view.borderColor = arg0 >>> 0;
      }
      this.bridge?.dispatchWidgetProp?.(WidgetOpcode.VIEW, nodeId, propId, arg0, arg1);
    });
    handlers.set(WidgetOpcode.TEXT, (nodeId, propId, arg0, arg1, slabBytes) => {
      const view = this.views.get(nodeId);
      if (propId === 1 && slabBytes) {
        const str = decodeSlabUtf8(slabBytes);
        if (view) view.stringValue = str;
        this.bridge?.dispatchWidgetStringProp?.(WidgetOpcode.TEXT, nodeId, propId, str);
        return;
      }
      if (view) {
        if (propId === 2) view.fontSize = u32ToF32(arg0);
        else if (propId === 3) view.textColor = arg0 >>> 0;
      }
      this.bridge?.dispatchWidgetProp?.(WidgetOpcode.TEXT, nodeId, propId, arg0, arg1);
    });
    handlers.set(WidgetOpcode.IMAGE, (nodeId, propId, arg0, arg1, slabBytes) => {
      const view = this.views.get(nodeId);
      if (propId === 1 && slabBytes) {
        const str = decodeSlabUtf8(slabBytes);
        if (view) view.imageSrc = str;
        this.bridge?.dispatchWidgetStringProp?.(WidgetOpcode.IMAGE, nodeId, propId, str);
        return;
      }
      this.bridge?.dispatchWidgetProp?.(WidgetOpcode.IMAGE, nodeId, propId, arg0, arg1);
    });
    return handlers;
  }
}

export function createMacOSHostAdapter(bridge?: AppKitNativeBridge | null): MacOSAppKitHostAdapter {
  return new MacOSAppKitHostAdapter(bridge);
}
