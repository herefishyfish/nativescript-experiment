/**
 * Modular `MasonHost` adapter contract for NativeScript Next (`@ns-experiment/layout-mason`).
 *
 * Mirrors `@triniwiz/mason-core`'s zero-dependency `MasonHost` interface and adds the
 * `MASON_BATCH_PROTOCOL v1` transport contract (`MasonBatchTransport`) used to drive
 * platform-native executors (Windows WinUI 3 `NsMasonBatchWinUIBackend`, Android `MasonBatchExecutor`,
 * Linux GTK4 `BatchContext`, iOS/macOS `MasonBatchExecutor`) in single-crossing frames.
 */

import {
  MasonBatchEncoder,
  type MasonBatchAriaProp,
  type MasonBatchInputProp,
  type MasonBatchNodeKind,
} from './batch-protocol.js';

export interface MasonNextColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
  readonly argb: number;
  readonly hex: string;
}

export interface MasonBatchRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface MasonBatchScrollOffset {
  readonly x: number;
  readonly y: number;
}

export type MasonBatchEventCallback = (
  nodeId: number,
  eventType: string,
  payloadJson: string,
) => void;

/**
 * Low-level native batch transport implemented by each platform backend
 * (e.g. Windows `NsMasonBatchWinUIBackend`, Android `MasonBatchExecutor`, Linux `BatchContext`).
 */
export interface MasonBatchTransport {
  readonly platform: 'windows' | 'android' | 'linux' | 'ios' | 'macos' | 'headless';
  execBatch(commands: Uint8Array, strings: Uint8Array): number;
  getRect?(nodeId: number): MasonBatchRect | null;
  getScrollOffset?(nodeId: number): MasonBatchScrollOffset | null;
  getNativeElement?(nodeId: number): unknown;
  setForeignElement?(nodeId: number, nativeElement: unknown): number;
  setEventCallback?(cb: MasonBatchEventCallback | null): void;
}

/**
 * Host platform contract consumed by modular Mason layers in NativeScript Next.
 */
export interface MasonHost {
  /** Current display density (device pixels per DIP). */
  getDisplayDensity(): number;
  /** Screen scale factor for Apple / desktop platforms. */
  getScreenScale(): number;
  /** Default application root folder used to resolve `~/` URLs. */
  getAppFolder(): string;
  /** Joins filesystem path segments. */
  joinPath(...parts: string[]): string;
  /** Sentinel value representing an unset CSS property. */
  readonly unsetValue: unknown;
  /** Parses a CSS hex/rgb/rgba/named color string into RGBA / ARGB / hex components. */
  parseColor(value: string): MasonNextColor | null;
  /** Creates a host color representation from a, r, g, b (0..255). */
  createColor(a: number, r: number, g: number, b: number): MasonNextColor;
  /** Formats a 32-bit ARGB integer as `#RRGGBB` or `#AARRGGBB`. */
  argbToHex(argb: number): string;
  /** Converts a CSS color string to `rgba(r, g, b, a)` or null. */
  colorToRgba(color: string): string | null;
  /** Finds a descendant element by id within a tree root. */
  getViewById(root: unknown, id: string): unknown;
  /** Returns the active platform batch transport if installed. */
  getBatchTransport(): MasonBatchTransport | null;
  /** Converts a platform buffer handle into an ArrayBuffer. */
  arrayBufferOf(buffer: ArrayBufferLike | ArrayBufferView): ArrayBufferLike;
  /** Optional owner resolution hooks for DOM-compatible event dispatch. */
  resolveNativeOwner?(nativeTarget: unknown): unknown;
  nativeViewFor?(owner: unknown): unknown;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hex2(n: number): string {
  return (n & 0xff).toString(16).padStart(2, '0').toUpperCase();
}

export function argbToHexNext(argb: number): string {
  const u = argb >>> 0;
  const a = (u >>> 24) & 0xff;
  const r = (u >>> 16) & 0xff;
  const g = (u >>> 8) & 0xff;
  const b = u & 0xff;
  return a === 0xff ? `#${hex2(r)}${hex2(g)}${hex2(b)}` : `#${hex2(a)}${hex2(r)}${hex2(g)}${hex2(b)}`;
}

export function createNextMasonColor(a: number, r: number, g: number, b: number): MasonNextColor {
  const ca = clampByte(a);
  const cr = clampByte(r);
  const cg = clampByte(g);
  const cb = clampByte(b);
  const argb = ((ca << 24) | (cr << 16) | (cg << 8) | cb) >>> 0;
  const hex = argbToHexNext(argb);
  return { r: cr, g: cg, b: cb, a: ca, argb, hex };
}

const BASIC_NAMED_COLORS: Readonly<Record<string, number>> = {
  black: 0xff000000,
  white: 0xffffffff,
  red: 0xffff0000,
  green: 0xff008000,
  blue: 0xff0000ff,
  yellow: 0xffffff00,
  cyan: 0xff00ffff,
  magenta: 0xffff00ff,
  gray: 0xff808080,
  grey: 0xff808080,
  transparent: 0x00000000,
};

export function parseNextMasonColor(raw: string): MasonNextColor | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim().toLowerCase();
  if (!text) return null;

