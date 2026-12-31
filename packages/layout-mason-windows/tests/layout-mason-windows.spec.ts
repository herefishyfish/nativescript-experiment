import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MASON_WINDOWS_METADATA,
  getMasonWindowsBatchWinUISourcePath,
  getMasonWindowsDllPath,
  getMasonWindowsMasonDllPath,
  getMasonWindowsMasonWinmdPath,
  getMasonWindowsPackageRoot,
  getMasonWindowsPlatformDir,
  getMasonWindowsPrebuiltPath,
  getMasonWindowsWinUISourcePath,
  isMasonWindowsDllAvailable,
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
    expect(res.candidates[0]).toContain('layout-mason-windows');
    expect(res.candidates[1]).toContain('layout-mason');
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

  it('ships WinUI 3 plugin.props, plugin.targets, NsMasonV2WinUI.cs, and x64/ns_mason_core.dll', () => {
    const platDir = getMasonWindowsPlatformDir();
    const propsPath = path.join(platDir, 'plugin.props');
    const targetsPath = path.join(platDir, 'plugin.targets');
    const csPath = getMasonWindowsWinUISourcePath();
    const dllPath = getMasonWindowsDllPath();

    expect(fs.existsSync(propsPath)).toBe(true);
    expect(fs.existsSync(targetsPath)).toBe(true);
    expect(fs.existsSync(csPath)).toBe(true);
    expect(dllPath).toBe(path.join(platDir, 'x64', 'ns_mason_core.dll'));
    expect(isMasonWindowsDllAvailable()).toBe(true);

    const targets = fs.readFileSync(targetsPath, 'utf8');
    expect(targets).toContain('NsMasonV2WinUI.cs');
    expect(targets).toContain('NsMasonBatchWinUI.cs');
    expect(targets).toContain('ns_mason_core.dll');
    expect(targets).toContain('NativeScript.Mason.dll');
    expect(targets).toContain('NativeScript.Mason.winmd');
    expect(targets).toContain('InProcessServer');
    expect(targets).toContain('ActivatableClass');
    expect(targets).toContain('NativeScript.Mason.BatchExecutor');
    expect(targets).not.toContain('NativeScript.Widgets');

    const cs = fs.readFileSync(csPath, 'utf8');
    expect(cs).toContain('namespace NativeScript.Experiment.MasonV2');
    expect(cs).toContain('public sealed class NsMasonWinUIBackend');
    expect(cs).toContain('public sealed class NsMasonPanel : Panel');
    const requiredMethods = [
      'CreateNode',
      'AdoptForeignElement',
      'DestroyNode',
      'GetNativeView',
      'AppendChild',
      'InsertChild',
      'RemoveChild',
      'SetRoot',
      'MarkDirty',
      'ApplyCssBlock',
      'SetOpacity',
      'SetClip',
      'SetTransform',
      'SetText',
      'SetFontFamily',
      'SetImageSrc',
      'SetImageStretch',
      'SetScrollOptions',
      'ScrollTo',
      'GetScrollOffsetJson',
      'SetInputProps',
      'SetInputText',
      'SetInputHint',
      'FocusNode',
      'BlurNode',
      'GetBoundingRectJson',
      'SetPointerCapture',
      'ReleasePointerCapture',
      'SetEventCallback',
      'EnableEvents',
    ];
    for (const method of requiredMethods) {
      expect(cs).toContain(`public static `);
      expect(cs).toContain(`${method}(`);
    }
  });

  it('tracks XamlLayoutDirty & HasDirtyXamlDescendant separately from Rust LayoutDirty so recycled text never skips Measure/Arrange', () => {
    const cs = fs.readFileSync(getMasonWindowsWinUISourcePath(), 'utf8');
    expect(cs).toContain('public bool XamlLayoutDirty = true;');
    expect(cs).toContain('public bool HasDirtyXamlDescendant;');
    expect(cs).toContain('public double LastNotifiedLayoutW = -1;');
    expect(cs).toContain('private void MarkXamlDirtyUp(int nodeId)');
    expect(cs).toContain('!childRec.XamlLayoutDirty &&');
    expect(cs).toContain('!childRec.HasDirtyXamlDescendant &&');

    const setTextStart = cs.indexOf('private void SetTextInternal(');
    const setTextEnd = cs.indexOf('private void SetFontFamilyInternal(', setTextStart);
    expect(setTextStart).toBeGreaterThan(-1);
    expect(setTextEnd).toBeGreaterThan(setTextStart);
    const setTextBody = cs.slice(setTextStart, setTextEnd);
    expect(setTextBody).toContain('MarkXamlDirtyUp(nodeId);');
    // Regression guard: never run an unarranged TextControl.Measure probe inside SetTextInternal.
    expect(setTextBody).not.toContain('rec.TextControl.Measure(');
  });

  it('ships modular NativeScript.Mason.dll, NativeScript.Mason.winmd, and NsMasonBatchWinUI.cs with direct P/Invoke batch ABI', () => {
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
      'ExecBatch',
      'FlushBatch',
      'CreateView',
      'CreateText',
      'CreateImage',
      'CreateScroll',
      'CreateButton',
      'CreateInput',
      'CreateTextArea',
      'CreateForeign',
      'DestroyNode',
      'InsertChild',
      'RemoveChild',
      'ApplyCssBlock',
      'SetText',
      'SetImageSrc',
      'SetScrollOptions',
      'ScrollTo',
      'SetInputProp',
      'SetEventMask',
      'GetRect',
      'GetScrollOffset',
      'GetNativeElement',
      'CaptureRootPng',
      'DumpTreeJson',
      'SimulateEvent',
      'SetFontDir',
    ];
    for (const method of hostMethods) {
      expect(cs).toContain(`${method}(`);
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
