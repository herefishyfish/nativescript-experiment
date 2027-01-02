import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  A11yProp,
  A11yRole,
  AlignItems,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
  AnimTrackProp,
  EdgeMask,
  FlexDirection,
  StyleProp,
  WidgetOpcode,
} from '@ns-experiment/kernel';
import {
  GESTURE_TYPE_IDS,
  createDesktopPlatformDriver,
  createKernelHostRuntime,
  enableGestureRecognizer,
} from '@ns-experiment/host';
import type { DesktopTreeNodeDump } from '@ns-experiment/host/desktop';
import {
  WindowsSwipeDirection,
  WindowsTextProp,
  WindowsWidgetOpcode,
  createWindowsDesktopRuntime,
} from '../src/index.js';

const describeWin = process.platform === 'win32' ? describe : describe.skip;

function makeSolidPng(width: number, height: number, r: number, g: number, b: number, a = 255): Buffer {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 4, 'ascii');
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const px = row + 1 + x * 4;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = a;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeSimpleNsa1(animId: number, durationMs: number, toTranslateX: number): Uint8Array {
  const buf = new ArrayBuffer(64 + 8 + 2 * 16);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x4e534131, true);
  dv.setUint32(4, 1, true);
  dv.setUint32(8, animId >>> 0, true);
  dv.setUint32(12, AnimKind.TIMING, true);
  dv.setUint32(16, AnimFlag.FILL_FORWARDS, true);
  dv.setFloat32(20, durationMs, true);
  dv.setFloat32(24, 0, true);
  dv.setFloat32(28, 1, true);
  dv.setUint32(32, AnimCurveKind.LINEAR, true);
  dv.setUint32(56, 1, true);
  dv.setUint32(64, AnimTrackProp.TRANSLATE_X, true);
  dv.setUint32(68, 2, true);
  dv.setFloat32(72, 0, true);
  dv.setFloat32(76, 0, true);
  dv.setUint32(80, 0xffffffff, true);
  dv.setFloat32(88, 1, true);
  dv.setFloat32(92, toTranslateX, true);
  dv.setUint32(96, 0xffffffff, true);
  return new Uint8Array(buf);
}

