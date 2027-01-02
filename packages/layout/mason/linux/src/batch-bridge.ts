import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MASON_LINUX_MODULAR_LIB_NAME = 'libmasonkit.so';
export const MASON_LINUX_MODULAR_HEADER_NAME = 'mason_linux.h';
export const MASON_LINUX_BATCH_PROTOCOL_VERSION = 1;
export const MASON_LINUX_BATCH_MAGIC = 0x4d424154; // "MBAT"

export type MasonLinuxFfiType =
  | 'void'
  | 'bool'
  | 'u32'
  | 'i32'
  | 'usize'
  | 'pointer'
  | 'const_u8_ptr'
  | 'f32_ptr'
  | 'cstr'
  | 'callback';

export interface MasonLinuxFfiArgDescriptor {
  readonly name: string;
  readonly type: MasonLinuxFfiType;
}

export interface MasonLinuxFfiSymbolDescriptor<TSymbol extends string = MasonLinuxBatchSymbolName> {
  readonly symbol: TSymbol;
  readonly returns: MasonLinuxFfiType;
  readonly args: readonly MasonLinuxFfiArgDescriptor[];
  readonly cSignature: string;
  readonly description: string;
}

export const MASON_LINUX_BATCH_SYMBOL_NAMES = Object.freeze([
  'mason_linux_batch_version',
  'mason_linux_batch_new',
  'mason_linux_batch_destroy',
  'mason_linux_batch_exec',
  'mason_linux_batch_widget',
  'mason_linux_batch_register_foreign',
  'mason_linux_batch_get_rect',
  'mason_linux_batch_set_event_callback',
  'mason_linux_batch_set_pointer_capture',
  'mason_linux_batch_release_pointer_capture',
  'mason_linux_batch_get_scroll_offset',
] as const);

export type MasonLinuxBatchSymbolName = (typeof MASON_LINUX_BATCH_SYMBOL_NAMES)[number];

export const MASON_LINUX_GTK_RUNTIME_SYMBOL_NAMES = Object.freeze([
  'mason_gtk_init',
  'mason_gtk_get_preflight',
  'mason_gtk_set_preflight',
  'mason_gtk_css_set_app_folder',
  'mason_gtk_register_fonts',
  'mason_gtk_fonts_changed',
  'mason_gtk_set_url_loader',
  'mason_gtk_texture_loaded',
] as const);

export type MasonLinuxGtkRuntimeSymbolName = (typeof MASON_LINUX_GTK_RUNTIME_SYMBOL_NAMES)[number];

/**
 * FFI symbol table for modular `libmasonkit.so` (`crates/mason-linux`) `MASON_BATCH_PROTOCOL v1`
 * C ABI declared in `platforms/linux/include/mason_linux.h`.
 */
export const MASON_LINUX_BATCH_SYMBOLS: Readonly<
  Record<MasonLinuxBatchSymbolName, MasonLinuxFfiSymbolDescriptor<MasonLinuxBatchSymbolName>>
