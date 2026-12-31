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
  | 'f32_ptr';

export interface MasonLinuxFfiArgDescriptor {
  readonly name: string;
  readonly type: MasonLinuxFfiType;
}

export interface MasonLinuxFfiSymbolDescriptor {
  readonly symbol: MasonLinuxBatchSymbolName;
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
] as const);

export type MasonLinuxBatchSymbolName = (typeof MASON_LINUX_BATCH_SYMBOL_NAMES)[number];

/**
 * FFI symbol table for modular `libmasonkit.so` (`crates/mason-linux`) `MASON_BATCH_PROTOCOL v1`
 * C ABI declared in `platforms/linux/include/mason_linux.h`.
 */
export const MASON_LINUX_BATCH_SYMBOLS: Readonly<
  Record<MasonLinuxBatchSymbolName, MasonLinuxFfiSymbolDescriptor>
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
});

export interface MasonLinuxBatchFfiDescriptor {
  readonly libraryName: typeof MASON_LINUX_MODULAR_LIB_NAME;
  readonly headerName: typeof MASON_LINUX_MODULAR_HEADER_NAME;
  readonly protocolVersion: typeof MASON_LINUX_BATCH_PROTOCOL_VERSION;
  readonly magic: typeof MASON_LINUX_BATCH_MAGIC;
  readonly symbolNames: readonly MasonLinuxBatchSymbolName[];
  readonly symbols: Readonly<Record<MasonLinuxBatchSymbolName, MasonLinuxFfiSymbolDescriptor>>;
}

export const MASON_LINUX_BATCH_FFI_DESCRIPTOR: MasonLinuxBatchFfiDescriptor = Object.freeze({
  libraryName: MASON_LINUX_MODULAR_LIB_NAME,
  headerName: MASON_LINUX_MODULAR_HEADER_NAME,
  protocolVersion: MASON_LINUX_BATCH_PROTOCOL_VERSION,
  magic: MASON_LINUX_BATCH_MAGIC,
  symbolNames: MASON_LINUX_BATCH_SYMBOL_NAMES,
  symbols: MASON_LINUX_BATCH_SYMBOLS,
});

/** Opaque native pointer handle returned by the host FFI layer (N-API external / BigInt / number). */
export type MasonLinuxNativePointer = unknown;

/** Low-level bound C function table matching `MASON_LINUX_BATCH_SYMBOLS`. */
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
}

export interface MasonLinuxBatchRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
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
 * Thin managed wrapper over bound `libmasonkit.so` `mason_linux_batch_*` C symbols.
 * Validates `MASON_BATCH_PROTOCOL v1` on construction and guards against use-after-destroy.
 */
export class MasonLinuxBatchBridge {
  private readonly bindings: MasonLinuxBatchBindings;
  private ctx: MasonLinuxNativePointer | null;
  private readonly rectScratch = new Float32Array(4);

  constructor(bindings: MasonLinuxBatchBindings) {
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

  destroy(): void {
    if (this.ctx !== null) {
      const handle = this.ctx;
      this.ctx = null;
      this.bindings.mason_linux_batch_destroy(handle);
    }
  }
}
