import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ANDROID_MASON_CAPABILITIES,
  CSS_CAPABILITY_KEYS,
  CSS_PROPERTY_TO_CAPABILITY,
  IOS_MASON_CAPABILITIES,
  LINUX_MASON_CAPABILITIES,
  MACOS_MASON_CAPABILITIES,
  MASON_MODULAR_CAPABILITIES,
  WEB_MASON_CAPABILITIES,
  WINDOWS_MASON_CAPABILITIES,
  checkCssAgainstCapabilities,
  getMasonModularCapabilities,
  type CapabilitySupport,
  type CssCapabilityKey,
  type HostCapabilities,
  type MasonModularPlatform,
} from '../src/capabilities.js';
import { WEB_HOST_CAPABILITIES } from '../src/web-capabilities.js';
import { ANDROID_HOST_CAPABILITIES } from '../../android/src/capabilities.js';
import { IOS_HOST_CAPABILITIES } from '../../ios/src/capabilities.js';
import { MACOS_HOST_CAPABILITIES } from '../../macos/src/capabilities.js';
import {
  LINUX_DESKTOP_HOST_CAPABILITIES,
  LINUX_HOST_CAPABILITIES,
} from '../../linux/src/capabilities.js';
import {
  WINDOWS_DESKTOP_HOST_CAPABILITIES,
  WINDOWS_HOST_CAPABILITIES,
} from '../../windows/src/capabilities.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../..');

/**
 * Tier 1 layout/positioning CSS properties handled identically across all OSes
 * by headless Rust `ns-mason-core` (not visual/paint capabilities).
 */
const LAYOUT_ONLY_RUST_CSS_PROPS = new Set<string>([
  'display',
  'position',
  'direction',
  'writing-mode',
  'float',
  'clear',
  'z-index',
  'box-sizing',
  'overflow',
  'overflow-x',
  'overflow-y',
  'aspect-ratio',
  'order',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'inline-size',
  'block-size',
  'min-inline-size',
  'min-block-size',
  'max-inline-size',
  'max-block-size',
  'flex',
  'flex-direction',
  'flex-wrap',
  'flex-flow',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'justify-content',
  'align-items',
  'align-self',
  'align-content',
  'justify-items',
  'justify-self',
  'place-items',
  'place-self',
  'place-content',
  'gap',
  'row-gap',
  'column-gap',
  'grid-gap',
  'grid-row-gap',
  'grid-column-gap',
  'vertical-align',
  'grid-template-columns',
  'grid-template-rows',
  'grid-template-areas',
  'grid-auto-columns',
  'grid-auto-rows',
  'grid-auto-flow',
  'grid-column',
  'grid-row',
  'grid-column-start',
  'grid-column-end',
  'grid-row-start',
  'grid-row-end',
  'grid-area',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'margin-inline',
  'margin-inline-start',
  'margin-inline-end',
  'margin-block',
  'margin-block-start',
  'margin-block-end',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'padding-inline',
  'padding-inline-start',
  'padding-inline-end',
  'padding-block',
  'padding-block-start',
  'padding-block-end',
  'inset',
  'top',
  'right',
  'bottom',
  'left',
  'inset-inline',
  'inset-inline-start',
  'inset-inline-end',
  'inset-block',
  'inset-block-start',
  'inset-block-end',
  'scrollbar-width',
]);

/**
 * Extracts every `"prop-name"` match arm from Rust `declarations.rs` (or its
 * decomposed `declarations/*.rs` submodules)'s `match p { ... }` dispatchers.
 */
