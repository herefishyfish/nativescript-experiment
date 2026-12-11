import {
  CommandFlag,
  RING_HEADER_BYTES,
  RING_HEADER_WORDS,
  RING_MAGIC,
  RING_SLOT_BYTES,
  RING_SLOT_WORDS,
  RING_VERSION,
  RingFlag,
  RingHeaderWord,
  packCommandWord0,
  toNodeId,
  unpackFlags,
  unpackOpcode,
  unpackPropId,
  type NodeId,
} from './abi.js';

export const DEFAULT_RING_CAPACITY = 4096;
export const DEFAULT_SLAB_CAPACITY = 64 * 1024;

export interface CommandRingOptions {
  /** Number of 16-byte command slots. Must be a power of two >= 2. Default: 4096. */
  capacity?: number;
  /** Size in bytes of the trailing UTF-8 / binary data slab. Default: 65536. */
  slabCapacity?: number;
}

export interface DecodedCommand {
  readonly opcode: number;
  readonly flags: number;
  readonly propId: number;
  readonly nodeId: NodeId;
  readonly arg0: number;
  readonly arg1: number;
  readonly slabBytes?: Uint8Array;
}

const sharedEncoder = new TextEncoder();
const sharedDecoder = new TextDecoder('utf-8');
let encodeScratch = new Uint8Array(1024);

function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n >= 2 && (n & (n - 1)) === 0;
}

export function calculateRingBufferByteLength(
  capacity: number = DEFAULT_RING_CAPACITY,
  slabCapacity: number = DEFAULT_SLAB_CAPACITY,
): number {
  if (!isPowerOfTwo(capacity)) {
    throw new RangeError(`Ring capacity must be a power of two >= 2, received ${capacity}`);
  }
  if (!Number.isInteger(slabCapacity) || slabCapacity < 0) {
    throw new RangeError(`Slab capacity must be a non-negative integer, received ${slabCapacity}`);
  }
  return RING_HEADER_BYTES + capacity * RING_SLOT_BYTES + slabCapacity;
}

/**
 * Safely decode UTF-8 bytes that may be backed by a `SharedArrayBuffer`.
 * Per the WHATWG Encoding spec, `TextDecoder.decode()` rejects SAB-backed views.
 */
export function decodeSlabUtf8(bytes: Uint8Array): string {
  if (bytes.byteLength === 0) {
    return '';
  }
  if (typeof SharedArrayBuffer !== 'undefined' && bytes.buffer instanceof SharedArrayBuffer) {
    return sharedDecoder.decode(bytes.slice());
  }
  return sharedDecoder.decode(bytes);
}

/**
 * Lock-free SPSC command ring producer over a `SharedArrayBuffer`.
 *
 * Layout (little-endian):
 * - `[0..63]`      : 16 x uint32 header (`RingHeaderWord`)
 * - `[64..slab-1]` : `capacity` x 16-byte slots (`4 x uint32`)
 * - `[slab..end]`  : `slabCapacity` bytes trailing UTF-8 / binary slab
 */
export class CommandRingBuffer {
  readonly buffer: SharedArrayBuffer;
  readonly bytes: Uint8Array;
  readonly header: Uint32Array;
  readonly slots: Uint32Array;
  readonly slab: Uint8Array;
  readonly capacity: number;
  readonly mask: number;
  readonly slabOffset: number;
  readonly slabCapacity: number;

  private constructor(
    buffer: SharedArrayBuffer,
    capacity: number,
    slabOffset: number,
    slabCapacity: number,
  ) {
    this.buffer = buffer;
    this.bytes = new Uint8Array(buffer);
    this.capacity = capacity;
    this.mask = capacity - 1;
    this.slabOffset = slabOffset;
    this.slabCapacity = slabCapacity;
    this.header = new Uint32Array(buffer, 0, RING_HEADER_WORDS);
    this.slots = new Uint32Array(buffer, RING_HEADER_BYTES, capacity * RING_SLOT_WORDS);
    this.slab = new Uint8Array(buffer, slabOffset, slabCapacity);
  }

