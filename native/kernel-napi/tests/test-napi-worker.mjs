import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const RING_MAGIC = 0x4e534b31;
const RING_VERSION = 1;
const RING_HEADER_BYTES = 64;
const RING_SLOT_BYTES = 16;

const HDR = {
  MAGIC: 0,
  VERSION: 1,
  CAPACITY: 2,
  SLOT_BYTES: 3,
  WRITE_IDX: 4,
  READ_IDX: 8,
  DROPPED_COUNT: 9,
  FLAGS: 10,
  SLAB_OFFSET: 12,
  SLAB_CAPACITY: 13,
  SLAB_WRITE_POS: 14,
  SLAB_RESET_EPOCH: 15,
};

const OP = {
  CREATE_NODE: 0x01,
  APPEND_CHILD: 0x03,
  SET_ROOT: 0x06,
  COMPUTE_LAYOUT: 0x08,
  LAYOUT_SET_F32: 0x20,
  LAYOUT_SET_I32: 0x21,
  LAYOUT_SET_EDGES_F32: 0x22,
  HOST_SET_BG_COLOR: 0x60,
  WIDGET_VIEW: 0xa0,
  WIDGET_TEXT: 0xa1,
  WIDGET_IMAGE: 0xa2,
};

const STYLE_PROP = {
  FLEX_DIRECTION: 2,
  WIDTH: 10,
  HEIGHT: 11,
  GAP: 19,
  PADDING: 31,
};

const CMD_FLAG_SLAB_PAYLOAD = 0x01;

const f32Buf = new ArrayBuffer(4);
const f32View = new Float32Array(f32Buf);
const u32View = new Uint32Array(f32Buf);
function f32Bits(value) {
  f32View[0] = value;
  return u32View[0];
}

function packWord0(opcode, flags = 0, propId = 0) {
  return ((opcode & 0xff) | ((flags & 0xff) << 8) | ((propId & 0xffff) << 16)) >>> 0;
}

function pushSlot(header, slots, capacity, opcode, nodeId, arg0 = 0, arg1 = 0, propId = 0, flags = 0) {
  const mask = capacity - 1;
  const w = Atomics.load(header, HDR.WRITE_IDX) >>> 0;
  const r = Atomics.load(header, HDR.READ_IDX) >>> 0;
  if (((w - r) >>> 0) >= capacity) {
    throw new Error('Command ring full in worker');
  }
  const base = (w & mask) * 4;
  slots[base + 0] = packWord0(opcode, flags, propId);
  slots[base + 1] = nodeId >>> 0;
  slots[base + 2] = arg0 >>> 0;
  slots[base + 3] = arg1 >>> 0;
  Atomics.store(header, HDR.WRITE_IDX, (w + 1) >>> 0);
}

function pushSlabString(header, slots, slab, capacity, slabCapacity, opcode, nodeId, propId, text) {
  const encoder = new TextEncoder();
  const encoded = encoder.encode(text);
  const pos = Atomics.load(header, HDR.SLAB_WRITE_POS) >>> 0;
  if (pos + encoded.byteLength > slabCapacity) {
    throw new Error('Slab full in worker');
  }
  slab.set(encoded, pos);
  Atomics.store(header, HDR.SLAB_WRITE_POS, (pos + encoded.byteLength) >>> 0);
  pushSlot(
    header,
    slots,
    capacity,
    opcode,
    nodeId,
    pos,
    encoded.byteLength,
    propId,
    CMD_FLAG_SLAB_PAYLOAD,
  );
}

