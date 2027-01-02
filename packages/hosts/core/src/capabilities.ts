import type { HostPlatform } from './protocol.js';

/**
 * Canonical visual CSS feature keys tracked for cross-platform parity across
 * `@ns-experiment/host-*` implementations.
 *
 * Layout properties (`display`, `flex-*`, `grid-*`, `width`/`height`, `margin*`,
 * `padding*`, `inset*`, `gap`, `position`, `z-index`, `overflow*`, `direction`,
 * `writing-mode`, `box-sizing`, `aspect-ratio`, `order`) are Tier 1 and handled
 * identically across every OS by Rust `ns-mason-core`.
 *
 * This list covers every visual/paint/interaction CSS property parsed by
 * `packages/layout/mason/core/crates/ns-mason-core/src/css/declarations.rs` so no
 * property can silently diverge across OS platform-view hosts.
 */
export const CSS_CAPABILITY_KEYS = [
  // Core paint & borders
  'background-color',
  'background-image',
  'background-clip',
  'background-size',
  'border',
  'border-style',
  'border-radius',
  'opacity',
  'visibility',

  // Shadows, clipping, filters, transforms, blending
  'box-shadow',
  'text-shadow',
  'clip-path',
  'filter',
  'backdrop-filter',
  'transform',
  'transform-origin',
  'mix-blend-mode',

  // Typography
  'color',
  'font-size',
  'font-weight',
  'font-style',
  'font-stretch',
  'font-variant-numeric',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-align',
  'text-decoration',
  'text-transform',
  'text-overflow',
  'white-space',
  'text-wrap',
  'text-indent',
  'line-clamp',
  'caret-color',

  // Replaced elements & interaction
  'object-fit',
  'object-position',
  'pointer-events',
  'cursor',
  'list-style',
] as const;

export type CssCapabilityKey = (typeof CSS_CAPABILITY_KEYS)[number];

export type CapabilitySupport = 'supported' | 'partial' | 'unsupported';

export type CssParityMode = 'warn' | 'strict' | 'off';

export type CapabilityPlatform = HostPlatform | 'web';

export interface HostCapabilities {
  readonly platform: CapabilityPlatform;
  /** Tier 1 core contract: Rust layout, built-in OS views, 0x09/0xFF plugins, 0x64/0x65 a11y, 0x68/0x69 NSA1. */
  readonly tier1: 'full' | 'partial';
  /** Per-property visual CSS support backed by real native views on this OS. */
  readonly css: Readonly<Record<CssCapabilityKey, CapabilitySupport>>;
  /** Optional OS-specific extensions (Tier 3). */
  readonly extensions: Readonly<Record<string, boolean>>;
  /** Optional notes explaining partial or platform-specific behavior. */
  readonly notes?: Readonly<Partial<Record<CssCapabilityKey, string>>>;
}

/**
 * Compile-time checked helper ensuring every OS host declares an explicit
 * support level for 100% of `CSS_CAPABILITY_KEYS`.
 */
export function defineHostCapabilities(caps: HostCapabilities): HostCapabilities {
  return Object.freeze({
    ...caps,
    css: Object.freeze({ ...caps.css }),
    extensions: Object.freeze({ ...caps.extensions }),
    ...(caps.notes ? { notes: Object.freeze({ ...caps.notes }) } : {}),
  });
}

/**
 * Maps shorthand and longhand CSS property names from stylesheets or Rust
 * `declarations.rs` onto their canonical `CssCapabilityKey`.
 */
