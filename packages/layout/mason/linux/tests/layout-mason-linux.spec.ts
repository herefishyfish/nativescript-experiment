import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MASON_LINUX_BATCH_FFI_DESCRIPTOR,
  MASON_LINUX_BATCH_MAGIC,
  MASON_LINUX_BATCH_PROTOCOL_VERSION,
  MASON_LINUX_BATCH_SYMBOLS,
  MASON_LINUX_BATCH_SYMBOL_NAMES,
  MASON_LINUX_GTK_RUNTIME_SYMBOLS,
  MASON_LINUX_GTK_RUNTIME_SYMBOL_NAMES,
  MASON_LINUX_METADATA,
  MASON_LINUX_MODULAR_HEADER_NAME,
  MASON_LINUX_MODULAR_LIB_NAME,
  MasonLinuxBatchBridge,
  getMasonLinuxHeaderPath,
  getMasonLinuxIncludeDir,
  getMasonLinuxModularHeaderPath,
  getMasonLinuxModularLibPath,
  getMasonLinuxPackageRoot,
  getMasonLinuxPlatformDir,
  getMasonLinuxPrebuiltPath,
  isMasonLinuxModularLibAvailable,
  resolveMasonLinuxLib,
  type MasonLinuxBatchBindings,
} from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('@ns-experiment/layout-mason-linux companion package', () => {
  it('declares linux/x64 metadata, zero custom ns manifest, and retired legacy v2 GTK4 stack', () => {
    const pkgRoot = getMasonLinuxPackageRoot();
    const pkg = JSON.parse(
      fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;

    expect(pkg['name']).toBe('@ns-experiment/layout-mason-linux');
    expect(pkg['os']).toEqual(['linux']);
    expect(pkg['cpu']).toEqual(['x64']);
    expect(pkg['ns']).toBeUndefined();
    expect((pkg['scripts'] as Record<string, string>)['build:gtk4']).toBeUndefined();
    expect(fs.readFileSync(path.join(pkgRoot, '.gitignore'), 'utf8')).toContain('native/prebuilt/');

    expect(MASON_LINUX_METADATA.sharedLibraryName).toBe('libmasonkit.so');
    expect(MASON_LINUX_METADATA.headerName).toBe('mason_linux.h');

    // Legacy duplicated C GTK4 paint stack and stale duplicate staging paths must stay deleted
    expect(fs.existsSync(path.join(pkgRoot, 'native', 'ns_mason_v2_gtk4.c'))).toBe(false);
    expect(fs.existsSync(path.join(pkgRoot, 'native', 'tests', 'ns_mason_v2_gtk4_smoke.c'))).toBe(false);
    expect(fs.existsSync(path.join(pkgRoot, 'platforms', 'linux', 'include', 'ns_mason_v2_linux.h'))).toBe(false);
    expect(fs.existsSync(path.join(pkgRoot, 'platforms', 'linux', 'lib', 'x64', 'libns_mason_v2_gtk4.so'))).toBe(false);
    expect(fs.existsSync(path.join(pkgRoot, 'platforms', 'linux', 'mason-prebuilt.json'))).toBe(false);
    expect(fs.existsSync(path.join(pkgRoot, 'scripts', 'build-gtk4-lib.mjs'))).toBe(false);
    expect(fs.existsSync(path.join(pkgRoot, 'native', 'include', 'mason_linux.h'))).toBe(false);
    expect(
      fs.existsSync(path.join(pkgRoot, 'native', 'prebuilt', 'linux-x86_64', 'libmasonkit.so')),
    ).toBe(false);
  });

  it('resolves libns_mason_core.a from companion package first with clean fallback path', () => {
    const res = resolveMasonLinuxLib();
    expect(res.candidates[0]).toBe(getMasonLinuxPrebuiltPath());
    expect(res.candidates[0]).toContain(path.join('mason', 'linux'));
    expect(res.candidates[1]).toContain(path.join('mason', 'core'));
    expect(res.buildCommand).toBe('node scripts/build-mason-core.mjs --target=linux');

    if (fs.existsSync(getMasonLinuxPrebuiltPath())) {
      expect(res.exists).toBe(true);
      expect(res.source).toBe('companion');
      expect(res.path).toBe(getMasonLinuxPrebuiltPath());
    }

    const tmpFallback = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-mason-linux-fb-'));
    tempDirs.push(tmpFallback);
    const resWithCustomFallback = resolveMasonLinuxLib({ fallbackBaseDir: tmpFallback });
    expect(resWithCustomFallback.candidates[1]).toBe(
      path.join(tmpFallback, 'native', 'prebuilt', 'linux-x86_64', 'libns_mason_core.a'),
    );
  });

  it('stages modular mason_linux.h at platforms/linux/include/ with all 11 MASON_BATCH_PROTOCOL v1 exports and GTK runtime hooks', () => {
    const headerPath = getMasonLinuxHeaderPath();
    const modularHeaderPath = getMasonLinuxModularHeaderPath();
    expect(path.dirname(headerPath)).toBe(getMasonLinuxIncludeDir());
    expect(path.dirname(getMasonLinuxIncludeDir())).toBe(getMasonLinuxPlatformDir());
    expect(headerPath).toBe(modularHeaderPath);
    expect(modularHeaderPath).toBe(
      path.join(
        getMasonLinuxPackageRoot(),
        'platforms',
        'linux',
        'include',
        MASON_LINUX_MODULAR_HEADER_NAME,
      ),
    );
    expect(fs.existsSync(modularHeaderPath)).toBe(true);

    const header = fs.readFileSync(modularHeaderPath, 'utf8');
    expect(header).toContain('MASON_BATCH_PROTOCOL v1');
    expect(header).toContain('mason_linux_batch_event_fn');

    expect(MASON_LINUX_MODULAR_LIB_NAME).toBe('libmasonkit.so');
    expect(MASON_LINUX_BATCH_PROTOCOL_VERSION).toBe(1);
    expect(MASON_LINUX_BATCH_MAGIC).toBe(0x4d424154);
    expect(MASON_LINUX_BATCH_SYMBOL_NAMES).toHaveLength(11);
    expect(MASON_LINUX_GTK_RUNTIME_SYMBOL_NAMES).toHaveLength(8);
    expect(MASON_LINUX_BATCH_FFI_DESCRIPTOR.protocolVersion).toBe(1);
    expect(MASON_LINUX_BATCH_FFI_DESCRIPTOR.libraryName).toBe('libmasonkit.so');

    for (const sym of MASON_LINUX_BATCH_SYMBOL_NAMES) {
      const desc = MASON_LINUX_BATCH_SYMBOLS[sym];
      expect(desc.symbol).toBe(sym);
      expect(header, `mason_linux.h must declare ${desc.cSignature}`).toContain(`${desc.cSignature};`);
    }
    for (const sym of MASON_LINUX_GTK_RUNTIME_SYMBOL_NAMES) {
      const desc = MASON_LINUX_GTK_RUNTIME_SYMBOLS[sym];
      expect(desc.symbol).toBe(sym);
      expect(header, `mason_linux.h must declare ${sym}`).toContain(sym);
    }
  });

  it('stages modular libmasonkit.so at platforms/linux/lib/x64/ as a valid ELF64 x86-64 shared object exporting all 11 batch symbols and GTK runtime hooks', () => {
    const soPath = getMasonLinuxModularLibPath();
    expect(soPath).toBe(
      path.join(
        getMasonLinuxPackageRoot(),
        'platforms',
        'linux',
        'lib',
        'x64',
        MASON_LINUX_MODULAR_LIB_NAME,
      ),
    );
    expect(isMasonLinuxModularLibAvailable()).toBe(true);

    const buf = fs.readFileSync(soPath);
    expect(buf.byteLength).toBeGreaterThan(1_000_000);
    // ELF magic: 0x7f 'E' 'L' 'F'
    expect(buf[0]).toBe(0x7f);
    expect(buf[1]).toBe(0x45);
    expect(buf[2]).toBe(0x4c);
    expect(buf[3]).toBe(0x46);
    // ELFCLASS64 (2), ELFDATA2LSB (1), ET_DYN (3), EM_X86_64 (62)
    expect(buf[4]).toBe(2);
    expect(buf[5]).toBe(1);
    expect(buf.readUInt16LE(16)).toBe(3);
    expect(buf.readUInt16LE(18)).toBe(62);

    for (const sym of [...MASON_LINUX_BATCH_SYMBOL_NAMES, ...MASON_LINUX_GTK_RUNTIME_SYMBOL_NAMES]) {
      const needle = Buffer.from(`\0${sym}\0`, 'ascii');
      expect(
        buf.includes(needle),
        `staged libmasonkit.so must export ${sym} in its dynamic symbol table`,
      ).toBe(true);
    }

    // libmasonkit.so has NEEDED: [libfontmanager.so] with RUNPATH: [$ORIGIN],
    // so libfontmanager.so must be staged alongside it for dlopen to resolve cleanly.
    const fmPath = path.join(path.dirname(soPath), 'libfontmanager.so');
    expect(fs.existsSync(fmPath), `missing sibling ${fmPath}`).toBe(true);
    const fmBuf = fs.readFileSync(fmPath);
    expect(fmBuf[0]).toBe(0x7f);
    expect(fmBuf[1]).toBe(0x45);
    expect(fmBuf[2]).toBe(0x4c);
    expect(fmBuf[3]).toBe(0x46);
    expect(fmBuf[4]).toBe(2);
    expect(fmBuf.readUInt16LE(18)).toBe(62);
  });

  it('validates MASON_BATCH_PROTOCOL v1 version and dispatches full FFI parity calls cleanly via MasonLinuxBatchBridge', () => {
    const handle = { ptr: 1 };
    const widgets = new Map<number, unknown>();
    let destroyed = false;
    let gtkInitialized = 0;
    let preflight = true;
    let appFolder = '';
    const registeredFontDirs: string[] = [];
    let fontsChangedCalls = 0;
    let urlLoaderSet: unknown = null;
    const loadedTextures: Array<{ url: string; len: number }> = [];
    let eventCb: ((nodeId: number, eventType: string, payloadJson: string) => void) | null = null;
    const capturedPointers = new Map<number, Set<number>>();
    let lastExecArgs: { cmdLen: number; strLen: number } | null = null;

    const mockBindings: MasonLinuxBatchBindings = {
      mason_linux_batch_version: () => MASON_LINUX_BATCH_PROTOCOL_VERSION,
      mason_linux_batch_new: () => handle,
      mason_linux_batch_destroy: (ctx) => {
        expect(ctx).toBe(handle);
        destroyed = true;
      },
      mason_linux_batch_exec: (ctx, _cmds, cmdLen, _strs, strLen) => {
        expect(ctx).toBe(handle);
        lastExecArgs = { cmdLen, strLen };
        return 3;
      },
      mason_linux_batch_widget: (_ctx, nodeId) => widgets.get(nodeId) ?? null,
      mason_linux_batch_register_foreign: (_ctx, nodeId, widget) => {
        widgets.set(nodeId, widget);
        return true;
      },
      mason_linux_batch_get_rect: (_ctx, nodeId, out) => {
        if (!widgets.has(nodeId)) return false;
        out[0] = 10;
        out[1] = 20;
        out[2] = 120;
        out[3] = 44;
        return true;
      },
      mason_linux_batch_set_event_callback: (_ctx, cb) => {
        eventCb = cb;
      },
      mason_linux_batch_set_pointer_capture: (_ctx, nodeId, pointerId) => {
        if (!widgets.has(nodeId)) return false;
        const set = capturedPointers.get(nodeId) ?? new Set<number>();
        set.add(pointerId);
        capturedPointers.set(nodeId, set);
        return true;
      },
      mason_linux_batch_release_pointer_capture: (_ctx, nodeId, pointerId) => {
        if (!widgets.has(nodeId)) return;
        if (pointerId < 0) {
          capturedPointers.delete(nodeId);
          return;
        }
        capturedPointers.get(nodeId)?.delete(pointerId);
      },
      mason_linux_batch_get_scroll_offset: (_ctx, nodeId, out) => {
        if (!widgets.has(nodeId)) return false;
        out[0] = 16;
        out[1] = 240;
        return true;
      },
      mason_gtk_init: () => {
        gtkInitialized++;
      },
      mason_gtk_get_preflight: () => preflight,
      mason_gtk_set_preflight: (enabled) => {
        preflight = enabled;
      },
      mason_gtk_css_set_app_folder: (folder) => {
        appFolder = folder;
      },
      mason_gtk_register_fonts: (dir) => {
        registeredFontDirs.push(dir);
      },
      mason_gtk_fonts_changed: () => {
        fontsChangedCalls++;
      },
      mason_gtk_set_url_loader: (cb) => {
        urlLoaderSet = cb;
      },
      mason_gtk_texture_loaded: (url, bytes, len) => {
        loadedTextures.push({ url, len: bytes ? len : 0 });
      },
    };

    const bridge = new MasonLinuxBatchBridge(mockBindings, {
      appFolder: '/opt/app',
      fontDirs: ['/opt/app/fonts'],
      preflight: false,
    });
    expect(bridge.protocolVersion).toBe(1);
    expect(bridge.isDestroyed).toBe(false);
    expect(gtkInitialized).toBe(1);
    expect(bridge.getPreflight()).toBe(false);
    expect(appFolder).toBe('/opt/app');
    expect(registeredFontDirs).toEqual(['/opt/app/fonts']);

    const cmds = new Uint8Array(16);
    const strs = new Uint8Array(8);
    expect(bridge.exec(cmds, strs)).toBe(3);
    expect(lastExecArgs).toEqual({ cmdLen: 16, strLen: 8 });

    const foreignWidget = { gtk: 'GtkButton' };
    expect(bridge.registerForeign(42, foreignWidget)).toBe(true);
    expect(bridge.getWidget(42)).toBe(foreignWidget);
    expect(bridge.getWidget(999)).toBeNull();
    expect(bridge.getRect(42)).toEqual({ x: 10, y: 20, width: 120, height: 44 });
    expect(bridge.getRect(999)).toBeNull();
    expect(bridge.getScrollOffset(42)).toEqual({ x: 16, y: 240 });
    expect(bridge.getScrollOffset(999)).toBeNull();

    // Pointer capture & release
    expect(bridge.setPointerCapture(42, 7)).toBe(true);
    expect(capturedPointers.get(42)?.has(7)).toBe(true);
    expect(bridge.setPointerCapture(999, 7)).toBe(false);
    bridge.releasePointerCapture(42, 7);
    expect(capturedPointers.get(42)?.has(7)).toBe(false);

    // Event callback forwarding
    const received: Array<{ id: number; type: string; payload: string }> = [];
    bridge.setEventCallback((id, type, payload) => received.push({ id, type, payload }));
    eventCb?.(42, 'click', '{"clientX":12}');
    expect(received).toEqual([{ id: 42, type: 'click', payload: '{"clientX":12}' }]);

    // Font & URL texture loader hooks
    bridge.notifyFontsChanged();
    expect(fontsChangedCalls).toBe(1);
    const urlLoader = () => {};
    bridge.setUrlLoader(urlLoader);
    expect(urlLoaderSet).toBe(urlLoader);
    bridge.notifyTextureLoaded('https://example.com/a.png', new Uint8Array([1, 2, 3]));
    expect(loadedTextures).toEqual([{ url: 'https://example.com/a.png', len: 3 }]);

    bridge.destroy();
    expect(destroyed).toBe(true);
    expect(eventCb).toBeNull();
    expect(bridge.isDestroyed).toBe(true);
    expect(() => bridge.exec(cmds)).toThrow(/destroyed/);

    // Rejects mismatched protocol versions
    expect(
      () =>
        new MasonLinuxBatchBridge({
          ...mockBindings,
          mason_linux_batch_version: () => 99,
        }),
    ).toThrow(/Unsupported libmasonkit\.so batch protocol version: 99/);
  });
});
