/**
 * Self-contained lock-free SPSC SAB command ring (`ns_cmd_ring_t` ABI-compatible)
 * and N-API flush transport adapter.
 */

import type { CompatRect } from '../kernel-host.js';
import {
  CMD_FLAG_NONE,
  CMD_FLAG_SLAB_PAYLOAD,
  DEFAULT_STANDARD_RING_CAPACITY,
  DEFAULT_STANDARD_SLAB_CAPACITY,
  RING_FLAG_OVERFLOW,
  RING_FLAG_SLAB_OVERFLOW,
  RingWord,
  SAB_RING_HEADER_BYTES,
  SAB_RING_HEADER_WORDS,
  SAB_RING_MAGIC,
  SAB_RING_SLOT_BYTES,
  SAB_RING_SLOT_WORDS,
  SAB_RING_VERSION,
  packWord0,
  type NativeStandardKernelAddon,
  type StandardSabFlushTransport,
  type StandardSabRingLike,
  type StandardSabRingOptions,
} from './protocol.js';

function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n >= 2 && (n & (n - 1)) === 0;
}

/**
 * Zero-dependency SPSC command ring over `SharedArrayBuffer` (with `ArrayBuffer` fallback)
 * matching `native/kernel/include/ns_kernel.h` and `@ns-experiment/kernel`'s `CommandRingBuffer`
 * byte-for-byte.
 */
export class StandardSabRing implements StandardSabRingLike {
  readonly buffer: SharedArrayBuffer | ArrayBuffer;
  readonly bytes: Uint8Array;
  readonly header: Uint32Array;
  readonly slots: Uint32Array;
  readonly slab: Uint8Array;
  readonly capacity: number;
  readonly mask: number;
  readonly slabOffset: number;
  readonly slabCapacity: number;
  readonly isShared: boolean;

  private constructor(
    buffer: SharedArrayBuffer | ArrayBuffer,
    capacity: number,
    slabOffset: number,
    slabCapacity: number,
    isShared: boolean,
  ) {
    this.buffer = buffer;
    this.bytes = new Uint8Array(buffer);
    this.capacity = capacity;
    this.mask = capacity - 1;
    this.slabOffset = slabOffset;
    this.slabCapacity = slabCapacity;
    this.isShared = isShared;
    this.header = new Uint32Array(buffer, 0, SAB_RING_HEADER_WORDS);
    this.slots = new Uint32Array(buffer, SAB_RING_HEADER_BYTES, capacity * SAB_RING_SLOT_WORDS);
    this.slab = new Uint8Array(buffer, slabOffset, slabCapacity);
  }

  static create(options: StandardSabRingOptions = {}): StandardSabRing {
    const capacity = options.capacity ?? DEFAULT_STANDARD_RING_CAPACITY;
    const slabCapacity = options.slabCapacity ?? DEFAULT_STANDARD_SLAB_CAPACITY;
    if (!isPowerOfTwo(capacity)) {
      throw new RangeError(`Ring capacity must be a power of two >= 2, received ${capacity}`);
    }
    if (!Number.isInteger(slabCapacity) || slabCapacity < 0) {
      throw new RangeError(`Slab capacity must be a non-negative integer, received ${slabCapacity}`);
    }
    const slabOffset = SAB_RING_HEADER_BYTES + capacity * SAB_RING_SLOT_BYTES;
    const totalBytes = slabOffset + slabCapacity;
    const isShared = typeof SharedArrayBuffer !== 'undefined';
    const buffer: SharedArrayBuffer | ArrayBuffer = isShared
      ? new SharedArrayBuffer(totalBytes)
      : new ArrayBuffer(totalBytes);

    const header = new Uint32Array(buffer, 0, SAB_RING_HEADER_WORDS);
    header[RingWord.MAGIC] = SAB_RING_MAGIC;
    header[RingWord.VERSION] = SAB_RING_VERSION;
    header[RingWord.CAPACITY] = capacity >>> 0;
    header[RingWord.SLOT_BYTES] = SAB_RING_SLOT_BYTES;
    header[RingWord.SLAB_OFFSET] = slabOffset >>> 0;
    header[RingWord.SLAB_CAPACITY] = slabCapacity >>> 0;

    if (isShared) {
      Atomics.store(header, RingWord.WRITE_IDX, 0);
      Atomics.store(header, RingWord.READ_IDX, 0);
      Atomics.store(header, RingWord.DROPPED_COUNT, 0);
      Atomics.store(header, RingWord.FLAGS, 0);
      Atomics.store(header, RingWord.SLAB_WRITE_POS, 0);
      Atomics.store(header, RingWord.SLAB_RESET_EPOCH, 0);
    }

    return new StandardSabRing(buffer, capacity, slabOffset, slabCapacity, isShared);
  }