export const CSS_PROPERTY_TO_CAPABILITY: Readonly<Record<string, CssCapabilityKey>> = Object.freeze({
  'background': 'background-image',
  'background-color': 'background-color',
  'background-image': 'background-image',
  'background-clip': 'background-clip',
  'background-size': 'background-size',
  'background-position': 'background-image',
  'background-repeat': 'background-image',
  'border': 'border',
  'border-top': 'border',
  'border-right': 'border',
  'border-bottom': 'border',
  'border-left': 'border',
  'border-width': 'border',
  'border-top-width': 'border',
  'border-right-width': 'border',
  'border-bottom-width': 'border',
  'border-left-width': 'border',
  'border-color': 'border',
  'border-top-color': 'border',
  'border-right-color': 'border',
  'border-bottom-color': 'border',
  'border-left-color': 'border',
  'border-inline': 'border',
  'border-inline-start': 'border',
  'border-inline-end': 'border',
  'border-block': 'border',
  'border-block-start': 'border',
  'border-block-end': 'border',
  'border-inline-width': 'border',
  'border-inline-start-width': 'border',
  'border-inline-end-width': 'border',
  'border-block-width': 'border',
  'border-block-start-width': 'border',
  'border-block-end-width': 'border',
  'border-inline-color': 'border',
  'border-inline-start-color': 'border',
  'border-inline-end-color': 'border',
  'border-block-color': 'border',
  'border-block-start-color': 'border',
  'border-block-end-color': 'border',
  'border-style': 'border-style',
  'border-top-style': 'border-style',
  'border-right-style': 'border-style',
  'border-bottom-style': 'border-style',
  'border-left-style': 'border-style',
  'border-inline-style': 'border-style',
  'border-inline-start-style': 'border-style',
  'border-inline-end-style': 'border-style',
  'border-block-style': 'border-style',
  'border-block-start-style': 'border-style',
  'border-block-end-style': 'border-style',
  'outline': 'border',
  'outline-width': 'border',
  'outline-color': 'border',
  'outline-offset': 'border',
  'outline-style': 'border-style',
  'border-radius': 'border-radius',
  'border-top-left-radius': 'border-radius',
  'border-top-right-radius': 'border-radius',
  'border-bottom-right-radius': 'border-radius',
  'border-bottom-left-radius': 'border-radius',
  'border-start-start-radius': 'border-radius',
  'border-start-end-radius': 'border-radius',
  'border-end-start-radius': 'border-radius',
  'border-end-end-radius': 'border-radius',
  'opacity': 'opacity',
  'visibility': 'visibility',
  'box-shadow': 'box-shadow',
  'text-shadow': 'text-shadow',
  'clip-path': 'clip-path',
  '-webkit-clip-path': 'clip-path',
  'filter': 'filter',
  'backdrop-filter': 'backdrop-filter',
  '-webkit-backdrop-filter': 'backdrop-filter',
  'transform': 'transform',
  'transform-origin': 'transform-origin',
  'mix-blend-mode': 'mix-blend-mode',
  'color': 'color',
  'font-family': 'font-size',
  'font-size': 'font-size',
  'font-weight': 'font-weight',
  'font-style': 'font-style',
  'font-stretch': 'font-stretch',
  'font-variant-numeric': 'font-variant-numeric',
  'line-height': 'line-height',
  'letter-spacing': 'letter-spacing',
  'word-spacing': 'word-spacing',
  'text-align': 'text-align',
  'text-decoration': 'text-decoration',
  'text-decoration-line': 'text-decoration',
  'text-decoration-style': 'text-decoration',
  'text-decoration-color': 'text-decoration',
  'text-decoration-thickness': 'text-decoration',
  'text-transform': 'text-transform',
  'text-overflow': 'text-overflow',
  'white-space': 'white-space',
  'text-wrap': 'text-wrap',
  'text-indent': 'text-indent',
  'line-clamp': 'line-clamp',
  '-webkit-line-clamp': 'line-clamp',
  'caret-color': 'caret-color',
  'object-fit': 'object-fit',
  'object-position': 'object-position',
  'pointer-events': 'pointer-events',
  'user-select': 'pointer-events',
  '-webkit-user-select': 'pointer-events',
  'cursor': 'cursor',
  'list-style': 'list-style',
  'list-style-type': 'list-style',
  'list-style-position': 'list-style',
});

export interface CssParityDiagnostic {
  readonly platform: CapabilityPlatform;
  readonly property: string;
  readonly capability: CssCapabilityKey;
  readonly support: 'unsupported' | 'partial';
  readonly filePath?: string;
  readonly message: string;
}

const PLATFORM_SUFFIX_CSS_RE = /\.(android|ios|linux|macos|windows|web)\.css$/i;

