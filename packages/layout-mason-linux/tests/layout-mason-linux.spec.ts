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
  MASON_LINUX_METADATA,
  MASON_LINUX_MODULAR_HEADER_NAME,
  MASON_LINUX_MODULAR_LIB_NAME,
  MasonLinuxBatchBridge,
  getMasonLinuxGtk4LibPath,
  getMasonLinuxHeaderPath,
  getMasonLinuxIncludeDir,
  getMasonLinuxModularHeaderPath,
  getMasonLinuxModularLibPath,
  getMasonLinuxPackageRoot,
  getMasonLinuxPlatformDir,
  getMasonLinuxPrebuiltPath,
  isMasonLinuxGtk4LibAvailable,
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
  it('declares linux/x64 metadata, zero custom ns manifest, and platforms/linux/ metadata', () => {
    const pkgRoot = getMasonLinuxPackageRoot();
    const pkg = JSON.parse(
      fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;

    expect(pkg['name']).toBe('@ns-experiment/layout-mason-linux');
    expect(pkg['os']).toEqual(['linux']);
    expect(pkg['cpu']).toEqual(['x64']);
    expect(pkg['ns']).toBeUndefined();
    expect(fs.readFileSync(path.join(pkgRoot, '.gitignore'), 'utf8')).toContain('native/prebuilt/');

    const metaPath = path.join(getMasonLinuxPlatformDir(), 'mason-prebuilt.json');
    expect(fs.existsSync(metaPath)).toBe(true);
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Record<string, unknown>;
    expect(meta['platform']).toBe(MASON_LINUX_METADATA.platform);
    expect(meta['triple']).toBe(MASON_LINUX_METADATA.triple);
    expect(meta['library']).toBe(MASON_LINUX_METADATA.libraryName);
  });

  it('resolves libns_mason_core.a from companion package first with clean fallback path', () => {
    const res = resolveMasonLinuxLib();
    expect(res.candidates[0]).toBe(getMasonLinuxPrebuiltPath());
    expect(res.candidates[0]).toContain('layout-mason-linux');
    expect(res.candidates[1]).toContain('layout-mason');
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

  it('ships ns_mason_v2_linux.h C ABI header matching all 33 MasonV2LinuxBridge symbols and real GTK4 backend', () => {
    const headerPath = getMasonLinuxHeaderPath();
    expect(path.dirname(headerPath)).toBe(getMasonLinuxIncludeDir());
    expect(fs.existsSync(headerPath)).toBe(true);

    const header = fs.readFileSync(headerPath, 'utf8');
    const requiredSymbols = [
      'ns_mason_linux_create',
      'ns_mason_linux_destroy',
      'ns_mason_linux_create_node',
      'ns_mason_linux_adopt_widget',
      'ns_mason_linux_destroy_node',
      'ns_mason_linux_get_widget',
      'ns_mason_linux_append_child',
      'ns_mason_linux_insert_child',
      'ns_mason_linux_remove_child',
      'ns_mason_linux_set_root',
      'ns_mason_linux_mark_dirty',
      'ns_mason_linux_layout_root',
      'ns_mason_linux_apply_css_block',
      'ns_mason_linux_set_opacity',
      'ns_mason_linux_set_clip',
      'ns_mason_linux_set_transform',
      'ns_mason_linux_set_text',
      'ns_mason_linux_set_font_family',
      'ns_mason_linux_register_font_dir',
      'ns_mason_linux_set_image_src',
      'ns_mason_linux_set_image_stretch',
      'ns_mason_linux_set_scroll_options',
      'ns_mason_linux_scroll_to',
      'ns_mason_linux_get_scroll_offset',
      'ns_mason_linux_set_input_props',
      'ns_mason_linux_set_input_text',
      'ns_mason_linux_set_input_hint',
      'ns_mason_linux_focus_node',
      'ns_mason_linux_blur_node',
      'ns_mason_linux_get_rect',
      'ns_mason_linux_set_pointer_capture',
      'ns_mason_linux_release_pointer_capture',
      'ns_mason_linux_set_event_callback',
      'ns_mason_linux_enable_events',
    ];
    expect(header).toContain('NS_MASON_LINUX_EVENT_LAYOUT');
    for (const sym of requiredSymbols) {
      expect(header).toContain(`${sym}(`);
    }

    const cSrcPath = path.join(getMasonLinuxPackageRoot(), 'native', 'ns_mason_v2_gtk4.c');
    expect(fs.existsSync(cSrcPath)).toBe(true);
    const cSrc = fs.readFileSync(cSrcPath, 'utf8');
    expect(cSrc).toContain('FcConfigAppFontAddFile(');
    expect(cSrc).toContain('g_filename_from_uri(');
    expect(cSrc).toContain('GDK_EVENT_PROPAGATE');
    expect(cSrc).toContain('"layoutChanged"');
    expect(cSrc).toContain('gtk_fixed_new()');
    expect(cSrc).toContain('gtk_label_new(');
    expect(cSrc).toContain('gtk_picture_new()');
    expect(cSrc).toContain('gtk_scrolled_window_new()');
    expect(cSrc).toContain('gtk_entry_new()');
    expect(cSrc).toContain('gtk_text_view_new()');
    expect(cSrc).toContain('gtk_button_new()');
    expect(cSrc).toContain('gtk_css_provider_new()');
    expect(cSrc).toContain('gtk_gesture_click_new()');
    expect(cSrc).toContain('gtk_event_controller_motion_new()');
    expect(cSrc).toContain('gtk_event_controller_scroll_new(');
    expect(cSrc).toContain('ns_mason_set_measure_callback(');
  });

  it('resolves built libns_mason_v2_gtk4.so as a valid ELF shared library', () => {
    const soPath = getMasonLinuxGtk4LibPath();
    expect(soPath).toContain(path.join('platforms', 'linux', 'lib', 'x64', 'libns_mason_v2_gtk4.so'));
    expect(isMasonLinuxGtk4LibAvailable()).toBe(true);

    const buf = fs.readFileSync(soPath);
    expect(buf.byteLength).toBeGreaterThan(100_000);
    // ELF magic: 0x7f 'E' 'L' 'F'
    expect(buf[0]).toBe(0x7f);
    expect(buf[1]).toBe(0x45);
    expect(buf[2]).toBe(0x4c);
    expect(buf[3]).toBe(0x46);
  });

  it('stages modular mason_linux.h with all 7 MASON_BATCH_PROTOCOL v1 exports matching batch-bridge.ts', () => {
    const modularHeaderPath = getMasonLinuxModularHeaderPath();
    expect(modularHeaderPath).toBe(
      path.join(getMasonLinuxPackageRoot(), 'native', 'include', MASON_LINUX_MODULAR_HEADER_NAME),
    );
    expect(fs.existsSync(modularHeaderPath)).toBe(true);

    const header = fs.readFileSync(modularHeaderPath, 'utf8');
    expect(header).toContain('MASON_BATCH_PROTOCOL v1');

    expect(MASON_LINUX_MODULAR_LIB_NAME).toBe('libmasonkit.so');
    expect(MASON_LINUX_BATCH_PROTOCOL_VERSION).toBe(1);
    expect(MASON_LINUX_BATCH_MAGIC).toBe(0x4d424154);
    expect(MASON_LINUX_BATCH_SYMBOL_NAMES).toHaveLength(7);
    expect(MASON_LINUX_BATCH_FFI_DESCRIPTOR.protocolVersion).toBe(1);
    expect(MASON_LINUX_BATCH_FFI_DESCRIPTOR.libraryName).toBe('libmasonkit.so');

    for (const sym of MASON_LINUX_BATCH_SYMBOL_NAMES) {
      const desc = MASON_LINUX_BATCH_SYMBOLS[sym];
      expect(desc.symbol).toBe(sym);
      expect(header, `mason_linux.h must declare ${desc.cSignature}`).toContain(`${desc.cSignature};`);
    }
  });

  it('stages modular libmasonkit.so as a valid ELF64 x86-64 shared object exporting all 7 batch symbols', () => {
    const soPath = getMasonLinuxModularLibPath();
    expect(soPath).toBe(
      path.join(
        getMasonLinuxPackageRoot(),
        'native',
        'prebuilt',
        'linux-x86_64',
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

    for (const sym of MASON_LINUX_BATCH_SYMBOL_NAMES) {
      const needle = Buffer.from(`\0${sym}\0`, 'ascii');
      expect(
        buf.includes(needle),
        `staged libmasonkit.so must export ${sym} in its dynamic symbol table`,
      ).toBe(true);
    }
  });

  it('validates MASON_BATCH_PROTOCOL v1 version and dispatches FFI calls cleanly via MasonLinuxBatchBridge', () => {
    const handle = { ptr: 1 };
    const widgets = new Map<number, unknown>();
    let destroyed = false;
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
    };

    const bridge = new MasonLinuxBatchBridge(mockBindings);
    expect(bridge.protocolVersion).toBe(1);
    expect(bridge.isDestroyed).toBe(false);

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

    bridge.destroy();
    expect(destroyed).toBe(true);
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
