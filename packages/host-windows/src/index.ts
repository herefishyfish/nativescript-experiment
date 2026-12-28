import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
import {
  createDesktopRuntime,
  isDesktopNativeAddonAvailable,
  loadDesktopNativeAddon,
  mountDesktopCompatRoot,
  resolveDesktopNativeAddonPath,
  type DesktopCompatAppHandle,
  type DesktopCompatMountOptions,
  type DesktopHostDescriptor,
  type DesktopHostEvent,
  type DesktopNativeHostAddon,
  type DesktopNativeHostStatsRaw,
  type DesktopRuntime,
  type DesktopRuntimeStats,
  type DesktopTextMetrics,
  type DesktopWindowOptions,
} from '@ns-experiment/host/desktop';

export type WinUIControlKind = 'Canvas' | 'TextBlock' | 'Image';

export interface WinUINativeBridge {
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

export interface WinUIElementState {
  readonly id: NodeId;
  readonly control: WinUIControlKind;
  readonly widgetOpcode: number;
  frame: Rect;
  children: NodeId[];
  backgroundColor: number;
  opacity: number;
  visibility: HostVisibility;
  clipToBounds: boolean;
  cornerRadius: number;
  text: string;
  fontSize: number;
  foregroundColor: number;
  imageSource: string;
}

function controlForOpcode(opcode: number): WinUIControlKind {
  if (opcode === WidgetOpcode.TEXT) return 'TextBlock';
  if (opcode === WidgetOpcode.IMAGE) return 'Image';
  return 'Canvas';
}

/**
 * Windows WinUI 3 (`Canvas` / `TextBlock` / `Image`) `HostAdapter` implementation
 * for `@ns-experiment/kernel`.
 */
export class WindowsWinUIHostAdapter implements HostAdapter {
  readonly platform = 'windows' as const;
  private readonly elements = new Map<NodeId, WinUIElementState>();
  private readonly bridge: WinUINativeBridge | null;

  constructor(bridge?: WinUINativeBridge | null) {
    this.bridge = bridge ?? null;
  }

  getElement(nodeId: NodeId): WinUIElementState | undefined {
    return this.elements.get(nodeId);
  }

  getElementCount(): number {
    return this.elements.size;
  }

  createView(nodeId: NodeId, widgetOpcode: number, flags: number): void {
    this.elements.set(nodeId, {
      id: nodeId,
      control: controlForOpcode(widgetOpcode),
      widgetOpcode,
      frame: { x: 0, y: 0, width: 0, height: 0 },
      children: [],
      backgroundColor: 0,
      opacity: 1,
      visibility: HostVisibility.VISIBLE,
      clipToBounds: false,
      cornerRadius: 0,
      text: '',
      fontSize: 14,
      foregroundColor: 0x000000ff,
      imageSource: '',
    });
    this.bridge?.createView(nodeId, widgetOpcode, flags);
  }

  destroyView(nodeId: NodeId): void {
    this.elements.delete(nodeId);
    this.bridge?.destroyView(nodeId);
  }

  attachChild(parentId: NodeId, childId: NodeId, index: number): void {
    const parent = this.elements.get(parentId);
    if (parent) {
      const existing = parent.children.indexOf(childId);
      if (existing !== -1) parent.children.splice(existing, 1);
      const clamped = Math.max(0, Math.min(index, parent.children.length));
      parent.children.splice(clamped, 0, childId);
    }
    this.bridge?.attachChild(parentId, childId, index);
  }

  detachChild(parentId: NodeId, childId: NodeId): void {
    const parent = this.elements.get(parentId);
    if (parent) {
      const idx = parent.children.indexOf(childId);
      if (idx !== -1) parent.children.splice(idx, 1);
    }
    this.bridge?.detachChild(parentId, childId);
  }

  applyFrame(nodeId: NodeId, rect: Rect): void {
    const elem = this.elements.get(nodeId);
    if (elem) {
      elem.frame = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }
    this.bridge?.applyFrame(nodeId, rect.x, rect.y, rect.width, rect.height);
  }

  dispatchOp(opcode: number, nodeId: NodeId, propId: number, arg0: number, arg1: number): void {
    const elem = this.elements.get(nodeId);
    if (elem) {
      switch (opcode) {
        case Opcode.HOST_SET_BG_COLOR:
          elem.backgroundColor = arg0 >>> 0;
          break;
        case Opcode.HOST_SET_OPACITY:
          elem.opacity = u32ToF32(arg0);
          break;
        case Opcode.HOST_SET_VISIBILITY:
          elem.visibility = arg0 as HostVisibility;
          break;
        case Opcode.HOST_SET_CLIP:
          elem.clipToBounds = arg0 !== 0;
          break;
      }
    }
    this.bridge?.dispatchHostOp(opcode, nodeId, propId, arg0, arg1);
  }