  get available(): number {
    const w = this.isShared
      ? Atomics.load(this.header, RingWord.WRITE_IDX)
      : (this.header[RingWord.WRITE_IDX] ?? 0);
    const r = this.isShared
      ? Atomics.load(this.header, RingWord.READ_IDX)
      : (this.header[RingWord.READ_IDX] ?? 0);
    return (w - r) >>> 0;
  }

  push(
    opcode: number,
    nodeId: number,
    arg0 = 0,
    arg1 = 0,
    propId = 0,
    flags = CMD_FLAG_NONE,
  ): boolean {
    const header = this.header;
    const writeIdx = this.isShared
      ? Atomics.load(header, RingWord.WRITE_IDX)
      : (header[RingWord.WRITE_IDX] ?? 0);
    const readIdx = this.isShared
      ? Atomics.load(header, RingWord.READ_IDX)
      : (header[RingWord.READ_IDX] ?? 0);
    if (((writeIdx - readIdx) >>> 0) >= this.capacity) {
      if (this.isShared) {
        Atomics.add(header, RingWord.DROPPED_COUNT, 1);
        Atomics.or(header, RingWord.FLAGS, RING_FLAG_OVERFLOW);
      } else {
        header[RingWord.DROPPED_COUNT] = ((header[RingWord.DROPPED_COUNT] ?? 0) + 1) >>> 0;
        header[RingWord.FLAGS] = ((header[RingWord.FLAGS] ?? 0) | RING_FLAG_OVERFLOW) >>> 0;
      }
      return false;
    }

    const slotBase = (writeIdx & this.mask) * SAB_RING_SLOT_WORDS;
    const slots = this.slots;
    slots[slotBase] = packWord0(opcode, flags, propId);
    slots[slotBase + 1] = nodeId >>> 0;
    slots[slotBase + 2] = arg0 >>> 0;
    slots[slotBase + 3] = arg1 >>> 0;

    const nextWrite = (writeIdx + 1) >>> 0;
    if (this.isShared) {
      Atomics.store(header, RingWord.WRITE_IDX, nextWrite);
    } else {
      header[RingWord.WRITE_IDX] = nextWrite;
    }
    return true;
  }