describeWin('@ns-experiment/host-windows WinUI 3 parity, gestures, E2E introspection & telemetry', () => {
  it('supports dumpTreeJson(), 0xA8 gestures (pan/swipe/longPress/doubleTap), animatorDurationScale=0, and frame-time percentiles', () => {
    const desktop = createWindowsDesktopRuntime({
      title: 'WinUI 3 Parity E2E Test',
      width: 640,
      height: 400,
      darkMode: true,
      hidden: true,
    });
    const driver = createDesktopPlatformDriver(desktop, { ownsRuntime: true });
    const gestures: Array<{ nodeId: number; payload: Record<string, unknown> }> = [];
    const host = createKernelHostRuntime({
      driver,
      onNodeEvent(nodeId, eventName, event) {
        if (eventName === 'gesture' && event && typeof event === 'object' && 'text' in event) {
          gestures.push({
            nodeId: Number(nodeId),
            payload: JSON.parse(String((event as { text?: string }).text ?? '{}')),
          });
          return true;
        }
        return false;
      },
    });

    try {
      const k = host.kernel;
      const root = k.createNode(WidgetOpcode.VIEW);
      const pad = k.createNode(WidgetOpcode.VIEW);
      const title = k.createNode(WidgetOpcode.TEXT);
      const btn = k.createNode(WidgetOpcode.BUTTON);

      host.attachRoot(root);
      k.setHostBgColor(root, 0x111827ff);
      k.setStyleI32(root, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
      k.setStyleEdgesF32(root, StyleProp.PADDING, 16, EdgeMask.ALL);
      k.setStyleF32(root, StyleProp.GAP, 12);

      k.setStyleF32(pad, StyleProp.WIDTH, 280);
      k.setStyleF32(pad, StyleProp.HEIGHT, 140);
      k.setHostBgColor(pad, 0x1d4ed8ff);
      k.setHostA11yStr(pad, A11yProp.IDENTIFIER, 'gesture-pad');
      k.setHostA11yI32(pad, A11yProp.ROLE, A11yRole.BUTTON);
      enableGestureRecognizer(k, pad, GESTURE_TYPE_IDS.PAN);
      enableGestureRecognizer(k, pad, GESTURE_TYPE_IDS.SWIPE, WindowsSwipeDirection.ALL);
      enableGestureRecognizer(k, pad, GESTURE_TYPE_IDS.LONG_PRESS);
      enableGestureRecognizer(k, pad, GESTURE_TYPE_IDS.DOUBLE_TAP);

      k.setWidgetStringProp(title, WidgetOpcode.TEXT, 1, 'WinUI Introspection');
      k.setHostA11yStr(title, A11yProp.IDENTIFIER, 'hero-title');

      k.setStyleF32(btn, StyleProp.WIDTH, 140);
      k.setStyleF32(btn, StyleProp.HEIGHT, 36);
      k.setWidgetStringProp(btn, WidgetOpcode.BUTTON, 1, 'Action');
      k.setHostA11yStr(btn, A11yProp.IDENTIFIER, 'primary-btn');

      // Exercise upgraded CSS visual properties (border-style, cursor, radial-gradient, text-indent, box-shadow)
      k.applyCssBlock(
        pad,
        'border: 2px dashed #60a5fa; cursor: pointer; background-image: radial-gradient(circle, #3b82f6, #1e3a8a); box-shadow: 0 6px 16px rgba(0, 0, 0, 0.45);',
      );
      k.applyCssBlock(title, 'text-indent: 12px; letter-spacing: 1px; text-transform: uppercase;');

      k.appendChild(root, pad);
      k.appendChild(root, title);
      k.appendChild(root, btn);
      k.flush();

      // 1. Verify dumpTreeJson()
      const tree = JSON.parse(desktop.dumpTreeJson!()) as DesktopTreeNodeDump;
      expect(tree.nodeId).toBe(Number(root));
      expect(tree.visible).toBe(true);
      expect(tree.children).toHaveLength(3);
      const padNode = tree.children.find((c) => c.testId === 'gesture-pad');
      const titleNode = tree.children.find((c) => c.testId === 'hero-title');
      const btnNode = tree.children.find((c) => c.testId === 'primary-btn');
      expect(padNode).toBeDefined();
      expect(padNode!.className).toBe('Microsoft.UI.Xaml.Controls.Border');
      expect(padNode!.width).toBeCloseTo(280, 1);
      expect(padNode!.gestureMask).toBeGreaterThan(0);
      expect(titleNode!.text).toBe('WinUI Introspection');
      expect(titleNode!.className).toBe('Microsoft.UI.Xaml.Controls.TextBlock');
      expect(btnNode!.role).toBe('button');
      expect(btnNode!.text).toBe('Action');

      // 2. Verify 0xA8 gestures via synthetic drag, swipe, longPress, doubleTap
      const cx = padNode!.x + padNode!.width * 0.5;
      const cy = padNode!.y + padNode!.height * 0.5;

      desktop.simulateDrag!(cx - 40, cy, cx + 40, cy + 10, 6, 40);
      const panEvents = gestures.filter((g) => g.payload.name === 'pan' && g.nodeId === Number(pad));
      expect(panEvents.length).toBeGreaterThanOrEqual(3);
      expect(panEvents[0]!.payload.state).toBe(0); // BEGAN
      expect(panEvents[panEvents.length - 1]!.payload.state).toBe(2); // ENDED
      expect(Number(panEvents[panEvents.length - 1]!.payload.deltaX)).toBeCloseTo(80, 1);

      desktop.simulateSwipe!(cx - 50, cy, cx + 50, cy, 80);
      const swipeEvents = gestures.filter((g) => g.payload.name === 'swipe' && g.nodeId === Number(pad));
      expect(swipeEvents).toHaveLength(1);
      expect(swipeEvents[0]!.payload.direction).toBe(WindowsSwipeDirection.RIGHT);

      desktop.simulateLongPress!(cx, cy);
      const lpEvents = gestures.filter((g) => g.payload.name === 'longPress' && g.nodeId === Number(pad));
      expect(lpEvents).toHaveLength(1);

      desktop.simulatePointer!('down', cx, cy, 0);
      desktop.simulatePointer!('up', cx, cy, 0);
      desktop.simulatePointer!('down', cx, cy, 0);
      desktop.simulatePointer!('up', cx, cy, 0);
      const dtEvents = gestures.filter((g) => g.payload.name === 'doubleTap' && g.nodeId === Number(pad));
      expect(dtEvents).toHaveLength(1);

      // 3. Verify setAnimatorDurationScale(0) completes a 5000ms animation instantaneously
      desktop.setAnimatorDurationScale!(0);
      expect(desktop.getAnimatorDurationScale!()).toBe(0);
      k.submitHostAnimation(pad, AnimKind.TIMING, encodeSimpleNsa1(777, 5000, 96));
      k.flush();
      expect(desktop.getActiveAnimationCount!()).toBe(0);
      const vis = desktop.getNodeVisualState!(Number(pad));
      expect(vis!.translateX).toBeCloseTo(96, 1);

      // 4. Verify hardware-grade frame-time percentiles & flush stats
      for (let i = 0; i < 5; i++) desktop.render();
      const stats = desktop.getStats();
      expect(stats.totalFlushes).toBeGreaterThanOrEqual(1);
      expect(stats.lastFlushMs).toBeGreaterThanOrEqual(0);
      expect(stats.lastLayoutMs).toBeGreaterThanOrEqual(0);
      expect(stats.lastRenderMs).toBeGreaterThanOrEqual(0);
      expect(stats.p50FrameMs).toBeGreaterThanOrEqual(0);
      expect(stats.p95FrameMs).toBeGreaterThanOrEqual(stats.p50FrameMs);
      expect(stats.p99FrameMs).toBeGreaterThanOrEqual(stats.p95FrameMs);
      expect(stats.maxFrameMs).toBeGreaterThanOrEqual(stats.p99FrameMs);
      expect(stats.droppedFrames).toBeGreaterThanOrEqual(0);
    } finally {
      host.destroy();
    }
  });

  it('captures fast screenshots + burst frames with zero focus steal and fetches HTTP images into WIC in-memory cache', async () => {
    const pngBytes = makeSolidPng(16, 12, 37, 99, 235, 255);
    let requestCount = 0;
    const server = http.createServer((_req, res) => {
      requestCount++;
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': String(pngBytes.length) });
      res.end(pngBytes);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const imgUrl = `http://127.0.0.1:${port}/test-badge-${Date.now()}.png`;

    const desktop = createWindowsDesktopRuntime({
      title: 'WinUI 3 Fast Capture + HTTP Image Cache',
      width: 480,
      height: 320,
      darkMode: true,
      hidden: true,
    });
    const outDir = path.join(os.tmpdir(), `ns-win-burst-${Date.now()}`);
    mkdirSync(outDir, { recursive: true });

    try {
      const p = desktop.producer;
      const root = p.createNode(WindowsWidgetOpcode.FLEXBOX_LAYOUT);
      const img1 = p.createNode(WindowsWidgetOpcode.IMAGE);
      const lbl = p.createNode(WindowsWidgetOpcode.LABEL);
      p.setRoot(root);
      p.setStyleI32(root, StyleProp.ALIGN_ITEMS, AlignItems.FLEX_START);
      p.setHostBgColor(root, 0x18181bff);
      p.setWidgetStringProp(lbl, WindowsWidgetOpcode.TEXT, WindowsTextProp.TEXT, 'Fast Capture');
      p.setWidgetProp(lbl, WindowsWidgetOpcode.TEXT, WindowsTextProp.COLOR, 0xffffffff);
      p.setWidgetStringProp(img1, WindowsWidgetOpcode.IMAGE, 1 /* IMP_SRC */, imgUrl);
      p.appendChild(root, lbl);
      p.appendChild(root, img1);
      desktop.flush();
      desktop.render();

      // Wait for async WinHTTP worker thread + DispatcherQueue marshal to populate image dimensions
      let rect1 = desktop.getNodeRect(img1);
      for (let i = 0; i < 40; i++) {
        desktop.pumpEvents();
        rect1 = desktop.getNodeRect(img1);
        if (rect1 && Math.round(rect1.width) === 16 && Math.round(rect1.height) === 12) break;
        await new Promise((r) => setTimeout(r, 15));
      }
      expect(requestCount).toBe(1);
      expect(rect1!.width).toBeCloseTo(16, 1);
      expect(rect1!.height).toBeCloseTo(12, 1);

      // Second image with identical URL must hit decoded WIC in-memory cache (zero extra HTTP requests!)
      const img2 = p.createNode(WindowsWidgetOpcode.IMAGE);
      p.setWidgetStringProp(img2, WindowsWidgetOpcode.IMAGE, 1 /* IMP_SRC */, imgUrl);
      p.appendChild(root, img2);
      desktop.flush();
      desktop.render();
      const rect2 = desktop.getNodeRect(img2);
      expect(rect2!.width).toBeCloseTo(16, 1);
      expect(rect2!.height).toBeCloseTo(12, 1);
      expect(requestCount).toBe(1);

      // Warm screenshot + timed second capture (must be fast, no 6*8ms + 16*20ms sleep bloat!)
      const shot1 = path.join(outDir, 'shot1.png');
      const shot2 = path.join(outDir, 'shot2.png');
      desktop.captureScreenshot(shot1);
      const t0 = performance.now();
      desktop.captureScreenshot(shot2);
      const shot2Ms = performance.now() - t0;
      expect(existsSync(shot2)).toBe(true);
      expect(readFileSync(shot2).byteLength).toBeGreaterThan(500);
      expect(shot2Ms).toBeLessThan(80);

      // Fast offscreen burst capture (4 frames, 10ms spacing)
      const burstPaths = desktop.captureBurstFrames!(4, 10, path.join(outDir, 'burst'));
      expect(burstPaths).toHaveLength(4);
      for (const bp of burstPaths) {
        expect(existsSync(bp)).toBe(true);
        const bytes = readFileSync(bp);
        expect(bytes[0]).toBe(0x89);
        expect(bytes[1]).toBe(0x50);
      }
    } finally {
      desktop.close();
      server.close();
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