  /** Allocate and initialize a fresh `SharedArrayBuffer`-backed command ring. */
  static create(options: CommandRingOptions = {}): CommandRingBuffer {
    const capacity = options.capacity ?? DEFAULT_RING_CAPACITY;
    const slabCapacity = options.slabCapacity ?? DEFAULT_SLAB_CAPACITY;
    const totalBytes = calculateRingBufferByteLength(capacity, slabCapacity);
    const buffer = new SharedArrayBuffer(totalBytes);
    const slabOffset = RING_HEADER_BYTES + capacity * RING_SLOT_BYTES;

    const header = new Uint32Array(buffer, 0, RING_HEADER_WORDS);
    header[RingHeaderWord.MAGIC] = RING_MAGIC;
    header[RingHeaderWord.VERSION] = RING_VERSION;
    header[RingHeaderWord.CAPACITY] = capacity >>> 0;
    header[RingHeaderWord.SLOT_BYTES] = RING_SLOT_BYTES;
    Atomics.store(header, RingHeaderWord.WRITE_IDX, 0);
    Atomics.store(header, RingHeaderWord.READ_IDX, 0);
    Atomics.store(header, RingHeaderWord.DROPPED_COUNT, 0);
    Atomics.store(header, RingHeaderWord.FLAGS, RingFlag.NONE);
    header[RingHeaderWord.SLAB_OFFSET] = slabOffset >>> 0;
    header[RingHeaderWord.SLAB_CAPACITY] = slabCapacity >>> 0;
    Atomics.store(header, RingHeaderWord.SLAB_WRITE_POS, 0);
    Atomics.store(header, RingHeaderWord.SLAB_RESET_EPOCH, 0);

    return new CommandRingBuffer(buffer, capacity, slabOffset, slabCapacity);
  }

  /** Attach to an existing `SharedArrayBuffer` (e.g. inside a Worker thread). */
  static attach(buffer: SharedArrayBuffer): CommandRingBuffer {
    if (buffer.byteLength < RING_HEADER_BYTES) {
      throw new RangeError(`SharedArrayBuffer too small for ring header (${buffer.byteLength} bytes)`);
    }
    const header = new Uint32Array(buffer, 0, RING_HEADER_WORDS);
    const magic = header[RingHeaderWord.MAGIC] ?? 0;
    if (magic !== RING_MAGIC) {
      throw new Error(`Invalid ring magic: expected 0x${RING_MAGIC.toString(16)}, got 0x${magic.toString(16)}`);
    }
    const version = header[RingHeaderWord.VERSION] ?? 0;
    if (version !== RING_VERSION) {
      throw new Error(`Unsupported ring version: expected ${RING_VERSION}, got ${version}`);
    }
    const capacity = header[RingHeaderWord.CAPACITY] ?? 0;
    if (!isPowerOfTwo(capacity)) {
      throw new Error(`Invalid ring capacity in header: ${capacity}`);
    }
    const slotBytes = header[RingHeaderWord.SLOT_BYTES] ?? 0;
    if (slotBytes !== RING_SLOT_BYTES) {
      throw new Error(`Invalid slot_bytes in header: expected ${RING_SLOT_BYTES}, got ${slotBytes}`);
    }
    const slabOffset = header[RingHeaderWord.SLAB_OFFSET] ?? 0;
    const slabCapacity = header[RingHeaderWord.SLAB_CAPACITY] ?? 0;
    const minSlabOffset = RING_HEADER_BYTES + capacity * RING_SLOT_BYTES;
    if (slabOffset < minSlabOffset || slabOffset + slabCapacity > buffer.byteLength) {
      throw new RangeError(
        `Ring slab bounds [${slabOffset}, ${slabOffset + slabCapacity}) exceed buffer length ${buffer.byteLength}`,
      );
    }

    return new CommandRingBuffer(buffer, capacity, slabOffset, slabCapacity);
  }

  get available(): number {
    const writeIdx = Atomics.load(this.header, RingHeaderWord.WRITE_IDX);
    const readIdx = Atomics.load(this.header, RingHeaderWord.READ_IDX);
    return (writeIdx - readIdx) >>> 0;
  }

  get isEmpty(): boolean {
    return this.available === 0;
  }

  get isFull(): boolean {
    return this.available >= this.capacity;
  }

  get droppedCount(): number {
    return Atomics.load(this.header, RingHeaderWord.DROPPED_COUNT);
  }

  get flags(): number {
    return Atomics.load(this.header, RingHeaderWord.FLAGS);
  }

  get slabUsed(): number {
    return Atomics.load(this.header, RingHeaderWord.SLAB_WRITE_POS);
  }

  get slabResetEpoch(): number {
    return Atomics.load(this.header, RingHeaderWord.SLAB_RESET_EPOCH);
  }

