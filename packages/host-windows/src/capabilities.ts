import {
  WINDOWS_MASON_CAPABILITIES,
  defineHostCapabilities,
  type HostCapabilities,
} from '@ns-experiment/host';

/**
 * Declared visual CSS and platform capabilities for `@ns-experiment/host-windows`
 * backed by the active Mason v2 WinUI 3 backend
 * (`packages/layout-mason-windows/platforms/windows/src/NsMasonV2WinUI.cs` —
 * real `Microsoft.UI.Xaml` controls driven by headless Rust `ns-mason-core`).
 *
 * Verified bidirectionally against `NsMasonV2WinUI.cs` by
 * `packages/host/tests/capabilities-sync.spec.ts`.
 *
 * For modular MasonKit (`1.0.0-rc.17+` `NativeScript.Mason` C++/WinRT WinUI 3 +
 * Direct2D/DirectWrite/Composition), use `WINDOWS_MASON_CAPABILITIES`.
 * For the C++ XAML Islands desktop addon (`NsWinUIBackend.cpp`), use
 * `WINDOWS_DESKTOP_HOST_CAPABILITIES`.
 */
export const WINDOWS_HOST_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'windows',
  tier1: 'full',
  css: {
    'background-color': 'supported',
    'background-image': 'partial',
    'background-clip': 'unsupported',
    'background-size': 'unsupported',
    'border': 'supported',
    'border-style': 'unsupported',
    'border-radius': 'supported',
    'opacity': 'supported',
    'visibility': 'supported',

    'box-shadow': 'unsupported',
    'text-shadow': 'unsupported',
    'clip-path': 'unsupported',
    'filter': 'unsupported',
    'backdrop-filter': 'unsupported',
    'transform': 'supported',
    'transform-origin': 'supported',
    'mix-blend-mode': 'unsupported',

    'color': 'supported',
    'font-size': 'supported',
    'font-weight': 'supported',
    'font-style': 'supported',
    'font-stretch': 'unsupported',
    'font-variant-numeric': 'unsupported',
    'line-height': 'supported',
    'letter-spacing': 'supported',
    'word-spacing': 'unsupported',
    'text-align': 'supported',
    'text-decoration': 'supported',
    'text-transform': 'supported',
    'text-overflow': 'supported',
    'white-space': 'partial',
    'text-wrap': 'supported',
    'text-indent': 'unsupported',
    'line-clamp': 'supported',
    'caret-color': 'unsupported',

    'object-fit': 'supported',
    'object-position': 'unsupported',
    'pointer-events': 'supported',
    'cursor': 'unsupported',
    'list-style': 'unsupported',
  },
  extensions: {
    dwmDarkMode: true,
    winui3Xaml: true,
    winui3AutomationProperties: true,
    fragmentHost: false,
  },
  notes: {
    'background-image':
      'Linear gradients via WinUI 3 LinearGradientBrush; radial/conic gradients and url() require modular NativeScript.Mason (WINDOWS_MASON_CAPABILITIES)',
    'border': 'Per-side BorderThickness and BorderBrush on WinUI 3 Border and Control views',
    'border-style':
      'WinUI 3 Border paints solid strokes only; dashed/dotted/double borders require modular NativeScript.Mason (WINDOWS_MASON_CAPABILITIES)',
    'border-radius': 'Per-corner CornerRadius (px and %) on WinUI 3 Border and Control views',
    'box-shadow':
      'Not wired in legacy NsMasonV2WinUI.cs; use modular NativeScript.Mason (WINDOWS_MASON_CAPABILITIES) for full outset/inset box-shadow',
    'transform': '2D MatrixTransform + percentage translate via ApplyTransformVisual',
    'transform-origin': 'Per-axis RenderTransformOrigin (px and %) on WinUI 3 FrameworkElement',
    'font-stretch':
      'Not wired in legacy NsMasonV2WinUI.cs; supported in modular NativeScript.Mason (WINDOWS_MASON_CAPABILITIES)',
    'white-space': 'Maps nowrap and pre wrapping modes via TextBlock.TextWrapping',
    'object-fit': 'Native WinUI 3 Image.Stretch (Fill, Uniform, UniformToFill, None)',
    'object-position':
      'Not wired in legacy NsMasonV2WinUI.cs; supported in modular NativeScript.Mason (WINDOWS_MASON_CAPABILITIES)',
    'cursor':
      'Not wired in legacy NsMasonV2WinUI.cs; supported in modular NativeScript.Mason (WINDOWS_MASON_CAPABILITIES)',
  },
});

/**
 * C++20 WinUI 3 XAML Islands desktop host addon capability profile (`NsWinUIBackend.cpp`).
 * Verified bidirectionally against `NsWinUIBackend.cpp` by
 * `packages/host/tests/capabilities-sync.spec.ts`.
 */
export const WINDOWS_DESKTOP_HOST_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'windows',
  tier1: 'full',
  css: {
    'background-color': 'supported',
    'background-image': 'partial',
    'background-clip': 'unsupported',
    'background-size': 'unsupported',
    'border': 'supported',
    'border-style': 'unsupported',
    'border-radius': 'supported',
    'opacity': 'supported',
    'visibility': 'supported',

    'box-shadow': 'partial',
    'text-shadow': 'unsupported',
    'clip-path': 'unsupported',
    'filter': 'unsupported',
    'backdrop-filter': 'unsupported',
    'transform': 'supported',
    'transform-origin': 'supported',
    'mix-blend-mode': 'unsupported',

    'color': 'supported',
    'font-size': 'supported',
    'font-weight': 'supported',
    'font-style': 'supported',
    'font-stretch': 'supported',
    'font-variant-numeric': 'unsupported',
    'line-height': 'supported',
    'letter-spacing': 'supported',
    'word-spacing': 'unsupported',
    'text-align': 'supported',
    'text-decoration': 'supported',
    'text-transform': 'supported',
    'text-overflow': 'supported',
    'white-space': 'partial',
    'text-wrap': 'supported',
    'text-indent': 'unsupported',
    'line-clamp': 'supported',
    'caret-color': 'unsupported',

    'object-fit': 'supported',
    'object-position': 'partial',
    'pointer-events': 'supported',
    'cursor': 'unsupported',
    'list-style': 'unsupported',
  },
  extensions: {
    dwmDarkMode: true,
    winui3XamlIslands: true,
    windowsAppSdkSelfContained: true,
    winui3AutomationProperties: true,
    fragmentHost: false,
  },
  notes: {
    'background-image': 'Linear gradients via WinUI 3 LinearGradientBrush; radial/conic gradients not yet mapped',
    'border': 'Per-side BorderThickness and BorderBrush on WinUI 3 Border and Control views',
    'border-radius': 'Per-corner CornerRadius (px and %) on WinUI 3 Border and Control views',
    'box-shadow': 'Elevation drop shadows via WinUI 3 ThemeShadow + UIElement.Translation Z-depth',
    'transform': '2D scale, rotate, skew, and translate via WinUI 3 CompositeTransform + RenderTransformOrigin',
    'white-space': 'nowrap and normal wrapping via TextBlock.TextWrapping',
    'object-fit': 'Native WinUI 3 Image.Stretch (Fill, Uniform, UniformToFill, None)',
    'object-position': 'Horizontal/VerticalAlignment placement on WinUI 3 Image',
  },
});

export { WINDOWS_MASON_CAPABILITIES };
export const HOST_CAPABILITIES = WINDOWS_HOST_CAPABILITIES;