> = Object.freeze({
  mason_linux_batch_version: Object.freeze({
    symbol: 'mason_linux_batch_version',
    returns: 'u32',
    args: Object.freeze([] as readonly MasonLinuxFfiArgDescriptor[]),
    cSignature: 'uint32_t mason_linux_batch_version(void)',
    description: 'Returns the supported MASON_BATCH_PROTOCOL version (1).',
  }),
  mason_linux_batch_new: Object.freeze({
    symbol: 'mason_linux_batch_new',
    returns: 'pointer',
    args: Object.freeze([] as readonly MasonLinuxFfiArgDescriptor[]),
    cSignature: 'void *mason_linux_batch_new(void)',
    description: 'Allocates a new stateful BatchContext for executing GTK4 batch commands.',
  }),
  mason_linux_batch_destroy: Object.freeze({
    symbol: 'mason_linux_batch_destroy',
    returns: 'void',
    args: Object.freeze([{ name: 'ctx', type: 'pointer' }] as const),
    cSignature: 'void mason_linux_batch_destroy(void *ctx)',
    description: 'Destroys a BatchContext and releases its node table.',
  }),
  mason_linux_batch_exec: Object.freeze({
    symbol: 'mason_linux_batch_exec',
    returns: 'i32',
    args: Object.freeze([
      { name: 'ctx', type: 'pointer' },
      { name: 'cmd_ptr', type: 'const_u8_ptr' },
      { name: 'cmd_len', type: 'usize' },
      { name: 'str_ptr', type: 'const_u8_ptr' },
      { name: 'str_len', type: 'usize' },
    ] as const),
    cSignature:
      'int32_t mason_linux_batch_exec(void *ctx, const uint8_t *cmd_ptr, size_t cmd_len, const uint8_t *str_ptr, size_t str_len)',
    description:
      'Decodes and executes a MASON_BATCH_PROTOCOL v1 command buffer; returns command count (>= 0) or negative error code.',
  }),
  mason_linux_batch_widget: Object.freeze({
    symbol: 'mason_linux_batch_widget',
    returns: 'pointer',
    args: Object.freeze([
      { name: 'ctx', type: 'pointer' },
      { name: 'node_id', type: 'u32' },
    ] as const),
    cSignature: 'void *mason_linux_batch_widget(void *ctx, uint32_t node_id)',
    description: 'Returns the GtkWidget* associated with node_id, or null if absent.',
  }),
  mason_linux_batch_register_foreign: Object.freeze({
    symbol: 'mason_linux_batch_register_foreign',
    returns: 'bool',
    args: Object.freeze([
      { name: 'ctx', type: 'pointer' },
      { name: 'node_id', type: 'u32' },
      { name: 'widget', type: 'pointer' },
    ] as const),
    cSignature: 'bool mason_linux_batch_register_foreign(void *ctx, uint32_t node_id, void *widget)',
    description: 'Registers an externally created GtkWidget* as a foreign leaf node at node_id.',
  }),
  mason_linux_batch_get_rect: Object.freeze({
    symbol: 'mason_linux_batch_get_rect',
    returns: 'bool',
    args: Object.freeze([
      { name: 'ctx', type: 'pointer' },
      { name: 'node_id', type: 'u32' },
      { name: 'out_xywh4', type: 'f32_ptr' },
    ] as const),
    cSignature: 'bool mason_linux_batch_get_rect(void *ctx, uint32_t node_id, float *out_xywh4)',
    description: 'Writes [x, y, width, height] from the latest Mason layout into out_xywh4.',
  }),
  mason_linux_batch_set_event_callback: Object.freeze({
    symbol: 'mason_linux_batch_set_event_callback',
    returns: 'void',
    args: Object.freeze([
      { name: 'ctx', type: 'pointer' },
      { name: 'callback', type: 'callback' },
    ] as const),
    cSignature:
      'void mason_linux_batch_set_event_callback(void *ctx, mason_linux_batch_event_fn callback)',
    description:
      'Installs or clears the C callback receiving OP_SET_EVENT_MASK events as (node_id, event_type, payload_json).',
  }),
  mason_linux_batch_set_pointer_capture: Object.freeze({
    symbol: 'mason_linux_batch_set_pointer_capture',
    returns: 'bool',
    args: Object.freeze([
      { name: 'ctx', type: 'pointer' },
      { name: 'node_id', type: 'u32' },
      { name: 'pointer_id', type: 'i32' },
    ] as const),
    cSignature:
      'bool mason_linux_batch_set_pointer_capture(void *ctx, uint32_t node_id, int32_t pointer_id)',
    description: 'Captures an active pointer to node_id via mason-linux pointer capture.',
  }),
  mason_linux_batch_release_pointer_capture: Object.freeze({
    symbol: 'mason_linux_batch_release_pointer_capture',
    returns: 'void',
    args: Object.freeze([
      { name: 'ctx', type: 'pointer' },
      { name: 'node_id', type: 'u32' },
      { name: 'pointer_id', type: 'i32' },
    ] as const),
    cSignature:
      'void mason_linux_batch_release_pointer_capture(void *ctx, uint32_t node_id, int32_t pointer_id)',
    description: 'Releases pointer capture held by node_id for pointer_id.',
  }),
  mason_linux_batch_get_scroll_offset: Object.freeze({
    symbol: 'mason_linux_batch_get_scroll_offset',
    returns: 'bool',
    args: Object.freeze([
      { name: 'ctx', type: 'pointer' },
      { name: 'node_id', type: 'u32' },
      { name: 'out_xy2', type: 'f32_ptr' },
    ] as const),
    cSignature:
      'bool mason_linux_batch_get_scroll_offset(void *ctx, uint32_t node_id, float *out_xy2)',
    description: 'Writes [scrollX, scrollY] for a scroll container node into out_xy2.',
  }),
});