  /**
   * Push a single 16-byte command slot lock-free.
   * Returns `false` and increments `dropped_count` if the ring is full.
   */
  push(
    opcode: number,
    nodeId: NodeId | number,
    arg0: number = 0,
    arg1: number = 0,
    propId: number = 0,
    flags: number = CommandFlag.NONE,
  ): boolean {
    const writeIdx = Atomics.load(this.header, RingHeaderWord.WRITE_IDX);
    const readIdx = Atomics.load(this.header, RingHeaderWord.READ_IDX);
    if (((writeIdx - readIdx) >>> 0) >= this.capacity) {
      Atomics.add(this.header, RingHeaderWord.DROPPED_COUNT, 1);
      Atomics.or(this.header, RingHeaderWord.FLAGS, RingFlag.OVERFLOW);
      return false;
    }

    const slotBase = (writeIdx & this.mask) * RING_SLOT_WORDS;
    this.slots[slotBase] = packCommandWord0(opcode, flags, propId);
    this.slots[slotBase + 1] = nodeId >>> 0;
    this.slots[slotBase + 2] = arg0 >>> 0;
    this.slots[slotBase + 3] = arg1 >>> 0;

    // Publish with release barrier via Atomics.store
    Atomics.store(this.header, RingHeaderWord.WRITE_IDX, (writeIdx + 1) >>> 0);
    return true;
  }

  /**
   * Zero-copy UTF-8 string write into the SAB slab via `TextEncoder.encodeInto`,
   * paired with a command slot carrying `CommandFlag.SLAB_PAYLOAD`,
   * `arg0 = slabOffset`, `arg1 = byteLength`.
   */
  pushString(
    opcode: number,
    nodeId: NodeId | number,
    propId: number,
    value: string,
    extraFlags: number = CommandFlag.NONE,
  ): boolean {
    // Check ring slot availability first so we never allocate slab space for a dropped slot.
    const writeIdx = Atomics.load(this.header, RingHeaderWord.WRITE_IDX);
    const readIdx = Atomics.load(this.header, RingHeaderWord.READ_IDX);
    if (((writeIdx - readIdx) >>> 0) >= this.capacity) {
      Atomics.add(this.header, RingHeaderWord.DROPPED_COUNT, 1);
      Atomics.or(this.header, RingHeaderWord.FLAGS, RingFlag.OVERFLOW);
      return false;
    }

    const slabPos = Atomics.load(this.header, RingHeaderWord.SLAB_WRITE_POS);
    const remaining = this.slabCapacity - slabPos;

    let writtenBytes = 0;
    if (value.length > 0) {
      const targetView = this.slab.subarray(slabPos);
      // Fast path: encode directly into SAB slab via TextEncoder.encodeInto.
      // Fallback: if a runtime rejects SAB-backed Uint8Array in encodeInto, use reusable scratch.
      let encodedDirect = false;
      try {
        const res = sharedEncoder.encodeInto(value, targetView);
        if (res.read < value.length) {
          Atomics.add(this.header, RingHeaderWord.DROPPED_COUNT, 1);
          Atomics.or(this.header, RingHeaderWord.FLAGS, RingFlag.OVERFLOW | RingFlag.SLAB_OVERFLOW);
          return false;
        }
        writtenBytes = res.written;
        encodedDirect = true;
      } catch {
        encodedDirect = false;
      }

      if (!encodedDirect) {
        const worstCaseBytes = value.length * 3;
        if (encodeScratch.byteLength < worstCaseBytes) {
          encodeScratch = new Uint8Array(Math.max(worstCaseBytes, encodeScratch.byteLength * 2));
        }
        const res = sharedEncoder.encodeInto(value, encodeScratch);
        if (res.written > remaining) {
          Atomics.add(this.header, RingHeaderWord.DROPPED_COUNT, 1);
          Atomics.or(this.header, RingHeaderWord.FLAGS, RingFlag.OVERFLOW | RingFlag.SLAB_OVERFLOW);
          return false;
        }
        targetView.set(encodeScratch.subarray(0, res.written), 0);
        writtenBytes = res.written;
      }
    }

    Atomics.store(this.header, RingHeaderWord.SLAB_WRITE_POS, (slabPos + writtenBytes) >>> 0);

    const slotBase = (writeIdx & this.mask) * RING_SLOT_WORDS;
    this.slots[slotBase] = packCommandWord0(opcode, extraFlags | CommandFlag.SLAB_PAYLOAD, propId);
    this.slots[slotBase + 1] = nodeId >>> 0;
    this.slots[slotBase + 2] = slabPos >>> 0;
    this.slots[slotBase + 3] = writtenBytes >>> 0;

    Atomics.store(this.header, RingHeaderWord.WRITE_IDX, (writeIdx + 1) >>> 0);
    return true;
  }

