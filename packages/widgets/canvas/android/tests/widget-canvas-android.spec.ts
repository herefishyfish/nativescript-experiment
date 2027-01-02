import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CANVAS_ANDROID_METADATA,
  getCanvasAndroidCppDir,
  getCanvasAndroidPackageRoot,
} from '../src/index.js';

describe('@ns-experiment/widget-canvas-android companion package', () => {
  it('ships C11 NDK zero-JNI CNV1 rasterizer, path engine, CMakeLists, and C test suite', () => {
    const pkgJson = JSON.parse(
      readFileSync(path.join(getCanvasAndroidPackageRoot(), 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(pkgJson['name']).toBe(CANVAS_ANDROID_METADATA.packageName);
    expect(pkgJson['sideEffects']).toBe(false);
    expect('ns' in pkgJson).toBe(false);

    const cppDir = getCanvasAndroidCppDir();
    for (const rel of [
      'ns_canvas_ndk.h',
      'ns_canvas_ndk.c',
      'ns_canvas_ndk_paths.c',
      'CMakeLists.txt',
      'tests/ns_canvas_ndk_test.c',
    ]) {
      expect(existsSync(path.join(cppDir, rel)), `Missing ${rel}`).toBe(true);
    }

    const header = readFileSync(path.join(cppDir, 'ns_canvas_ndk.h'), 'utf8');
    expect(header).toContain('NS_CNV1_MAGIC 0x31564E43u');
    expect(header).toContain(CANVAS_ANDROID_METADATA.executeEntrypoint);
    expect(header).toContain(CANVAS_ANDROID_METADATA.renderEntrypoint);
    expect(header).toContain('ns_canvas_blit_rgba');
  });
});