/**
 * GTK4 runtime lifecycle/resource FFI symbols exported by `libmasonkit.so` alongside batch ops.
 */
export const MASON_LINUX_GTK_RUNTIME_SYMBOLS: Readonly<
  Record<
    MasonLinuxGtkRuntimeSymbolName,
    MasonLinuxFfiSymbolDescriptor<MasonLinuxGtkRuntimeSymbolName>
  >
> = Object.freeze({
  mason_gtk_init: Object.freeze({
    symbol: 'mason_gtk_init',
    returns: 'bool',
    args: Object.freeze([] as readonly MasonLinuxFfiArgDescriptor[]),
    cSignature: 'bool mason_gtk_init(void)',
    description: 'Adopts an initialized GTK4 runtime and starts fontconfig watching.',
  }),
  mason_gtk_get_preflight: Object.freeze({
    symbol: 'mason_gtk_get_preflight',
    returns: 'bool',
    args: Object.freeze([] as readonly MasonLinuxFfiArgDescriptor[]),
    cSignature: 'bool mason_gtk_get_preflight(void)',
    description: 'Returns whether CSS preflight reset mode is enabled.',
  }),
  mason_gtk_set_preflight: Object.freeze({
    symbol: 'mason_gtk_set_preflight',
    returns: 'void',
    args: Object.freeze([{ name: 'enabled', type: 'bool' }] as const),
    cSignature: 'void mason_gtk_set_preflight(bool enabled)',
    description: 'Enables or disables CSS preflight reset mode.',
  }),
  mason_gtk_css_set_app_folder: Object.freeze({
    symbol: 'mason_gtk_css_set_app_folder',
    returns: 'void',
    args: Object.freeze([{ name: 'path', type: 'cstr' }] as const),
    cSignature: 'void mason_gtk_css_set_app_folder(const char *path)',
    description: 'Configures the application root folder used to resolve relative CSS/image URLs.',
  }),
  mason_gtk_register_fonts: Object.freeze({
    symbol: 'mason_gtk_register_fonts',
    returns: 'bool',
    args: Object.freeze([{ name: 'directory', type: 'cstr' }] as const),
    cSignature: 'bool mason_gtk_register_fonts(const char *directory)',
    description: 'Registers bundled font files in directory with Fontconfig + Pango.',
  }),
  mason_gtk_fonts_changed: Object.freeze({
    symbol: 'mason_gtk_fonts_changed',
    returns: 'void',
    args: Object.freeze([] as readonly MasonLinuxFfiArgDescriptor[]),
    cSignature: 'void mason_gtk_fonts_changed(void)',
    description: 'Triggers text relayout across toplevels after external font registration.',
  }),
  mason_gtk_set_url_loader: Object.freeze({
    symbol: 'mason_gtk_set_url_loader',
    returns: 'void',
    args: Object.freeze([{ name: 'callback', type: 'callback' }] as const),
    cSignature: 'void mason_gtk_set_url_loader(mason_gtk_url_loader_fn callback)',
    description: 'Installs or clears the URL image loader callback requested by Mason images.',
  }),
  mason_gtk_texture_loaded: Object.freeze({
    symbol: 'mason_gtk_texture_loaded',
    returns: 'void',
    args: Object.freeze([
      { name: 'url', type: 'cstr' },
      { name: 'data', type: 'const_u8_ptr' },
      { name: 'length', type: 'usize' },
    ] as const),
    cSignature: 'void mason_gtk_texture_loaded(const char *url, const void *data, size_t length)',
    description: 'Delivers fetched image bytes back into libmasonkit.so texture cache.',
  }),
});

