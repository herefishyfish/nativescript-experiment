import { defineHostCapabilities, type HostCapabilities } from '@ns-experiment/host';

/**
 * Declared visual CSS and platform capabilities for `@ns-experiment/host-windows`
 * (real WinUI 3 `Microsoft.UI.Xaml` XAML Islands platform views in `NsWinUIBackend.cpp`).
 *
 * Verified automatically against `NsWinUIBackend.cpp` by
 * `packages/host/tests/capabilities-sync.spec.ts`.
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

export const HOST_CAPABILITIES = WINDOWS_HOST_CAPABILITIES;
