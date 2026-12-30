#nullable disable
// NativeScript Mason v2 — Native WinUI 3 Backend (.NET 10 / Microsoft.WindowsAppSDK 1.6)
//
// 100% real Microsoft.UI.Xaml.Controls (Panel, Border, TextBlock, Image, ScrollViewer,
// TextBox, PasswordBox) driven directly by headless Rust `ns-mason-core` (`ns_mason_core.dll`).
// Zero custom GPU/Direct2D widget drawing, zero `@triniwiz/nativescript-masonkit`.
//
// Exposed to JS via `@nativescript/windows` DotNetBridge as:
//   globalThis.NativeScript.Experiment.MasonV2.NsMasonWinUIBackend

using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.UI;
using Microsoft.UI.Input;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.Foundation;
using Windows.System;
using Windows.UI;
using Windows.UI.Text;

namespace NativeScript.Experiment.MasonV2
{
    // =========================================================================
    // P/Invoke C ABI structs & functions matching `ns_mason_v2.h` v2.1.0
    // Pure blittable sequential layout (zero `unsafe` required).
    // =========================================================================

    [StructLayout(LayoutKind.Sequential)]
    internal struct NsLayoutRect
    {
        public uint NodeId;
        public uint FlatParentId;
        public float X;
        public float Y;
        public float Width;
        public float Height;
        public float FlatX;
        public float FlatY;
        public uint Flags;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct NsMeasureSize
    {
        public float Width;
        public float Height;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct NsBorderSpec
    {
        public float Width0, Width1, Width2, Width3;             // TRBL in px
        public uint Color0, Color1, Color2, Color3;              // TRBL 0xRRGGBBAA
        public float RadiusX0, RadiusX1, RadiusX2, RadiusX3;     // TL, TR, BR, BL
        public float RadiusY0, RadiusY1, RadiusY2, RadiusY3;     // TL, TR, BR, BL
        public byte Style0, Style1, Style2, Style3;              // TRBL border style
        public byte RadiusIsPercent0, RadiusIsPercent1, RadiusIsPercent2, RadiusIsPercent3;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct NsGradientStop
    {
        public uint ColorRgba;
        public float Position;
        public byte HasPosition;
        public byte PositionIsPx;
        public byte Pad0;
        public byte Pad1;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct NsGradient
    {
        public byte Kind;
        public byte Repeating;
        public byte Shape;
        public byte StopCount;
        public float AngleDeg;
        public float CenterX;
        public float CenterY;
        public byte CenterIsPct0;
        public byte CenterIsPct1;
        public byte Pad0;
        public byte Pad1;
        public NsGradientStop Stop0;
        public NsGradientStop Stop1;
        public NsGradientStop Stop2;
        public NsGradientStop Stop3;
        public NsGradientStop Stop4;
        public NsGradientStop Stop5;
        public NsGradientStop Stop6;
        public NsGradientStop Stop7;

        public NsGradientStop GetStop(int index)
        {
            switch (index)
            {
                case 0: return Stop0;
                case 1: return Stop1;
                case 2: return Stop2;
                case 3: return Stop3;
                case 4: return Stop4;
                case 5: return Stop5;
                case 6: return Stop6;
                default: return Stop7;
            }
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct NsShadow
    {
        public float OffsetX;
        public float OffsetY;
        public float Blur;
        public float Spread;
        public uint ColorRgba;
        public byte Inset;
        public byte Pad0, Pad1, Pad2;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct NsFilterOp
    {
        public byte Kind;
        public byte Pad0, Pad1, Pad2;
        public float Value;
        public float AuxX;
        public float AuxY;
        public float AuxBlur;
        public uint ColorRgba;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct NsClipPath
    {
        public byte Kind;
        public byte PointCount;
        public byte PointsIsPct;
        public byte ParamsIsPct;
        public float Param0, Param1, Param2, Param3, Param4, Param5, Param6, Param7;
        public float RoundRadius;
        public float PointX0, PointX1, PointX2, PointX3, PointX4, PointX5, PointX6, PointX7;
        public float PointX8, PointX9, PointX10, PointX11, PointX12, PointX13, PointX14, PointX15;
        public float PointY0, PointY1, PointY2, PointY3, PointY4, PointY5, PointY6, PointY7;
        public float PointY8, PointY9, PointY10, PointY11, PointY12, PointY13, PointY14, PointY15;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct NsTransformVisual
    {
        public float M0, M1, M2, M3, M4, M5; // [a, b, c, d, tx, ty]
        public float OriginX;
        public float OriginY;
        public float TranslatePctX;
        public float TranslatePctY;
        public byte HasTransform;
        public byte OriginIsPct0;
        public byte OriginIsPct1;
        public byte Pad;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct NsTextVisual
    {
        public uint Color;
        public float FontSize;
        public ushort FontWeight;
        public byte FontStyle;
        public byte FontStretch;
        public float LineHeight;
        public float LetterSpacing;
        public float WordSpacing;
        public uint DecorationColor;
        public float DecorationThickness;
        public float TextIndent;
        public uint CaretColor;
        public ushort LineClamp;
        public byte LineHeightIsPx;
        public byte TextAlign;
        public byte DecorationLine;
        public byte DecorationStyle;
        public byte TextTransform;
        public byte TextOverflow;
        public byte WhiteSpace;
        public byte TextWrap;
        public byte VerticalAlign;
        public byte FontVariantNumeric;
        public byte TextShadowCount;
        public byte Pad0, Pad1, Pad2;
        public NsShadow TextShadow0;
        public NsShadow TextShadow1;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct NsVisualStyle
    {
        public uint VisualFlags;
        public uint BackgroundColor;
        public float Opacity;
        public int ZIndex;
        public float ObjectPosX;
        public float ObjectPosY;
        public byte ObjectPosIsPct0;
        public byte ObjectPosIsPct1;
        public byte BackgroundClip;
        public byte BackgroundSizeMode;
        public byte Visibility;
        public byte ObjectFit;
        public byte PointerEvents;
        public byte Cursor;
        public byte MixBlendMode;
        public byte ListStyleType;
        public byte ListStylePosition;
        public byte Direction;
        public byte WritingMode;
        public byte GradientCount;
        public byte BoxShadowCount;
        public byte FilterCount;
        public byte BackdropFilterCount;
        public byte Pad0, Pad1, Pad2;
        public NsBorderSpec Border;
        public NsGradient Gradient0;
        public NsGradient Gradient1;
        public NsShadow BoxShadow0;
        public NsShadow BoxShadow1;
        public NsShadow BoxShadow2;
        public NsShadow BoxShadow3;
        public NsFilterOp Filter0;
        public NsFilterOp Filter1;
        public NsFilterOp Filter2;
        public NsFilterOp Filter3;
        public NsFilterOp Filter4;
        public NsFilterOp Filter5;
        public NsFilterOp BackdropFilter0;
        public NsFilterOp BackdropFilter1;
        public NsClipPath ClipPath;
        public NsTransformVisual Transform;
        public NsTextVisual Text;
    }

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    internal delegate NsMeasureSize NsMasonMeasureFn(
        IntPtr userCtx,
        uint nodeId,
        float knownWidth,
        float knownHeight,
        float availableWidth,
        float availableHeight);

    internal static class NsMasonNative
    {
        private const string DllName = "ns_mason_core.dll";

        // Layout modes
        internal const byte LayoutCssFlex = 0;
        internal const byte LayoutCssGrid = 1;
        internal const byte LayoutCssBlock = 2;
        internal const byte LayoutNone = 3;

        // Node flags
        internal const uint NodeNone = 0u;
        internal const uint NodeHasPaint = 1u << 1;
        internal const uint NodeClips = 1u << 2;
        internal const uint NodeInteractive = 1u << 3;
        internal const uint NodeIsRoot = 1u << 7;
        internal const uint NodeCustomMeasure = 1u << 8;
        internal const uint NodeTextMeasure = 1u << 9;

        // Rect flags
        internal const uint RectCollapsed = 1u << 1;

        // Prop IDs
        internal const ushort PropOverflowX = 74;
        internal const ushort PropOverflowY = 75;
        internal const int OverflowVisible = 0;
        internal const int OverflowClip = 1;
        internal const int OverflowHidden = 2;
        internal const int OverflowScroll = 3;

        // Visual flags
        internal const uint VisualHasBgColor = 1u << 0;
        internal const uint VisualHasGradient = 1u << 1;
        internal const uint VisualHasBorder = 1u << 2;
        internal const uint VisualHasRadius = 1u << 3;
        internal const uint VisualHasTransform = 1u << 8;
        internal const uint VisualHasTextStyle = 1u << 9;
        internal const uint VisualHasOpacity = 1u << 10;
        internal const uint VisualHasZIndex = 1u << 11;

        // Constants
        internal const byte GradientLinear = 1;
        internal const byte VisibilityVisible = 0;
        internal const byte VisibilityHidden = 1;
        internal const byte VisibilityCollapse = 2;
        internal const byte PointerEventsNone = 1;
        internal const byte TextDecoUnderline = 1 << 0;
        internal const byte TextDecoLineThrough = 1 << 1;

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern uint ns_mason_version();

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr ns_mason_create(uint initialCapacity);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern void ns_mason_destroy(IntPtr engine);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_create_node(IntPtr engine, uint nodeId, byte layoutMode, uint flags);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_destroy_node(IntPtr engine, uint nodeId);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_append_child(IntPtr engine, uint parentId, uint childId);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_insert_before(IntPtr engine, uint parentId, uint childId, uint refChildId);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_remove_child(IntPtr engine, uint parentId, uint childId);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_set_style_i32(IntPtr engine, uint nodeId, ushort propId, int value);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_set_node_flags(IntPtr engine, uint nodeId, uint setMask, uint clearMask);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_mark_dirty(IntPtr engine, uint nodeId);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_set_measure_callback(
            IntPtr engine,
            uint nodeId,
            NsMasonMeasureFn callback,
            IntPtr userCtx);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_compute_and_collect(
            IntPtr engine,
            uint rootId,
            float availWidth,
            float availHeight,
            [Out] NsLayoutRect[] outRects,
            uint maxRects);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_get_rect(IntPtr engine, uint nodeId, out NsLayoutRect outRect);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_set_viewport_basis(
            IntPtr engine,
            float vw,
            float vh,
            float rootFontPx,
            float dpiScale);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_apply_css_block(
            IntPtr engine,
            uint nodeId,
            byte[] cssUtf8,
            nuint cssLen);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_get_visual_style(IntPtr engine, uint nodeId, out NsVisualStyle outVisual);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ns_mason_get_paint_order(
            IntPtr engine,
            uint parentId,
            [Out] uint[] outChildIds,
            uint maxChildren);
    }

    // =========================================================================
    // Real WinUI 3 Container Panel driven by Rust ns-mason-core
    // =========================================================================

    public sealed class NsMasonPanel : Panel
    {
        internal int NodeId;
        internal NsMasonWinUIBackend Owner;
        internal bool IsRootPanel;
        internal bool IsScrollContent;

        private Border _chromeBorder;
        private bool _clipToBounds;
        private float _lastRootAvailW = float.NaN;
        private float _lastRootAvailH = float.NaN;

        internal bool ClipToBounds
        {
            get => _clipToBounds;
            set
            {
                if (_clipToBounds == value) return;
                _clipToBounds = value;
                if (!value)
                {
                    Clip = null;
                }
                else
                {
                    UpdateClipGeometry(ActualWidth, ActualHeight);
                }
                InvalidateArrange();
            }
        }

        internal Border EnsureChromeBorder()
        {
            if (_chromeBorder == null)
            {
                _chromeBorder = new Border
                {
                    IsHitTestVisible = false,
                };
                Canvas.SetZIndex(_chromeBorder, -1000000);
                Children.Insert(0, _chromeBorder);
            }
            return _chromeBorder;
        }

        internal void ClearChromeBorder()
        {
            if (_chromeBorder != null)
            {
                _chromeBorder.Background = null;
                _chromeBorder.BorderBrush = null;
                _chromeBorder.BorderThickness = new Thickness(0);
                _chromeBorder.CornerRadius = new CornerRadius(0);
            }
        }

        internal bool IsChromeElement(UIElement element)
        {
            return _chromeBorder != null && ReferenceEquals(element, _chromeBorder);
        }

        internal void UpdateClipGeometry(double width, double height)
        {
            if (!_clipToBounds)
            {
                if (Clip != null) Clip = null;
                return;
            }
            double w = width > 0 && !double.IsNaN(width) && !double.IsInfinity(width) ? width : 0;
            double h = height > 0 && !double.IsNaN(height) && !double.IsInfinity(height) ? height : 0;
            if (Clip is RectangleGeometry rg)
            {
                rg.Rect = new Rect(0, 0, w, h);
            }
            else
            {
                Clip = new RectangleGeometry { Rect = new Rect(0, 0, w, h) };
            }
        }

        protected override Size MeasureOverride(Size availableSize)
        {
            if (Owner == null || NodeId == 0)
            {
                return new Size(0, 0);
            }

            bool actAsRoot = !IsScrollContent && (IsRootPanel || Owner.GetParentId(NodeId) == 0);
            if (actAsRoot)
            {
                float availW = (double.IsInfinity(availableSize.Width) || double.IsNaN(availableSize.Width))
                    ? -1.0f
                    : (float)Math.Max(0.0, availableSize.Width);
                float availH = (double.IsInfinity(availableSize.Height) || double.IsNaN(availableSize.Height))
                    ? -1.0f
                    : (float)Math.Max(0.0, availableSize.Height);

                float scale = 1.0f;
                try
                {
                    if (XamlRoot != null && XamlRoot.RasterizationScale > 0)
                    {
                        scale = (float)XamlRoot.RasterizationScale;
                    }
                }
                catch { }

                Owner.RunRootLayout(NodeId, availW, availH, scale);
                _lastRootAvailW = availW;
                _lastRootAvailH = availH;
            }

            NsLayoutRect selfRect = Owner.GetNodeRect(NodeId);
            double desiredW = SanitizeDim(selfRect.Width);
            double desiredH = SanitizeDim(selfRect.Height);

            if (_chromeBorder != null)
            {
                _chromeBorder.Measure(new Size(desiredW, desiredH));
            }

            double maxChildRight = 0;
            double maxChildBottom = 0;

            var childIds = Owner.GetChildIds(NodeId);
            if (childIds != null)
            {
                for (int i = 0; i < childIds.Count; i++)
                {
                    int childId = childIds[i];
                    FrameworkElement childEl = Owner.GetOuterElement(childId);
                    if (childEl == null) continue;
                    NsLayoutRect cr = Owner.GetNodeRect(childId);
                    double cw = SanitizeDim(cr.Width);
                    double ch = SanitizeDim(cr.Height);
                    childEl.Measure(new Size(cw, ch));
                    double right = SanitizeCoord(cr.X) + cw;
                    double bottom = SanitizeCoord(cr.Y) + ch;
                    if (right > maxChildRight) maxChildRight = right;
                    if (bottom > maxChildBottom) maxChildBottom = bottom;
                }
            }

            if (IsScrollContent)
            {
                // Ensure ScrollViewer knows full scrollable content bounds.
                var rec = Owner.GetRecord(NodeId);
                double padR = rec != null ? rec.PadRight : 0;
                double padB = rec != null ? rec.PadBottom : 0;
                bool allowV = rec == null || rec.ScrollVertical;
                bool allowH = rec != null && rec.ScrollHorizontal;
                double contentW = allowH ? Math.Max(desiredW, maxChildRight + padR) : desiredW;
                double contentH = allowV ? Math.Max(desiredH, maxChildBottom + padB) : desiredH;
                return new Size(contentW, contentH);
            }

            return new Size(desiredW, desiredH);
        }

        protected override Size ArrangeOverride(Size finalSize)
        {
            if (Owner == null || NodeId == 0)
            {
                return finalSize;
            }

            bool actAsRoot = !IsScrollContent && (IsRootPanel || Owner.GetParentId(NodeId) == 0);
            if (actAsRoot)
            {
                float fw = (float)Math.Max(0.0, SanitizeDim(finalSize.Width));
                float fh = (float)Math.Max(0.0, SanitizeDim(finalSize.Height));
                if (float.IsNaN(_lastRootAvailW) || Math.Abs(fw - _lastRootAvailW) > 0.5f ||
                    float.IsNaN(_lastRootAvailH) || Math.Abs(fh - _lastRootAvailH) > 0.5f)
                {
                    float scale = 1.0f;
                    try
                    {
                        if (XamlRoot != null && XamlRoot.RasterizationScale > 0)
                        {
                            scale = (float)XamlRoot.RasterizationScale;
                        }
                    }
                    catch { }

                    Owner.RunRootLayout(NodeId, fw, fh, scale);
                    _lastRootAvailW = fw;
                    _lastRootAvailH = fh;
                }
            }

            double finalW = SanitizeDim(finalSize.Width);
            double finalH = SanitizeDim(finalSize.Height);

            Owner.UpdateSizeDependentVisuals(NodeId, finalW, finalH);

            if (_chromeBorder != null)
            {
                _chromeBorder.Arrange(new Rect(0, 0, finalW, finalH));
            }

            UpdateClipGeometry(finalW, finalH);

            var childIds = Owner.GetChildIds(NodeId);
            if (childIds != null)
            {
                for (int i = 0; i < childIds.Count; i++)
                {
                    int childId = childIds[i];
                    FrameworkElement childEl = Owner.GetOuterElement(childId);
                    if (childEl == null) continue;
                    NsLayoutRect cr = Owner.GetNodeRect(childId);
                    double cx = SanitizeCoord(cr.X);
                    double cy = SanitizeCoord(cr.Y);
                    double cw = SanitizeDim(cr.Width);
                    double ch = SanitizeDim(cr.Height);
                    childEl.Arrange(new Rect(cx, cy, cw, ch));
                    Owner.UpdateSizeDependentVisuals(childId, cw, ch);
                }
            }

            return finalSize;
        }

        private static double SanitizeDim(double v)
        {
            return (double.IsNaN(v) || double.IsInfinity(v) || v < 0) ? 0.0 : v;
        }

        private static double SanitizeCoord(double v)
        {
            return (double.IsNaN(v) || double.IsInfinity(v)) ? 0.0 : v;
        }
    }

    // =========================================================================
    // Mason v2 WinUI 3 Backend (Singleton + Static JS Bridge)
    // =========================================================================

    public sealed class NsMasonWinUIBackend : IDisposable
    {
        // Shared node opcodes (matching MasonSabOpcode)
        public const int OpcodeView = 0xA0;
        public const int OpcodeText = 0xA1;
        public const int OpcodeImage = 0xA2;
        public const int OpcodeScroll = 0xA3;
        public const int OpcodeInput = 0xA4;
        public const int OpcodeTextArea = 0xA5;
        public const int OpcodeButton = 0xAA;
        public const int OpcodeForeign = 0xFE;

        // Shared event mask bits
        public const int EventTap = 1;
        public const int EventPointer = 2;
        public const int EventHover = 4;
        public const int EventWheel = 8;
        public const int EventContextMenu = 16;
        public const int EventScroll = 32;
        public const int EventInput = 64;
        public const int EventFocus = 128;

        public static NsMasonWinUIBackend Instance { get; } = new NsMasonWinUIBackend();

        /// <summary>Optional .NET EventHandler mirror for hosts preferring event subscription.</summary>
        public event EventHandler<string> NodeEvent;

        private static readonly SolidColorBrush TransparentHitBrush = new SolidColorBrush(Colors.Transparent);

        internal sealed class NodeRecord
        {
            public int Id;
            public int Opcode;
            public int ParentId;
            public readonly List<int> ChildIds = new List<int>();

            public FrameworkElement OuterElement;
            public NsMasonPanel PanelControl;         // VIEW, BUTTON, or inner SCROLL panel
            public Border LeafBorder;                 // Wrapper for TEXT, IMAGE, INPUT, TEXTAREA
            public TextBlock TextControl;             // TEXT
            public Image ImageControl;                // IMAGE
            public BitmapImage ActiveBitmap;          // IMAGE source
            public ScrollViewer ScrollControl;        // SCROLL
            public TextBox TextBoxControl;            // INPUT (non-secure) / TEXTAREA
            public PasswordBox PasswordBoxControl;    // INPUT (secure)
            public FrameworkElement ForeignElement;   // Adopted external WinUI control

            public string RawText = string.Empty;
            public byte TextTransform;
            public string CustomFontFamily;
            public bool ScrollVertical = true;
            public bool ScrollHorizontal;
            public bool ScrollShowIndicator = true;
            public bool InputEditable = true;
            public bool InputSecure;
            public bool InputMultiline;
            public int InputRows = 1;
            public bool SuppressInputEvent;

            // Leaf padding extracted from CSS block (since NsVisualStyle omits padding)
            public double PadTop, PadRight, PadBottom, PadLeft;

            // Percentage radius / transform metadata resolved against finalSize
            public bool HasPercentRadius;
            public float RadiusPctTL, RadiusPctTR, RadiusPctBR, RadiusPctBL;
            public bool HasPercentTransform;
            public NsTransformVisual LastTransform;
            public bool ExplicitClipSet;
            public bool ExplicitClipValue;

            // Event wiring state
            public int EventMask;
            public bool PointerHandlersHooked;
            public bool HoverHandlersHooked;
            public bool WheelHandlerHooked;
            public bool ScrollHandlerHooked;
            public bool InputHandlersHooked;
            public bool FocusHandlersHooked;
            public bool PointerPressedInside;
            public bool HasExplicitVisualBg;
        }

        private IntPtr _engine;
        private int _nextNodeId = 1;
        private int _rootNodeId;
        private readonly Dictionary<int, NodeRecord> _nodes = new Dictionary<int, NodeRecord>();
        private readonly Dictionary<int, Pointer> _activePointers = new Dictionary<int, Pointer>();
        private readonly NsMasonMeasureFn _measureDelegate; // Pinned for lifetime of backend
        private NsLayoutRect[] _rectScratch = new NsLayoutRect[256];
        private Action<int, string, string> _eventCallback;
        private bool _disposed;

        // Cached font lookup (normalized family name -> FontFamily)
        private static readonly object FontCacheLock = new object();
        private static Dictionary<string, string> _bundledFontMap;
        private static readonly Dictionary<string, FontFamily> _resolvedFontCache =
            new Dictionary<string, FontFamily>(StringComparer.OrdinalIgnoreCase);

        private NsMasonWinUIBackend()
        {
            _engine = NsMasonNative.ns_mason_create(256);
            _measureDelegate = OnNativeMeasure;
            if (_engine != IntPtr.Zero)
            {
                NsMasonNative.ns_mason_set_measure_callback(_engine, 0, _measureDelegate, IntPtr.Zero);
            }
        }

        private void EnsureEngine()
        {
            if (_engine == IntPtr.Zero)
            {
                _engine = NsMasonNative.ns_mason_create(256);
                NsMasonNative.ns_mason_set_measure_callback(_engine, 0, _measureDelegate, IntPtr.Zero);
            }
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            _nodes.Clear();
            _activePointers.Clear();
            if (_engine != IntPtr.Zero)
            {
                NsMasonNative.ns_mason_destroy(_engine);
                _engine = IntPtr.Zero;
            }
        }

        // =====================================================================
        // Public Static Bridge API (exact contract for MasonV2WinUIBridge)
        // =====================================================================

        public static uint GetAbiVersion() => NsMasonNative.ns_mason_version();

        public static void SetViewportBasis(float vw, float vh, float rootFontPx, float dpiScale)
        {
            Instance.EnsureEngine();
            NsMasonNative.ns_mason_set_viewport_basis(Instance._engine, vw, vh, rootFontPx, dpiScale);
        }

        public static void Reset() => Instance.ResetInternal();

        public static int CreateNode(int opcode) => Instance.CreateNodeInternal(opcode);

        public static int AdoptForeignElement(object nativeElement) => Instance.AdoptForeignElementInternal(nativeElement);

        public static void DestroyNode(int nodeId) => Instance.DestroyNodeInternal(nodeId);

        public static object GetNativeView(int nodeId) => Instance.GetOuterElement(nodeId);

        public static void AppendChild(int parentId, int childId) => Instance.InsertChildInternal(parentId, childId, -1);

        public static void InsertChild(int parentId, int childId, int index) => Instance.InsertChildInternal(parentId, childId, index);

        public static void RemoveChild(int parentId, int childId) => Instance.RemoveChildInternal(parentId, childId);

        public static void SetRoot(int nodeId) => Instance.SetRootInternal(nodeId);

        public static void MarkDirty(int nodeId) => Instance.MarkDirtyInternal(nodeId);

        public static void ApplyCssBlock(int nodeId, string cssBlock) => Instance.ApplyCssBlockInternal(nodeId, cssBlock);

        public static void SetOpacity(int nodeId, double opacity) => Instance.SetOpacityInternal(nodeId, opacity);

        public static void SetClip(int nodeId, bool clip) => Instance.SetClipInternal(nodeId, clip);

        public static void SetTransform(int nodeId, double tx, double ty, double sx, double sy, double rotateDeg)
            => Instance.SetTransformInternal(nodeId, tx, ty, sx, sy, rotateDeg);

        public static void SetText(int nodeId, string text) => Instance.SetTextInternal(nodeId, text);

        public static void SetFontFamily(int nodeId, string fontFamily) => Instance.SetFontFamilyInternal(nodeId, fontFamily);

        public static void SetImageSrc(int nodeId, string src) => Instance.SetImageSrcInternal(nodeId, src);

        public static void SetImageStretch(int nodeId, string stretch) => Instance.SetImageStretchInternal(nodeId, stretch);

        public static void SetScrollOptions(int nodeId, string orientation, bool showIndicator)
            => Instance.SetScrollOptionsInternal(nodeId, orientation, showIndicator);

        public static void ScrollTo(int nodeId, double x, double y, bool animated)
            => Instance.ScrollToInternal(nodeId, x, y, animated);

        public static string GetScrollOffsetJson(int nodeId) => Instance.GetScrollOffsetJsonInternal(nodeId);

        public static void SetInputProps(int nodeId, string text, string hint, bool editable, bool secure, bool multiline, int rows)
            => Instance.SetInputPropsInternal(nodeId, text, hint, editable, secure, multiline, rows);

        public static void SetInputText(int nodeId, string text) => Instance.SetInputTextInternal(nodeId, text);

        public static void SetInputHint(int nodeId, string hint) => Instance.SetInputHintInternal(nodeId, hint);

        public static void FocusNode(int nodeId) => Instance.FocusNodeInternal(nodeId);

        public static void BlurNode(int nodeId) => Instance.BlurNodeInternal(nodeId);

        public static string GetBoundingRectJson(int nodeId) => Instance.GetBoundingRectJsonInternal(nodeId);

        public static bool SetPointerCapture(int nodeId, int pointerId) => Instance.SetPointerCaptureInternal(nodeId, pointerId);

        public static void ReleasePointerCapture(int nodeId, int pointerId) => Instance.ReleasePointerCaptureInternal(nodeId, pointerId);

        public static void SetEventCallback(Action<int, string, string> callback) => Instance._eventCallback = callback;

        public static void EnableEvents(int nodeId, int eventMask) => Instance.EnableEventsInternal(nodeId, eventMask);

        // =====================================================================
        // Core Node Lifecycle & Tree Operations
        // =====================================================================

        private void ResetInternal()
        {
            foreach (var rec in _nodes.Values)
            {
                UnhookAllEvents(rec);
            }
            _nodes.Clear();
            _activePointers.Clear();
            _rootNodeId = 0;
            _nextNodeId = 1;
            if (_engine != IntPtr.Zero)
            {
                NsMasonNative.ns_mason_destroy(_engine);
                _engine = IntPtr.Zero;
            }
            EnsureEngine();
        }

        private int CreateNodeInternal(int opcode)
        {
            EnsureEngine();
            int id = _nextNodeId++;
            var rec = new NodeRecord
            {
                Id = id,
                Opcode = opcode,
            };

            byte layoutMode = NsMasonNative.LayoutCssFlex;
            uint flags = NsMasonNative.NodeHasPaint;

            switch (opcode)
            {
                case OpcodeText:
                    {
                        layoutMode = NsMasonNative.LayoutCssBlock;
                        flags = NsMasonNative.NodeHasPaint | NsMasonNative.NodeCustomMeasure | NsMasonNative.NodeTextMeasure;
                        var tb = new TextBlock
                        {
                            TextWrapping = TextWrapping.WrapWholeWords,
                            FontSize = 14.0,
                        };
                        var border = new Border
                        {
                            Child = tb,
                            Background = null,
                        };
                        rec.TextControl = tb;
                        rec.LeafBorder = border;
                        rec.OuterElement = border;
                        break;
                    }

                case OpcodeImage:
                    {
                        layoutMode = NsMasonNative.LayoutCssBlock;
                        flags = NsMasonNative.NodeHasPaint | NsMasonNative.NodeCustomMeasure;
                        var img = new Image
                        {
                            Stretch = Stretch.Uniform,
                        };
                        var border = new Border
                        {
                            Child = img,
                            Background = null,
                        };
                        rec.ImageControl = img;
                        rec.LeafBorder = border;
                        rec.OuterElement = border;
                        break;
                    }

                case OpcodeScroll:
                    {
                        layoutMode = NsMasonNative.LayoutCssFlex;
                        flags = NsMasonNative.NodeHasPaint | NsMasonNative.NodeClips | NsMasonNative.NodeInteractive;
                        var contentPanel = new NsMasonPanel
                        {
                            NodeId = id,
                            Owner = this,
                            IsScrollContent = true,
                        };
                        var sv = new ScrollViewer
                        {
                            Content = contentPanel,
                            ZoomMode = ZoomMode.Disabled,
                            VerticalScrollMode = ScrollMode.Auto,
                            VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                            HorizontalScrollMode = ScrollMode.Disabled,
                            HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled,
                        };
                        rec.PanelControl = contentPanel;
                        rec.ScrollControl = sv;
                        rec.OuterElement = sv;
                        break;
                    }

                case OpcodeInput:
                case OpcodeTextArea:
                    {
                        layoutMode = NsMasonNative.LayoutCssBlock;
                        flags = NsMasonNative.NodeHasPaint | NsMasonNative.NodeInteractive | NsMasonNative.NodeCustomMeasure;
                        bool multiline = opcode == OpcodeTextArea;
                        var tb = CreateConfiguredTextBox(multiline, 1);
                        var border = new Border
                        {
                            Child = tb,
                            Background = null,
                        };
                        rec.InputMultiline = multiline;
                        rec.TextBoxControl = tb;
                        rec.LeafBorder = border;
                        rec.OuterElement = border;
                        break;
                    }

                case OpcodeButton:
                case OpcodeView:
                default:
                    {
                        layoutMode = NsMasonNative.LayoutCssFlex;
                        flags = NsMasonNative.NodeHasPaint | NsMasonNative.NodeInteractive;
                        var panel = new NsMasonPanel
                        {
                            NodeId = id,
                            Owner = this,
                        };
                        rec.PanelControl = panel;
                        rec.OuterElement = panel;
                        break;
                    }
            }

            NsMasonNative.ns_mason_create_node(_engine, (uint)id, layoutMode, flags);

            if (opcode == OpcodeScroll)
            {
                NsMasonNative.ns_mason_set_style_i32(_engine, (uint)id, NsMasonNative.PropOverflowY, NsMasonNative.OverflowScroll);
                NsMasonNative.ns_mason_set_style_i32(_engine, (uint)id, NsMasonNative.PropOverflowX, NsMasonNative.OverflowHidden);
            }

            _nodes[id] = rec;
            return id;
        }

        private int AdoptForeignElementInternal(object nativeElement)
        {
            EnsureEngine();
            int id = _nextNodeId++;
            var fe = nativeElement as FrameworkElement;
            var rec = new NodeRecord
            {
                Id = id,
                Opcode = OpcodeForeign,
                ForeignElement = fe,
                OuterElement = fe,
            };

            NsMasonNative.ns_mason_create_node(
                _engine,
                (uint)id,
                NsMasonNative.LayoutCssBlock,
                NsMasonNative.NodeHasPaint | NsMasonNative.NodeInteractive | NsMasonNative.NodeCustomMeasure);

            _nodes[id] = rec;
            return id;
        }

        private void DestroyNodeInternal(int nodeId)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;

            if (rec.ParentId != 0)
            {
                RemoveChildInternal(rec.ParentId, nodeId);
            }

            // Detach any remaining children cleanly
            for (int i = rec.ChildIds.Count - 1; i >= 0; i--)
            {
                int cid = rec.ChildIds[i];
                if (_nodes.TryGetValue(cid, out var childRec))
                {
                    childRec.ParentId = 0;
                    RemoveElementFromPanel(rec.PanelControl, childRec.OuterElement);
                }
            }
            rec.ChildIds.Clear();

            UnhookAllEvents(rec);

            if (_rootNodeId == nodeId)
            {
                _rootNodeId = 0;
            }

            if (_engine != IntPtr.Zero)
            {
                NsMasonNative.ns_mason_destroy_node(_engine, (uint)nodeId);
            }

            _nodes.Remove(nodeId);
            InvalidateRootLayout();
        }

        private void InsertChildInternal(int parentId, int childId, int index)
        {
            if (!_nodes.TryGetValue(parentId, out var parent) || !_nodes.TryGetValue(childId, out var child))
            {
                return;
            }

            // Detach from old parent first if already attached
            if (child.ParentId != 0)
            {
                RemoveChildInternal(child.ParentId, childId);
            }

            int insertIdx = (index < 0 || index > parent.ChildIds.Count) ? parent.ChildIds.Count : index;

            if (insertIdx == parent.ChildIds.Count)
            {
                NsMasonNative.ns_mason_append_child(_engine, (uint)parentId, (uint)childId);
                parent.ChildIds.Add(childId);
            }
            else
            {
                int refChildId = parent.ChildIds[insertIdx];
                NsMasonNative.ns_mason_insert_before(_engine, (uint)parentId, (uint)childId, (uint)refChildId);
                parent.ChildIds.Insert(insertIdx, childId);
            }

            child.ParentId = parentId;

            if (parent.PanelControl != null && child.OuterElement != null)
            {
                // Detach from any foreign WinUI Panel parent just in case
                if (child.OuterElement.Parent is Panel existingPanel && !ReferenceEquals(existingPanel, parent.PanelControl))
                {
                    existingPanel.Children.Remove(child.OuterElement);
                }

                if (!parent.PanelControl.Children.Contains(child.OuterElement))
                {
                    int offset = parent.PanelControl.Children.Count > 0 && parent.PanelControl.IsChromeElement(parent.PanelControl.Children[0]) ? 1 : 0;
                    int xamlIndex = Math.Min(insertIdx + offset, parent.PanelControl.Children.Count);
                    parent.PanelControl.Children.Insert(xamlIndex, child.OuterElement);
                }
            }

            InvalidateAncestors(parentId);
        }

        private void RemoveChildInternal(int parentId, int childId)
        {
            if (!_nodes.TryGetValue(parentId, out var parent)) return;

            int idx = parent.ChildIds.IndexOf(childId);
            if (idx >= 0)
            {
                parent.ChildIds.RemoveAt(idx);
                if (_engine != IntPtr.Zero)
                {
                    NsMasonNative.ns_mason_remove_child(_engine, (uint)parentId, (uint)childId);
                }
            }

            if (_nodes.TryGetValue(childId, out var child))
            {
                if (child.ParentId == parentId)
                {
                    child.ParentId = 0;
                }
                RemoveElementFromPanel(parent.PanelControl, child.OuterElement);
            }

            InvalidateAncestors(parentId);
        }

        private static void RemoveElementFromPanel(Panel panel, FrameworkElement element)
        {
            if (panel == null || element == null) return;
            int idx = panel.Children.IndexOf(element);
            if (idx >= 0)
            {
                panel.Children.RemoveAt(idx);
            }
        }

        private void SetRootInternal(int nodeId)
        {
            if (_rootNodeId != 0 && _nodes.TryGetValue(_rootNodeId, out var prevRoot) && prevRoot.PanelControl != null)
            {
                prevRoot.PanelControl.IsRootPanel = false;
                NsMasonNative.ns_mason_set_node_flags(_engine, (uint)_rootNodeId, 0u, NsMasonNative.NodeIsRoot);
            }

            _rootNodeId = nodeId;
            if (_nodes.TryGetValue(nodeId, out var rec))
            {
                if (rec.PanelControl != null)
                {
                    rec.PanelControl.IsRootPanel = true;
                }
                NsMasonNative.ns_mason_set_node_flags(_engine, (uint)nodeId, NsMasonNative.NodeIsRoot, 0u);
                InvalidateAncestors(nodeId);
            }
        }

        private void MarkDirtyInternal(int nodeId)
        {
            if (_engine == IntPtr.Zero || !_nodes.ContainsKey(nodeId)) return;
            NsMasonNative.ns_mason_mark_dirty(_engine, (uint)nodeId);
            InvalidateAncestors(nodeId);
        }

        // =====================================================================
        // Layout Execution & Rust Measure Callback
        // =====================================================================

        internal int GetParentId(int nodeId)
        {
            return _nodes.TryGetValue(nodeId, out var rec) ? rec.ParentId : 0;
        }

        internal List<int> GetChildIds(int nodeId)
        {
            return _nodes.TryGetValue(nodeId, out var rec) ? rec.ChildIds : null;
        }

        internal FrameworkElement GetOuterElement(int nodeId)
        {
            return _nodes.TryGetValue(nodeId, out var rec) ? rec.OuterElement : null;
        }

        internal NodeRecord GetRecord(int nodeId)
        {
            return _nodes.TryGetValue(nodeId, out var rec) ? rec : null;
        }

        internal NsLayoutRect GetNodeRect(int nodeId)
        {
            if (_engine == IntPtr.Zero) return default;
            NsMasonNative.ns_mason_get_rect(_engine, (uint)nodeId, out var rect);
            return rect;
        }

        internal void RunRootLayout(int rootId, float availWidth, float availHeight, float dpiScale)
        {
            if (_engine == IntPtr.Zero) return;
            if (availWidth > 0 && availHeight > 0)
            {
                NsMasonNative.ns_mason_set_viewport_basis(_engine, availWidth, availHeight, 16.0f, dpiScale > 0 ? dpiScale : 1.0f);
            }

            int needed = _nodes.Count + 16;
            if (_rectScratch.Length < needed)
            {
                _rectScratch = new NsLayoutRect[Math.Max(needed, _rectScratch.Length * 2)];
            }

            int dirtyCount = NsMasonNative.ns_mason_compute_and_collect(
                _engine,
                (uint)rootId,
                availWidth,
                availHeight,
                _rectScratch,
                (uint)_rectScratch.Length);

            if (dirtyCount > _rectScratch.Length)
            {
                _rectScratch = new NsLayoutRect[dirtyCount + 32];
                NsMasonNative.ns_mason_compute_and_collect(
                    _engine,
                    (uint)rootId,
                    availWidth,
                    availHeight,
                    _rectScratch,
                    (uint)_rectScratch.Length);
            }
        }

        private NsMeasureSize OnNativeMeasure(
            IntPtr userCtx,
            uint nodeId,
            float knownWidth,
            float knownHeight,
            float availableWidth,
            float availableHeight)
        {
            if (!_nodes.TryGetValue((int)nodeId, out var rec))
            {
                return default;
            }

            double maxW = ResolveMeasureAxis(knownWidth, availableWidth);
            double maxH = ResolveMeasureAxis(knownHeight, availableHeight);

            try
            {
                if (rec.TextControl != null)
                {
                    if (availableWidth == -2.0f && knownWidth < 0 && rec.TextControl.TextWrapping != TextWrapping.NoWrap)
                    {
                        // MinContent probe for wrapping text
                        maxW = 1.0;
                    }
                    rec.TextControl.Measure(new Size(maxW, maxH));
                    Size ds = rec.TextControl.DesiredSize;
                    float w = knownWidth >= 0 ? knownWidth : (float)Math.Ceiling(SanitizePositive(ds.Width));
                    float h = knownHeight >= 0 ? knownHeight : (float)Math.Ceiling(SanitizePositive(ds.Height));
                    return new NsMeasureSize { Width = w, Height = h };
                }

                if (rec.ImageControl != null)
                {
                    double natW = rec.ActiveBitmap != null ? rec.ActiveBitmap.PixelWidth : 0;
                    double natH = rec.ActiveBitmap != null ? rec.ActiveBitmap.PixelHeight : 0;
                    if (natW > 0 && natH > 0)
                    {
                        if (knownWidth >= 0 && knownHeight >= 0)
                        {
                            return new NsMeasureSize { Width = knownWidth, Height = knownHeight };
                        }
                        if (knownWidth >= 0)
                        {
                            return new NsMeasureSize { Width = knownWidth, Height = (float)(knownWidth * (natH / natW)) };
                        }
                        if (knownHeight >= 0)
                        {
                            return new NsMeasureSize { Width = (float)(knownHeight * (natW / natH)), Height = knownHeight };
                        }
                        double w = !double.IsInfinity(maxW) ? Math.Min(natW, maxW) : natW;
                        double h = !double.IsInfinity(maxH) ? Math.Min(natH, maxH) : natH;
                        return new NsMeasureSize { Width = (float)w, Height = (float)h };
                    }
                    return new NsMeasureSize
                    {
                        Width = knownWidth >= 0 ? knownWidth : 0f,
                        Height = knownHeight >= 0 ? knownHeight : 0f,
                    };
                }

                if (rec.TextBoxControl != null || rec.PasswordBoxControl != null)
                {
                    FrameworkElement inputEl = (FrameworkElement)rec.PasswordBoxControl ?? rec.TextBoxControl;
                    inputEl.Measure(new Size(maxW, maxH));
                    Size ds = inputEl.DesiredSize;
                    float defaultH = rec.InputMultiline ? Math.Max(64f, rec.InputRows * 22f) : 32f;
                    float w = knownWidth >= 0 ? knownWidth : (float)Math.Ceiling(Math.Max(ds.Width, 80.0));
                    float h = knownHeight >= 0 ? knownHeight : (float)Math.Ceiling(Math.Max(ds.Height, defaultH));
                    return new NsMeasureSize { Width = w, Height = h };
                }

                if (rec.ForeignElement != null)
                {
                    rec.ForeignElement.Measure(new Size(maxW, maxH));
                    Size ds = rec.ForeignElement.DesiredSize;
                    float w = knownWidth >= 0 ? knownWidth : (float)Math.Ceiling(SanitizePositive(ds.Width));
                    float h = knownHeight >= 0 ? knownHeight : (float)Math.Ceiling(SanitizePositive(ds.Height));
                    return new NsMeasureSize { Width = w, Height = h };
                }
            }
            catch
            {
                // Keep native layout resilient if WinUI element is not yet attached to a dispatcher/tree.
            }

            return new NsMeasureSize
            {
                Width = knownWidth >= 0 ? knownWidth : 0f,
                Height = knownHeight >= 0 ? knownHeight : 0f,
            };
        }

        private static double ResolveMeasureAxis(float known, float available)
        {
            if (known >= 0 && !float.IsNaN(known) && !float.IsInfinity(known))
            {
                return known;
            }
            if (available >= 0 && !float.IsNaN(available) && !float.IsInfinity(available))
            {
                return available;
            }
            return double.PositiveInfinity;
        }

        private static double SanitizePositive(double v)
        {
            return (double.IsNaN(v) || double.IsInfinity(v) || v < 0) ? 0.0 : v;
        }

        private void InvalidateAncestors(int nodeId)
        {
            int cur = nodeId;
            int guard = 0;
            while (cur != 0 && guard++ < 512 && _nodes.TryGetValue(cur, out var rec))
            {
                if (rec.PanelControl != null)
                {
                    rec.PanelControl.InvalidateMeasure();
                    rec.PanelControl.InvalidateArrange();
                }
                if (rec.OuterElement != null && !ReferenceEquals(rec.OuterElement, rec.PanelControl))
                {
                    rec.OuterElement.InvalidateMeasure();
                    rec.OuterElement.InvalidateArrange();
                }
                cur = rec.ParentId;
            }
        }

        private void InvalidateRootLayout()
        {
            if (_rootNodeId != 0 && _nodes.TryGetValue(_rootNodeId, out var root) && root.OuterElement != null)
            {
                root.OuterElement.InvalidateMeasure();
                root.OuterElement.InvalidateArrange();
            }
        }

        // =====================================================================
        // CSS Block Application & Visual Sync
        // =====================================================================

        private void ApplyCssBlockInternal(int nodeId, string cssBlock)
        {
            if (_engine == IntPtr.Zero || !_nodes.TryGetValue(nodeId, out var rec)) return;

            string css = cssBlock ?? string.Empty;
            byte[] utf8 = Encoding.UTF8.GetBytes(css);
            NsMasonNative.ns_mason_apply_css_block(_engine, (uint)nodeId, utf8, (nuint)utf8.Length);

            if (NsMasonNative.ns_mason_get_visual_style(_engine, (uint)nodeId, out var vis) == 0)
            {
                ApplyVisualStyle(rec, ref vis);
            }

            ApplyCssSidecarProps(rec, css);
            InvalidateAncestors(nodeId);
        }

        private void ApplyVisualStyle(NodeRecord rec, ref NsVisualStyle vis)
        {
            FrameworkElement outer = rec.OuterElement;
            if (outer == null) return;

            // 1. Visibility & Opacity
            bool collapsed = vis.Visibility == NsMasonNative.VisibilityCollapse || vis.Visibility == NsMasonNative.VisibilityHidden;
            outer.Visibility = collapsed ? Visibility.Collapsed : Visibility.Visible;
            if ((vis.VisualFlags & NsMasonNative.VisualHasOpacity) != 0)
            {
                outer.Opacity = Math.Clamp(vis.Opacity, 0.0f, 1.0f);
            }
            else
            {
                outer.Opacity = 1.0;
            }

            // 2. Z-Index & Pointer-Events
            if ((vis.VisualFlags & NsMasonNative.VisualHasZIndex) != 0)
            {
                Canvas.SetZIndex(outer, vis.ZIndex);
            }
            else if (Canvas.GetZIndex(outer) != 0)
            {
                Canvas.SetZIndex(outer, 0);
            }
            outer.IsHitTestVisible = vis.PointerEvents != NsMasonNative.PointerEventsNone;

            // 3. Background (Gradient or Solid) + Border + CornerRadius
            Brush bgBrush = null;
            if ((vis.VisualFlags & NsMasonNative.VisualHasGradient) != 0 && vis.GradientCount > 0)
            {
                bgBrush = BuildGradientBrush(vis.Gradient0);
            }
            if (bgBrush == null && (vis.VisualFlags & NsMasonNative.VisualHasBgColor) != 0)
            {
                Color c = ColorFromRgba(vis.BackgroundColor);
                if (c.A > 0)
                {
                    bgBrush = new SolidColorBrush(c);
                }
            }
            rec.HasExplicitVisualBg = bgBrush != null;

            bool hasBorder = (vis.VisualFlags & NsMasonNative.VisualHasBorder) != 0 &&
                             (vis.Border.Width0 > 0 || vis.Border.Width1 > 0 || vis.Border.Width2 > 0 || vis.Border.Width3 > 0);
            bool hasRadius = (vis.VisualFlags & NsMasonNative.VisualHasRadius) != 0 &&
                             (vis.Border.RadiusX0 > 0 || vis.Border.RadiusX1 > 0 || vis.Border.RadiusX2 > 0 || vis.Border.RadiusX3 > 0);

            rec.HasPercentRadius =
                vis.Border.RadiusIsPercent0 != 0 ||
                vis.Border.RadiusIsPercent1 != 0 ||
                vis.Border.RadiusIsPercent2 != 0 ||
                vis.Border.RadiusIsPercent3 != 0;
            if (rec.HasPercentRadius)
            {
                rec.RadiusPctTL = vis.Border.RadiusIsPercent0 != 0 ? vis.Border.RadiusX0 : -vis.Border.RadiusX0;
                rec.RadiusPctTR = vis.Border.RadiusIsPercent1 != 0 ? vis.Border.RadiusX1 : -vis.Border.RadiusX1;
                rec.RadiusPctBR = vis.Border.RadiusIsPercent2 != 0 ? vis.Border.RadiusX2 : -vis.Border.RadiusX2;
                rec.RadiusPctBL = vis.Border.RadiusIsPercent3 != 0 ? vis.Border.RadiusX3 : -vis.Border.RadiusX3;
            }

            Thickness borderThickness = hasBorder
                ? new Thickness(
                    Math.Max(0, vis.Border.Width3), // Left
                    Math.Max(0, vis.Border.Width0), // Top
                    Math.Max(0, vis.Border.Width1), // Right
                    Math.Max(0, vis.Border.Width2)) // Bottom
                : new Thickness(0);

            Brush borderBrush = hasBorder ? new SolidColorBrush(PickBorderColor(vis.Border)) : null;

            CornerRadius cornerRadius = hasRadius && !rec.HasPercentRadius
                ? new CornerRadius(
                    Math.Max(0, vis.Border.RadiusX0),
                    Math.Max(0, vis.Border.RadiusX1),
                    Math.Max(0, vis.Border.RadiusX2),
                    Math.Max(0, vis.Border.RadiusX3))
                : new CornerRadius(0);

            if (rec.LeafBorder != null)
            {
                rec.LeafBorder.Background = bgBrush ?? (rec.EventMask != 0 ? TransparentHitBrush : null);
                rec.LeafBorder.BorderThickness = borderThickness;
                rec.LeafBorder.BorderBrush = borderBrush;
                if (!rec.HasPercentRadius)
                {
                    rec.LeafBorder.CornerRadius = cornerRadius;
                }
            }
            else if (rec.ScrollControl != null)
            {
                rec.ScrollControl.Background = bgBrush;
                rec.ScrollControl.BorderThickness = borderThickness;
                rec.ScrollControl.BorderBrush = borderBrush;
                if (!rec.HasPercentRadius)
                {
                    rec.ScrollControl.CornerRadius = cornerRadius;
                }
            }
            else if (rec.PanelControl != null)
            {
                if (bgBrush != null || hasBorder || hasRadius)
                {
                    var chrome = rec.PanelControl.EnsureChromeBorder();
                    chrome.Background = bgBrush;
                    chrome.BorderThickness = borderThickness;
                    chrome.BorderBrush = borderBrush;
                    if (!rec.HasPercentRadius)
                    {
                        chrome.CornerRadius = cornerRadius;
                    }
                }
                else
                {
                    rec.PanelControl.ClearChromeBorder();
                }
                EnsurePanelHitTestBackground(rec);
            }

            // 4. Transform
            if ((vis.VisualFlags & NsMasonNative.VisualHasTransform) != 0 && vis.Transform.HasTransform != 0)
            {
                rec.LastTransform = vis.Transform;
                rec.HasPercentTransform =
                    Math.Abs(vis.Transform.TranslatePctX) > 1e-5f ||
                    Math.Abs(vis.Transform.TranslatePctY) > 1e-5f ||
                    vis.Transform.OriginIsPct0 == 0 ||
                    vis.Transform.OriginIsPct1 == 0;
                ApplyTransformVisual(outer, ref vis.Transform, outer.ActualWidth, outer.ActualHeight);
            }
            else
            {
                rec.HasPercentTransform = false;
                if (outer.RenderTransform is MatrixTransform)
                {
                    outer.RenderTransform = null;
                }
            }

            // 5. Typography (TextBlock / TextBox / PasswordBox)
            if (rec.TextControl != null)
            {
                ApplyTextVisual(rec, ref vis.Text);
            }
            else if (rec.TextBoxControl != null || rec.PasswordBoxControl != null)
            {
                ApplyInputTypography(rec, ref vis.Text);
            }

            // 6. Image object-fit
            if (rec.ImageControl != null && vis.ObjectFit <= 4)
            {
                switch (vis.ObjectFit)
                {
                    case 0: rec.ImageControl.Stretch = Stretch.Fill; break;
                    case 1:
                    case 4: rec.ImageControl.Stretch = Stretch.Uniform; break;
                    case 2: rec.ImageControl.Stretch = Stretch.UniformToFill; break;
                    case 3: rec.ImageControl.Stretch = Stretch.None; break;
                }
            }
        }

        private void ApplyTextVisual(NodeRecord rec, ref NsTextVisual tv)
        {
            TextBlock tb = rec.TextControl;
            if (tb == null) return;

            tb.Foreground = new SolidColorBrush(ColorFromRgba(tv.Color));
            double fontSize = tv.FontSize > 0 ? tv.FontSize : 14.0;
            tb.FontSize = fontSize;

            ushort weight = tv.FontWeight >= 100 && tv.FontWeight <= 950 ? tv.FontWeight : (ushort)400;
            tb.FontWeight = new FontWeight { Weight = weight };

            tb.FontStyle = tv.FontStyle == 1
                ? FontStyle.Italic
                : (tv.FontStyle == 2 ? FontStyle.Oblique : FontStyle.Normal);

            switch (tv.TextAlign)
            {
                case 2: tb.TextAlignment = TextAlignment.Center; break;
                case 3:
                case 4: tb.TextAlignment = TextAlignment.Right; break;
                case 5: tb.TextAlignment = TextAlignment.Justify; break;
                default: tb.TextAlignment = TextAlignment.Left; break;
            }

            if (tv.LineHeight > 0)
            {
                tb.LineHeight = tv.LineHeightIsPx != 0 ? tv.LineHeight : tv.LineHeight * fontSize;
                tb.LineStackingStrategy = LineStackingStrategy.BlockLineHeight;
            }
            else
            {
                tb.LineHeight = 0;
                tb.LineStackingStrategy = LineStackingStrategy.MaxHeight;
            }

            tb.CharacterSpacing = Math.Abs(tv.LetterSpacing) > 1e-4f
                ? (int)Math.Round((tv.LetterSpacing / Math.Max(fontSize, 1.0)) * 1000.0)
                : 0;

            TextDecorations deco = TextDecorations.None;
            if ((tv.DecorationLine & NsMasonNative.TextDecoUnderline) != 0) deco |= TextDecorations.Underline;
            if ((tv.DecorationLine & NsMasonNative.TextDecoLineThrough) != 0) deco |= TextDecorations.Strikethrough;
            tb.TextDecorations = deco;

            tb.MaxLines = tv.LineClamp;
            tb.TextTrimming = tv.TextOverflow == 1 ? TextTrimming.CharacterEllipsis : TextTrimming.None;

            bool noWrap = tv.WhiteSpace == 1 || tv.WhiteSpace == 2 || tv.TextWrap == 1;
            tb.TextWrapping = noWrap ? TextWrapping.NoWrap : TextWrapping.WrapWholeWords;

            if (rec.TextTransform != tv.TextTransform)
            {
                rec.TextTransform = tv.TextTransform;
                tb.Text = ApplyTextTransform(rec.RawText, rec.TextTransform);
            }
        }

        private void ApplyInputTypography(NodeRecord rec, ref NsTextVisual tv)
        {
            var fg = new SolidColorBrush(ColorFromRgba(tv.Color));
            double fontSize = tv.FontSize > 0 ? tv.FontSize : 14.0;
            var weight = new FontWeight { Weight = tv.FontWeight >= 100 && tv.FontWeight <= 950 ? tv.FontWeight : (ushort)400 };
            var style = tv.FontStyle == 1 ? FontStyle.Italic : (tv.FontStyle == 2 ? FontStyle.Oblique : FontStyle.Normal);

            if (rec.TextBoxControl != null)
            {
                rec.TextBoxControl.Foreground = fg;
                rec.TextBoxControl.FontSize = fontSize;
                rec.TextBoxControl.FontWeight = weight;
                rec.TextBoxControl.FontStyle = style;
            }
            if (rec.PasswordBoxControl != null)
            {
                rec.PasswordBoxControl.Foreground = fg;
                rec.PasswordBoxControl.FontSize = fontSize;
                rec.PasswordBoxControl.FontWeight = weight;
                rec.PasswordBoxControl.FontStyle = style;
            }
        }

        /// <summary>
        /// Lightly extracts CSS properties that are not stored in fixed-size `NsVisualStyle`
        /// (`display: none`, `overflow`, `font-family`, leaf `padding`).
        /// </summary>
        private void ApplyCssSidecarProps(NodeRecord rec, string css)
        {
            if (string.IsNullOrWhiteSpace(css)) return;

            bool sawOverflow = false;
            bool shouldClip = false;
            bool padChanged = false;
            double pt = 0, pr = 0, pb = 0, pl = 0;

            int i = 0;
            int len = css.Length;
            while (i < len)
            {
                int semi = FindTopLevelChar(css, i, ';');
                int end = semi < 0 ? len : semi;
                int colon = css.IndexOf(':', i, end - i);
                if (colon > i)
                {
                    string prop = css.Substring(i, colon - i).Trim().ToLowerInvariant();
                    string val = css.Substring(colon + 1, end - colon - 1).Trim();
                    int bang = val.IndexOf("!important", StringComparison.OrdinalIgnoreCase);
                    if (bang >= 0) val = val.Substring(0, bang).Trim();

                    if (prop == "display")
                    {
                        if (string.Equals(val, "none", StringComparison.OrdinalIgnoreCase) && rec.OuterElement != null)
                        {
                            rec.OuterElement.Visibility = Visibility.Collapsed;
                        }
                    }
                    else if (prop == "overflow" || prop == "overflow-x" || prop == "overflow-y")
                    {
                        sawOverflow = true;
                        string lv = val.ToLowerInvariant();
                        if (lv.Contains("hidden") || lv.Contains("clip") || lv.Contains("scroll") || lv.Contains("auto"))
                        {
                            shouldClip = true;
                        }
                    }
                    else if (prop == "font-family" && val.Length > 0)
                    {
                        SetFontFamilyInternal(rec.Id, val);
                    }
                    else if (rec.LeafBorder != null || rec.ScrollControl != null)
                    {
                        if (prop == "padding")
                        {
                            if (TryParseBoxLengths(val, out pt, out pr, out pb, out pl))
                            {
                                padChanged = true;
                            }
                        }
                        else if (prop == "padding-top" && TryParsePx(val, out var vTop)) { pt = vTop; padChanged = true; }
                        else if (prop == "padding-right" && TryParsePx(val, out var vRight)) { pr = vRight; padChanged = true; }
                        else if (prop == "padding-bottom" && TryParsePx(val, out var vBottom)) { pb = vBottom; padChanged = true; }
                        else if (prop == "padding-left" && TryParsePx(val, out var vLeft)) { pl = vLeft; padChanged = true; }
                    }
                }
                i = semi < 0 ? len : semi + 1;
            }

            if (sawOverflow && !rec.ExplicitClipSet && rec.PanelControl != null)
            {
                rec.PanelControl.ClipToBounds = shouldClip;
            }

            if (padChanged)
            {
                rec.PadTop = pt;
                rec.PadRight = pr;
                rec.PadBottom = pb;
                rec.PadLeft = pl;
                if (rec.LeafBorder != null)
                {
                    rec.LeafBorder.Padding = new Thickness(pl, pt, pr, pb);
                }
            }
        }

        internal void UpdateSizeDependentVisuals(int nodeId, double width, double height)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;

            if (rec.HasPercentRadius && width > 0 && height > 0)
            {
                double basis = Math.Min(width, height);
                double tl = rec.RadiusPctTL >= 0 ? basis * (rec.RadiusPctTL / 100.0) : -rec.RadiusPctTL;
                double tr = rec.RadiusPctTR >= 0 ? basis * (rec.RadiusPctTR / 100.0) : -rec.RadiusPctTR;
                double br = rec.RadiusPctBR >= 0 ? basis * (rec.RadiusPctBR / 100.0) : -rec.RadiusPctBR;
                double bl = rec.RadiusPctBL >= 0 ? basis * (rec.RadiusPctBL / 100.0) : -rec.RadiusPctBL;
                var cr = new CornerRadius(Math.Max(0, tl), Math.Max(0, tr), Math.Max(0, br), Math.Max(0, bl));

                if (rec.LeafBorder != null)
                {
                    rec.LeafBorder.CornerRadius = cr;
                }
                else if (rec.ScrollControl != null)
                {
                    rec.ScrollControl.CornerRadius = cr;
                }
                else if (rec.PanelControl != null)
                {
                    rec.PanelControl.EnsureChromeBorder().CornerRadius = cr;
                }
            }

            if (rec.HasPercentTransform && rec.OuterElement != null)
            {
                ApplyTransformVisual(rec.OuterElement, ref rec.LastTransform, width, height);
            }
        }

        private static void ApplyTransformVisual(FrameworkElement el, ref NsTransformVisual tr, double width, double height)
        {
            double ox = tr.OriginIsPct0 != 0 ? tr.OriginX : (width > 0 ? tr.OriginX / width : 0.5);
            double oy = tr.OriginIsPct1 != 0 ? tr.OriginY : (height > 0 ? tr.OriginY / height : 0.5);
            el.RenderTransformOrigin = new Point(ox, oy);

            double tx = tr.M4 + (width > 0 ? tr.TranslatePctX * width : 0);
            double ty = tr.M5 + (height > 0 ? tr.TranslatePctY * height : 0);
            el.RenderTransform = new MatrixTransform
            {
                Matrix = new Matrix(tr.M0, tr.M1, tr.M2, tr.M3, tx, ty),
            };
        }

        private static LinearGradientBrush BuildGradientBrush(NsGradient g)
        {
            if (g.Kind != NsMasonNative.GradientLinear || g.StopCount < 2) return null;

            double rad = (g.AngleDeg - 90.0) * (Math.PI / 180.0);
            double dx = Math.Cos(rad) * 0.5;
            double dy = Math.Sin(rad) * 0.5;

            var brush = new LinearGradientBrush
            {
                StartPoint = new Point(0.5 - dx, 0.5 - dy),
                EndPoint = new Point(0.5 + dx, 0.5 + dy),
            };

            int count = Math.Min((int)g.StopCount, 8);
            for (int i = 0; i < count; i++)
            {
                var stop = g.GetStop(i);
                brush.GradientStops.Add(new GradientStop
                {
                    Color = ColorFromRgba(stop.ColorRgba),
                    Offset = Math.Clamp(stop.Position, 0.0f, 1.0f),
                });
            }
            return brush;
        }

        private static Color PickBorderColor(NsBorderSpec b)
        {
            if (b.Width0 > 0 && b.Style0 != 0) return ColorFromRgba(b.Color0);
            if (b.Width1 > 0 && b.Style1 != 0) return ColorFromRgba(b.Color1);
            if (b.Width2 > 0 && b.Style2 != 0) return ColorFromRgba(b.Color2);
            if (b.Width3 > 0 && b.Style3 != 0) return ColorFromRgba(b.Color3);
            return ColorFromRgba(b.Color0);
        }

        private static Color ColorFromRgba(uint rgba)
        {
            byte r = (byte)((rgba >> 24) & 0xFF);
            byte g = (byte)((rgba >> 16) & 0xFF);
            byte b = (byte)((rgba >> 8) & 0xFF);
            byte a = (byte)(rgba & 0xFF);
            return Color.FromArgb(a, r, g, b);
        }

        // =====================================================================
        // Direct Visual / Widget Property Setters
        // =====================================================================

        private void SetOpacityInternal(int nodeId, double opacity)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec) || rec.OuterElement == null) return;
            rec.OuterElement.Opacity = Math.Clamp(opacity, 0.0, 1.0);
        }

        private void SetClipInternal(int nodeId, bool clip)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;
            rec.ExplicitClipSet = true;
            rec.ExplicitClipValue = clip;
            if (rec.PanelControl != null)
            {
                rec.PanelControl.ClipToBounds = clip;
            }
            else if (rec.OuterElement != null)
            {
                if (!clip)
                {
                    rec.OuterElement.Clip = null;
                }
                else
                {
                    rec.OuterElement.Clip = new RectangleGeometry
                    {
                        Rect = new Rect(0, 0, Math.Max(0, rec.OuterElement.ActualWidth), Math.Max(0, rec.OuterElement.ActualHeight)),
                    };
                }
            }
        }

        private void SetTransformInternal(int nodeId, double tx, double ty, double sx, double sy, double rotateDeg)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec) || rec.OuterElement == null) return;
            rec.HasPercentTransform = false;
            rec.OuterElement.RenderTransformOrigin = new Point(0.5, 0.5);
            if (rec.OuterElement.RenderTransform is CompositeTransform ct)
            {
                ct.TranslateX = tx;
                ct.TranslateY = ty;
                ct.ScaleX = sx;
                ct.ScaleY = sy;
                ct.Rotation = rotateDeg;
            }
            else
            {
                rec.OuterElement.RenderTransform = new CompositeTransform
                {
                    TranslateX = tx,
                    TranslateY = ty,
                    ScaleX = sx,
                    ScaleY = sy,
                    Rotation = rotateDeg,
                };
            }
        }

        private void SetTextInternal(int nodeId, string text)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;
            string next = text ?? string.Empty;
            rec.RawText = next;
            if (rec.TextControl != null)
            {
                rec.TextControl.Text = ApplyTextTransform(next, rec.TextTransform);
                MarkDirtyInternal(nodeId);
            }
            else if (rec.TextBoxControl != null || rec.PasswordBoxControl != null)
            {
                SetInputTextInternal(nodeId, next);
            }
        }

        private void SetFontFamilyInternal(int nodeId, string fontFamily)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;
            string raw = fontFamily ?? string.Empty;
            if (string.Equals(rec.CustomFontFamily, raw, StringComparison.Ordinal)) return;
            rec.CustomFontFamily = raw;

            FontFamily resolved = ResolveFontFamily(raw);
            if (resolved == null) return;

            if (rec.TextControl != null)
            {
                rec.TextControl.FontFamily = resolved;
                MarkDirtyInternal(nodeId);
            }
            else if (rec.TextBoxControl != null)
            {
                rec.TextBoxControl.FontFamily = resolved;
            }
            else if (rec.PasswordBoxControl != null)
            {
                rec.PasswordBoxControl.FontFamily = resolved;
            }
        }

