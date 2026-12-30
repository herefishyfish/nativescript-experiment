import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MASON_LINUX_METADATA,
  getMasonLinuxGtk4LibPath,
  getMasonLinuxHeaderPath,
  getMasonLinuxIncludeDir,
  getMasonLinuxPackageRoot,
  getMasonLinuxPlatformDir,
  getMasonLinuxPrebuiltPath,
  isMasonLinuxGtk4LibAvailable,
  resolveMasonLinuxLib,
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
});