  createWidgetHandlers(): Map<number, WidgetHandler> {
    const handlers = new Map<number, WidgetHandler>();
    handlers.set(WidgetOpcode.VIEW, (nodeId, propId, arg0, arg1) => {
      const elem = this.elements.get(nodeId);
      if (elem && propId === 1) {
        elem.cornerRadius = u32ToF32(arg0);
      }
      this.bridge?.dispatchWidgetProp?.(WidgetOpcode.VIEW, nodeId, propId, arg0, arg1);
    });
    handlers.set(WidgetOpcode.TEXT, (nodeId, propId, arg0, arg1, slabBytes) => {
      const elem = this.elements.get(nodeId);
      if (propId === 1 && slabBytes) {
        const str = decodeSlabUtf8(slabBytes);
        if (elem) elem.text = str;
        this.bridge?.dispatchWidgetStringProp?.(WidgetOpcode.TEXT, nodeId, propId, str);
        return;
      }
      if (elem) {
        if (propId === 2) elem.fontSize = u32ToF32(arg0);
        else if (propId === 3) elem.foregroundColor = arg0 >>> 0;
      }
      this.bridge?.dispatchWidgetProp?.(WidgetOpcode.TEXT, nodeId, propId, arg0, arg1);
    });
    handlers.set(WidgetOpcode.IMAGE, (nodeId, propId, arg0, arg1, slabBytes) => {
      const elem = this.elements.get(nodeId);
      if (propId === 1 && slabBytes) {
        const str = decodeSlabUtf8(slabBytes);
        if (elem) elem.imageSource = str;
        this.bridge?.dispatchWidgetStringProp?.(WidgetOpcode.IMAGE, nodeId, propId, str);
        return;
      }
      this.bridge?.dispatchWidgetProp?.(WidgetOpcode.IMAGE, nodeId, propId, arg0, arg1);
    });
    return handlers;
  }
}

export function createWindowsHostAdapter(
  bridge?: WinUINativeBridge | null,
): WindowsWinUIHostAdapter {
  return new WindowsWinUIHostAdapter(bridge);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Platform descriptor configuring the shared `@ns-experiment/host/desktop` layer for Windows. */
export const WINDOWS_DESKTOP_HOST_DESCRIPTOR: DesktopHostDescriptor = {
  platform: 'windows',
  defaultAddonPath: path.resolve(__dirname, '../build/ns_windows_host.node'),
  addonCandidates: [
    path.resolve(__dirname, '../build/ns_windows_host.node'),
    path.resolve(__dirname, '../../build/ns_windows_host.node'),
    path.resolve(process.cwd(), 'packages/host-windows/build/ns_windows_host.node'),
  ],
  defaultTitle: 'NativeScript Windows',
  defaultDarkBg: '#1e1e1e',
  defaultLightBg: '#f3f3f3',
  defaultDisplayBackend: 'win32-d2d',
  buildHint: 'node scripts/build-windows-host.mjs',
  defaultDarkTextColor: 0xf3f4f6ff,
  defaultLightTextColor: 0x111827ff,
  defaultDarkAccentColor: 0x0078d4ff,
  defaultLightAccentColor: 0x0078d4ff,
  defaultActivityAccentColor: 0x60cdffff,
};

// Backwards-compatible protocol aliases over shared `@ns-experiment/host/desktop`
export {
  DesktopActivityProp as WindowsActivityProp,
  DesktopImageProp as WindowsImageProp,
  DesktopInputProp as WindowsInputProp,
  DesktopProgressProp as WindowsProgressProp,
  DesktopScrollProp as WindowsScrollProp,
  DesktopSliderProp as WindowsSliderProp,
  DesktopStyleProp as WindowsStyleProp,
  DesktopSwitchProp as WindowsSwitchProp,
  DesktopTextProp as WindowsTextProp,
  DesktopViewProp as WindowsViewProp,
  DesktopWidgetOpcode as WindowsWidgetOpcode,
  parseDesktopColorRgba as parseWindowsColorRgba,
  parseDesktopDim as parseWindowsDim,
  parseDesktopEdgePx as parseWindowsEdgePx,
} from '@ns-experiment/host/desktop';

// Backwards-compatible runtime & compat-mount type aliases
export type NativeHostStatsRaw = DesktopNativeHostStatsRaw;
export type WindowsDesktopRuntime = DesktopRuntime;
export type WindowsHostEvent = DesktopHostEvent;
export type WindowsNativeHostAddon = DesktopNativeHostAddon;
export type WindowsRuntimeStats = DesktopRuntimeStats;
export type WindowsTextMetrics = DesktopTextMetrics;
export type WindowsWindowOptions = DesktopWindowOptions;
export type WindowsCompatAppHandle = DesktopCompatAppHandle;
export type WindowsCompatMountOptions = DesktopCompatMountOptions;

export function resolveWindowsNativeHostAddonPath(explicitPath?: string): string {
  return resolveDesktopNativeAddonPath(WINDOWS_DESKTOP_HOST_DESCRIPTOR, explicitPath);
}

export function isWindowsNativeHostAvailable(addonPath?: string): boolean {
  return isDesktopNativeAddonAvailable(WINDOWS_DESKTOP_HOST_DESCRIPTOR, addonPath);
}

export function loadWindowsNativeHostAddon(addonPath?: string): WindowsNativeHostAddon {
  return loadDesktopNativeAddon(
    resolveWindowsNativeHostAddonPath(addonPath),
    WINDOWS_DESKTOP_HOST_DESCRIPTOR.buildHint,
  );
}

export function createWindowsDesktopRuntime(
  options: WindowsWindowOptions = {},
): WindowsDesktopRuntime {
  return createDesktopRuntime(WINDOWS_DESKTOP_HOST_DESCRIPTOR, options);
}

export function mountWindowsCompatRoot(
  initialRootView: unknown,
  options: WindowsCompatMountOptions = {},
): WindowsCompatAppHandle {
  return mountDesktopCompatRoot(WINDOWS_DESKTOP_HOST_DESCRIPTOR, initialRootView, options);
}