        private void SetImageSrcInternal(int nodeId, string src)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec) || rec.ImageControl == null) return;

            if (string.IsNullOrWhiteSpace(src))
            {
                rec.ActiveBitmap = null;
                rec.ImageControl.Source = null;
                MarkDirtyInternal(nodeId);
                return;
            }

            Uri uri = ResolveImageUri(src.Trim());
            if (uri == null) return;

            var bmp = new BitmapImage();
            bmp.ImageOpened += (s, e) =>
            {
                MarkDirtyInternal(nodeId);
            };
            bmp.UriSource = uri;
            rec.ActiveBitmap = bmp;
            rec.ImageControl.Source = bmp;
            MarkDirtyInternal(nodeId);
        }

        private void SetImageStretchInternal(int nodeId, string stretch)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec) || rec.ImageControl == null) return;
            string s = (stretch ?? string.Empty).Trim().ToLowerInvariant();
            switch (s)
            {
                case "fill":
                    rec.ImageControl.Stretch = Stretch.Fill;
                    break;
                case "aspectfill":
                case "cover":
                    rec.ImageControl.Stretch = Stretch.UniformToFill;
                    break;
                case "none":
                    rec.ImageControl.Stretch = Stretch.None;
                    break;
                case "aspectfit":
                case "contain":
                case "scale-down":
                default:
                    rec.ImageControl.Stretch = Stretch.Uniform;
                    break;
            }
        }

        private void SetScrollOptionsInternal(int nodeId, string orientation, bool showIndicator)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec) || rec.ScrollControl == null) return;
            string o = (orientation ?? "vertical").Trim().ToLowerInvariant();
            bool horiz = o == "horizontal" || o == "both";
            bool vert = o != "horizontal";
            rec.ScrollHorizontal = horiz;
            rec.ScrollVertical = vert;
            rec.ScrollShowIndicator = showIndicator;

            var vis = showIndicator ? ScrollBarVisibility.Auto : ScrollBarVisibility.Hidden;
            rec.ScrollControl.HorizontalScrollMode = horiz ? ScrollMode.Auto : ScrollMode.Disabled;
            rec.ScrollControl.HorizontalScrollBarVisibility = horiz ? vis : ScrollBarVisibility.Disabled;
            rec.ScrollControl.VerticalScrollMode = vert ? ScrollMode.Auto : ScrollMode.Disabled;
            rec.ScrollControl.VerticalScrollBarVisibility = vert ? vis : ScrollBarVisibility.Disabled;

            if (_engine != IntPtr.Zero)
            {
                NsMasonNative.ns_mason_set_style_i32(
                    _engine,
                    (uint)nodeId,
                    NsMasonNative.PropOverflowX,
                    horiz ? NsMasonNative.OverflowScroll : NsMasonNative.OverflowHidden);
                NsMasonNative.ns_mason_set_style_i32(
                    _engine,
                    (uint)nodeId,
                    NsMasonNative.PropOverflowY,
                    vert ? NsMasonNative.OverflowScroll : NsMasonNative.OverflowHidden);
            }

            InvalidateAncestors(nodeId);
        }

        private void ScrollToInternal(int nodeId, double x, double y, bool animated)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec) || rec.ScrollControl == null) return;
            rec.ScrollControl.ChangeView(
                double.IsNaN(x) ? null : (double?)Math.Max(0.0, x),
                double.IsNaN(y) ? null : (double?)Math.Max(0.0, y),
                null,
                !animated);
        }

        private string GetScrollOffsetJsonInternal(int nodeId)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec) || rec.ScrollControl == null)
            {
                return "{\"x\":0,\"y\":0}";
            }
            return string.Format(
                CultureInfo.InvariantCulture,
                "{{\"x\":{0:G},\"y\":{1:G}}}",
                rec.ScrollControl.HorizontalOffset,
                rec.ScrollControl.VerticalOffset);
        }

        private void SetInputPropsInternal(int nodeId, string text, string hint, bool editable, bool secure, bool multiline, int rows)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec) || rec.LeafBorder == null) return;

            rec.InputEditable = editable;
            rec.InputMultiline = multiline;
            rec.InputRows = rows > 0 ? rows : 1;

            bool wantPassword = secure && !multiline;
            if (wantPassword != rec.InputSecure)
            {
                UnhookInputEvents(rec);
                UnhookFocusEvents(rec);
                rec.InputSecure = wantPassword;
                if (wantPassword)
                {
                    var pb = new PasswordBox
                    {
                        Background = new SolidColorBrush(Colors.Transparent),
                        BorderThickness = new Thickness(0),
                    };
                    if (!string.IsNullOrEmpty(rec.CustomFontFamily))
                    {
                        var ff = ResolveFontFamily(rec.CustomFontFamily);
                        if (ff != null) pb.FontFamily = ff;
                    }
                    rec.TextBoxControl = null;
                    rec.PasswordBoxControl = pb;
                    rec.LeafBorder.Child = pb;
                }
                else
                {
                    var tb = CreateConfiguredTextBox(multiline, rec.InputRows);
                    if (!string.IsNullOrEmpty(rec.CustomFontFamily))
                    {
                        var ff = ResolveFontFamily(rec.CustomFontFamily);
                        if (ff != null) tb.FontFamily = ff;
                    }
                    rec.PasswordBoxControl = null;
                    rec.TextBoxControl = tb;
                    rec.LeafBorder.Child = tb;
                }
                if ((rec.EventMask & EventInput) != 0) HookInputEvents(rec);
                if ((rec.EventMask & EventFocus) != 0) HookFocusEvents(rec);
            }

            rec.SuppressInputEvent = true;
            try
            {
                if (rec.PasswordBoxControl != null)
                {
                    rec.PasswordBoxControl.Password = text ?? string.Empty;
                    rec.PasswordBoxControl.PlaceholderText = hint ?? string.Empty;
                    rec.PasswordBoxControl.IsEnabled = editable;
                }
                else if (rec.TextBoxControl != null)
                {
                    rec.TextBoxControl.Text = text ?? string.Empty;
                    rec.TextBoxControl.PlaceholderText = hint ?? string.Empty;
                    rec.TextBoxControl.IsReadOnly = !editable;
                    rec.TextBoxControl.AcceptsReturn = multiline;
                    rec.TextBoxControl.TextWrapping = multiline ? TextWrapping.Wrap : TextWrapping.NoWrap;
                    rec.TextBoxControl.VerticalContentAlignment = multiline ? VerticalAlignment.Top : VerticalAlignment.Center;
                }
            }
            finally
            {
                rec.SuppressInputEvent = false;
            }

            MarkDirtyInternal(nodeId);
        }

        private void SetInputTextInternal(int nodeId, string text)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;
            string next = text ?? string.Empty;
            rec.SuppressInputEvent = true;
            try
            {
                if (rec.PasswordBoxControl != null)
                {
                    if (rec.PasswordBoxControl.Password != next)
                    {
                        rec.PasswordBoxControl.Password = next;
                    }
                }
                else if (rec.TextBoxControl != null)
                {
                    if (rec.TextBoxControl.Text != next)
                    {
                        rec.TextBoxControl.Text = next;
                    }
                }
            }
            finally
            {
                rec.SuppressInputEvent = false;
            }
        }

        private void SetInputHintInternal(int nodeId, string hint)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;
            string next = hint ?? string.Empty;
            if (rec.PasswordBoxControl != null)
            {
                rec.PasswordBoxControl.PlaceholderText = next;
            }
            else if (rec.TextBoxControl != null)
            {
                rec.TextBoxControl.PlaceholderText = next;
            }
        }

        private void FocusNodeInternal(int nodeId)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;
            Control target = (Control)rec.PasswordBoxControl ?? (Control)rec.TextBoxControl ?? rec.ScrollControl;
            if (target != null)
            {
                target.Focus(FocusState.Programmatic);
            }
            else if (rec.OuterElement is Control outerCtrl)
            {
                outerCtrl.Focus(FocusState.Programmatic);
            }
        }

        private void BlurNodeInternal(int nodeId)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;
            Control target = (Control)rec.PasswordBoxControl ?? (Control)rec.TextBoxControl ?? rec.ScrollControl;
            if (target != null && target.FocusState != FocusState.Unfocused)
            {
                bool prev = target.IsTabStop;
                target.IsTabStop = false;
                target.IsEnabled = false;
                target.IsEnabled = rec.InputEditable;
                target.IsTabStop = prev;
            }
        }

        private static TextBox CreateConfiguredTextBox(bool multiline, int rows)
        {
            return new TextBox
            {
                AcceptsReturn = multiline,
                TextWrapping = multiline ? TextWrapping.Wrap : TextWrapping.NoWrap,
                VerticalContentAlignment = multiline ? VerticalAlignment.Top : VerticalAlignment.Center,
                Background = new SolidColorBrush(Colors.Transparent),
                BorderThickness = new Thickness(0),
            };
        }

        // =====================================================================
        // Bounding Rect & Pointer Capture
        // =====================================================================

        private string GetBoundingRectJsonInternal(int nodeId)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec))
            {
                return "{\"left\":0,\"top\":0,\"right\":0,\"bottom\":0,\"width\":0,\"height\":0,\"x\":0,\"y\":0}";
            }

            double left = 0, top = 0, width = 0, height = 0;
            bool gotLive = false;

            if (rec.OuterElement != null && rec.OuterElement.XamlRoot != null)
            {
                try
                {
                    GeneralTransform gt = rec.OuterElement.TransformToVisual(null);
                    Point pt = gt.TransformPoint(new Point(0, 0));
                    left = pt.X;
                    top = pt.Y;
                    width = rec.OuterElement.ActualWidth;
                    height = rec.OuterElement.ActualHeight;
                    gotLive = true;
                }
                catch { }
            }

            if (!gotLive && _engine != IntPtr.Zero)
            {
                NsLayoutRect r = GetNodeRect(nodeId);
                width = Math.Max(0, r.Width);
                height = Math.Max(0, r.Height);
                left = r.X;
                top = r.Y;
                int cur = rec.ParentId;
                int guard = 0;
                while (cur != 0 && guard++ < 512 && _nodes.TryGetValue(cur, out var p))
                {
                    NsLayoutRect pr = GetNodeRect(cur);
                    left += pr.X;
                    top += pr.Y;
                    cur = p.ParentId;
                }
            }

            return string.Format(
                CultureInfo.InvariantCulture,
                "{{\"left\":{0:G},\"top\":{1:G},\"right\":{2:G},\"bottom\":{3:G},\"width\":{4:G},\"height\":{5:G},\"x\":{0:G},\"y\":{1:G}}}",
                left, top, left + width, top + height, width, height);
        }

        private bool SetPointerCaptureInternal(int nodeId, int pointerId)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec) || rec.OuterElement == null) return false;
            if (!_activePointers.TryGetValue(pointerId, out var pointer)) return false;
            try
            {
                return rec.OuterElement.CapturePointer(pointer);
            }
            catch
            {
                return false;
            }
        }

        private void ReleasePointerCaptureInternal(int nodeId, int pointerId)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec) || rec.OuterElement == null) return;
            if (_activePointers.TryGetValue(pointerId, out var pointer))
            {
                try
                {
                    rec.OuterElement.ReleasePointerCapture(pointer);
                }
                catch { }
            }
            else
            {
                try
                {
                    rec.OuterElement.ReleasePointerCaptures();
                }
                catch { }
            }
        }

        // =====================================================================
        // WinUI 3 Event Wiring & Dispatch
        // =====================================================================

        private void EnableEventsInternal(int nodeId, int eventMask)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;
            rec.EventMask = eventMask;

            EnsurePanelHitTestBackground(rec);
            if (rec.LeafBorder != null && !rec.HasExplicitVisualBg)
            {
                rec.LeafBorder.Background = eventMask != 0 ? TransparentHitBrush : null;
            }

            bool needPointer = (eventMask & (EventTap | EventPointer | EventContextMenu)) != 0;
            bool needHover = (eventMask & EventHover) != 0;
            bool needWheel = (eventMask & EventWheel) != 0;
            bool needScroll = (eventMask & EventScroll) != 0;
            bool needInput = (eventMask & EventInput) != 0;
            bool needFocus = (eventMask & EventFocus) != 0;

            if (needPointer && !rec.PointerHandlersHooked) HookPointerEvents(rec);
            if (needHover && !rec.HoverHandlersHooked) HookHoverEvents(rec);
            if (needWheel && !rec.WheelHandlerHooked) HookWheelEvent(rec);
            if (needScroll && !rec.ScrollHandlerHooked) HookScrollEvent(rec);
            if (needInput && !rec.InputHandlersHooked) HookInputEvents(rec);
            if (needFocus && !rec.FocusHandlersHooked) HookFocusEvents(rec);
        }

        private void EnsurePanelHitTestBackground(NodeRecord rec)
        {
            if (rec.PanelControl == null) return;
            // In WinUI 3, a Panel with null Background is invisible to pointer hit-testing.
            bool needsHitTest = rec.EventMask != 0 || rec.Opcode == OpcodeButton;
            rec.PanelControl.Background = needsHitTest ? TransparentHitBrush : null;
        }

        private void HookPointerEvents(NodeRecord rec)
        {
            FrameworkElement el = rec.OuterElement;
            if (el == null) return;
            rec.PointerHandlersHooked = true;
            el.PointerPressed += OnElementPointerPressed;
            el.PointerMoved += OnElementPointerMoved;
            el.PointerReleased += OnElementPointerReleased;
            el.PointerCanceled += OnElementPointerCanceled;
            el.Tag = rec.Id;
        }

        private void HookHoverEvents(NodeRecord rec)
        {
            FrameworkElement el = rec.OuterElement;
            if (el == null) return;
            rec.HoverHandlersHooked = true;
            el.PointerEntered += OnElementPointerEntered;
            el.PointerExited += OnElementPointerExited;
            el.Tag = rec.Id;
        }

        private void HookWheelEvent(NodeRecord rec)
        {
            FrameworkElement el = rec.OuterElement;
            if (el == null) return;
            rec.WheelHandlerHooked = true;
            el.PointerWheelChanged += OnElementPointerWheelChanged;
            el.Tag = rec.Id;
        }

        private void HookScrollEvent(NodeRecord rec)
        {
            if (rec.ScrollControl == null) return;
            rec.ScrollHandlerHooked = true;
            rec.ScrollControl.Tag = rec.Id;
            rec.ScrollControl.ViewChanged += OnScrollViewerViewChanged;
        }

        private void HookInputEvents(NodeRecord rec)
        {
            rec.InputHandlersHooked = true;
            if (rec.TextBoxControl != null)
            {
                rec.TextBoxControl.Tag = rec.Id;
                rec.TextBoxControl.TextChanged += OnTextBoxTextChanged;
                rec.TextBoxControl.KeyDown += OnInputKeyDown;
            }
            if (rec.PasswordBoxControl != null)
            {
                rec.PasswordBoxControl.Tag = rec.Id;
                rec.PasswordBoxControl.PasswordChanged += OnPasswordBoxChanged;
                rec.PasswordBoxControl.KeyDown += OnInputKeyDown;
            }
        }

        private void UnhookInputEvents(NodeRecord rec)
        {
            if (!rec.InputHandlersHooked) return;
            rec.InputHandlersHooked = false;
            if (rec.TextBoxControl != null)
            {
                rec.TextBoxControl.TextChanged -= OnTextBoxTextChanged;
                rec.TextBoxControl.KeyDown -= OnInputKeyDown;
            }
            if (rec.PasswordBoxControl != null)
            {
                rec.PasswordBoxControl.PasswordChanged -= OnPasswordBoxChanged;
                rec.PasswordBoxControl.KeyDown -= OnInputKeyDown;
            }
        }

        private void HookFocusEvents(NodeRecord rec)
        {
            FrameworkElement el = (FrameworkElement)rec.PasswordBoxControl ?? (FrameworkElement)rec.TextBoxControl ?? rec.OuterElement;
            if (el == null) return;
            rec.FocusHandlersHooked = true;
            el.Tag = rec.Id;
            el.GotFocus += OnElementGotFocus;
            el.LostFocus += OnElementLostFocus;
        }

        private void UnhookFocusEvents(NodeRecord rec)
        {
            if (!rec.FocusHandlersHooked) return;
            rec.FocusHandlersHooked = false;
            if (rec.TextBoxControl != null)
            {
                rec.TextBoxControl.GotFocus -= OnElementGotFocus;
                rec.TextBoxControl.LostFocus -= OnElementLostFocus;
            }
            if (rec.PasswordBoxControl != null)
            {
                rec.PasswordBoxControl.GotFocus -= OnElementGotFocus;
                rec.PasswordBoxControl.LostFocus -= OnElementLostFocus;
            }
            if (rec.OuterElement != null)
            {
                rec.OuterElement.GotFocus -= OnElementGotFocus;
                rec.OuterElement.LostFocus -= OnElementLostFocus;
            }
        }

        private void UnhookAllEvents(NodeRecord rec)
        {
            if (rec.OuterElement != null)
            {
                if (rec.PointerHandlersHooked)
                {
                    rec.OuterElement.PointerPressed -= OnElementPointerPressed;
                    rec.OuterElement.PointerMoved -= OnElementPointerMoved;
                    rec.OuterElement.PointerReleased -= OnElementPointerReleased;
                    rec.OuterElement.PointerCanceled -= OnElementPointerCanceled;
                    rec.PointerHandlersHooked = false;
                }
                if (rec.HoverHandlersHooked)
                {
                    rec.OuterElement.PointerEntered -= OnElementPointerEntered;
                    rec.OuterElement.PointerExited -= OnElementPointerExited;
                    rec.HoverHandlersHooked = false;
                }
                if (rec.WheelHandlerHooked)
                {
                    rec.OuterElement.PointerWheelChanged -= OnElementPointerWheelChanged;
                    rec.WheelHandlerHooked = false;
                }
            }
            if (rec.ScrollControl != null && rec.ScrollHandlerHooked)
            {
                rec.ScrollControl.ViewChanged -= OnScrollViewerViewChanged;
                rec.ScrollHandlerHooked = false;
            }
            UnhookInputEvents(rec);
            UnhookFocusEvents(rec);
        }

        private void OnElementPointerPressed(object sender, PointerRoutedEventArgs e)
        {
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            _activePointers[(int)e.Pointer.PointerId] = e.Pointer;
            rec.PointerPressedInside = true;

            if ((rec.EventMask & EventPointer) != 0)
            {
                EmitEvent(nodeId, "pointerdown", BuildPointerPayloadJson(el, e, false));
            }
        }

        private void OnElementPointerMoved(object sender, PointerRoutedEventArgs e)
        {
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            _activePointers[(int)e.Pointer.PointerId] = e.Pointer;
            if ((rec.EventMask & EventPointer) != 0)
            {
                EmitEvent(nodeId, "pointermove", BuildPointerPayloadJson(el, e, false));
            }
        }

        private void OnElementPointerReleased(object sender, PointerRoutedEventArgs e)
        {
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            int pid = (int)e.Pointer.PointerId;
            bool wasPressed = rec.PointerPressedInside;
            rec.PointerPressedInside = false;

            PointerPoint pt = e.GetCurrentPoint(el);
            int button = ExtractButtonIndex(pt.Properties);
            string payload = BuildPointerPayloadJson(el, e, false);

            if ((rec.EventMask & EventPointer) != 0)
            {
                EmitEvent(nodeId, "pointerup", payload);
            }
            if (button == 2 && (rec.EventMask & EventContextMenu) != 0)
            {
                EmitEvent(nodeId, "contextmenu", payload);
            }
            else if (wasPressed && button == 0 && (rec.EventMask & EventTap) != 0)
            {
                if (pt.Position.X >= 0 && pt.Position.Y >= 0 &&
                    pt.Position.X <= el.ActualWidth && pt.Position.Y <= el.ActualHeight)
                {
                    EmitEvent(nodeId, "tap", payload);
                }
            }

            _activePointers.Remove(pid);
        }

        private void OnElementPointerCanceled(object sender, PointerRoutedEventArgs e)
        {
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            rec.PointerPressedInside = false;
            int pid = (int)e.Pointer.PointerId;
            if ((rec.EventMask & EventPointer) != 0)
            {
                EmitEvent(nodeId, "pointercancel", BuildPointerPayloadJson(el, e, false));
            }
            _activePointers.Remove(pid);
        }

        private void OnElementPointerEntered(object sender, PointerRoutedEventArgs e)
        {
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            if ((rec.EventMask & EventHover) != 0)
            {
                EmitEvent(nodeId, "pointerenter", BuildPointerPayloadJson(el, e, false));
            }
        }

        private void OnElementPointerExited(object sender, PointerRoutedEventArgs e)
        {
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            if ((rec.EventMask & EventHover) != 0)
            {
                EmitEvent(nodeId, "pointerleave", BuildPointerPayloadJson(el, e, false));
            }
        }

        private void OnElementPointerWheelChanged(object sender, PointerRoutedEventArgs e)
        {
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            if ((rec.EventMask & EventWheel) != 0)
            {
                EmitEvent(nodeId, "wheel", BuildPointerPayloadJson(el, e, true));
            }
        }

        private void OnScrollViewerViewChanged(object sender, ScrollViewerViewChangedEventArgs e)
        {
            if (!(sender is ScrollViewer sv) || !(sv.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            if ((rec.EventMask & EventScroll) == 0) return;
            string payload = string.Format(
                CultureInfo.InvariantCulture,
                "{{\"scrollX\":{0:G},\"scrollY\":{1:G}}}",
                sv.HorizontalOffset,
                sv.VerticalOffset);
            EmitEvent(nodeId, "scroll", payload);
        }

        private void OnTextBoxTextChanged(object sender, TextChangedEventArgs e)
        {
            if (!(sender is TextBox tb) || !(tb.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            if (rec.SuppressInputEvent || (rec.EventMask & EventInput) == 0) return;
            EmitEvent(nodeId, "textChange", BuildValueJson(tb.Text));
        }

        private void OnPasswordBoxChanged(object sender, RoutedEventArgs e)
        {
            if (!(sender is PasswordBox pb) || !(pb.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            if (rec.SuppressInputEvent || (rec.EventMask & EventInput) == 0) return;
            EmitEvent(nodeId, "textChange", BuildValueJson(pb.Password));
        }

        private void OnInputKeyDown(object sender, KeyRoutedEventArgs e)
        {
            if (e.Key != VirtualKey.Enter) return;
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            if (rec.InputMultiline || (rec.EventMask & EventInput) == 0) return;
            string val = rec.PasswordBoxControl != null ? rec.PasswordBoxControl.Password : (rec.TextBoxControl?.Text ?? string.Empty);
            EmitEvent(nodeId, "returnPress", BuildValueJson(val));
        }

        private void OnElementGotFocus(object sender, RoutedEventArgs e)
        {
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            if ((rec.EventMask & EventFocus) != 0)
            {
                EmitEvent(nodeId, "focus", "{}");
            }
        }

        private void OnElementLostFocus(object sender, RoutedEventArgs e)
        {
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            if ((rec.EventMask & EventFocus) != 0)
            {
                EmitEvent(nodeId, "blur", "{}");
            }
        }

        private void EmitEvent(int nodeId, string eventType, string payloadJson)
        {
            var cb = _eventCallback;
            if (cb != null)
            {
                try
                {
                    cb(nodeId, eventType, payloadJson);
                }
                catch { }
            }

            var ev = NodeEvent;
            if (ev != null)
            {
                try
                {
                    string envelope = string.Format(
                        CultureInfo.InvariantCulture,
                        "{{\"nodeId\":{0},\"type\":\"{1}\",\"payload\":{2}}}",
                        nodeId,
                        EscapeJsonString(eventType),
                        string.IsNullOrEmpty(payloadJson) ? "{}" : payloadJson);
                    ev(this, envelope);
                }
                catch { }
            }
        }

        private static string BuildPointerPayloadJson(FrameworkElement el, PointerRoutedEventArgs e, bool isWheel)
        {
            PointerPoint localPt = e.GetCurrentPoint(el);
            PointerPoint rootPt = e.GetCurrentPoint(null);
            PointerPointProperties props = localPt.Properties;

            int pointerId = (int)e.Pointer.PointerId;
            int button = ExtractButtonIndex(props);
            int buttons =
                (props.IsLeftButtonPressed ? 1 : 0) |
                (props.IsRightButtonPressed ? 2 : 0) |
                (props.IsMiddleButtonPressed ? 4 : 0) |
                (props.IsXButton1Pressed ? 8 : 0) |
                (props.IsXButton2Pressed ? 16 : 0);

            double deltaX = 0;
            double deltaY = 0;
            if (isWheel)
            {
                int wheel = props.MouseWheelDelta;
                if (props.IsHorizontalMouseWheel)
                {
                    deltaX = wheel;
                }
                else
                {
                    // W3C wheel deltaY is positive scrolling down; WinUI MouseWheelDelta is negative down.
                    deltaY = -wheel;
                }
            }

            VirtualKeyModifiers mods = e.KeyModifiers;
            bool ctrl = (mods & VirtualKeyModifiers.Control) != 0;
            bool shift = (mods & VirtualKeyModifiers.Shift) != 0;
            bool alt = (mods & VirtualKeyModifiers.Menu) != 0;
            bool meta = (mods & VirtualKeyModifiers.Windows) != 0;

            return string.Format(
                CultureInfo.InvariantCulture,
                "{{\"pointerId\":{0},\"clientX\":{1:G},\"clientY\":{2:G},\"offsetX\":{3:G},\"offsetY\":{4:G},\"button\":{5},\"buttons\":{6},\"deltaX\":{7:G},\"deltaY\":{8:G},\"ctrlKey\":{9},\"shiftKey\":{10},\"altKey\":{11},\"metaKey\":{12}}}",
                pointerId,
                rootPt.Position.X,
                rootPt.Position.Y,
                localPt.Position.X,
                localPt.Position.Y,
                button,
                buttons,
                deltaX,
                deltaY,
                ctrl ? "true" : "false",
                shift ? "true" : "false",
                alt ? "true" : "false",
                meta ? "true" : "false");
        }

        private static int ExtractButtonIndex(PointerPointProperties props)
        {
            switch (props.PointerUpdateKind)
            {
                case PointerUpdateKind.LeftButtonPressed:
                case PointerUpdateKind.LeftButtonReleased:
                    return 0;
                case PointerUpdateKind.MiddleButtonPressed:
                case PointerUpdateKind.MiddleButtonReleased:
                    return 1;
                case PointerUpdateKind.RightButtonPressed:
                case PointerUpdateKind.RightButtonReleased:
                    return 2;
                case PointerUpdateKind.XButton1Pressed:
                case PointerUpdateKind.XButton1Released:
                    return 3;
                case PointerUpdateKind.XButton2Pressed:
                case PointerUpdateKind.XButton2Released:
                    return 4;
                default:
                    if (props.IsRightButtonPressed) return 2;
                    if (props.IsMiddleButtonPressed) return 1;
                    return 0;
            }
        }

        // =====================================================================
        // Font Resolution (Custom app/fonts/*.ttf|*.otf + System Fallbacks)
        // =====================================================================

        private static FontFamily ResolveFontFamily(string rawCssFamily)
        {
            if (string.IsNullOrWhiteSpace(rawCssFamily)) return null;

            lock (FontCacheLock)
            {
                if (_resolvedFontCache.TryGetValue(rawCssFamily, out var cached))
                {
                    return cached;
                }

                EnsureBundledFontIndexLocked();

                string[] parts = rawCssFamily.Split(',');
                for (int i = 0; i < parts.Length; i++)
                {
                    string name = parts[i].Trim().Trim('\'', '"');
                    if (string.IsNullOrEmpty(name)) continue;

                    string lower = name.ToLowerInvariant();
                    if (lower == "sans-serif" || lower == "system-ui" || lower == "-apple-system")
                    {
                        var ff = new FontFamily("Segoe UI");
                        _resolvedFontCache[rawCssFamily] = ff;
                        return ff;
                    }
                    if (lower == "monospace" || lower == "ui-monospace")
                    {
                        var ff = new FontFamily("Cascadia Mono, Consolas");
                        _resolvedFontCache[rawCssFamily] = ff;
                        return ff;
                    }
                    if (lower == "serif")
                    {
                        var ff = new FontFamily("Georgia");
                        _resolvedFontCache[rawCssFamily] = ff;
                        return ff;
                    }

                    string norm = NormalizeFontKey(name);
                    if (_bundledFontMap != null && _bundledFontMap.TryGetValue(norm, out var fontSpec))
                    {
                        var ff = new FontFamily(fontSpec);
                        _resolvedFontCache[rawCssFamily] = ff;
                        return ff;
                    }

                    // Fallback to WinUI installed system font family name
                    var sys = new FontFamily(name);
                    _resolvedFontCache[rawCssFamily] = sys;
                    return sys;
                }
            }
            return null;
        }

        private static void EnsureBundledFontIndexLocked()
        {
            if (_bundledFontMap != null) return;
            _bundledFontMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

            string baseDir = AppContext.BaseDirectory ?? string.Empty;
            string[] dirs = new[]
            {
                Path.Combine(baseDir, "app", "fonts"),
                Path.Combine(baseDir, "fonts"),
                Path.Combine(baseDir, "Assets", "Fonts"),
            };

            foreach (string dir in dirs)
            {
                if (!Directory.Exists(dir)) continue;
                string[] files;
                try
                {
                    files = Directory.GetFiles(dir, "*.*", SearchOption.TopDirectoryOnly);
                }
                catch
                {
                    continue;
                }

                foreach (string file in files)
                {
                    string ext = Path.GetExtension(file);
                    if (!string.Equals(ext, ".ttf", StringComparison.OrdinalIgnoreCase) &&
                        !string.Equals(ext, ".otf", StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }

                    string stem = Path.GetFileNameWithoutExtension(file);
                    string ttfFamily = TryReadTrueTypeFamilyName(file) ?? stem;
                    string spec = file + "#" + ttfFamily;

                    string stemKey = NormalizeFontKey(stem);
                    string famKey = NormalizeFontKey(ttfFamily);

                    // Prefer Regular variant when multiple weights share one family name
                    bool isRegular = stem.IndexOf("regular", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                     stem.IndexOf("solid", StringComparison.OrdinalIgnoreCase) >= 0;

                    if (!_bundledFontMap.ContainsKey(stemKey))
                    {
                        _bundledFontMap[stemKey] = spec;
                    }
                    if (!_bundledFontMap.ContainsKey(famKey) || isRegular)
                    {
                        _bundledFontMap[famKey] = spec;
                    }
                }
            }
        }

        private static string NormalizeFontKey(string name)
        {
            var sb = new StringBuilder(name.Length);
            for (int i = 0; i < name.Length; i++)
            {
                char c = name[i];
                if (char.IsLetterOrDigit(c))
                {
                    sb.Append(char.ToLowerInvariant(c));
                }
            }
            return sb.ToString();
        }

        /// <summary>Reads OpenType/TrueType `name` table (nameID=16 or nameID=1) so WinUI `path#Family` matches.</summary>
        private static string TryReadTrueTypeFamilyName(string path)
        {
            try
            {
                byte[] data = File.ReadAllBytes(path);
                if (data.Length < 12) return null;

                int numTables = ReadU16BE(data, 4);
                int nameOffset = -1;
                for (int i = 0; i < numTables; i++)
                {
                    int entry = 12 + i * 16;
                    if (entry + 16 > data.Length) break;
                    if (data[entry] == 'n' && data[entry + 1] == 'a' && data[entry + 2] == 'm' && data[entry + 3] == 'e')
                    {
                        nameOffset = (int)ReadU32BE(data, entry + 8);
                        break;
                    }
                }
                if (nameOffset < 0 || nameOffset + 6 > data.Length) return null;

                int count = ReadU16BE(data, nameOffset + 2);
                int strStorage = nameOffset + ReadU16BE(data, nameOffset + 4);
                string family1 = null;
                string family16 = null;

                for (int i = 0; i < count; i++)
                {
                    int rec = nameOffset + 6 + i * 12;
                    if (rec + 12 > data.Length) break;
                    int platformId = ReadU16BE(data, rec);
                    int nameId = ReadU16BE(data, rec + 6);
                    if (nameId != 1 && nameId != 16) continue;

                    int strLen = ReadU16BE(data, rec + 8);
                    int strOff = strStorage + ReadU16BE(data, rec + 10);
                    if (strOff < 0 || strOff + strLen > data.Length || strLen == 0) continue;

                    string decoded = null;
                    if (platformId == 3 || platformId == 0)
                    {
                        decoded = Encoding.BigEndianUnicode.GetString(data, strOff, strLen);
                    }
                    else if (platformId == 1)
                    {
                        decoded = Encoding.ASCII.GetString(data, strOff, strLen);
                    }

                    if (!string.IsNullOrWhiteSpace(decoded))
                    {
                        if (nameId == 16 && family16 == null) family16 = decoded.Trim();
                        else if (nameId == 1 && family1 == null) family1 = decoded.Trim();
                    }
                }
                return family16 ?? family1;
            }
            catch
            {
                return null;
            }
        }

        private static ushort ReadU16BE(byte[] b, int o) => (ushort)((b[o] << 8) | b[o + 1]);
        private static uint ReadU32BE(byte[] b, int o) => ((uint)b[o] << 24) | ((uint)b[o + 1] << 16) | ((uint)b[o + 2] << 8) | b[o + 3];

        // =====================================================================
        // Helpers (URI, TextTransform, CSS Parsing, JSON Escaping)
        // =====================================================================

        private static Uri ResolveImageUri(string src)
        {
            if (src.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                src.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
                src.StartsWith("ms-appx://", StringComparison.OrdinalIgnoreCase) ||
                src.StartsWith("ms-appdata://", StringComparison.OrdinalIgnoreCase) ||
                src.StartsWith("file://", StringComparison.OrdinalIgnoreCase))
            {
                return Uri.TryCreate(src, UriKind.Absolute, out var abs) ? abs : null;
            }

            string baseDir = AppContext.BaseDirectory ?? string.Empty;
            string resolved = src;
            if (src.StartsWith("~/") || src.StartsWith("~\\"))
            {
                resolved = Path.Combine(baseDir, "app", src.Substring(2).Replace('/', Path.DirectorySeparatorChar));
            }
            else if (!Path.IsPathRooted(src))
            {
                string inApp = Path.Combine(baseDir, "app", src.Replace('/', Path.DirectorySeparatorChar));
                resolved = File.Exists(inApp) ? inApp : Path.Combine(baseDir, src.Replace('/', Path.DirectorySeparatorChar));
            }

            return Uri.TryCreate(resolved, UriKind.Absolute, out var fileUri) ? fileUri : null;
        }

        private static string ApplyTextTransform(string text, byte mode)
        {
            if (string.IsNullOrEmpty(text) || mode == 0) return text ?? string.Empty;
            switch (mode)
            {
                case 1: return CultureInfo.CurrentCulture.TextInfo.ToTitleCase(text);
                case 2: return text.ToUpperInvariant();
                case 3: return text.ToLowerInvariant();
                default: return text;
            }
        }

        private static int FindTopLevelChar(string s, int start, char target)
        {
            int depth = 0;
            char quote = '\0';
            for (int i = start; i < s.Length; i++)
            {
                char c = s[i];
                if (quote != '\0')
                {
                    if (c == quote && (i == 0 || s[i - 1] != '\\')) quote = '\0';
                    continue;
                }
                if (c == '\'' || c == '"') quote = c;
                else if (c == '(') depth++;
                else if (c == ')' && depth > 0) depth--;
                else if (c == target && depth == 0) return i;
            }
            return -1;
        }

        private static bool TryParsePx(string raw, out double px)
        {
            px = 0;
            if (string.IsNullOrWhiteSpace(raw)) return false;
            string s = raw.Trim().ToLowerInvariant();
            if (s.EndsWith("px")) s = s.Substring(0, s.Length - 2);
            else if (s.EndsWith("dip")) s = s.Substring(0, s.Length - 3);
            else if (s.EndsWith("dp")) s = s.Substring(0, s.Length - 2);
            return double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out px) && px >= 0;
        }

        private static bool TryParseBoxLengths(string raw, out double top, out double right, out double bottom, out double left)
        {
            top = right = bottom = left = 0;
            string[] parts = raw.Split(new[] { ' ', '\t' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0 || parts.Length > 4) return false;
            double[] vals = new double[parts.Length];
            for (int i = 0; i < parts.Length; i++)
            {
                if (!TryParsePx(parts[i], out vals[i])) return false;
            }
            switch (vals.Length)
            {
                case 1: top = right = bottom = left = vals[0]; return true;
                case 2: top = bottom = vals[0]; right = left = vals[1]; return true;
                case 3: top = vals[0]; right = left = vals[1]; bottom = vals[2]; return true;
                case 4: top = vals[0]; right = vals[1]; bottom = vals[2]; left = vals[3]; return true;
                default: return false;
            }
        }

        private static string BuildValueJson(string value)
        {
            return "{\"value\":\"" + EscapeJsonString(value ?? string.Empty) + "\"}";
        }

        private static string EscapeJsonString(string s)
        {
            if (string.IsNullOrEmpty(s)) return string.Empty;
            var sb = new StringBuilder(s.Length + 8);
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20) sb.AppendFormat(CultureInfo.InvariantCulture, "\\u{0:x4}", (int)c);
                        else sb.Append(c);
                        break;
                }
            }
            return sb.ToString();
        }
    }
}