function stripCommentsAndSupportsBlocks(css: string): string {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let out = '';
  let i = 0;
  while (i < noComments.length) {
    if (noComments.slice(i, i + 9).toLowerCase() === '@supports') {
      const openBrace = noComments.indexOf('{', i);
      if (openBrace === -1) break;
      let depth = 1;
      let j = openBrace + 1;
      while (j < noComments.length && depth > 0) {
        if (noComments[j] === '{') depth++;
        else if (noComments[j] === '}') depth--;
        j++;
      }
      i = j;
      continue;
    }
    out += noComments[i]!;
    i++;
  }
  return out;
}

/**
 * Resolves a CSS property name (and optional value, e.g. `background: #fff` vs
 * `background: linear-gradient(...)`) to its canonical `CssCapabilityKey`.
 */
export function resolveCssCapabilityKey(
  property: string,
  value?: string,
): CssCapabilityKey | null {
  const prop = property.trim().toLowerCase();
  if (prop === 'background') {
    const v = (value ?? '').trim().toLowerCase();
    if (v && !v.includes('gradient(') && !v.includes('url(')) {
      return 'background-color';
    }
    return 'background-image';
  }
  return CSS_PROPERTY_TO_CAPABILITY[prop] ?? null;
}

/**
 * Checks raw CSS text against a target host's `HostCapabilities`.
 * Platform-suffixed CSS files (`*.android.css`, `*.windows.css`, etc.) targeting a
 * different platform or the current platform explicitly, as well as `@supports`
 * blocks, are exempted so intentional platform divergence stays warning-free.
 */