if (!isMainThread) {
  // Off-thread Worker mutating the SharedArrayBuffer directly with Atomics
  const { sab } = workerData;
  const header = new Uint32Array(sab, 0, 16);
  const capacity = header[HDR.CAPACITY];
  const slots = new Uint32Array(sab, RING_HEADER_BYTES, capacity * 4);
  const slabOffset = header[HDR.SLAB_OFFSET];
  const slabCapacity = header[HDR.SLAB_CAPACITY];
  const slab = new Uint8Array(sab, slabOffset, slabCapacity);

  // Build View(1) -> [Text(2), Image(3)] with styles, bg color, and UTF-8 slab strings
  pushSlot(header, slots, capacity, OP.CREATE_NODE, 1, OP.WIDGET_VIEW, 0);
  pushSlot(header, slots, capacity, OP.CREATE_NODE, 2, OP.WIDGET_TEXT, 0);
  pushSlot(header, slots, capacity, OP.CREATE_NODE, 3, OP.WIDGET_IMAGE, 0);
  pushSlot(header, slots, capacity, OP.SET_ROOT, 1);
  pushSlot(header, slots, capacity, OP.APPEND_CHILD, 1, 2);
  pushSlot(header, slots, capacity, OP.APPEND_CHILD, 1, 3);

  // Column layout: root 320x480, padding=16, gap=12; text 200x40; image 120x80
  pushSlot(header, slots, capacity, OP.LAYOUT_SET_I32, 1, 1, 0, STYLE_PROP.FLEX_DIRECTION);
  pushSlot(header, slots, capacity, OP.LAYOUT_SET_F32, 1, f32Bits(320), 1, STYLE_PROP.WIDTH);
  pushSlot(header, slots, capacity, OP.LAYOUT_SET_F32, 1, f32Bits(480), 1, STYLE_PROP.HEIGHT);
  pushSlot(header, slots, capacity, OP.LAYOUT_SET_F32, 1, f32Bits(12), 1, STYLE_PROP.GAP);
  pushSlot(header, slots, capacity, OP.LAYOUT_SET_EDGES_F32, 1, f32Bits(16), 0x0f, STYLE_PROP.PADDING);
  pushSlot(header, slots, capacity, OP.LAYOUT_SET_F32, 2, f32Bits(200), 1, STYLE_PROP.WIDTH);
  pushSlot(header, slots, capacity, OP.LAYOUT_SET_F32, 2, f32Bits(40), 1, STYLE_PROP.HEIGHT);
  pushSlot(header, slots, capacity, OP.LAYOUT_SET_F32, 3, f32Bits(120), 1, STYLE_PROP.WIDTH);
  pushSlot(header, slots, capacity, OP.LAYOUT_SET_F32, 3, f32Bits(80), 1, STYLE_PROP.HEIGHT);

  // Host background color
  pushSlot(header, slots, capacity, OP.HOST_SET_BG_COLOR, 1, 0x1e293bff);

  // UTF-8 slab strings (including multi-byte emoji)
  pushSlabString(
    header,
    slots,
    slab,
    capacity,
    slabCapacity,
    OP.WIDGET_TEXT,
    2,
    1,
    'Hello from Worker -> C11 N-API 🚀',
  );
  pushSlabString(
    header,
    slots,
    slab,
    capacity,
    slabCapacity,
    OP.WIDGET_IMAGE,
    3,
    1,
    'res://ns_experiment_logo.png',
  );

  // Compute layout in C11
  pushSlot(header, slots, capacity, OP.COMPUTE_LAYOUT, 1, f32Bits(320), f32Bits(480));

  parentPort.postMessage({ pushed: 19 });
} else {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const explicitAddonPath = process.argv[2];
  const candidates = [
    explicitAddonPath,
    resolve(__dirname, '../build/Debug/ns_kernel_napi.node'),
    resolve(__dirname, '../build/Release/ns_kernel_napi.node'),
    resolve(__dirname, '../build/ns_kernel_napi.node'),
  ].filter(Boolean);

  const addonPath = candidates.find((p) => existsSync(p));
  if (!addonPath) {
    throw new Error(`Compiled ns_kernel_napi.node not found. Checked:\n${candidates.join('\n')}`);
  }

  const require = createRequire(import.meta.url);
  const addon = require(addonPath);

  const capacity = 64;
  const slabCapacity = 4096;
  const totalBytes = RING_HEADER_BYTES + capacity * RING_SLOT_BYTES + slabCapacity;

  function createSabRing() {
    const sab = new SharedArrayBuffer(totalBytes);
    const header = new Uint32Array(sab, 0, 16);
    header[HDR.MAGIC] = RING_MAGIC;
    header[HDR.VERSION] = RING_VERSION;
    header[HDR.CAPACITY] = capacity;
    header[HDR.SLOT_BYTES] = RING_SLOT_BYTES;
    header[HDR.SLAB_OFFSET] = RING_HEADER_BYTES + capacity * RING_SLOT_BYTES;
    header[HDR.SLAB_CAPACITY] = slabCapacity;
    return { sab, header, bytes: new Uint8Array(sab) };
  }

  async function runWorkerBatch(sab) {
    return new Promise((resolvePromise, rejectPromise) => {
      const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { sab } });
      worker.once('message', resolvePromise);
      worker.once('error', rejectPromise);
      worker.once('exit', (code) => {
        if (code !== 0) {
          rejectPromise(new Error(`Worker exited with non-zero code ${code}`));
        }
      });
    });
  }

  let passed = 0;

  // Test 1: Minimal zero-layout / zero-host / zero-widget C11 flush from Worker SAB
  {
    const { sab, header, bytes } = createSabRing();
    const handle = addon.ns_kernel_create();
    const { pushed } = await runWorkerBatch(sab);
    assert.equal(pushed, 19);

    const drained = addon.ns_kernel_flush(handle, bytes);
    assert.equal(drained, 19);
    assert.equal(Atomics.load(header, HDR.READ_IDX), 19);
    assert.equal(Atomics.load(header, HDR.SLAB_WRITE_POS), 0);
    assert.equal(Atomics.load(header, HDR.SLAB_RESET_EPOCH), 1);

    const stats = addon.ns_kernel_inspect(handle);
    assert.equal(stats.liveNodeCount, 3);
    assert.equal(stats.rootId, 1);

    const rect = addon.ns_kernel_get_rect(handle, 1);
    assert.deepEqual(rect, { x: 0, y: 0, width: 0, height: 0 });

    addon.ns_kernel_destroy(handle);
    passed++;
    console.log('[PASS] test_napi_zero_vtable_worker_sab_flush');
  }

  // Test 2: Full C11 layout + host + widget UTF-8 slab delivery from Worker SAB
  {
    const { sab, header, bytes } = createSabRing();
    const handle = addon.ns_kernel_create();
    addon.ns_kernel_attach_test_vtables(handle);

    const { pushed } = await runWorkerBatch(sab);
    assert.equal(pushed, 19);
    assert.ok(Atomics.load(header, HDR.SLAB_WRITE_POS) > 0);

    const drained = addon.ns_kernel_flush(handle, bytes);
    assert.equal(drained, 19);
    assert.equal(Atomics.load(header, HDR.READ_IDX), 19);
    assert.equal(Atomics.load(header, HDR.SLAB_WRITE_POS), 0);
    assert.equal(Atomics.load(header, HDR.SLAB_RESET_EPOCH), 1);

    const stats = addon.ns_kernel_inspect(handle);
    assert.equal(stats.abiVersion, 0x000100);
    assert.equal(stats.liveNodeCount, 3);
    assert.equal(stats.rootId, 1);
    assert.equal(stats.layoutComputeCount, 1);
    assert.equal(stats.hostApplyFrameCount, 3);
    assert.equal(stats.hostDispatchCount, 1);
    assert.equal(stats.widgetDispatchCount, 2);
    assert.equal(stats.lastBgColor, 0x1e293bff);

    // Verify tree topology & UTF-8 slab strings captured zero-copy in C11
    const rootInfo = addon.ns_kernel_get_node_info(handle, 1);
    const textInfo = addon.ns_kernel_get_node_info(handle, 2);
    const imgInfo = addon.ns_kernel_get_node_info(handle, 3);
    assert.equal(rootInfo.exists, true);
    assert.equal(rootInfo.childCount, 2);
    assert.equal(rootInfo.firstChild, 2);
    assert.equal(rootInfo.lastChild, 3);
    assert.equal(textInfo.parent, 1);
    assert.equal(textInfo.nextSibling, 3);
    assert.equal(textInfo.widgetOpcode, OP.WIDGET_TEXT);
    assert.equal(textInfo.text, 'Hello from Worker -> C11 N-API 🚀');
    assert.equal(imgInfo.widgetOpcode, OP.WIDGET_IMAGE);
    assert.equal(imgInfo.imageSrc, 'res://ns_experiment_logo.png');

    // Verify computed C11 rects (object API + zero-alloc Float32Array fast path)
    assert.deepEqual(addon.ns_kernel_get_rect(handle, 1), {
      x: 0,
      y: 0,
      width: 320,
      height: 480,
    });
    assert.deepEqual(addon.ns_kernel_get_rect(handle, 2), {
      x: 16,
      y: 16,
      width: 200,
      height: 40,
    });

    const outF32 = new Float32Array(4);
    const returned = addon.ns_kernel_get_rect(handle, 3, outF32);
    assert.equal(returned, outF32);
    // y = padding(16) + textHeight(40) + gap(12) = 68
    assert.deepEqual(Array.from(outF32), [16, 68, 120, 80]);

    // Second flush on empty ring drains 0 and does not bump slab_reset_epoch
    assert.equal(addon.ns_kernel_flush(handle, bytes), 0);
    assert.equal(Atomics.load(header, HDR.SLAB_RESET_EPOCH), 1);

    addon.ns_kernel_destroy(handle);
    passed++;
    console.log('[PASS] test_napi_worker_sab_layout_and_utf8_slab');
  }

  // Test 3: Multi-round Worker ring wrap-around & repeated slab epoch resets
  {
    const smallCap = 32; // 19 commands * 2 rounds = 38 > 32 -> forces ring wrap-around!
    const smallSlabCap = 256;
    const sab = new SharedArrayBuffer(
      RING_HEADER_BYTES + smallCap * RING_SLOT_BYTES + smallSlabCap,
    );
    const header = new Uint32Array(sab, 0, 16);
    header[HDR.MAGIC] = RING_MAGIC;
    header[HDR.VERSION] = RING_VERSION;
    header[HDR.CAPACITY] = smallCap;
    header[HDR.SLOT_BYTES] = RING_SLOT_BYTES;
    header[HDR.SLAB_OFFSET] = RING_HEADER_BYTES + smallCap * RING_SLOT_BYTES;
    header[HDR.SLAB_CAPACITY] = smallSlabCap;
    const bytes = new Uint8Array(sab);

    const handle = addon.ns_kernel_create();
    addon.ns_kernel_attach_test_vtables(handle);

    for (let round = 1; round <= 3; round++) {
      await runWorkerBatch(sab);
      const drained = addon.ns_kernel_flush(handle, bytes);
      assert.equal(drained, 19);
      assert.equal(Atomics.load(header, HDR.READ_IDX), 19 * round);
      assert.equal(Atomics.load(header, HDR.SLAB_WRITE_POS), 0);
      assert.equal(Atomics.load(header, HDR.SLAB_RESET_EPOCH), round);
    }

    const stats = addon.ns_kernel_inspect(handle);
    assert.equal(stats.layoutComputeCount, 3);
    assert.equal(stats.widgetDispatchCount, 6);

    addon.ns_kernel_destroy(handle);
    passed++;
    console.log('[PASS] test_napi_worker_multi_round_wraparound_and_slab_reset');
  }

  console.log(`NS_TEST_SUMMARY passed=${passed} failed=0`);
}
