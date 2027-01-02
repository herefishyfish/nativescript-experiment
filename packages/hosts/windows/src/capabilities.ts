import {
  WINDOWS_MASON_CAPABILITIES,
  defineHostCapabilities,
  type HostCapabilities,
} from '@ns-experiment/host';

/**
 * Declared visual CSS and platform capabilities for `@ns-experiment/host-windows`
 * backed by the modular MasonKit WinUI 3 batch backend
 * (`packages/layout/mason/windows/platforms/windows/src/NsMasonBatchWinUI.cs` +
 * `NativeScript.Mason.dll` C++/WinRT + Direct2D / DirectWrite / Composition).
 *
 * Aligned 1:1 with `WINDOWS_MASON_CAPABILITIES` and verified by
 * `packages/hosts/core/tests/capabilities-sync.spec.ts`.
 *
 * For the C++ XAML Islands desktop addon (`NsWinUIBackend.cpp`), use
 * `WINDOWS_DESKTOP_HOST_CAPABILITIES`.
 */
export const WINDOWS_HOST_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'windows',
  tier1: WINDOWS_MASON_CAPABILITIES.tier1,
  css: {
    ...WINDOWS_MASON_CAPABILITIES.css,
  },
  extensions: {
    ...WINDOWS_MASON_CAPABILITIES.extensions,
    dwmDarkMode: true,
    winui3Xaml: true,
    winui3AutomationProperties: true,
    fragmentHost: false,
  },
  ...(WINDOWS_MASON_CAPABILITIES.notes ? { notes: { ...WINDOWS_MASON_CAPABILITIES.notes } } : {}),
});

/**
 * C++20 WinUI 3 XAML Islands desktop host addon capability profile (`NsWinUIBackend.cpp`).
 * Verified bidirectionally against `NsWinUIBackend.cpp` by
 * `packages/hosts/core/tests/capabilities-sync.spec.ts`.
 */
export const WINDOWS_DESKTOP_HOST_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'windows',
  tier1: 'full',
  css: {
    'background-color': 'supported',
    'background-image': 'supported',
    'background-clip': 'unsupported',
    'background-size': 'unsupported',
    'border': 'supported',
    'border-style': 'partial',
    'border-radius': 'supported',
    'opacity': 'supported',
    'visibility': 'supported',

    'box-shadow': 'supported',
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
    'text-indent': 'partial',
    'line-clamp': 'supported',
    'caret-color': 'partial',

    'object-fit': 'supported',
    'object-position': 'partial',
    'pointer-events': 'supported',
    'cursor': 'supported',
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
    'background-image': 'Linear gradients via LinearGradientBrush, radial gradients & url(...) images via cached WIC ImageBrush',
    'border': 'Per-side BorderThickness and BorderBrush on WinUI 3 Border and Control views',
    'border-style': 'none, solid, dashed, and dotted borders via WinUI Border and Shapes.Rectangle StrokeDashArray',
    'border-radius': 'Per-corner CornerRadius (px and %) on WinUI 3 Border and Control views',
    'box-shadow': 'WinUI 3 ThemeShadow elevation + Composition DropShadow color, blur radius, and XY offset',
    'transform': '2D scale, rotate, skew, and translate via WinUI 3 CompositeTransform + RenderTransformOrigin',
    'white-space': 'nowrap and normal wrapping via TextBlock.TextWrapping',
    'text-indent': 'Leading horizontal indent via TextBlock.Padding',
    'caret-color': 'Selection/caret highlight tint via TextBox/PasswordBox SelectionHighlightColor',
    'cursor': 'Native Win32 OS hardware cursors via PointerEntered/WM_SETCURSOR',
    'object-fit': 'Native WinUI 3 Image.Stretch (Fill, Uniform, UniformToFill, None)',
    'object-position': 'Horizontal/VerticalAlignment placement on WinUI 3 Image',
  },
});

export { WINDOWS_MASON_CAPABILITIES };
export const HOST_CAPABILITIES = WINDOWS_HOST_CAPABILITIES;