  /**
   * Zero-allocation UTF-8 write directly into the trailing SAB slab (ASCII fast path + full
   * UTF-8 / surrogate-pair encoding with U+FFFD replacement for any unpaired high or low
   * surrogate, avoiding `TextEncoder` SAB view rejections on V8).
   */
  pushString(
    opcode: number,
    nodeId: number,
    propId: number,
    value: string,
    extraFlags = CMD_FLAG_NONE,
  ): boolean {
    const header = this.header;
    const writeIdx = this.isShared
      ? Atomics.load(header, RingWord.WRITE_IDX)
      : (header[RingWord.WRITE_IDX] ?? 0);
    const readIdx = this.isShared
      ? Atomics.load(header, RingWord.READ_IDX)
      : (header[RingWord.READ_IDX] ?? 0);
    if (((writeIdx - readIdx) >>> 0) >= this.capacity) {
      if (this.isShared) {
        Atomics.add(header, RingWord.DROPPED_COUNT, 1);
        Atomics.or(header, RingWord.FLAGS, RING_FLAG_OVERFLOW);
      } else {
        header[RingWord.DROPPED_COUNT] = ((header[RingWord.DROPPED_COUNT] ?? 0) + 1) >>> 0;
        header[RingWord.FLAGS] = ((header[RingWord.FLAGS] ?? 0) | RING_FLAG_OVERFLOW) >>> 0;
      }
      return false;
    }

    const slabPos = this.isShared
      ? Atomics.load(header, RingWord.SLAB_WRITE_POS)
      : (header[RingWord.SLAB_WRITE_POS] ?? 0);
    const slabCap = this.slabCapacity;
    const slab = this.slab;

    let pos = slabPos;
    const strLen = value.length;
    for (let i = 0; i < strLen; i++) {
      let c = value.charCodeAt(i);
      if (c < 0x80) {
        if (pos >= slabCap) {
          this._markSlabOverflow();
          return false;
        }
        slab[pos++] = c;
      } else if (c < 0x800) {
        if (pos + 2 > slabCap) {
          this._markSlabOverflow();
          return false;
        }
        slab[pos++] = 0xc0 | (c >> 6);
        slab[pos++] = 0x80 | (c & 0x3f);
      } else if (c >= 0xd800 && c <= 0xdbff) {
        if (i + 1 < strLen) {
          const low = value.charCodeAt(i + 1);
          if (low >= 0xdc00 && low <= 0xdfff) {
            i++;
            c = 0x10000 + (((c - 0xd800) << 10) | (low - 0xdc00));
            if (pos + 4 > slabCap) {
              this._markSlabOverflow();
              return false;
            }
            slab[pos++] = 0xf0 | (c >> 18);
            slab[pos++] = 0x80 | ((c >> 12) & 0x3f);
            slab[pos++] = 0x80 | ((c >> 6) & 0x3f);
            slab[pos++] = 0x80 | (c & 0x3f);
            continue;
          }
        }
        // Unpaired high surrogate -> U+FFFD (0xEF 0xBF 0xBD)
        if (pos + 3 > slabCap) {
          this._markSlabOverflow();
          return false;
        }
        slab[pos++] = 0xef;
        slab[pos++] = 0xbf;
        slab[pos++] = 0xbd;
      } else if (c >= 0xdc00 && c <= 0xdfff) {
        // Unpaired low surrogate -> U+FFFD (0xEF 0xBF 0xBD)
        if (pos + 3 > slabCap) {
          this._markSlabOverflow();
          return false;
        }
        slab[pos++] = 0xef;
        slab[pos++] = 0xbf;
        slab[pos++] = 0xbd;
      } else {
        if (pos + 3 > slabCap) {
          this._markSlabOverflow();
          return false;
        }
        slab[pos++] = 0xe0 | (c >> 12);
        slab[pos++] = 0x80 | ((c >> 6) & 0x3f);
        slab[pos++] = 0x80 | (c & 0x3f);
      }
    }

    const byteLen = pos - slabPos;
    if (this.isShared) {
      Atomics.store(header, RingWord.SLAB_WRITE_POS, pos >>> 0);
    } else {
      header[RingWord.SLAB_WRITE_POS] = pos >>> 0;
    }

    const slotBase = (writeIdx & this.mask) * SAB_RING_SLOT_WORDS;
    const slots = this.slots;
    slots[slotBase] = packWord0(opcode, extraFlags | CMD_FLAG_SLAB_PAYLOAD, propId);
    slots[slotBase + 1] = nodeId >>> 0;
    slots[slotBase + 2] = slabPos >>> 0;
    slots[slotBase + 3] = byteLen >>> 0;

    const nextWrite = (writeIdx + 1) >>> 0;
    if (this.isShared) {
      Atomics.store(header, RingWord.WRITE_IDX, nextWrite);
    } else {
      header[RingWord.WRITE_IDX] = nextWrite;
    }
    return true;
  }