  const named = BASIC_NAMED_COLORS[text];
  if (named !== undefined) {
    return createNextMasonColor(
      (named >>> 24) & 0xff,
      (named >>> 16) & 0xff,
      (named >>> 8) & 0xff,
      named & 0xff,
    );
  }

  if (text.startsWith('#')) {
    const hex = text.slice(1);
    if (!/^[0-9a-f]+$/i.test(hex)) return null;
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt((hex[0] ?? '0') + (hex[0] ?? '0'), 16);
      const g = parseInt((hex[1] ?? '0') + (hex[1] ?? '0'), 16);
      const b = parseInt((hex[2] ?? '0') + (hex[2] ?? '0'), 16);
      const a = hex.length === 4 ? parseInt((hex[3] ?? 'f') + (hex[3] ?? 'f'), 16) : 255;
      return createNextMasonColor(a, r, g, b);
    }
    if (hex.length === 6) {
      const n = parseInt(hex, 16);
      return createNextMasonColor(255, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
    }
    if (hex.length === 8) {
      const n = parseInt(hex, 16);
      return createNextMasonColor(n & 0xff, (n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff);
    }
    return null;
  }

  const m = /^rgba?\(([^)]+)\)$/.exec(text);
  if (m && m[1]) {
    const parts = m[1]
      .trim()
      .split(/[\s,/]+/)
      .filter(Boolean);
    if (parts.length !== 3 && parts.length !== 4) return null;
    const r = Number(parts[0]);
    const g = Number(parts[1]);
    const b = Number(parts[2]);
    const a = parts.length === 4 ? Number(parts[3]) * 255 : 255;
    if (![r, g, b, a].every(Number.isFinite)) return null;
    return createNextMasonColor(a, r, g, b);
  }

  return null;
}

function joinNextPath(...parts: string[]): string {
  const cleaned = parts.filter((p) => p !== '');
  if (cleaned.length === 0) return '';
  const sep = (cleaned[0] ?? '').includes('\\') ? '\\' : '/';
  return cleaned
    .map((part, i) =>
      i === 0 ? part.replace(/[\\/]+$/, '') : part.replace(/^[\\/]+|[\\/]+$/g, ''),
    )
    .filter(Boolean)
    .join(sep);
}

function findNextViewById(root: unknown, id: string): unknown {
  if (!root || typeof root !== 'object' || !id) return undefined;
  const node = root as { id?: string; eachChild?: (cb: (child: unknown) => boolean) => void };
  if (node.id === id) return node;
  let found: unknown;
  node.eachChild?.((child) => {
    found = findNextViewById(child, id);
    return !found;
  });
  return found;
}