  /** Write raw bytes into the trailing SAB slab and push a command slot referencing them. */
  pushBytes(
    opcode: number,
    nodeId: NodeId | number,
    propId: number,
    bytes: Uint8Array,
    extraFlags: number = CommandFlag.NONE,
  ): boolean {
    const writeIdx = Atomics.load(this.header, RingHeaderWord.WRITE_IDX);
    const readIdx = Atomics.load(this.header, RingHeaderWord.READ_IDX);
    if (((writeIdx - readIdx) >>> 0) >= this.capacity) {
      Atomics.add(this.header, RingHeaderWord.DROPPED_COUNT, 1);
      Atomics.or(this.header, RingHeaderWord.FLAGS, RingFlag.OVERFLOW);
      return false;
    }

    const slabPos = Atomics.load(this.header, RingHeaderWord.SLAB_WRITE_POS);
    const len = bytes.byteLength;
    if (slabPos + len > this.slabCapacity) {
      Atomics.add(this.header, RingHeaderWord.DROPPED_COUNT, 1);
      Atomics.or(this.header, RingHeaderWord.FLAGS, RingFlag.OVERFLOW | RingFlag.SLAB_OVERFLOW);
      return false;
    }

    if (len > 0) {
      this.slab.set(bytes, slabPos);
    }
    Atomics.store(this.header, RingHeaderWord.SLAB_WRITE_POS, (slabPos + len) >>> 0);

    const slotBase = (writeIdx & this.mask) * RING_SLOT_WORDS;
    this.slots[slotBase] = packCommandWord0(opcode, extraFlags | CommandFlag.SLAB_PAYLOAD, propId);
    this.slots[slotBase + 1] = nodeId >>> 0;
    this.slots[slotBase + 2] = slabPos >>> 0;
    this.slots[slotBase + 3] = len >>> 0;

    Atomics.store(this.header, RingHeaderWord.WRITE_IDX, (writeIdx + 1) >>> 0);
    return true;
  }
}

/**
 * Lock-free SPSC consumer/drainer for a `CommandRingBuffer` `SharedArrayBuffer`.
 */
export class CommandRingReader {
  private readonly ring: CommandRingBuffer;

  private constructor(ring: CommandRingBuffer) {
    this.ring = ring;
  }

  static attach(bufferOrRing: SharedArrayBuffer | CommandRingBuffer): CommandRingReader {
    const ring =
      bufferOrRing instanceof CommandRingBuffer
        ? bufferOrRing
        : CommandRingBuffer.attach(bufferOrRing);
    return new CommandRingReader(ring);
  }

  get available(): number {
    return this.ring.available;
  }

  /**
   * Drain all currently published commands in FIFO order.
   * Zero-copy slices of the slab are passed to `visitor` for `CommandFlag.SLAB_PAYLOAD` commands.
   * When the ring drains empty, the slab write cursor resets to 0 and `slab_reset_epoch` increments.
   */
  drain(visitor: (cmd: DecodedCommand) => void): number {
    const { header, slots, slab, mask, slabCapacity } = this.ring;
    let readIdx = Atomics.load(header, RingHeaderWord.READ_IDX);
    const writeIdx = Atomics.load(header, RingHeaderWord.WRITE_IDX);

    let drained = 0;
    while (readIdx !== writeIdx) {
      const slotBase = (readIdx & mask) * RING_SLOT_WORDS;
      const word0 = slots[slotBase] ?? 0;
      const nodeId = toNodeId(slots[slotBase + 1] ?? 0);
      const arg0 = slots[slotBase + 2] ?? 0;
      const arg1 = slots[slotBase + 3] ?? 0;

      const opcode = unpackOpcode(word0);
      const flags = unpackFlags(word0);
      const propId = unpackPropId(word0);

      if ((flags & CommandFlag.SLAB_PAYLOAD) !== 0) {
        const end = arg0 + arg1;
        const slabBytes =
          arg0 <= slabCapacity && end <= slabCapacity
            ? slab.subarray(arg0, end)
            : slab.subarray(0, 0);
        visitor({ opcode, flags, propId, nodeId, arg0, arg1, slabBytes });
      } else {
        visitor({ opcode, flags, propId, nodeId, arg0, arg1 });
      }

      readIdx = (readIdx + 1) >>> 0;
      drained++;
    }

    if (drained > 0) {
      Atomics.store(header, RingHeaderWord.READ_IDX, readIdx);
      // CAS-reset the data slab once the consumer catches up to the producer and slab is non-empty.
      if (Atomics.load(header, RingHeaderWord.WRITE_IDX) === readIdx) {
        const slabPos = Atomics.load(header, RingHeaderWord.SLAB_WRITE_POS);
        if (
          slabPos > 0 &&
          Atomics.compareExchange(header, RingHeaderWord.SLAB_WRITE_POS, slabPos, 0) === slabPos
        ) {
          Atomics.add(header, RingHeaderWord.SLAB_RESET_EPOCH, 1);
        }
      }
    }

    return drained;
  }
}