function extractRustCssDeclarations(sources: string[]): string[] {
  const props = new Set<string>();
  let foundMatch = false;

  for (const source of sources) {
    const matchRe = /^( {4}| {8})match p \{/gm;
    let header: RegExpExecArray | null;
    while ((header = matchRe.exec(source)) !== null) {
      foundMatch = true;
      const indent = header[1]!;
      const armIndent = `${indent}    `;
      const matchStart = header.index;
      const matchEnd = source.indexOf(`\n${indent}}\n`, matchStart);
      expect(matchEnd).toBeGreaterThan(matchStart);
      const matchBody = source.slice(matchStart, matchEnd);

      const armRe = new RegExp(`^${armIndent}(?:\\|\\s*)?"([a-z-][a-z0-9-]*)"`, 'gm');
      let m: RegExpExecArray | null;
      while ((m = armRe.exec(matchBody)) !== null) {
        props.add(m[1]!);
      }
      const inlineArmRe = new RegExp(
        `^${armIndent}"([a-z-][a-z0-9-]*)"(?:\\s*\\|\\s*"([a-z-][a-z0-9-]*)")+\\s*=>`,
        'gm',
      );
      while ((m = inlineArmRe.exec(matchBody)) !== null) {
        for (const q of m[0].matchAll(/"([a-z-][a-z0-9-]*)"/g)) {
          props.add(q[1]!);
        }
      }
    }
  }

  expect(foundMatch).toBe(true);
  return [...props].sort();
}

type NativeCodeProbe = (nativeSource: string) => boolean;

/**
 * Probes against `packages/hosts/windows/platforms/windows/src/NsWinUIBackend.cpp`
 * (C++20 WinUI 3 XAML Islands desktop addon).
 */
const WINDOWS_DESKTOP_CODE_PROBES: Readonly<Record<CssCapabilityKey, NativeCodeProbe>> = {
  'background-color': (s) => /NS_MASON_VISUAL_HAS_BG_COLOR/.test(s) && /SolidColorBrush/.test(s),
  'background-image': (s) => /NS_MASON_VISUAL_HAS_GRADIENT/.test(s) && /LinearGradientBrush/.test(s),
  'background-clip': (s) => /background_clip/.test(s),
  'background-size': (s) => /background_size/.test(s),
  'border': (s) => /NS_MASON_VISUAL_HAS_BORDER/.test(s) && /BorderThickness/.test(s),
  'border-style': (s) => /NS_MASON_BORDER_DASHED/.test(s),
  'border-radius': (s) => /NS_MASON_VISUAL_HAS_RADIUS/.test(s) && /CornerRadius/.test(s),
  'opacity': (s) => /NS_MASON_VISUAL_HAS_OPACITY/.test(s) && /\.Opacity\(/.test(s),
  'visibility': (s) => /Visibility::Collapsed/.test(s) && /Visibility::Visible/.test(s),
  'box-shadow': (s) => /NS_MASON_VISUAL_HAS_BOX_SHADOW/.test(s) && /ThemeShadow/.test(s),
  'text-shadow': (s) => /text_shadow_count/.test(s),
  'clip-path': (s) => /NS_MASON_VISUAL_HAS_CLIP_PATH/.test(s),
  'filter': (s) => /NS_MASON_VISUAL_HAS_FILTER/.test(s),
  'backdrop-filter': (s) => /NS_MASON_VISUAL_HAS_BACKDROP_FILTER|backdrop_filter_count/.test(s),
  'transform': (s) => /NS_MASON_VISUAL_HAS_TRANSFORM/.test(s) && /CompositeTransform/.test(s),
  'transform-origin': (s) => /RenderTransformOrigin/.test(s) && /origin_x/.test(s),
  'mix-blend-mode': (s) => /mix_blend_mode/.test(s),
  'color': (s) => /tv\.color/.test(s) && /Foreground\(/.test(s),
  'font-size': (s) => /tv\.font_size/.test(s) && /FontSize\(/.test(s),
  'font-weight': (s) => /tv\.font_weight/.test(s) && /FontWeight\(/.test(s),
  'font-style': (s) => /NS_MASON_FONT_STYLE_ITALIC/.test(s) && /FontStyle\(/.test(s),
  'font-stretch': (s) => /tv\.font_stretch/.test(s) && /FontStretch\(/.test(s),
  'font-variant-numeric': (s) => /font_variant_numeric/.test(s),
  'line-height': (s) => /tv\.line_height/.test(s) && /LineHeight\(/.test(s),
  'letter-spacing': (s) => /tv\.letter_spacing/.test(s) && /CharacterSpacing\(/.test(s),
  'word-spacing': (s) => /word_spacing/.test(s),
  'text-align': (s) => /NS_MASON_TEXT_ALIGN_CENTER/.test(s) && /TextAlignment\(/.test(s),
  'text-decoration': (s) => /tv\.decoration_line/.test(s) && /TextDecorations\(/.test(s),
  'text-transform': (s) => /tv\.text_transform/.test(s) && /applyTextTransformW/.test(s),
  'text-overflow': (s) => /NS_MASON_TEXT_OVERFLOW_ELLIPSIS/.test(s) && /TextTrimming\(/.test(s),
  'white-space': (s) => /NS_MASON_WHITE_SPACE_NOWRAP/.test(s) && /TextWrapping\(/.test(s),
  'text-wrap': (s) => /NS_MASON_TEXT_WRAP_WRAP/.test(s) && /TextWrapping\(/.test(s),
  'text-indent': (s) => /text_indent/.test(s),
  'line-clamp': (s) => /tv\.line_clamp/.test(s) && /MaxLines\(/.test(s),
  'caret-color': (s) => /caret_color/.test(s),
  'object-fit': (s) => /vis\.object_fit/.test(s) && /img\.Stretch\(/.test(s),
  'object-position': (s) => /vis\.object_pos_x/.test(s) && /img\.HorizontalAlignment\(/.test(s),
  'pointer-events': (s) => /NS_MASON_POINTER_EVENTS_NONE/.test(s) && /IsHitTestVisible\(/.test(s),
  'cursor': (s) => /vis\.cursor\b/.test(s),
  'list-style': (s) => /list_style_type/.test(s),
};

/**
 * Probes against `packages/hosts/linux/platforms/linux/src/NsGtk4Backend.cpp`
 * (C++ desktop-addon GTK4 host).
 */
const LINUX_DESKTOP_CODE_PROBES: Readonly<Record<CssCapabilityKey, NativeCodeProbe>> = {
  'background-color': (s) => /background-color:\s*"/.test(s),
  'background-image': (s) => /NS_MASON_VISUAL_HAS_GRADIENT/.test(s) && /linear-gradient\(/.test(s),
  'background-clip': (s) => /background-clip:/.test(s),
  'background-size': (s) => /background-size:/.test(s),
  'border': (s) => /NS_MASON_VISUAL_HAS_BORDER/.test(s),
  'border-style': (s) => /cssBorderStyleName/.test(s),
  'border-radius': (s) => /NS_MASON_VISUAL_HAS_RADIUS/.test(s) && /border-radius:/.test(s),
  'opacity': (s) => /NS_MASON_VISUAL_HAS_OPACITY/.test(s) && /gtk_widget_set_opacity/.test(s),
  'visibility': (s) => /NS_MASON_VISIBILITY_COLLAPSE/.test(s) && /gtk_widget_set_visible/.test(s),
  'box-shadow': (s) => /NS_MASON_VISUAL_HAS_BOX_SHADOW/.test(s) && /box-shadow:/.test(s),
  'text-shadow': (s) => /text-shadow:/.test(s),
  'clip-path': (s) => /NS_MASON_VISUAL_HAS_CLIP_PATH/.test(s),
  'filter': (s) => /NS_MASON_VISUAL_HAS_FILTER/.test(s),
  'backdrop-filter': (s) => /NS_MASON_VISUAL_HAS_BACKDROP_FILTER|backdrop_filter_count/.test(s),
  'transform': (s) => /"transform:\s*"/.test(s) && /rotate\(/.test(s),
  'transform-origin': (s) => /transform-origin:/.test(s),
  'mix-blend-mode': (s) => /mix_blend_mode/.test(s),
  'color': (s) => /"color:\s*"/.test(s),
  'font-size': (s) => /"font-size:\s*"/.test(s),
  'font-weight': (s) => /"font-weight:\s*"/.test(s),
  'font-style': (s) => /"font-style:\s*italic;\s*"/.test(s),
  'font-stretch': (s) => /font-stretch:/.test(s),
  'font-variant-numeric': (s) => /font-variant-numeric:/.test(s),
  'line-height': (s) => /line-height:/.test(s),
  'letter-spacing': (s) => /letter-spacing:/.test(s),
  'word-spacing': (s) => /word-spacing:/.test(s),
  'text-align': (s) => /NS_MASON_TEXT_ALIGN_CENTER/.test(s) && /gtk_label_set_justify/.test(s),
  'text-decoration': (s) => /text-decoration:/.test(s),
  'text-transform': (s) => /text_transform/.test(s),
  'text-overflow': (s) => /PANGO_ELLIPSIZE_END/.test(s),
  'white-space': (s) => /white_space/.test(s),
  'text-wrap': (s) => /gtk_label_set_wrap/.test(s),
  'text-indent': (s) => /text_indent/.test(s),
  'line-clamp': (s) => /vis\.text\.line_clamp/.test(s) && /gtk_label_set_lines/.test(s),
  'caret-color': (s) => /caret-color:/.test(s),
  'object-fit': (s) => /vis\.object_fit/.test(s) && /gtk_picture_set_content_fit/.test(s),
  'object-position': (s) => /object_pos_x/.test(s),
  'pointer-events': (s) => /pointer_events/.test(s),
  'cursor': (s) => /vis\.cursor\b/.test(s),
  'list-style': (s) => /list_style_type/.test(s),
};

function auditHostCapabilitiesAgainstCode(
  caps: HostCapabilities,
  nativeSource: string,
  probes: Readonly<Record<CssCapabilityKey, NativeCodeProbe>>,
): string[] {
  const mismatches: string[] = [];
  for (const key of CSS_CAPABILITY_KEYS) {
    const declared: CapabilitySupport = caps.css[key];
    const implementedInCode = probes[key](nativeSource);
    const declaredImplemented = declared === 'supported' || declared === 'partial';

    if (declaredImplemented && !implementedInCode) {
      mismatches.push(
        `OVERCLAIM [${caps.platform}] "${key}": capabilities.ts says "${declared}", ` +
          `but native backend source has no matching implementation.`,
      );
    } else if (!declaredImplemented && implementedInCode) {
      mismatches.push(
        `FORGOTTEN [${caps.platform}] "${key}": native backend implements it, ` +
          `but capabilities.ts still says "unsupported". Update HOST_CAPABILITIES.`,
      );
    }
  }
  return mismatches;
}

describe('Cross-platform HOST_CAPABILITIES sync & drift guard', () => {
  it('covers 100% of visual CSS properties parsed by Rust ns-mason-core declarations.rs', () => {
    const cssDir = path.join(REPO_ROOT, 'packages/layout/mason/core/crates/ns-mason-core/src/css');
    const singleFile = path.join(cssDir, 'declarations.rs');
    const splitDir = path.join(cssDir, 'declarations');
    const rustSources = existsSync(singleFile)
      ? [readFileSync(singleFile, 'utf8')]
      : readdirSync(splitDir)
          .filter((name) => name.endsWith('.rs'))
          .sort()
          .map((name) => readFileSync(path.join(splitDir, name), 'utf8'));
    const rustProps = extractRustCssDeclarations(rustSources);
    expect(rustProps.length).toBeGreaterThan(80);

    const unmapped: string[] = [];
    for (const prop of rustProps) {
      if (LAYOUT_ONLY_RUST_CSS_PROPS.has(prop)) continue;
      if (!(prop in CSS_PROPERTY_TO_CAPABILITY)) {
        unmapped.push(prop);
      }
    }
    expect(
      unmapped,
      `New visual CSS properties in ns-mason-core/src/css/declarations.rs missing from CSS_CAPABILITY_KEYS / CSS_PROPERTY_TO_CAPABILITY: ${unmapped.join(', ')}`,
    ).toEqual([]);
  });

  it('every host-<os>, web, and modular MasonKit profile declares an explicit support level for all CSS_CAPABILITY_KEYS', () => {
    const allHosts: HostCapabilities[] = [
      ANDROID_HOST_CAPABILITIES,
      IOS_HOST_CAPABILITIES,
      MACOS_HOST_CAPABILITIES,
      WINDOWS_HOST_CAPABILITIES,
      WINDOWS_DESKTOP_HOST_CAPABILITIES,
      LINUX_HOST_CAPABILITIES,
      LINUX_DESKTOP_HOST_CAPABILITIES,
      WEB_HOST_CAPABILITIES,
      ANDROID_MASON_CAPABILITIES,
      IOS_MASON_CAPABILITIES,
      MACOS_MASON_CAPABILITIES,
      WINDOWS_MASON_CAPABILITIES,
      LINUX_MASON_CAPABILITIES,
      WEB_MASON_CAPABILITIES,
    ];
    const valid = new Set<CapabilitySupport>(['supported', 'partial', 'unsupported']);

    for (const host of allHosts) {
      const keys = Object.keys(host.css).sort();
      expect(keys).toEqual([...CSS_CAPABILITY_KEYS].sort());
      for (const k of CSS_CAPABILITY_KEYS) {
        expect(valid.has(host.css[k])).toBe(true);
      }
    }
  });

  it('WEB_HOST_CAPABILITIES and WEB_MASON_CAPABILITIES mark all CSS_CAPABILITY_KEYS supported', () => {
    expect(WEB_HOST_CAPABILITIES.platform).toBe('web');
    expect(WEB_HOST_CAPABILITIES.tier1).toBe('full');
    expect(Object.keys(WEB_HOST_CAPABILITIES.css)).toHaveLength(CSS_CAPABILITY_KEYS.length);
    for (const key of CSS_CAPABILITY_KEYS) {
      expect(WEB_HOST_CAPABILITIES.css[key]).toBe('supported');
      expect(WEB_MASON_CAPABILITIES.css[key]).toBe('supported');
    }
    expect(WEB_HOST_CAPABILITIES.extensions).toEqual({
      cssGrid: true,
      containerQueries: true,
      keyframes: true,
      colorMix: true,
      backdropFilter: true,
      pseudoElements: true,
    });
  });

  it('MASON_MODULAR_CAPABILITIES covers all 6 platforms (Android, iOS, macOS, Windows, Linux, Web) consistently', () => {
    const platforms: MasonModularPlatform[] = ['android', 'ios', 'macos', 'windows', 'linux', 'web'];
    expect(Object.keys(MASON_MODULAR_CAPABILITIES).sort()).toEqual([...platforms].sort());
    expect(MASON_MODULAR_CAPABILITIES.ios).toBe(IOS_MASON_CAPABILITIES);
    expect(MASON_MODULAR_CAPABILITIES.macos).toBe(MACOS_MASON_CAPABILITIES);
    expect(MASON_MODULAR_CAPABILITIES.android).toBe(ANDROID_MASON_CAPABILITIES);
    expect(MASON_MODULAR_CAPABILITIES.windows).toBe(WINDOWS_MASON_CAPABILITIES);
    expect(MASON_MODULAR_CAPABILITIES.linux).toBe(LINUX_MASON_CAPABILITIES);
    expect(MASON_MODULAR_CAPABILITIES.web).toBe(WEB_MASON_CAPABILITIES);

    for (const platform of platforms) {
      const caps = getMasonModularCapabilities(platform);
      expect(caps.platform).toBe(platform);
      expect(caps.tier1).toBe('full');
      expect(caps.extensions.masonModular).toBe(true);
      // Core modular MasonKit visual features supported across every platform
      for (const sharedKey of [
        'background-image',
        'background-clip',
        'background-size',
        'border-style',
        'box-shadow',
        'text-shadow',
        'clip-path',
        'filter',
        'backdrop-filter',
        'transform',
        'transform-origin',
        'font-stretch',
        'word-spacing',
        'text-indent',
        'object-position',
        'list-style',
      ] as const) {
        expect(caps.css[sharedKey]).toBe('supported');
      }
    }

    // Desktop & Web modular profiles support cursor; mobile touch-first Android/iOS stay honest
    expect(MASON_MODULAR_CAPABILITIES.linux.css.cursor).toBe('supported');
    expect(MASON_MODULAR_CAPABILITIES.windows.css.cursor).toBe('supported');
    expect(MASON_MODULAR_CAPABILITIES.web.css.cursor).toBe('supported');
    expect(MASON_MODULAR_CAPABILITIES.android.css.cursor).toBe('unsupported');
    expect(MASON_MODULAR_CAPABILITIES.ios.css.cursor).toBe('unsupported');
  });

  it('iOS HOST_CAPABILITIES aligns with IOS_MASON_CAPABILITIES, NsIOSHost.swift, and NsStandardBackendIOS.swift', () => {
    expect(IOS_HOST_CAPABILITIES.platform).toBe('ios');
    expect(IOS_HOST_CAPABILITIES.tier1).toBe(IOS_MASON_CAPABILITIES.tier1);
    expect(IOS_HOST_CAPABILITIES.css).toEqual(IOS_MASON_CAPABILITIES.css);
    expect(IOS_HOST_CAPABILITIES.extensions.uikitHost).toBe(true);
    expect(IOS_HOST_CAPABILITIES.extensions.uikitLegacyCompat).toBe(true);
    expect(IOS_HOST_CAPABILITIES.extensions.masonModular).toBe(true);
    expect(IOS_HOST_CAPABILITIES.css.cursor).toBe('unsupported');

    const iosHostSwift = readFileSync(
      path.join(REPO_ROOT, 'packages/hosts/ios/platforms/ios/src/NsIOSHost.swift'),
      'utf8',
    );
    expect(iosHostSwift).toContain('public final class NsIOSRuntime');
    const iosCompatSwift = readFileSync(
      path.join(REPO_ROOT, 'packages/runtime/compat/ios/platforms/ios/src/NsStandardBackendIOS.swift'),
      'utf8',
    );
    expect(iosCompatSwift).toContain('public final class NsStandardBackendIOS');

    expect(MACOS_HOST_CAPABILITIES.platform).toBe('macos');
    expect(MACOS_HOST_CAPABILITIES.css).toEqual(MACOS_MASON_CAPABILITIES.css);
    expect(MACOS_HOST_CAPABILITIES.extensions.appkitHost).toBe(true);
    expect(MACOS_HOST_CAPABILITIES.css.cursor).toBe(MACOS_MASON_CAPABILITIES.css.cursor);
    const macHostSwift = readFileSync(
      path.join(REPO_ROOT, 'packages/hosts/macos/platforms/macos/src/NsAppKitHost.swift'),
      'utf8',
    );
    expect(macHostSwift).toContain('public final class NsAppKitHost');
    expect(macHostSwift).toContain('accessibilityDisplayShouldReduceMotion');
  });

  it('Android HOST_CAPABILITIES aligns with ANDROID_MASON_CAPABILITIES and modular NsMasonBatchAndroid.kt', () => {
    const androidBatchSource = readFileSync(
      path.join(
        REPO_ROOT,
        'packages/layout/mason/android/platforms/android/java/org/nativescript/mason/NsMasonBatchAndroid.kt',
      ),
      'utf8',
    );
    expect(ANDROID_HOST_CAPABILITIES.platform).toBe('android');
    expect(ANDROID_HOST_CAPABILITIES.tier1).toBe(ANDROID_MASON_CAPABILITIES.tier1);
    expect(ANDROID_HOST_CAPABILITIES.css).toEqual(ANDROID_MASON_CAPABILITIES.css);
    expect(ANDROID_HOST_CAPABILITIES.extensions.masonModular).toBe(true);
    expect(ANDROID_HOST_CAPABILITIES.extensions.masonBatchProtocolV1).toBe(true);
    expect(ANDROID_HOST_CAPABILITIES.extensions.fragmentHost).toBe(true);

    // 39/40 capabilities supported (only desktop cursor is honestly unsupported on touch-first Android)
    const supportedCount = Object.values(ANDROID_HOST_CAPABILITIES.css).filter(
      (v) => v === 'supported',
    ).length;
    expect(supportedCount).toBe(39);
    expect(ANDROID_HOST_CAPABILITIES.css.cursor).toBe('unsupported');

    // Verify NsMasonBatchAndroid.kt implements MASON_BATCH_PROTOCOL v1 over masonkit-release.aar
    expect(androidBatchSource).toContain('class NsMasonBatchAndroid');
    expect(androidBatchSource).toContain('MasonBatchExecutor.exec');
    expect(androidBatchSource).toContain('MasonImageLoader');
    expect(androidBatchSource).toContain('MasonBatchExecutor.VERSION');
    expect(androidBatchSource).toContain('MasonBatchExecutor.MAGIC');
    expect(
      existsSync(
        path.join(
          REPO_ROOT,
          'packages/layout/mason/android/platforms/android/libs/masonkit-release.aar',
        ),
      ),
    ).toBe(true);
  });

  it('Windows HOST_CAPABILITIES aligns with WINDOWS_MASON_CAPABILITIES and NsMasonBatchWinUI*.cs', () => {
    const winBatchDir = path.join(REPO_ROOT, 'packages/layout/mason/windows/platforms/windows/src');
    const winBatchSource = readdirSync(winBatchDir)
      .filter((f) => /^NsMasonBatchWinUI.*\.cs$/.test(f))
      .sort()
      .map((f) => readFileSync(path.join(winBatchDir, f), 'utf8'))
      .join('\n');
    expect(WINDOWS_HOST_CAPABILITIES.platform).toBe('windows');
    expect(WINDOWS_HOST_CAPABILITIES.tier1).toBe(WINDOWS_MASON_CAPABILITIES.tier1);
    expect(WINDOWS_HOST_CAPABILITIES.css).toEqual(WINDOWS_MASON_CAPABILITIES.css);
    expect(WINDOWS_HOST_CAPABILITIES.extensions.masonModular).toBe(true);
    expect(WINDOWS_HOST_CAPABILITIES.extensions.masonBatchProtocolV1).toBe(true);
    expect(WINDOWS_HOST_CAPABILITIES.extensions.winui3NativeScriptMason).toBe(true);

    // Verify NsMasonBatchWinUI*.cs implements MASON_BATCH_PROTOCOL v1 over NativeScript.Mason.dll
    expect(winBatchSource).toMatch(/public sealed (?:partial )?class NsMasonBatchWinUIBackend/);
    expect(winBatchSource).toContain('"NativeScript.Mason.dll"');
    expect(winBatchSource).toContain('0x4D424154u');
    expect(winBatchSource).toContain('mason_win_batch_exec');
    expect(winBatchSource).toContain('OpApplyCssDecls');
    expect(winBatchSource).toContain('OpSetPseudoState');
    expect(winBatchSource).toContain('OpSetAria');
    expect(winBatchSource).toContain('SetPointerCaptureInternal');
    expect(winBatchSource).not.toContain('NsMasonWinUIBackend');
  });

  it('Windows DESKTOP_HOST_CAPABILITIES matches NsWinUIBackend.cpp bidirectionally', () => {
    const winDesktopSource = readFileSync(
      path.join(REPO_ROOT, 'packages/hosts/windows/platforms/windows/src/NsWinUIBackend.cpp'),
      'utf8',
    );
    const mismatches = auditHostCapabilitiesAgainstCode(
      WINDOWS_DESKTOP_HOST_CAPABILITIES,
      winDesktopSource,
      WINDOWS_DESKTOP_CODE_PROBES,
    );
    expect(mismatches).toEqual([]);
  });

  it('Linux HOST_CAPABILITIES aligns with LINUX_MASON_CAPABILITIES and modular libmasonkit.so batch bridge', () => {
    const linuxBatchBridgeSource = readFileSync(
      path.join(REPO_ROOT, 'packages/layout/mason/linux/src/batch-bridge.ts'),
      'utf8',
    );
    expect(LINUX_HOST_CAPABILITIES.platform).toBe('linux');
    expect(LINUX_HOST_CAPABILITIES.tier1).toBe(LINUX_MASON_CAPABILITIES.tier1);
    expect(LINUX_HOST_CAPABILITIES.css).toEqual(LINUX_MASON_CAPABILITIES.css);
    expect(LINUX_HOST_CAPABILITIES.extensions.masonModular).toBe(true);
    expect(LINUX_HOST_CAPABILITIES.extensions.masonBatchProtocolV1).toBe(true);
    expect(LINUX_HOST_CAPABILITIES.extensions.gtk4GskSceneGraph).toBe(true);

    // 39/40 capabilities supported (only caret-color is honestly unsupported)
    const supportedCount = Object.values(LINUX_HOST_CAPABILITIES.css).filter(
      (v) => v === 'supported',
    ).length;
    expect(supportedCount).toBe(39);
    expect(LINUX_HOST_CAPABILITIES.css['caret-color']).toBe('unsupported');

    // Verify modular MasonLinuxBatchBridge + staged libmasonkit.so & mason_linux.h
    expect(linuxBatchBridgeSource).toContain('libmasonkit.so');
    expect(linuxBatchBridgeSource).toContain('mason_linux_batch_exec');
    expect(linuxBatchBridgeSource).toContain('mason_linux.h');
    expect(
      existsSync(
        path.join(REPO_ROOT, 'packages/layout/mason/linux/platforms/linux/lib/x64/libmasonkit.so'),
      ),
    ).toBe(true);
    expect(
      existsSync(
        path.join(REPO_ROOT, 'packages/layout/mason/linux/platforms/linux/include/mason_linux.h'),
      ),
    ).toBe(true);
  });

  it('Linux DESKTOP_HOST_CAPABILITIES matches NsGtk4Backend.cpp bidirectionally', () => {
    const linuxDesktopSource = readFileSync(
      path.join(REPO_ROOT, 'packages/hosts/linux/platforms/linux/src/NsGtk4Backend.cpp'),
      'utf8',
    );
    const mismatches = auditHostCapabilitiesAgainstCode(
      LINUX_DESKTOP_HOST_CAPABILITIES,
      linuxDesktopSource,
      LINUX_DESKTOP_CODE_PROBES,
    );
    expect(mismatches).toEqual([]);
  });

  it('catches both forged overclaims and forged stale unsupported entries (mutation self-test)', () => {
    const winDesktopSource = readFileSync(
      path.join(REPO_ROOT, 'packages/hosts/windows/platforms/windows/src/NsWinUIBackend.cpp'),
      'utf8',
    );
    const linuxDesktopSource = readFileSync(
      path.join(REPO_ROOT, 'packages/hosts/linux/platforms/linux/src/NsGtk4Backend.cpp'),
      'utf8',
    );

    const forgedOverclaim: HostCapabilities = {
      ...WINDOWS_DESKTOP_HOST_CAPABILITIES,
      css: { ...WINDOWS_DESKTOP_HOST_CAPABILITIES.css, 'backdrop-filter': 'supported' },
    };
    const overclaimErrors = auditHostCapabilitiesAgainstCode(
      forgedOverclaim,
      winDesktopSource,
      WINDOWS_DESKTOP_CODE_PROBES,
    );
    expect(overclaimErrors).toHaveLength(1);
    expect(overclaimErrors[0]).toContain('OVERCLAIM [windows] "backdrop-filter"');

    const forgedStale: HostCapabilities = {
      ...LINUX_DESKTOP_HOST_CAPABILITIES,
      css: { ...LINUX_DESKTOP_HOST_CAPABILITIES.css, 'box-shadow': 'unsupported' },
    };
    const staleErrors = auditHostCapabilitiesAgainstCode(
      forgedStale,
      linuxDesktopSource,
      LINUX_DESKTOP_CODE_PROBES,
    );
    expect(staleErrors).toHaveLength(1);
    expect(staleErrors[0]).toContain('FORGOTTEN [linux] "box-shadow"');
  });

  it('checkCssAgainstCapabilities reports unsupported CSS, respects *.platform.css and @supports', () => {
    const sampleCss = `
      .card {
        background: #1e1e1e;
        background-image: linear-gradient(90deg, #ff0000, #0000ff);
        box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        backdrop-filter: blur(12px);
      }
      @supports (clip-path: circle(50%)) {
        .badge { clip-path: circle(50%); }
      }
    `;

    // Modular MasonKit Windows, Linux, Android, and iOS profiles support all 4 properties in sampleCss
    for (const modularCaps of [
      WINDOWS_HOST_CAPABILITIES,
      WINDOWS_MASON_CAPABILITIES,
      LINUX_HOST_CAPABILITIES,
      LINUX_MASON_CAPABILITIES,
      ANDROID_HOST_CAPABILITIES,
      ANDROID_MASON_CAPABILITIES,
      IOS_MASON_CAPABILITIES,
    ]) {
      expect(
        checkCssAgainstCapabilities(sampleCss, modularCaps, { filePath: 'src/app.css' }),
      ).toEqual([]);
    }

    // Windows & Linux modular profiles still flag unsupported caret-color honestly unless scoped
    for (const desktopModular of [WINDOWS_HOST_CAPABILITIES, LINUX_HOST_CAPABILITIES]) {
      const caretDiags = checkCssAgainstCapabilities(
        '.field { caret-color: #ff0000; }',
        desktopModular,
        { filePath: 'src/app.css' },
      );
      expect(caretDiags.map((d) => d.capability)).toEqual(['caret-color']);
    }

    // C++ desktop addons (NsWinUIBackend.cpp & NsGtk4Backend.cpp) lack backdrop-filter
    const winDesktopDiags = checkCssAgainstCapabilities(sampleCss, WINDOWS_DESKTOP_HOST_CAPABILITIES, {
      filePath: 'src/app.css',
    });
    expect(winDesktopDiags.map((d) => d.capability)).toEqual(['backdrop-filter']);

    const linuxDesktopDiags = checkCssAgainstCapabilities(sampleCss, LINUX_DESKTOP_HOST_CAPABILITIES, {
      filePath: 'src/app.css',
    });
    expect(linuxDesktopDiags.map((d) => d.capability)).toEqual(['backdrop-filter']);

    // Touch-first modular Android & iOS flag desktop-only cursor unless scoped
    for (const mobileModular of [ANDROID_HOST_CAPABILITIES, IOS_MASON_CAPABILITIES]) {
      const cursorDiags = checkCssAgainstCapabilities(
        '.btn { cursor: pointer; }',
        mobileModular,
        { filePath: 'src/app.css' },
      );
      expect(cursorDiags.map((d) => d.capability)).toEqual(['cursor']);
    }

    const webDiags = checkCssAgainstCapabilities(sampleCss, WEB_HOST_CAPABILITIES, {
      filePath: 'src/app.css',
    });
    expect(webDiags).toEqual([]);

    // Platform-suffixed stylesheet is explicitly scoped and produces zero diagnostics
    const scopedDiags = checkCssAgainstCapabilities(
      '.field { caret-color: #ff0000; }',
      WINDOWS_HOST_CAPABILITIES,
      { filePath: 'src/app.android.css' },
    );
    expect(scopedDiags).toEqual([]);

    const webScopedDiags = checkCssAgainstCapabilities(
      '.field { caret-color: #ff0000; }',
      WINDOWS_HOST_CAPABILITIES,
      { filePath: 'src/app.web.css' },
    );
    expect(webScopedDiags).toEqual([]);
  });
});
