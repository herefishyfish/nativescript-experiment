import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CSS_CAPABILITY_KEYS,
  CSS_PROPERTY_TO_CAPABILITY,
  checkCssAgainstCapabilities,
  type CapabilitySupport,
  type CssCapabilityKey,
  type HostCapabilities,
} from '../src/capabilities.js';
import { WEB_HOST_CAPABILITIES } from '../src/web-capabilities.js';
import { ANDROID_HOST_CAPABILITIES } from '../../host-android/src/capabilities.js';
import { LINUX_HOST_CAPABILITIES } from '../../host-linux/src/capabilities.js';
import { WINDOWS_HOST_CAPABILITIES } from '../../host-windows/src/capabilities.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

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
 * Extracts every `"prop-name"` match arm from Rust `declarations.rs`'s main
 * `match name` CSS declaration dispatcher.
 */
function extractRustCssDeclarations(source: string): string[] {
  const matchStart = source.indexOf('        match p {');
  expect(matchStart).toBeGreaterThan(-1);
  const matchEnd = source.indexOf('\n        }\n', matchStart);
  expect(matchEnd).toBeGreaterThan(matchStart);
  const matchBody = source.slice(matchStart, matchEnd);

  const props = new Set<string>();
  const armRe = /^\s{12}(?:\|\s*)?"([a-z-][a-z0-9-]*)"/gm;
  let m: RegExpExecArray | null;
  while ((m = armRe.exec(matchBody)) !== null) {
    props.add(m[1]!);
  }
  const inlineArmRe = /^\s{12}"([a-z-][a-z0-9-]*)"(?:\s*\|\s*"([a-z-][a-z0-9-]*)")+\s*=>/gm;
  while ((m = inlineArmRe.exec(matchBody)) !== null) {
    for (const q of m[0].matchAll(/"([a-z-][a-z0-9-]*)"/g)) {
      props.add(q[1]!);
    }
  }
  return [...props].sort();
}

type NativeCodeProbe = (nativeSource: string) => boolean;

/**
 * Per-platform code probes verifying that each `CssCapabilityKey` actually has
 * (or lacks) a real native implementation in that host's backend source.
 *
 * Bi-directional enforcement:
 * - Declared `supported` / `partial` MUST match the native implementation probe (no overclaiming).
 * - Declared `unsupported` MUST NOT match the native implementation probe (no forgotten updates).
 */