  /**
   * Copy raw binary bytes (e.g. an `"NSA1"` animation program) directly into the trailing
   * SAB slab without UTF-8 encoding.
   */
  pushBytes(
    opcode: number,
    nodeId: number,
    propId: number,
    bytes: Uint8Array,
    extraFlags = CMD_FLAG_NONE,
  ): boolean {
    const header = this.header;
    const writeIdx = this.isShared
      ? Atomics.load(header, RingWord.WRITE_IDX)
      : (header[RingWord.WRITE_IDX] ?? 0);
    const readIdx = this.isShared
      ? Atomics.load(header, RingWord.READ_IDX)
      : (header[RingWord.READ_IDX] ?? 0);
    if (((writeIdx - readIdx) >>> 0) >= this.capacity) {
      if (this.isShared) {
        Atomics.add(header, RingWord.DROPPED_COUNT, 1);
        Atomics.or(header, RingWord.FLAGS, RING_FLAG_OVERFLOW);
      } else {
        header[RingWord.DROPPED_COUNT] = ((header[RingWord.DROPPED_COUNT] ?? 0) + 1) >>> 0;
        header[RingWord.FLAGS] = ((header[RingWord.FLAGS] ?? 0) | RING_FLAG_OVERFLOW) >>> 0;
      }
      return false;
    }

    const slabPos = this.isShared
      ? Atomics.load(header, RingWord.SLAB_WRITE_POS)
      : (header[RingWord.SLAB_WRITE_POS] ?? 0);
    const byteLen = bytes.byteLength;
    const nextPos = slabPos + byteLen;
    if (nextPos > this.slabCapacity) {
      this._markSlabOverflow();
      return false;
    }

    if (byteLen > 0) {
      this.slab.set(bytes, slabPos);
    }
    if (this.isShared) {
      Atomics.store(header, RingWord.SLAB_WRITE_POS, nextPos >>> 0);
    } else {
      header[RingWord.SLAB_WRITE_POS] = nextPos >>> 0;
    }

    const slotBase = (writeIdx & this.mask) * SAB_RING_SLOT_WORDS;
    const slots = this.slots;
    slots[slotBase] = packWord0(opcode, extraFlags | CMD_FLAG_SLAB_PAYLOAD, propId);
    slots[slotBase + 1] = nodeId >>> 0;
    slots[slotBase + 2] = slabPos >>> 0;
    slots[slotBase + 3] = byteLen >>> 0;

    const nextWrite = (writeIdx + 1) >>> 0;
    if (this.isShared) {
      Atomics.store(header, RingWord.WRITE_IDX, nextWrite);
    } else {
      header[RingWord.WRITE_IDX] = nextWrite;
    }
    return true;
  }

  private _markSlabOverflow(): void {
    const header = this.header;
    if (this.isShared) {
      Atomics.add(header, RingWord.DROPPED_COUNT, 1);
      Atomics.or(header, RingWord.FLAGS, RING_FLAG_OVERFLOW | RING_FLAG_SLAB_OVERFLOW);
    } else {
      header[RingWord.DROPPED_COUNT] = ((header[RingWord.DROPPED_COUNT] ?? 0) + 1) >>> 0;
      header[RingWord.FLAGS] =
        ((header[RingWord.FLAGS] ?? 0) | RING_FLAG_OVERFLOW | RING_FLAG_SLAB_OVERFLOW) >>> 0;
    }
  }
}

/* ============================================================================
 * N-API Transport Adapter
 * ============================================================================ */

export function getNativeStandardKernelAddon(): NativeStandardKernelAddon | null {
  const g = globalThis as Record<string, unknown>;
  const candidate = (g['__nsExperimentNativeKernel'] ?? g['__ns_kernel_napi']) as
    | NativeStandardKernelAddon
    | undefined;
  if (
    candidate &&
    typeof candidate === 'object' &&
    typeof candidate.ns_kernel_flush === 'function' &&
    typeof candidate.ns_kernel_destroy === 'function' &&
    (typeof candidate.ns_kernel_create_ui === 'function' ||
      typeof candidate.ns_kernel_create === 'function')
  ) {
    return candidate;
  }
  return null;
}

export class NapiStandardSabTransport implements StandardSabFlushTransport {
  private readonly addon: NativeStandardKernelAddon;
  private handle: unknown;
  private readonly rectScratch = new Float32Array(4);
  private destroyed = false;

  constructor(addon: NativeStandardKernelAddon, attachToUiRoot = true) {
    this.addon = addon;
    if (attachToUiRoot) {
      this.handle =
        typeof addon.ns_kernel_create_ui === 'function'
          ? addon.ns_kernel_create_ui()
          : addon.ns_kernel_create?.(true);
    } else {
      this.handle = addon.ns_kernel_create?.(false);
    }
  }

  flush(ringBytes: Uint8Array): number {
    if (this.destroyed || this.handle == null) {
      return 0;
    }
    return this.addon.ns_kernel_flush(this.handle, ringBytes);
  }

  getRect(nodeId: number): CompatRect | null {
    if (this.destroyed || this.handle == null || typeof this.addon.ns_kernel_get_rect !== 'function') {
      return null;
    }
    const res = this.addon.ns_kernel_get_rect(this.handle, nodeId, this.rectScratch);
    if (res instanceof Float32Array) {
      return {
        x: res[0] ?? 0,
        y: res[1] ?? 0,
        width: res[2] ?? 0,
        height: res[3] ?? 0,
      };
    }
    return res ?? null;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    if (this.handle != null) {
      this.addon.ns_kernel_destroy(this.handle);
      this.handle = null;
    }
  }
}