export function createDefaultNextMasonHost(
  overrides: Partial<MasonHost> = {},
): MasonHost {
  const host: MasonHost = {
    getDisplayDensity: () => 1,
    getScreenScale: () => host.getDisplayDensity(),
    getAppFolder: () => '',
    joinPath: joinNextPath,
    unsetValue: Symbol.for('mason.next.unsetValue'),
    parseColor: parseNextMasonColor,
    createColor: createNextMasonColor,
    argbToHex: argbToHexNext,
    colorToRgba: (color: string) => {
      const parsed = host.parseColor(color);
      if (!parsed) return null;
      return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${+(parsed.a / 255).toFixed(4)})`;
    },
    getViewById: findNextViewById,
    getBatchTransport: () => null,
    arrayBufferOf: (buffer) => (ArrayBuffer.isView(buffer) ? buffer.buffer : buffer),
    ...overrides,
  };
  return host;
}

let activeNextMasonHost: MasonHost = createDefaultNextMasonHost();

/** Merges host platform overrides into the active Next `MasonHost`. */
export function configureNextMasonHost(overrides: Partial<MasonHost>): MasonHost {
  activeNextMasonHost = { ...activeNextMasonHost, ...overrides };
  return activeNextMasonHost;
}

/** Returns the active Next `MasonHost`. */
export function getNextMasonHost(): MasonHost {
  return activeNextMasonHost;
}

/** Restores the default standalone Next `MasonHost` (primarily for tests). */
export function resetNextMasonHost(): void {
  activeNextMasonHost = createDefaultNextMasonHost();
}

/**
 * Stateful frame-batching adapter over any `MasonBatchTransport`.
 * Queues all node mutations into a single reusable `MasonBatchEncoder` and submits
 * them in one native crossing on `flush()`.
 */
export class MasonNextBatchHostAdapter {
  private readonly encoder: MasonBatchEncoder;
  private nextNodeId = 1;

  constructor(
    public readonly transport: MasonBatchTransport,
    initialCommandBytes = 4096,
    initialStringBytes = 1024,
  ) {
    this.encoder = new MasonBatchEncoder(initialCommandBytes, initialStringBytes);
  }

  get pendingCommandCount(): number {
    return this.encoder.commandCount;
  }

  allocateNodeId(): number {
    return this.nextNodeId++;
  }

  createNode(kind: MasonBatchNodeKind, subkind = 0, nodeFlags = 0, nodeId?: number): number {
    const id = nodeId ?? this.allocateNodeId();
    this.encoder.createNode(id, kind, subkind, nodeFlags);
    return id;
  }

  destroyNode(nodeId: number): this {
    this.encoder.destroyNode(nodeId);
    return this;
  }

  insertChild(parentId: number, childId: number, index = -1): this {
    this.encoder.insertChild(parentId, childId, index);
    return this;
  }

  removeChild(parentId: number, childId: number): this {
    this.encoder.removeChild(parentId, childId);
    return this;
  }

  applyCssDecls(nodeId: number, cssDecls: string): this {
    this.encoder.applyCssDecls(nodeId, cssDecls);
    return this;
  }

  setText(nodeId: number, text: string): this {
    this.encoder.setText(nodeId, text);
    return this;
  }

  setImageSrc(nodeId: number, src: string): this {
    this.encoder.setImageSrc(nodeId, src);
    return this;
  }

  setScrollOptions(
    nodeId: number,
    scrollFlags: number,
    scrollX = 0,
    scrollY = 0,
    applyScrollTo = false,
  ): this {
    this.encoder.setScrollOptions(nodeId, scrollFlags, scrollX, scrollY, applyScrollTo);
    return this;
  }

  setInputProp(nodeId: number, propId: MasonBatchInputProp, intVal = 0, strVal?: string): this {
    this.encoder.setInputProp(nodeId, propId, intVal, strVal);
    return this;
  }

  setEventMask(nodeId: number, eventMask: number): this {
    this.encoder.setEventMask(nodeId, eventMask);
    return this;
  }

  layoutRoot(nodeId: number, availWidth = -1, availHeight = -1, dpiScale = 1): this {
    this.encoder.layoutRoot(nodeId, availWidth, availHeight, dpiScale);
    return this;
  }

  setPseudoState(nodeId: number, pseudoMask: number): this {
    this.encoder.setPseudoState(nodeId, pseudoMask);
    return this;
  }

  setAria(nodeId: number, propId: MasonBatchAriaProp | number, value: string): this {
    this.encoder.setAria(nodeId, propId, value);
    return this;
  }

  /** Flushes all queued commands to the native transport in a single crossing and resets the encoder. */
  flush(): number {
    if (this.encoder.commandCount === 0) return 0;
    const { commands, strings } = this.encoder.finish();
    const res = this.transport.execBatch(commands, strings);
    this.encoder.reset();
    return res;
  }
}