const ANDROID_CODE_PROBES: Readonly<Record<CssCapabilityKey, NativeCodeProbe>> = {
  'background-color': (s) => /VISUAL_HAS_BG_COLOR/.test(s),
  'background-image': (s) => /VISUAL_HAS_GRADIENT/.test(s) && /LinearGradient/.test(s),
  'background-clip': (s) => /backgroundClip\b/.test(s) && /applyBackgroundClip|CLIP_TEXT/.test(s),
  'background-size': (s) => /backgroundSize\b/.test(s) && /applyBackgroundSize|BG_SIZE_COVER/.test(s),
  'border': (s) => /VISUAL_HAS_BORDER/.test(s),
  'border-style': (s) => /BORDER_DASHED|borderStyle/.test(s),
  'border-radius': (s) => /VISUAL_HAS_RADIUS/.test(s),
  'opacity': (s) => /VISUAL_HAS_OPACITY/.test(s),
  'visibility': (s) => /VISIBILITY_HIDDEN|View\.INVISIBLE/.test(s),
  'box-shadow': (s) => /VISUAL_HAS_BOX_SHADOW/.test(s) && /boxShadows/.test(s),
  'text-shadow': (s) => /textShadowCount\s*>\s*0/.test(s) && /setShadowLayer/.test(s),
  'clip-path': (s) => /VISUAL_HAS_CLIP_PATH/.test(s) && /clipPathSpec/.test(s),
  'filter': (s) => /VISUAL_HAS_FILTER/.test(s) && /ColorMatrixColorFilter|RenderEffect/.test(s),
  'backdrop-filter': (s) => /backdropFilterCount\s*>\s*0/.test(s) && /createBlurEffect|backdropBlur/.test(s),
  'transform': (s) => /VISUAL_HAS_TRANSFORM/.test(s) && /applyViewTransform/.test(s),
  'transform-origin': (s) => /pivotX|originX/.test(s) && /applyViewTransform/.test(s),
  'mix-blend-mode': (s) => /mixBlendMode/.test(s) && /BlendMode|PorterDuff/.test(s),
  'color': (s) => /setTextColor/.test(s),
  'font-size': (s) => /setTextSize/.test(s),
  'font-weight': (s) => /fontWeight/.test(s) && /Typeface/.test(s),
  'font-style': (s) => /FONT_STYLE_ITALIC|Typeface\.ITALIC/.test(s),
  'font-stretch': (s) => /fontStretch/.test(s) && /fontVariationSettings|wdth/.test(s),
  'font-variant-numeric': (s) => /fontVariantNumeric|fontFeatureSettings/.test(s),
  'line-height': (s) => /visual\.lineHeight\s*>\s*0f/.test(s),
  'letter-spacing': (s) => /visual\.letterSpacing/.test(s) && /tv\.letterSpacing/.test(s),
  'word-spacing': (s) => /wordSpacing/.test(s) && /wordSpacing\s*>\s*0f/.test(s),
  'text-align': (s) => /textAlign/.test(s) && /Gravity\./.test(s),
  'text-decoration': (s) => /textDecoration|UNDERLINE_TEXT_FLAG|STRIKE_THRU_TEXT_FLAG/.test(s),
  'text-transform': (s) => /transformText\(/.test(s),
  'text-overflow': (s) => /TEXT_OVERFLOW_ELLIPSIS|TruncateAt\.END/.test(s),
  'white-space': (s) => /WHITE_SPACE_NOWRAP|setSingleLine/.test(s),
  'text-wrap': (s) => /setSingleLine|maxLines/.test(s),
  'text-indent': (s) => /textIndent/.test(s) && /LeadingMarginSpan/.test(s),
  'line-clamp': (s) => /lineClamp|maxLines/.test(s),
  'caret-color': (s) => /caretColor/.test(s) && /textCursorDrawable/.test(s),
  'object-fit': (s) => /applyImageObjectFit/.test(s),
  'object-position': (s) => /objectPosX/.test(s) && /applyImageObjectFit/.test(s),
  'pointer-events': (s) => /POINTER_EVENTS_NONE/.test(s) && /pointerEventsNone/.test(s),
  'cursor': (s) => /PointerIcon\.getSystemIcon/.test(s),
  'list-style': (s) => /listStyleType/.test(s) && /BulletSpan|listMarker/.test(s),
};

const WINDOWS_CODE_PROBES: Readonly<Record<CssCapabilityKey, NativeCodeProbe>> = {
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

const LINUX_CODE_PROBES: Readonly<Record<CssCapabilityKey, NativeCodeProbe>> = {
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
    const rustDeclarations = readFileSync(
      path.join(REPO_ROOT, 'packages/layout-mason/crates/ns-mason-core/src/css/declarations.rs'),
      'utf8',
    );
    const rustProps = extractRustCssDeclarations(rustDeclarations);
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

  it('every host-<os> and web target declares an explicit support level for all CSS_CAPABILITY_KEYS', () => {
    const allHosts: HostCapabilities[] = [
      ANDROID_HOST_CAPABILITIES,
      WINDOWS_HOST_CAPABILITIES,
      LINUX_HOST_CAPABILITIES,
      WEB_HOST_CAPABILITIES,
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

  it('WEB_HOST_CAPABILITIES marks all CSS_CAPABILITY_KEYS supported with modern web extensions', () => {
    expect(WEB_HOST_CAPABILITIES.platform).toBe('web');
    expect(WEB_HOST_CAPABILITIES.tier1).toBe('full');
    expect(Object.keys(WEB_HOST_CAPABILITIES.css)).toHaveLength(CSS_CAPABILITY_KEYS.length);
    for (const key of CSS_CAPABILITY_KEYS) {
      expect(WEB_HOST_CAPABILITIES.css[key]).toBe('supported');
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

  it('Android HOST_CAPABILITIES matches NsMasonViews.kt + NsCssDrawable.kt + NsMasonBackend.kt bidirectionally', () => {
    const androidDir = path.join(
      REPO_ROOT,
      'packages/layout-mason-android/platforms/android/src/main/java/org/nativescript/experiment/mason',
    );
    const androidSource = [
      readFileSync(path.join(androidDir, 'NsMasonViews.kt'), 'utf8'),
      readFileSync(path.join(androidDir, 'NsCssDrawable.kt'), 'utf8'),
      readFileSync(path.join(androidDir, 'NsMasonBackend.kt'), 'utf8'),
    ].join('\n');

    const mismatches = auditHostCapabilitiesAgainstCode(
      ANDROID_HOST_CAPABILITIES,
      androidSource,
      ANDROID_CODE_PROBES,
    );
    expect(mismatches).toEqual([]);
  });

  it('Windows HOST_CAPABILITIES matches NsWinUIBackend.cpp bidirectionally', () => {
    const winSource = readFileSync(
      path.join(REPO_ROOT, 'packages/host-windows/platforms/windows/src/NsWinUIBackend.cpp'),
      'utf8',
    );
    const mismatches = auditHostCapabilitiesAgainstCode(
      WINDOWS_HOST_CAPABILITIES,
      winSource,
      WINDOWS_CODE_PROBES,
    );
    expect(mismatches).toEqual([]);
  });

  it('Linux HOST_CAPABILITIES matches NsGtk4Backend.cpp bidirectionally', () => {
    const linuxSource = readFileSync(
      path.join(REPO_ROOT, 'packages/host-linux/platforms/linux/src/NsGtk4Backend.cpp'),
      'utf8',
    );
    const mismatches = auditHostCapabilitiesAgainstCode(
      LINUX_HOST_CAPABILITIES,
      linuxSource,
      LINUX_CODE_PROBES,
    );
    expect(mismatches).toEqual([]);
  });

  it('catches both forged overclaims and forged stale unsupported entries (mutation self-test)', () => {
    const winSource = readFileSync(
      path.join(REPO_ROOT, 'packages/host-windows/platforms/windows/src/NsWinUIBackend.cpp'),
      'utf8',
    );
    const linuxSource = readFileSync(
      path.join(REPO_ROOT, 'packages/host-linux/platforms/linux/src/NsGtk4Backend.cpp'),
      'utf8',
    );

    const forgedOverclaim: HostCapabilities = {
      ...WINDOWS_HOST_CAPABILITIES,
      css: { ...WINDOWS_HOST_CAPABILITIES.css, 'backdrop-filter': 'supported' },
    };
    const overclaimErrors = auditHostCapabilitiesAgainstCode(
      forgedOverclaim,
      winSource,
      WINDOWS_CODE_PROBES,
    );
    expect(overclaimErrors).toHaveLength(1);
    expect(overclaimErrors[0]).toContain('OVERCLAIM [windows] "backdrop-filter"');

    const forgedStale: HostCapabilities = {
      ...LINUX_HOST_CAPABILITIES,
      css: { ...LINUX_HOST_CAPABILITIES.css, 'box-shadow': 'unsupported' },
    };
    const staleErrors = auditHostCapabilitiesAgainstCode(
      forgedStale,
      linuxSource,
      LINUX_CODE_PROBES,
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

    const winDiags = checkCssAgainstCapabilities(sampleCss, WINDOWS_HOST_CAPABILITIES, {
      filePath: 'src/app.css',
    });
    expect(winDiags.map((d) => d.capability).sort()).toEqual(['backdrop-filter']);

    const androidDiags = checkCssAgainstCapabilities(sampleCss, ANDROID_HOST_CAPABILITIES, {
      filePath: 'src/app.css',
    });
    expect(androidDiags.map((d) => d.capability)).toEqual(['backdrop-filter']);

    const linuxDiags = checkCssAgainstCapabilities(sampleCss, LINUX_HOST_CAPABILITIES, {
      filePath: 'src/app.css',
    });
    expect(linuxDiags.map((d) => d.capability)).toEqual(['backdrop-filter']);

    const webDiags = checkCssAgainstCapabilities(sampleCss, WEB_HOST_CAPABILITIES, {
      filePath: 'src/app.css',
    });
    expect(webDiags).toEqual([]);

    // Platform-suffixed stylesheet is explicitly scoped and produces zero diagnostics
    const scopedDiags = checkCssAgainstCapabilities(sampleCss, WINDOWS_HOST_CAPABILITIES, {
      filePath: 'src/app.android.css',
    });
    expect(scopedDiags).toEqual([]);

    const webScopedDiags = checkCssAgainstCapabilities(sampleCss, WINDOWS_HOST_CAPABILITIES, {
      filePath: 'src/app.web.css',
    });
    expect(webScopedDiags).toEqual([]);
  });
});