export function checkCssAgainstCapabilities(
  cssText: string,
  capabilities: HostCapabilities,
  options?: {
    readonly filePath?: string;
    readonly reportPartial?: boolean;
  },
): CssParityDiagnostic[] {
  if (options?.filePath) {
    const suffixMatch = PLATFORM_SUFFIX_CSS_RE.exec(options.filePath);
    if (suffixMatch) {
      // Platform-specific stylesheets are explicitly opted-in for that OS
      return [];
    }
  }

  const cleaned = stripCommentsAndSupportsBlocks(cssText);
  const diagnostics: CssParityDiagnostic[] = [];
  const seen = new Set<string>();
  const declRe = /(?:^|[{;\n])\s*([a-zA-Z_-][a-zA-Z0-9_-]*)\s*:\s*([^;{}]+?)(?=\s*(?:;|}|$))/g;

  let match: RegExpExecArray | null;
  while ((match = declRe.exec(cleaned)) !== null) {
    const prop = match[1]!.trim().toLowerCase();
    const val = match[2]!.trim();
    if (prop.startsWith('--')) continue;
    const key = resolveCssCapabilityKey(prop, val);
    if (!key) continue;

    const support = capabilities.css[key];
    if (support === 'supported') continue;
    if (support === 'partial' && !options?.reportPartial) continue;

    const dedupe = `${prop}:${key}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);

    const note = capabilities.notes?.[key];
    const hint = note ? ` (${note})` : '';
    diagnostics.push({
      platform: capabilities.platform,
      property: prop,
      capability: key,
      support,
      ...(options?.filePath ? { filePath: options.filePath } : {}),
      message:
        `[ns-parity] CSS "${prop}" (${key}) is ${support} on ${capabilities.platform}${hint}. ` +
        `Move to *.${capabilities.platform}.css or wrap in @supports to silence.`,
    });
  }

  return diagnostics;
}

/**
 * Modular MasonKit (`1.0.0-rc.17+`) capability profile for iOS (`Mason.xcframework`,
 * UIKit / CoreGraphics / CoreAnimation / CoreText).
 *
 * Covers the real visual/paint/typography features implemented in
 * `src-native/mason-ios/Mason/Mason/{Background,Border,BoxShadowRenderer,ClipPath,CSSFilters,MasonStacking,MasonStyle,Img,MasonLi,MasonInput,MasonPointerEvents}.swift`.
 */
export const IOS_MASON_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'ios',
  tier1: 'full',
  css: {
    'background-color': 'supported',
    'background-image': 'supported',
    'background-clip': 'supported',
    'background-size': 'supported',
    'border': 'supported',
    'border-style': 'supported',
    'border-radius': 'supported',
    'opacity': 'supported',
    'visibility': 'supported',

    'box-shadow': 'supported',
    'text-shadow': 'supported',
    'clip-path': 'supported',
    'filter': 'supported',
    'backdrop-filter': 'supported',
    'transform': 'supported',
    'transform-origin': 'supported',
    'mix-blend-mode': 'supported',

    'color': 'supported',
    'font-size': 'supported',
    'font-weight': 'supported',
    'font-style': 'supported',
    'font-stretch': 'supported',
    'font-variant-numeric': 'supported',
    'line-height': 'supported',
    'letter-spacing': 'supported',
    'word-spacing': 'supported',
    'text-align': 'supported',
    'text-decoration': 'supported',
    'text-transform': 'supported',
    'text-overflow': 'supported',
    'white-space': 'supported',
    'text-wrap': 'supported',
    'text-indent': 'supported',
    'line-clamp': 'supported',
    'caret-color': 'supported',

    'object-fit': 'supported',
    'object-position': 'supported',
    'pointer-events': 'supported',
    'cursor': 'unsupported',
    'list-style': 'supported',
  },
  extensions: {
    masonModular: true,
    masonBatchProtocolV1: true,
    uikitViews: true,
    coreImageFilters: true,
    backdropFilter: true,
    conicGradients: true,
  },
  notes: {
    'background-image': 'Supports linear, radial, and conic gradients, multi-layer backgrounds, and color interpolation via Background.swift',
    'backdrop-filter': 'Live backdrop capture and CoreImage CIFilter pipeline via CSSFilters.swift',
    'mix-blend-mode': 'CALayer compositingFilter via MasonStacking.swift',
    'cursor': 'Touch-first mobile platform (no UIPointerInteraction cursor wiring in Mason.xcframework)',
  },
});

/**
 * Modular MasonKit (`1.0.0-rc.17+`) capability profile for macOS (`Mason.xcframework`
 * Mac Catalyst / AppKit slice).
 */
export const MACOS_MASON_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'macos',
  tier1: 'full',
  css: {
    ...IOS_MASON_CAPABILITIES.css,
  },
  extensions: {
    masonModular: true,
    masonBatchProtocolV1: true,
    macCatalystViews: true,
    coreImageFilters: true,
    backdropFilter: true,
    conicGradients: true,
  },
  notes: {
    ...IOS_MASON_CAPABILITIES.notes,
    'cursor': 'NSCursor wiring not yet bridged in Mason.xcframework macOS slice',
  },
});

/**
 * Modular MasonKit (`1.0.0-rc.17+`) capability profile for Android
 * (`masonkit-release.aar`, Android Canvas / RenderEffect / TextEngine).
 */
export const ANDROID_MASON_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'android',
  tier1: 'full',
  css: {
    'background-color': 'supported',
    'background-image': 'supported',
    'background-clip': 'supported',
    'background-size': 'supported',
    'border': 'supported',
    'border-style': 'supported',
    'border-radius': 'supported',
    'opacity': 'supported',
    'visibility': 'supported',

    'box-shadow': 'supported',
    'text-shadow': 'supported',
    'clip-path': 'supported',
    'filter': 'supported',
    'backdrop-filter': 'supported',
    'transform': 'supported',
    'transform-origin': 'supported',
    'mix-blend-mode': 'supported',

    'color': 'supported',
    'font-size': 'supported',
    'font-weight': 'supported',
    'font-style': 'supported',
    'font-stretch': 'supported',
    'font-variant-numeric': 'supported',
    'line-height': 'supported',
    'letter-spacing': 'supported',
    'word-spacing': 'supported',
    'text-align': 'supported',
    'text-decoration': 'supported',
    'text-transform': 'supported',
    'text-overflow': 'supported',
    'white-space': 'supported',
    'text-wrap': 'supported',
    'text-indent': 'supported',
    'line-clamp': 'supported',
    'caret-color': 'supported',

    'object-fit': 'supported',
    'object-position': 'supported',
    'pointer-events': 'supported',
    'cursor': 'unsupported',
    'list-style': 'supported',
  },
  extensions: {
    masonModular: true,
    masonBatchProtocolV1: true,
    fragmentHost: true,
    materialElevation: true,
    backdropFilter: true,
    conicGradients: true,
  },
  notes: {
    'background-image': 'Supports linear, radial, and conic (SweepGradient) gradients plus multi-layer backgrounds via Background.kt',
    'backdrop-filter': 'BackdropHelper.kt (hardware RenderEffect on API 31+ with fallback)',
    'mix-blend-mode': 'BlendMode on Android Q+ with PorterDuff fallback on older API levels via MasonStacking.kt / Background.kt',
    'cursor': 'Touch-first mobile platform (no PointerIcon wiring in masonkit-release.aar)',
  },
});

/**
 * Modular MasonKit (`1.0.0-rc.17+`) capability profile for Windows WinUI 3
 * (`NativeScript.Mason` C++/WinRT + Direct2D / DirectWrite / Windows.UI.Composition).
 */
export const WINDOWS_MASON_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'windows',
  tier1: 'full',
  css: {
    'background-color': 'supported',
    'background-image': 'supported',
    'background-clip': 'supported',
    'background-size': 'supported',
    'border': 'supported',
    'border-style': 'supported',
    'border-radius': 'supported',
    'opacity': 'supported',
    'visibility': 'supported',

    'box-shadow': 'supported',
    'text-shadow': 'supported',
    'clip-path': 'supported',
    'filter': 'supported',
    'backdrop-filter': 'supported',
    'transform': 'supported',
    'transform-origin': 'supported',
    'mix-blend-mode': 'partial',

    'color': 'supported',
    'font-size': 'supported',
    'font-weight': 'supported',
    'font-style': 'supported',
    'font-stretch': 'supported',
    'font-variant-numeric': 'partial',
    'line-height': 'supported',
    'letter-spacing': 'supported',
    'word-spacing': 'supported',
    'text-align': 'supported',
    'text-decoration': 'supported',
    'text-transform': 'supported',
    'text-overflow': 'supported',
    'white-space': 'supported',
    'text-wrap': 'supported',
    'text-indent': 'supported',
    'line-clamp': 'supported',
    'caret-color': 'unsupported',

    'object-fit': 'supported',
    'object-position': 'supported',
    'pointer-events': 'supported',
    'cursor': 'supported',
    'list-style': 'supported',
  },
  extensions: {
    masonModular: true,
    masonBatchProtocolV1: true,
    winui3NativeScriptMason: true,
    direct2dCssMask: true,
    directWriteTypography: true,
    backdropFilter: true,
    conicGradients: true,
  },
  notes: {
    'background-image': 'Supports linear, radial, and conic gradients plus SVG/raster layers via BackgroundDecode.h + CssMask.h',
    'box-shadow': 'Full outset and inset CSS box-shadow via BoxShadow.h + ShadowBuffer.h',
    'backdrop-filter': 'Composition backdrop filter brush pipeline via FilterEffects.h + VisualApply.h',
    'mix-blend-mode': 'D2D1 blend modes supported on background layers (CssMask.h BlendModeOf); element-level mix-blend-mode compositing not yet wired',
    'font-variant-numeric': 'DirectWrite OpenType font feature tags supported via DWriteText.h; StyleKeys kFontVariantNumeric bitmask wiring pending',
    'caret-color': 'StyleKeys kCaretColor stored; WinUI TextBox caret brush override not wired yet',
    'cursor': 'WinUI InputSystemCursor via ProtectedCursor in Hover.cpp',
  },
});

/**
 * Modular MasonKit (`1.0.0-rc.17+`) capability profile for Linux GTK4
 * (`crates/mason-linux` Rust GTK4 / GSK / Pango renderer).
 */
export const LINUX_MASON_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'linux',
  tier1: 'full',
  css: {
    'background-color': 'supported',
    'background-image': 'supported',
    'background-clip': 'supported',
    'background-size': 'supported',
    'border': 'supported',
    'border-style': 'supported',
    'border-radius': 'supported',
    'opacity': 'supported',
    'visibility': 'supported',

    'box-shadow': 'supported',
    'text-shadow': 'supported',
    'clip-path': 'supported',
    'filter': 'supported',
    'backdrop-filter': 'supported',
    'transform': 'supported',
    'transform-origin': 'supported',
    'mix-blend-mode': 'supported',

    'color': 'supported',
    'font-size': 'supported',
    'font-weight': 'supported',
    'font-style': 'supported',
    'font-stretch': 'supported',
    'font-variant-numeric': 'supported',
    'line-height': 'supported',
    'letter-spacing': 'supported',
    'word-spacing': 'supported',
    'text-align': 'supported',
    'text-decoration': 'supported',
    'text-transform': 'supported',
    'text-overflow': 'supported',
    'white-space': 'supported',
    'text-wrap': 'supported',
    'text-indent': 'supported',
    'line-clamp': 'supported',
    'caret-color': 'unsupported',

    'object-fit': 'supported',
    'object-position': 'supported',
    'pointer-events': 'supported',
    'cursor': 'supported',
    'list-style': 'supported',
  },
  extensions: {
    masonModular: true,
    masonBatchProtocolV1: true,
    gtk4GskSceneGraph: true,
    gtk4Accessible: true,
    backdropFilter: true,
    conicGradients: true,
  },
  notes: {
    'background-image': 'Supports linear, radial, and conic gradients (gsk::Snapshot::append_conic_gradient) plus images via crates/mason-linux/src/paint.rs',
    'backdrop-filter': 'Recorded scene-graph backdrop pass via crates/mason-linux/src/backdrop.rs',
    'mix-blend-mode': 'All 16 GSK blend modes via crates/mason-linux/src/paint.rs',
    'caret-color': 'Explicit CSS caret-color not wired in crates/mason-linux/src/input.rs yet',
    'cursor': 'Native GDK cursors via hover::set_cursor / set_cursor_from_name',
  },
});

/**
 * Modular MasonKit (`1.0.0-rc.17+`) capability profile for Web (standard DOM/CSSOM).
 */
export const WEB_MASON_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'web',
  tier1: 'full',
  css: {
    'background-color': 'supported',
    'background-image': 'supported',
    'background-clip': 'supported',
    'background-size': 'supported',
    'border': 'supported',
    'border-style': 'supported',
    'border-radius': 'supported',
    'opacity': 'supported',
    'visibility': 'supported',

    'box-shadow': 'supported',
    'text-shadow': 'supported',
    'clip-path': 'supported',
    'filter': 'supported',
    'backdrop-filter': 'supported',
    'transform': 'supported',
    'transform-origin': 'supported',
    'mix-blend-mode': 'supported',

    'color': 'supported',
    'font-size': 'supported',
    'font-weight': 'supported',
    'font-style': 'supported',
    'font-stretch': 'supported',
    'font-variant-numeric': 'supported',
    'line-height': 'supported',
    'letter-spacing': 'supported',
    'word-spacing': 'supported',
    'text-align': 'supported',
    'text-decoration': 'supported',
    'text-transform': 'supported',
    'text-overflow': 'supported',
    'white-space': 'supported',
    'text-wrap': 'supported',
    'text-indent': 'supported',
    'line-clamp': 'supported',
    'caret-color': 'supported',

    'object-fit': 'supported',
    'object-position': 'supported',
    'pointer-events': 'supported',
    'cursor': 'supported',
    'list-style': 'supported',
  },
  extensions: {
    masonModular: true,
    cssGrid: true,
    containerQueries: true,
    keyframes: true,
    colorMix: true,
    backdropFilter: true,
    pseudoElements: true,
    conicGradients: true,
  },
});

export type MasonModularPlatform = 'android' | 'ios' | 'macos' | 'windows' | 'linux' | 'web';

/**
 * Unified modular MasonKit (`1.0.0-rc.17+`) capability lookup covering Android,
 * iOS, macOS, Windows WinUI 3, Linux GTK4, and Web for `--with-mason` builds.
 */
export const MASON_MODULAR_CAPABILITIES: Readonly<Record<MasonModularPlatform, HostCapabilities>> =
  Object.freeze({
    android: ANDROID_MASON_CAPABILITIES,
    ios: IOS_MASON_CAPABILITIES,
    macos: MACOS_MASON_CAPABILITIES,
    windows: WINDOWS_MASON_CAPABILITIES,
    linux: LINUX_MASON_CAPABILITIES,
    web: WEB_MASON_CAPABILITIES,
  });

/**
 * Returns the modular MasonKit (`1.0.0-rc.17+`) capability matrix for a given platform.
 */
export function getMasonModularCapabilities(platform: MasonModularPlatform): HostCapabilities {
  return MASON_MODULAR_CAPABILITIES[platform];
}