export interface MasonLinuxBatchFfiDescriptor {
  readonly libraryName: typeof MASON_LINUX_MODULAR_LIB_NAME;
  readonly headerName: typeof MASON_LINUX_MODULAR_HEADER_NAME;
  readonly protocolVersion: typeof MASON_LINUX_BATCH_PROTOCOL_VERSION;
  readonly magic: typeof MASON_LINUX_BATCH_MAGIC;
  readonly symbolNames: readonly MasonLinuxBatchSymbolName[];
  readonly symbols: Readonly<
    Record<MasonLinuxBatchSymbolName, MasonLinuxFfiSymbolDescriptor<MasonLinuxBatchSymbolName>>
  >;
  readonly runtimeSymbolNames: readonly MasonLinuxGtkRuntimeSymbolName[];
  readonly runtimeSymbols: Readonly<
    Record<
      MasonLinuxGtkRuntimeSymbolName,
      MasonLinuxFfiSymbolDescriptor<MasonLinuxGtkRuntimeSymbolName>
    >
  >;
}

export const MASON_LINUX_BATCH_FFI_DESCRIPTOR: MasonLinuxBatchFfiDescriptor = Object.freeze({
  libraryName: MASON_LINUX_MODULAR_LIB_NAME,
  headerName: MASON_LINUX_MODULAR_HEADER_NAME,
  protocolVersion: MASON_LINUX_BATCH_PROTOCOL_VERSION,
  magic: MASON_LINUX_BATCH_MAGIC,
  symbolNames: MASON_LINUX_BATCH_SYMBOL_NAMES,
  symbols: MASON_LINUX_BATCH_SYMBOLS,
  runtimeSymbolNames: MASON_LINUX_GTK_RUNTIME_SYMBOL_NAMES,
  runtimeSymbols: MASON_LINUX_GTK_RUNTIME_SYMBOLS,
});

/** Opaque native pointer handle returned by the host FFI layer (N-API external / BigInt / number). */
export type MasonLinuxNativePointer = unknown;

export type MasonLinuxBatchEventCallback = (
  nodeId: number,
  eventType: string,
  payloadJson: string,
) => void;

export type MasonLinuxUrlLoaderCallback = (url: string) => void;

/** Low-level bound C function table matching `MASON_LINUX_BATCH_SYMBOLS` + runtime hooks. */
export interface MasonLinuxBatchBindings {
  mason_linux_batch_version(): number;
  mason_linux_batch_new(): MasonLinuxNativePointer;
  mason_linux_batch_destroy(ctx: MasonLinuxNativePointer): void;
  mason_linux_batch_exec(
    ctx: MasonLinuxNativePointer,
    commands: Uint8Array,
    cmdLen: number,
    strings: Uint8Array,
    strLen: number,
  ): number;
  mason_linux_batch_widget(ctx: MasonLinuxNativePointer, nodeId: number): MasonLinuxNativePointer | null;
  mason_linux_batch_register_foreign(
    ctx: MasonLinuxNativePointer,
    nodeId: number,
    widget: MasonLinuxNativePointer,
  ): boolean;
  mason_linux_batch_get_rect(
    ctx: MasonLinuxNativePointer,
    nodeId: number,
    outXywh4: Float32Array,
  ): boolean;
  mason_linux_batch_set_event_callback?(
    ctx: MasonLinuxNativePointer,
    callback: MasonLinuxBatchEventCallback | null,
  ): void;
  mason_linux_batch_set_pointer_capture?(
    ctx: MasonLinuxNativePointer,
    nodeId: number,
    pointerId: number,
  ): boolean;
  mason_linux_batch_release_pointer_capture?(
    ctx: MasonLinuxNativePointer,
    nodeId: number,
    pointerId: number,
  ): void;
  mason_linux_batch_get_scroll_offset?(
    ctx: MasonLinuxNativePointer,
    nodeId: number,
    outXy2: Float32Array,
  ): boolean;
  mason_gtk_init?(): boolean;
  mason_gtk_get_preflight?(): boolean;
  mason_gtk_set_preflight?(enabled: boolean): void;
  mason_gtk_css_set_app_folder?(folderPath: string): void;
  mason_gtk_register_fonts?(directory: string): boolean;
  mason_gtk_fonts_changed?(): void;
  mason_gtk_set_url_loader?(loader: MasonLinuxUrlLoaderCallback | null): void;
  mason_gtk_texture_loaded?(url: string, data: Uint8Array, length: number): void;
}

