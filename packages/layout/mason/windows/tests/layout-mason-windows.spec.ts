import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MASON_WINDOWS_METADATA,
  getMasonWindowsBatchWinUISourcePath,
  getMasonWindowsMasonDllPath,
  getMasonWindowsMasonWinmdPath,
  getMasonWindowsPackageRoot,
  getMasonWindowsPlatformDir,
  getMasonWindowsPrebuiltPath,
  isMasonWindowsMasonDllAvailable,
  isMasonWindowsMasonWinmdAvailable,
  resolveMasonWindowsLib,
} from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('@ns-experiment/layout-mason-windows companion package', () => {
  it('declares win32/x64 metadata, zero custom ns manifest, and platforms/windows/ metadata', () => {
    const pkgRoot = getMasonWindowsPackageRoot();
    const pkg = JSON.parse(
      fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;

    expect(pkg['name']).toBe('@ns-experiment/layout-mason-windows');
    expect(pkg['os']).toEqual(['win32']);
    expect(pkg['cpu']).toEqual(['x64']);
    expect(pkg['ns']).toBeUndefined();
    expect(fs.readFileSync(path.join(pkgRoot, '.gitignore'), 'utf8')).toContain('native/prebuilt/');

    const metaPath = path.join(getMasonWindowsPlatformDir(), 'mason-prebuilt.json');
    expect(fs.existsSync(metaPath)).toBe(true);
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Record<string, unknown>;
    expect(meta['platform']).toBe(MASON_WINDOWS_METADATA.platform);
    expect(meta['triple']).toBe(MASON_WINDOWS_METADATA.triple);
    expect(meta['library']).toBe(MASON_WINDOWS_METADATA.libraryName);
  });

  it('resolves ns_mason_core.lib from companion package first with clean fallback path', () => {
    const res = resolveMasonWindowsLib();
    expect(res.candidates[0]).toBe(getMasonWindowsPrebuiltPath());
    expect(res.candidates[0]).toContain(path.join('mason', 'windows'));
    expect(res.candidates[1]).toContain(path.join('mason', 'core'));
    expect(res.buildCommand).toBe('node scripts/build-mason-core.mjs --target=windows');

    if (fs.existsSync(getMasonWindowsPrebuiltPath())) {
      expect(res.exists).toBe(true);
      expect(res.source).toBe('companion');
      expect(res.path).toBe(getMasonWindowsPrebuiltPath());
    }

    const tmpFallback = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-mason-win-fb-'));
    tempDirs.push(tmpFallback);
    const resWithCustomFallback = resolveMasonWindowsLib({ fallbackBaseDir: tmpFallback });
    expect(resWithCustomFallback.candidates[1]).toBe(
      path.join(tmpFallback, 'native', 'prebuilt', 'windows-x86_64', 'ns_mason_core.lib'),
    );
  });

  it('retires legacy NsMasonV2WinUI.cs and ns_mason_core.dll so NsMasonBatchWinUI.cs + NativeScript.Mason.dll is the single Windows backend', () => {
    const platDir = getMasonWindowsPlatformDir();
    const propsPath = path.join(platDir, 'plugin.props');
    const targetsPath = path.join(platDir, 'plugin.targets');

    expect(fs.existsSync(propsPath)).toBe(true);
    expect(fs.existsSync(targetsPath)).toBe(true);
    expect(fs.existsSync(path.join(platDir, 'src', 'NsMasonV2WinUI.cs'))).toBe(false);
    expect(fs.existsSync(path.join(platDir, 'x64', 'ns_mason_core.dll'))).toBe(false);
    expect(fs.existsSync(path.join(platDir, 'native', 'x64', 'ns_mason_core.dll'))).toBe(false);

    const targets = fs.readFileSync(targetsPath, 'utf8');
    expect(targets).not.toContain('NsMasonV2WinUI.cs');
    expect(targets).not.toContain('ns_mason_core.dll');
    expect(targets).toContain('NsMasonBatchWinUI.cs');
    expect(targets).toContain('NativeScript.Mason.dll');
    expect(targets).toContain('NativeScript.Mason.winmd');
    expect(targets).toContain('InProcessServer');
    expect(targets).toContain('ActivatableClass');
    expect(targets).toContain('NativeScript.Mason.BatchExecutor');
    expect(targets).not.toContain('NativeScript.Widgets');
  });

  it('ships modular NativeScript.Mason.dll, NativeScript.Mason.winmd, and standalone NsMasonBatchWinUI.cs with direct P/Invoke batch ABI', () => {
    const masonDllPath = getMasonWindowsMasonDllPath();
    const masonWinmdPath = getMasonWindowsMasonWinmdPath();
    const batchCsPath = getMasonWindowsBatchWinUISourcePath();

    expect(isMasonWindowsMasonDllAvailable()).toBe(true);
    expect(isMasonWindowsMasonWinmdAvailable()).toBe(true);
    expect(fs.statSync(masonDllPath).size).toBeGreaterThan(100_000);
    expect(fs.statSync(masonWinmdPath).size).toBeGreaterThan(1_000);
    expect(fs.existsSync(batchCsPath)).toBe(true);

    const cs = fs.readFileSync(batchCsPath, 'utf8');
    expect(cs).toContain('namespace NativeScript.Experiment.MasonV2');
    expect(cs).toContain('public sealed class NsMasonBatchWinUIBackend');
    expect(cs).toContain('0x4D424154u');
    expect(cs).toContain('"NativeScript.Mason.dll"');
    // Must be 100% standalone with zero references to retired NsMasonWinUIBackend
    expect(cs).not.toContain('NsMasonWinUIBackend');

    const batchDllImports = [
      'mason_win_batch_create',
      'mason_win_batch_destroy',
      'mason_win_batch_exec',
      'mason_win_batch_get_ui_abi',
      'mason_win_batch_set_foreign_ui_abi',
      'mason_win_batch_set_event_callback',
      'mason_win_batch_get_rect',
      'mason_win_batch_get_scroll_offset',
      'mason_win_batch_version',
    ];
    for (const sym of batchDllImports) {
      expect(cs).toContain(sym);
    }

    const hostMethods = [
      'ExecBatch(byte[] cmdBytes, byte[] strBytes)',
      'ExecBatch(byte[] cmdBytes, int cmdLen, byte[] strBytes, int strLen)',
      'ExecBatchSlice(',
      'FlushBatch(',
      'CreateView(',
      'CreateText(',
      'CreateImage(',
      'CreateScroll(',
      'CreateButton(',
      'CreateInput(',
      'CreateTextArea(',
      'CreateForeign(',
      'CreateNode(',
      'AdoptForeignElement(',
      'DestroyNode(',
      'AppendChild(',
      'InsertChild(',
      'RemoveChild(',
      'SetRoot(',
      'MarkDirty(',
      'ApplyCssBlock(',
      'SetOpacity(',
      'SetClip(',
      'SetTransform(',
      'SetText(',
      'SetFontFamily(',
      'SetImageSrc(',
      'SetImageStretch(',
      'SetScrollOptions(',
      'ScrollTo(',
      'SetInputProp(',
      'SetInputProps(',
      'SetInputText(',
      'SetInputHint(',
      'FocusNode(',
      'BlurNode(',
      'SetEventMask(',
      'EnableEvents(',
      'SetEventCallback(',
      'SetPseudoState(',
      'SetAria(',
      'GetRect(',
      'GetBoundingRectJson(',
      'GetScrollOffset(',
      'GetScrollOffsetJson(',
      'GetNativeElement(',
      'GetNativeView(',
      'SetPointerCapture(',
      'ReleasePointerCapture(',
      'CaptureRootPng(',
      'DumpTreeJson(',
      'SimulateEvent(',
      'SetFontDir(',
    ];
    for (const method of hostMethods) {
      expect(cs).toContain(method);
    }
  });

  it('implements real WinUI 3 pointer capture in NsMasonBatchWinUI.cs instead of stubs', () => {
    const cs = fs.readFileSync(getMasonWindowsBatchWinUISourcePath(), 'utf8');

    // Regression guard: never stub SetPointerCapture / ReleasePointerCapture as no-ops.
    expect(cs).not.toMatch(/SetPointerCapture\s*\([^)]*\)\s*=>\s*false\s*;/);
    expect(cs).not.toMatch(/ReleasePointerCapture\s*\([^)]*\)\s*\{\s*\}/);

    // Public static bridge methods delegate to internal WinUI pointer capture helpers.
    expect(cs).toContain('Instance.SetPointerCaptureInternal(nodeId, pointerId)');
    expect(cs).toContain('Instance.ReleasePointerCaptureInternal(nodeId, pointerId)');

    // Active pointer tracking dictionary and real WinUI CapturePointer / ReleasePointerCapture calls.
    expect(cs).toContain('Dictionary<int, Microsoft.UI.Xaml.Input.Pointer> _activePointers');
    expect(cs).toContain('el.CapturePointer(pointer)');
    expect(cs).toContain('el.ReleasePointerCapture(pointer)');
    expect(cs).toContain('el.ReleasePointerCaptures()');

    // PointerPressed capture + cleanup on PointerReleased, PointerCanceled, and PointerCaptureLost.
    expect(cs).toContain('UIElement.PointerPressedEvent');
    expect(cs).toContain('UIElement.PointerReleasedEvent');
    expect(cs).toContain('UIElement.PointerCanceledEvent');
    expect(cs).toContain('UIElement.PointerCaptureLostEvent');
    expect(cs).toContain('_activePointers[(int)e.Pointer.PointerId] = e.Pointer;');
    expect(cs).toContain('_activePointers.Remove((int)e.Pointer.PointerId);');

    // PointerPressed tracking attaches before C++ OpSetEventMask so _activePointers is populated before JS pointerdown.
    const setMaskStart = cs.indexOf('private void SetEventMaskInternal(');
    const setMaskEnd = cs.indexOf('private void OnTrackedPointerPressed(', setMaskStart);
    expect(setMaskStart).toBeGreaterThan(-1);
    expect(setMaskEnd).toBeGreaterThan(setMaskStart);
    const setMaskBody = cs.slice(setMaskStart, setMaskEnd);
    const attachIdx = setMaskBody.indexOf('AttachPointerPressedTracking(id)');
    const writeMaskIdx = setMaskBody.indexOf('_writer.SetEventMask(id, eventMask)');
    expect(attachIdx).toBeGreaterThan(-1);
    expect(writeMaskIdx).toBeGreaterThan(attachIdx);
  });
});