export interface MasonLinuxBatchRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface MasonLinuxBatchScrollOffset {
  readonly x: number;
  readonly y: number;
}

export interface MasonLinuxBatchBridgeOptions {
  readonly preflight?: boolean;
  readonly appFolder?: string;
  readonly fontDirs?: readonly string[];
  readonly urlLoader?: MasonLinuxUrlLoaderCallback;
}

const EMPTY_BYTES = new Uint8Array(0);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getMasonLinuxModularHeaderPath(packageRoot: string = PACKAGE_ROOT): string {
  return path.join(packageRoot, 'platforms', 'linux', 'include', MASON_LINUX_MODULAR_HEADER_NAME);
}

export function getMasonLinuxModularLibPath(packageRoot: string = PACKAGE_ROOT): string {
  return path.join(packageRoot, 'platforms', 'linux', 'lib', 'x64', MASON_LINUX_MODULAR_LIB_NAME);
}

export function isMasonLinuxModularLibAvailable(packageRoot: string = PACKAGE_ROOT): boolean {
  return existsSync(getMasonLinuxModularLibPath(packageRoot));
}

/**
 * Thin managed wrapper over bound `libmasonkit.so` `mason_linux_batch_*` and `mason_gtk_*` C symbols.
 * Adopts GTK via `mason_gtk_init`, validates `MASON_BATCH_PROTOCOL v1`, wires runtime/resource hooks,
 * and guards against use-after-destroy.
 */
export class MasonLinuxBatchBridge {
  private readonly bindings: MasonLinuxBatchBindings;
  private ctx: MasonLinuxNativePointer | null;
  private readonly rectScratch = new Float32Array(4);
  private readonly scrollScratch = new Float32Array(2);

  constructor(bindings: MasonLinuxBatchBindings, options?: MasonLinuxBatchBridgeOptions) {
    if (typeof bindings.mason_gtk_init === 'function') {
      bindings.mason_gtk_init();
    }
    const version = bindings.mason_linux_batch_version();
    if (version !== MASON_LINUX_BATCH_PROTOCOL_VERSION) {
      throw new Error(
        `Unsupported ${MASON_LINUX_MODULAR_LIB_NAME} batch protocol version: ${version} (expected ${MASON_LINUX_BATCH_PROTOCOL_VERSION})`,
      );
    }
    const ctx = bindings.mason_linux_batch_new();
    if (ctx == null) {
      throw new Error(`Failed to allocate ${MASON_LINUX_MODULAR_LIB_NAME} batch context`);
    }
    this.bindings = bindings;
    this.ctx = ctx;

    if (options?.preflight !== undefined) {
      this.setPreflight(options.preflight);
    }
    if (options?.appFolder) {
      this.setAppFolder(options.appFolder);
    }
    if (options?.fontDirs) {
      for (const dir of options.fontDirs) {
        if (dir) {
          this.registerFonts(dir);
        }
      }
    }
    if (options?.urlLoader) {
      this.setUrlLoader(options.urlLoader);
    }
  }

  get protocolVersion(): number {
    return MASON_LINUX_BATCH_PROTOCOL_VERSION;
  }

  get isDestroyed(): boolean {
    return this.ctx === null;
  }

  private requireCtx(): MasonLinuxNativePointer {
    if (this.ctx === null) {
      throw new Error('MasonLinuxBatchBridge context has already been destroyed');
    }
    return this.ctx;
  }

  exec(commands: Uint8Array, strings: Uint8Array = EMPTY_BYTES): number {
    const ctx = this.requireCtx();
    return this.bindings.mason_linux_batch_exec(
      ctx,
      commands,
      commands.byteLength,
      strings,
      strings.byteLength,
    );
  }

  getWidget(nodeId: number): MasonLinuxNativePointer | null {
    return this.bindings.mason_linux_batch_widget(this.requireCtx(), nodeId >>> 0);
  }

  registerForeign(nodeId: number, widget: MasonLinuxNativePointer): boolean {
    return this.bindings.mason_linux_batch_register_foreign(this.requireCtx(), nodeId >>> 0, widget);
  }

  getRect(nodeId: number): MasonLinuxBatchRect | null {
    const ok = this.bindings.mason_linux_batch_get_rect(
      this.requireCtx(),
      nodeId >>> 0,
      this.rectScratch,
    );
    if (!ok) {
      return null;
    }
    return {
      x: this.rectScratch[0]!,
      y: this.rectScratch[1]!,
      width: this.rectScratch[2]!,
      height: this.rectScratch[3]!,
    };
  }

  getScrollOffset(nodeId: number): MasonLinuxBatchScrollOffset | null {
    const fn = this.bindings.mason_linux_batch_get_scroll_offset;
    if (typeof fn !== 'function') {
      return null;
    }
    const ok = fn(this.requireCtx(), nodeId >>> 0, this.scrollScratch);
    if (!ok) {
      return null;
    }
    return {
      x: this.scrollScratch[0]!,
      y: this.scrollScratch[1]!,
    };
  }

  setEventCallback(callback: MasonLinuxBatchEventCallback | null): void {
    const ctx = this.requireCtx();
    this.bindings.mason_linux_batch_set_event_callback?.(ctx, callback);
  }

  setPointerCapture(nodeId: number, pointerId: number): boolean {
    const fn = this.bindings.mason_linux_batch_set_pointer_capture;
    if (typeof fn !== 'function') {
      return false;
    }
    return Boolean(fn(this.requireCtx(), nodeId >>> 0, pointerId | 0));
  }

  releasePointerCapture(nodeId: number, pointerId: number): void {
    const ctx = this.requireCtx();
    this.bindings.mason_linux_batch_release_pointer_capture?.(ctx, nodeId >>> 0, pointerId | 0);
  }

  getPreflight(): boolean {
    return Boolean(this.bindings.mason_gtk_get_preflight?.());
  }

  setPreflight(enabled: boolean): void {
    this.bindings.mason_gtk_set_preflight?.(Boolean(enabled));
  }

  setAppFolder(folderPath: string): void {
    this.bindings.mason_gtk_css_set_app_folder?.(folderPath);
  }

  registerFonts(directory: string): boolean {
    return Boolean(this.bindings.mason_gtk_register_fonts?.(directory));
  }

  notifyFontsChanged(): void {
    this.bindings.mason_gtk_fonts_changed?.();
  }

  setUrlLoader(loader: MasonLinuxUrlLoaderCallback | null): void {
    this.bindings.mason_gtk_set_url_loader?.(loader);
  }

  notifyTextureLoaded(url: string, data: Uint8Array): void {
    this.bindings.mason_gtk_texture_loaded?.(url, data, data.byteLength);
  }

  destroy(): void {
    if (this.ctx !== null) {
      const handle = this.ctx;
      this.ctx = null;
      this.bindings.mason_linux_batch_set_event_callback?.(handle, null);
      this.bindings.mason_linux_batch_destroy(handle);
    }
  }
}
