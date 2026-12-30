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
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Text;
using System.Threading.Tasks;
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
using Windows.UI.Core;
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
        internal static extern int ns_mason_apply_css_block_ex(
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
        private double _lastChromeMeasureW = -1;
        private double _lastChromeMeasureH = -1;
        private double _lastChromeArrangeW = -1;
        private double _lastChromeArrangeH = -1;
        private double _lastClipW = -1;
        private double _lastClipH = -1;

        internal bool ClipToBounds
        {
            get => _clipToBounds;
            set
            {
                if (_clipToBounds == value) return;
                _clipToBounds = value;
                _lastClipW = -1;
                _lastClipH = -1;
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

        internal bool HasChromeBorder => _chromeBorder != null;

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
                _lastChromeMeasureW = -1;
                _lastChromeMeasureH = -1;
                _lastChromeArrangeW = -1;
                _lastChromeArrangeH = -1;
            }
            return _chromeBorder;
        }

        internal void ClearChromeBorder()
        {
            if (_chromeBorder != null)
            {
                if (_chromeBorder.Background != null) _chromeBorder.Background = null;
                if (_chromeBorder.BorderBrush != null) _chromeBorder.BorderBrush = null;
                var zeroThick = new Thickness(0);
                if (_chromeBorder.BorderThickness != zeroThick) _chromeBorder.BorderThickness = zeroThick;
                var zeroCorner = new CornerRadius(0);
                if (_chromeBorder.CornerRadius != zeroCorner) _chromeBorder.CornerRadius = zeroCorner;
            }
        }

        internal bool IsChromeElement(UIElement element)
        {
            return _chromeBorder != null && ReferenceEquals(element, _chromeBorder);
        }

        internal void UpdateClipGeometry(double width, double height)
        {
            if (!_clipToBounds ||
                double.IsNaN(width) || double.IsInfinity(width) || width <= 0 ||
                double.IsNaN(height) || double.IsInfinity(height) || height <= 0)
            {
                if (Clip != null) Clip = null;
                _lastClipW = -1;
                _lastClipH = -1;
                return;
            }
            if (Clip is RectangleGeometry rg)
            {
                if (Math.Abs(_lastClipW - width) > 0.01 || Math.Abs(_lastClipH - height) > 0.01)
                {
                    rg.Rect = new Rect(0, 0, width, height);
                    _lastClipW = width;
                    _lastClipH = height;
                }
            }
            else
            {
                Clip = new RectangleGeometry { Rect = new Rect(0, 0, width, height) };
                _lastClipW = width;
                _lastClipH = height;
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

            if (_chromeBorder != null &&
                (Math.Abs(_lastChromeMeasureW - desiredW) > 0.01 || Math.Abs(_lastChromeMeasureH - desiredH) > 0.01))
            {
                _chromeBorder.Measure(new Size(desiredW, desiredH));
                _lastChromeMeasureW = desiredW;
                _lastChromeMeasureH = desiredH;
            }

            double maxChildRight = 0;
            double maxChildBottom = 0;

            var childIds = Owner.GetChildIds(NodeId);
            if (childIds != null)
            {
                for (int i = 0; i < childIds.Count; i++)
                {
                    int childId = childIds[i];
                    var childRec = Owner.GetRecord(childId);
                    FrameworkElement childEl = childRec?.OuterElement;
                    if (childEl == null) continue;
                    NsLayoutRect cr = Owner.GetNodeRect(childId);
                    double cw = SanitizeDim(cr.Width);
                    double ch = SanitizeDim(cr.Height);

                    bool canSkipMeasure =
                        !childRec.LayoutDirty &&
                        !childRec.XamlLayoutDirty &&
                        !childRec.HasDirtyXamlDescendant &&
                        childRec.TextBoxControl == null &&
                        childRec.PasswordBoxControl == null &&
                        childRec.ForeignElement == null &&
                        childRec.LastMeasuredW >= 0 &&
                        Math.Abs(childRec.LastMeasuredW - cw) <= 0.01 &&
                        Math.Abs(childRec.LastMeasuredH - ch) <= 0.01;
                    if (!canSkipMeasure)
                    {
                        childEl.Measure(new Size(cw, ch));
                        childRec.LastMeasuredW = cw;
                        childRec.LastMeasuredH = ch;
                    }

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

            var selfRec = Owner.GetRecord(NodeId);
            if (!IsScrollContent)
            {
                if (actAsRoot && selfRec != null)
                {
                    selfRec.LastArrangedW = finalW;
                    selfRec.LastArrangedH = finalH;
                }
                Owner.UpdateSizeDependentVisuals(NodeId, finalW, finalH);
                Owner.NotifyArrangedBounds(NodeId, finalW, finalH);
            }

            if (_chromeBorder != null &&
                (Math.Abs(_lastChromeArrangeW - finalW) > 0.01 || Math.Abs(_lastChromeArrangeH - finalH) > 0.01))
            {
                _chromeBorder.Arrange(new Rect(0, 0, finalW, finalH));
                _lastChromeArrangeW = finalW;
                _lastChromeArrangeH = finalH;
            }

            UpdateClipGeometry(finalW, finalH);

            var childIds = Owner.GetChildIds(NodeId);
            if (childIds != null)
            {
                for (int i = 0; i < childIds.Count; i++)
                {
                    int childId = childIds[i];
                    var childRec = Owner.GetRecord(childId);
                    FrameworkElement childEl = childRec?.OuterElement;
                    if (childEl == null) continue;
                    NsLayoutRect cr = Owner.GetNodeRect(childId);
                    double cx = SanitizeCoord(cr.X);
                    double cy = SanitizeCoord(cr.Y);
                    double cw = SanitizeDim(cr.Width);
                    double ch = SanitizeDim(cr.Height);

                    bool canSkipArrange =
                        !childRec.LayoutDirty &&
                        !childRec.XamlLayoutDirty &&
                        !childRec.HasDirtyXamlDescendant &&
                        childRec.TextBoxControl == null &&
                        childRec.PasswordBoxControl == null &&
                        childRec.ForeignElement == null &&
                        childRec.LastArrangedW >= 0 &&
                        Math.Abs(childRec.LastArrangedX - cx) <= 0.01 &&
                        Math.Abs(childRec.LastArrangedY - cy) <= 0.01 &&
                        Math.Abs(childRec.LastArrangedW - cw) <= 0.01 &&
                        Math.Abs(childRec.LastArrangedH - ch) <= 0.01;
                    if (canSkipArrange)
                    {
                        if (childRec.LastVisualAppliedGen != childRec.VisualGen)
                        {
                            Owner.UpdateSizeDependentVisuals(childId, cw, ch);
                        }
                        continue;
                    }

                    if (childRec.XamlLayoutDirty &&
                        (childRec.LastMeasuredW < 0 ||
                         Math.Abs(childRec.LastMeasuredW - cw) > 0.01 ||
                         Math.Abs(childRec.LastMeasuredH - ch) > 0.01))
                    {
                        childEl.Measure(new Size(cw, ch));
                        childRec.LastMeasuredW = cw;
                        childRec.LastMeasuredH = ch;
                    }

                    childEl.Arrange(new Rect(cx, cy, cw, ch));
                    childRec.LastArrangedX = cx;
                    childRec.LastArrangedY = cy;
                    childRec.LastArrangedW = cw;
                    childRec.LastArrangedH = ch;
                    Owner.UpdateSizeDependentVisuals(childId, cw, ch);
                    Owner.NotifyArrangedBounds(childId, cw, ch);
                    childRec.LayoutDirty = false;
                    childRec.XamlLayoutDirty = false;
                    if (childRec.PanelControl == null)
                    {
                        childRec.HasDirtyXamlDescendant = false;
                    }
                }
            }

            if (selfRec != null)
            {
                selfRec.LayoutDirty = false;
                selfRec.XamlLayoutDirty = false;
                selfRec.HasDirtyXamlDescendant = false;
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
        public const int EventLayout = 256;
        public const int EventPointerMove = 512;

        public static NsMasonWinUIBackend Instance { get; } = new NsMasonWinUIBackend();

        /// <summary>Optional .NET EventHandler mirror for hosts preferring event subscription.</summary>
        public event EventHandler<string> NodeEvent;

        private static readonly SolidColorBrush TransparentHitBrush = new SolidColorBrush(Colors.Transparent);

        internal struct TextMeasureCacheEntry
        {
            public int KnownWBits;
            public int KnownHBits;
            public int AvailWBits;
            public int AvailHBits;
            public int Gen;
            public float MeasuredW;
            public float MeasuredH;
        }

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
            public string LastAppliedFontSource;
            public ushort CurrentFontWeight = 400;
            public bool CurrentFontItalic;
            public bool ScrollVertical = true;
            public bool ScrollHorizontal;
            public bool ScrollShowIndicator = true;
            public bool InputEditable = true;
            public bool InputSecure;
            public bool InputMultiline;
            public int InputRows = 1;
            public bool SuppressInputEvent;

            // CSS block sidecar deduplication & fixed-size hints
            public string LastCssBlock;
            public bool HasAppliedCssBlock;
            public bool HasExplicitFixedWidth;
            public bool HasExplicitFixedHeight;
            public bool HasFlexGrow;

            // Leaf padding extracted from CSS block (since NsVisualStyle omits padding)
            public double PadTop, PadRight, PadBottom, PadLeft;

            // CornerRadius & percentage transform metadata resolved against finalSize
            public bool HasCornerRadius;
            public float RadiusValTL, RadiusValTR, RadiusValBR, RadiusValBL;
            public bool RadiusIsPctTL, RadiusIsPctTR, RadiusIsPctBR, RadiusIsPctBL;
            public bool HasPercentTransform;
            public bool HasActiveTransform;
            public NsTransformVisual LastTransform;
            public bool ExplicitClipSet;
            public bool ExplicitClipValue;
            public bool CssWantsClip;
            public bool EffectiveClip => ExplicitClipSet ? ExplicitClipValue : CssWantsClip;

            // Gradient cache (avoids recreating LinearGradientBrush on unchanged hover styles)
            public bool HasLastGradient;
            public NsGradient LastGradient;
            public Brush LastGradientBrush;

            // TextBox chrome resource dedup state
            public bool TextBoxChromeInitialized;
            public uint LastTextBoxFgRgba;
            public bool LastTextBoxHasFg;
            public bool LastTextBoxTransparent;

            // Incremental layout & visual tracking
            public bool LayoutDirty = true;
            public bool XamlLayoutDirty = true;
            public bool HasDirtyXamlDescendant;
            public double LastMeasuredW = -1;
            public double LastMeasuredH = -1;
            public double LastArrangedX = double.NaN;
            public double LastArrangedY = double.NaN;
            public double LastArrangedW = -1;
            public double LastArrangedH = -1;
            public double LastNotifiedLayoutW = -1;
            public double LastNotifiedLayoutH = -1;
            public double LastVisualW = -1;
            public double LastVisualH = -1;
            public int VisualGen = 1;
            public int LastVisualAppliedGen = -1;

            // 4-slot text-measure cache in C# (cleared on text/typography change)
            public int TextMeasureGen = 1;
            public TextMeasureCacheEntry[] TextMeasureCache;
            public int TextMeasureCacheNext;

            // Event wiring state
            public int EventMask;
            public bool PointerHandlersHooked;
            public bool PointerMoveHandlerHooked;
            public bool HoverHandlersHooked;
            public bool WheelHandlerHooked;
            public bool ScrollHandlerHooked;
            public bool InputHandlersHooked;
            public bool FocusHandlersHooked;
            public bool PointerPressedInside;
            public bool HasExplicitVisualBg;
        }

        private sealed class BundledFontEntry
        {
            public string FontUri;
            public string FamilyName;
            public string Stem;
            public int Weight;
            public bool IsItalic;
        }

        private const int MaxBrushCacheEntries = 512;

        private IntPtr _engine;
        private int _nextNodeId = 1;
        private int _rootNodeId;
        private readonly Dictionary<int, NodeRecord> _nodes = new Dictionary<int, NodeRecord>();
        private readonly Dictionary<int, Pointer> _activePointers = new Dictionary<int, Pointer>();
        private readonly Dictionary<uint, SolidColorBrush> _brushCache = new Dictionary<uint, SolidColorBrush>(64);
        private readonly NsMasonMeasureFn _measureDelegate; // Pinned for lifetime of backend
        private NsLayoutRect[] _rectScratch = new NsLayoutRect[256];
        private Action<int, string, string> _eventCallback;
        private bool _disposed;

        // Primary pointer press state for reliable tap recognition with slop
        private int _pressedNodeId;
        private int _pressedPointerId = -1;
        private double _pressedRootX;
        private double _pressedRootY;

        // Cached font lookup (stem & family+weight+italic -> FontFamily)
        private static readonly object FontCacheLock = new object();
        private static Dictionary<string, BundledFontEntry> _bundledFontByStem;
        private static Dictionary<string, List<BundledFontEntry>> _bundledFontFamilies;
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
            _brushCache.Clear();
            if (_engine != IntPtr.Zero)
            {
                NsMasonNative.ns_mason_destroy(_engine);
                _engine = IntPtr.Zero;
            }
        }

        private SolidColorBrush GetCachedBrush(uint rgba)
        {
            if (_brushCache.TryGetValue(rgba, out var brush))
            {
                return brush;
            }
            if (_brushCache.Count >= MaxBrushCacheEntries)
            {
                _brushCache.Clear();
            }
            brush = new SolidColorBrush(ColorFromRgba(rgba));
            _brushCache[rgba] = brush;
            return brush;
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

        // Zero-focus-steal, zero-cursor-touch in-process self-test helpers
        public static string DumpTreeJson() => Instance.DumpTreeJsonInternal();

        public static bool SimulateEvent(int nodeId, string eventType, string payloadJson)
            => Instance.SimulateEventInternal(nodeId, eventType, payloadJson);

        public static Task<string> CaptureElementPngAsync(UIElement element, string pngPath)
            => CaptureElementPngAsyncInternal(element, pngPath);

        public static string CaptureRootPng(string pngPath) => Instance.CaptureRootPngInternal(pngPath);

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
            _brushCache.Clear();
            _rootNodeId = 0;
            _nextNodeId = 1;
            _pressedNodeId = 0;
            _pressedPointerId = -1;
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
                        rec.TextBoxChromeInitialized = true;
                        rec.LastTextBoxTransparent = true;
                        rec.LastTextBoxHasFg = false;
                        rec.LastTextBoxFgRgba = 0;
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

            MarkXamlDirtyUp(childId);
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

            MarkXamlDirtyUp(parentId);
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
            if (_engine == IntPtr.Zero || !_nodes.TryGetValue(nodeId, out var rec)) return;
            rec.TextMeasureGen++;
            rec.LayoutDirty = true;
            MarkXamlDirtyUp(nodeId);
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
                dirtyCount = NsMasonNative.ns_mason_compute_and_collect(
                    _engine,
                    (uint)rootId,
                    availWidth,
                    availHeight,
                    _rectScratch,
                    (uint)_rectScratch.Length);
            }

            if (dirtyCount > 0)
            {
                int count = Math.Min(dirtyCount, _rectScratch.Length);
                for (int i = 0; i < count; i++)
                {
                    int cur = (int)_rectScratch[i].NodeId;
                    int guard = 0;
                    while (cur != 0 && guard++ < 512 && _nodes.TryGetValue(cur, out var dirtyRec))
                    {
                        if (dirtyRec.LayoutDirty) break;
                        dirtyRec.LayoutDirty = true;
                        cur = dirtyRec.ParentId;
                    }
                }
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
                    if (knownWidth >= 0 && knownHeight >= 0 &&
                        !float.IsNaN(knownWidth) && !float.IsInfinity(knownWidth) &&
                        !float.IsNaN(knownHeight) && !float.IsInfinity(knownHeight))
                    {
                        return new NsMeasureSize { Width = knownWidth, Height = knownHeight };
                    }

                    int kwBits = BitConverter.SingleToInt32Bits(knownWidth);
                    int khBits = BitConverter.SingleToInt32Bits(knownHeight);
                    int awBits = BitConverter.SingleToInt32Bits(availableWidth);
                    int ahBits = BitConverter.SingleToInt32Bits(availableHeight);
                    int gen = rec.TextMeasureGen;
                    var cache = rec.TextMeasureCache;
                    if (cache != null)
                    {
                        for (int i = 0; i < 4; i++)
                        {
                            ref var entry = ref cache[i];
                            if (entry.Gen == gen &&
                                entry.KnownWBits == kwBits &&
                                entry.KnownHBits == khBits &&
                                entry.AvailWBits == awBits &&
                                entry.AvailHBits == ahBits)
                            {
                                return new NsMeasureSize { Width = entry.MeasuredW, Height = entry.MeasuredH };
                            }
                        }
                    }

                    bool isNoWrap = rec.TextControl.TextWrapping == TextWrapping.NoWrap;
                    bool isEllipsisOrClipped = rec.TextControl.TextTrimming == TextTrimming.CharacterEllipsis || rec.EffectiveClip;

                    NsMeasureSize result;
                    if (availableWidth == -2.0f && knownWidth < 0 && isNoWrap && isEllipsisOrClipped)
                    {
                        // Single-line clipped/ellipsis text has 0 automatic min-width so flex siblings never collapse.
                        rec.TextControl.Measure(new Size(double.PositiveInfinity, maxH));
                        MarkXamlDirtyUp((int)nodeId);
                        Size dsMin = rec.TextControl.DesiredSize;
                        float hMin = knownHeight >= 0 ? knownHeight : (float)Math.Ceiling(SanitizePositive(dsMin.Height));
                        result = new NsMeasureSize { Width = 0f, Height = hMin };
                    }
                    else
                    {
                        if (availableWidth == -2.0f && knownWidth < 0 && !isNoWrap)
                        {
                            // MinContent probe for wrapping text
                            maxW = 1.0;
                        }

                        rec.TextControl.Measure(new Size(maxW, maxH));
                        MarkXamlDirtyUp((int)nodeId);
                        Size ds = rec.TextControl.DesiredSize;
                        double measuredW = Math.Ceiling(SanitizePositive(ds.Width));
                        if (isNoWrap && isEllipsisOrClipped && !double.IsInfinity(maxW) && knownWidth < 0)
                        {
                            measuredW = Math.Min(measuredW, maxW);
                        }
                        float w = knownWidth >= 0 ? knownWidth : (float)measuredW;
                        float h = knownHeight >= 0 ? knownHeight : (float)Math.Ceiling(SanitizePositive(ds.Height));
                        result = new NsMeasureSize { Width = w, Height = h };
                    }

                    if (cache == null)
                    {
                        cache = new TextMeasureCacheEntry[4];
                        rec.TextMeasureCache = cache;
                    }
                    int slot = rec.TextMeasureCacheNext;
                    cache[slot] = new TextMeasureCacheEntry
                    {
                        KnownWBits = kwBits,
                        KnownHBits = khBits,
                        AvailWBits = awBits,
                        AvailHBits = ahBits,
                        Gen = gen,
                        MeasuredW = result.Width,
                        MeasuredH = result.Height,
                    };
                    rec.TextMeasureCacheNext = (slot + 1) & 3;
                    return result;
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
                    MarkXamlDirtyUp((int)nodeId);
                    Size ds = inputEl.DesiredSize;
                    float defaultH = rec.InputMultiline ? Math.Max(64f, rec.InputRows * 22f) : 32f;
                    float w = knownWidth >= 0 ? knownWidth : (float)Math.Ceiling(Math.Max(ds.Width, 80.0));
                    float h = knownHeight >= 0 ? knownHeight : (float)Math.Ceiling(Math.Max(ds.Height, defaultH));
                    return new NsMeasureSize { Width = w, Height = h };
                }

                if (rec.ForeignElement != null)
                {
                    rec.ForeignElement.Measure(new Size(maxW, maxH));
                    MarkXamlDirtyUp((int)nodeId);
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

        /// <summary>
        /// Marks a leaf/node as requiring WinUI 3 XAML Measure+Arrange and propagates
        /// <see cref="NodeRecord.HasDirtyXamlDescendant"/> up the ancestor chain in O(depth)
        /// without dirtying Rust layout or unchanged sibling subtrees.
        /// </summary>
        private void MarkXamlDirtyUp(int nodeId)
        {
            if (!_nodes.TryGetValue(nodeId, out var leaf)) return;
            leaf.XamlLayoutDirty = true;
            leaf.LastMeasuredW = -1;
            leaf.LastMeasuredH = -1;

            if (leaf.TextControl != null)
            {
                leaf.TextControl.InvalidateMeasure();
                leaf.TextControl.InvalidateArrange();
            }
            else if (leaf.ImageControl != null)
            {
                leaf.ImageControl.InvalidateMeasure();
                leaf.ImageControl.InvalidateArrange();
            }
            if (leaf.PanelControl != null)
            {
                leaf.PanelControl.InvalidateMeasure();
                leaf.PanelControl.InvalidateArrange();
            }
            if (leaf.OuterElement != null && !ReferenceEquals(leaf.OuterElement, leaf.PanelControl))
            {
                leaf.OuterElement.InvalidateMeasure();
                leaf.OuterElement.InvalidateArrange();
            }

            int cur = leaf.ParentId;
            int guard = 0;
            while (cur != 0 && guard++ < 512 && _nodes.TryGetValue(cur, out var anc))
            {
                if (anc.HasDirtyXamlDescendant)
                {
                    break;
                }
                anc.HasDirtyXamlDescendant = true;
                if (anc.PanelControl != null)
                {
                    anc.PanelControl.InvalidateMeasure();
                    anc.PanelControl.InvalidateArrange();
                }
                if (anc.OuterElement != null && !ReferenceEquals(anc.OuterElement, anc.PanelControl))
                {
                    anc.OuterElement.InvalidateMeasure();
                    anc.OuterElement.InvalidateArrange();
                }
                cur = anc.ParentId;
            }
        }

        private void InvalidateAncestors(int nodeId)
        {
            int cur = nodeId;
            int guard = 0;
            while (cur != 0 && guard++ < 512 && _nodes.TryGetValue(cur, out var rec))
            {
                rec.LayoutDirty = true;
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
                root.LayoutDirty = true;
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
            int layoutChanged = NsMasonNative.ns_mason_apply_css_block_ex(_engine, (uint)nodeId, utf8, (nuint)utf8.Length);

            bool prevCssClip = rec.CssWantsClip;
            string prevFontSource = rec.LastAppliedFontSource;
            double prevPadT = rec.PadTop, prevPadR = rec.PadRight, prevPadB = rec.PadBottom, prevPadL = rec.PadLeft;
            Visibility prevVisibility = rec.OuterElement != null ? rec.OuterElement.Visibility : Visibility.Visible;

            if (NsMasonNative.ns_mason_get_visual_style(_engine, (uint)nodeId, out var vis) == 0)
            {
                ApplyVisualStyle(rec, ref vis);
            }

            if (!rec.HasAppliedCssBlock || !string.Equals(rec.LastCssBlock, css, StringComparison.Ordinal))
            {
                rec.LastCssBlock = css;
                rec.HasAppliedCssBlock = true;
                ApplyCssSidecarProps(rec, css);
            }

            bool clipChanged = prevCssClip != rec.CssWantsClip;
            bool fontChanged = !string.Equals(prevFontSource, rec.LastAppliedFontSource, StringComparison.Ordinal);
            bool padChanged = prevPadT != rec.PadTop || prevPadR != rec.PadRight || prevPadB != rec.PadBottom || prevPadL != rec.PadLeft;
            bool newlyVisible =
                prevVisibility == Visibility.Collapsed &&
                rec.OuterElement != null &&
                rec.OuterElement.Visibility == Visibility.Visible;

            if (layoutChanged > 0 || clipChanged || fontChanged)
            {
                rec.TextMeasureGen++;
            }

            if (newlyVisible)
            {
                MarkXamlDirtyUp(nodeId);
            }

            if (layoutChanged > 0 || clipChanged || fontChanged || padChanged || newlyVisible)
            {
                InvalidateAncestors(nodeId);
            }
        }

        private void ApplyVisualStyle(NodeRecord rec, ref NsVisualStyle vis)
        {
            FrameworkElement outer = rec.OuterElement;
            if (outer == null) return;

            // 1. Visibility & Opacity
            bool collapsed = vis.Visibility == NsMasonNative.VisibilityCollapse || vis.Visibility == NsMasonNative.VisibilityHidden;
            Visibility targetVis = collapsed ? Visibility.Collapsed : Visibility.Visible;
            if (outer.Visibility != targetVis)
            {
                outer.Visibility = targetVis;
            }
            double targetOpacity = (vis.VisualFlags & NsMasonNative.VisualHasOpacity) != 0
                ? Math.Clamp(vis.Opacity, 0.0f, 1.0f)
                : 1.0;
            if (Math.Abs(outer.Opacity - targetOpacity) > 1e-4)
            {
                outer.Opacity = targetOpacity;
            }

            // 2. Z-Index & Pointer-Events
            int targetZ = (vis.VisualFlags & NsMasonNative.VisualHasZIndex) != 0 ? vis.ZIndex : 0;
            if (Canvas.GetZIndex(outer) != targetZ)
            {
                Canvas.SetZIndex(outer, targetZ);
            }
            bool targetHitTest = vis.PointerEvents != NsMasonNative.PointerEventsNone;
            if (outer.IsHitTestVisible != targetHitTest)
            {
                outer.IsHitTestVisible = targetHitTest;
            }

            // 3. Background (Gradient or Solid) + Border + CornerRadius
            Brush bgBrush = null;
            if ((vis.VisualFlags & NsMasonNative.VisualHasGradient) != 0 && vis.GradientCount > 0)
            {
                if (rec.HasLastGradient && GradientsEqual(ref rec.LastGradient, ref vis.Gradient0))
                {
                    bgBrush = rec.LastGradientBrush;
                }
                else
                {
                    bgBrush = BuildGradientBrush(vis.Gradient0);
                    rec.LastGradient = vis.Gradient0;
                    rec.LastGradientBrush = bgBrush;
                    rec.HasLastGradient = true;
                }
            }
            else if (rec.HasLastGradient)
            {
                rec.HasLastGradient = false;
                rec.LastGradientBrush = null;
            }
            if (bgBrush == null && (vis.VisualFlags & NsMasonNative.VisualHasBgColor) != 0)
            {
                if ((vis.BackgroundColor & 0xFFu) > 0u)
                {
                    bgBrush = GetCachedBrush(vis.BackgroundColor);
                }
            }
            rec.HasExplicitVisualBg = bgBrush != null;

            bool hasBorder = (vis.VisualFlags & NsMasonNative.VisualHasBorder) != 0 &&
                             (vis.Border.Width0 > 0 || vis.Border.Width1 > 0 || vis.Border.Width2 > 0 || vis.Border.Width3 > 0);
            bool hasRadius = (vis.VisualFlags & NsMasonNative.VisualHasRadius) != 0 &&
                             (vis.Border.RadiusX0 > 0 || vis.Border.RadiusX1 > 0 || vis.Border.RadiusX2 > 0 || vis.Border.RadiusX3 > 0);

            bool radiusMetaChanged = rec.HasCornerRadius != hasRadius;
            rec.HasCornerRadius = hasRadius;
            if (hasRadius)
            {
                float rTL = Math.Max(0f, vis.Border.RadiusX0);
                float rTR = Math.Max(0f, vis.Border.RadiusX1);
                float rBR = Math.Max(0f, vis.Border.RadiusX2);
                float rBL = Math.Max(0f, vis.Border.RadiusX3);
                bool pTL = vis.Border.RadiusIsPercent0 != 0;
                bool pTR = vis.Border.RadiusIsPercent1 != 0;
                bool pBR = vis.Border.RadiusIsPercent2 != 0;
                bool pBL = vis.Border.RadiusIsPercent3 != 0;
                if (rec.RadiusValTL != rTL || rec.RadiusValTR != rTR || rec.RadiusValBR != rBR || rec.RadiusValBL != rBL ||
                    rec.RadiusIsPctTL != pTL || rec.RadiusIsPctTR != pTR || rec.RadiusIsPctBR != pBR || rec.RadiusIsPctBL != pBL)
                {
                    rec.RadiusValTL = rTL;
                    rec.RadiusValTR = rTR;
                    rec.RadiusValBR = rBR;
                    rec.RadiusValBL = rBL;
                    rec.RadiusIsPctTL = pTL;
                    rec.RadiusIsPctTR = pTR;
                    rec.RadiusIsPctBR = pBR;
                    rec.RadiusIsPctBL = pBL;
                    radiusMetaChanged = true;
                }
            }
            else if (radiusMetaChanged)
            {
                rec.RadiusValTL = rec.RadiusValTR = rec.RadiusValBR = rec.RadiusValBL = 0f;
                rec.RadiusIsPctTL = rec.RadiusIsPctTR = rec.RadiusIsPctBR = rec.RadiusIsPctBL = false;
            }
            if (radiusMetaChanged)
            {
                rec.VisualGen++;
            }

            Thickness borderThickness = hasBorder
                ? new Thickness(
                    Math.Max(0, vis.Border.Width3), // Left
                    Math.Max(0, vis.Border.Width0), // Top
                    Math.Max(0, vis.Border.Width1), // Right
                    Math.Max(0, vis.Border.Width2)) // Bottom
                : new Thickness(0);

            Brush borderBrush = hasBorder ? GetCachedBrush(PickBorderColorRgba(vis.Border)) : null;

            double knownW = rec.LastArrangedW > 0 ? rec.LastArrangedW : outer.ActualWidth;
            double knownH = rec.LastArrangedH > 0 ? rec.LastArrangedH : outer.ActualHeight;
            CornerRadius cornerRadius = ResolveClampedCornerRadius(rec, knownW, knownH);

            if (rec.LeafBorder != null)
            {
                Brush desiredBg = bgBrush ?? (rec.EventMask != 0 ? TransparentHitBrush : null);
                if (!ReferenceEquals(rec.LeafBorder.Background, desiredBg)) rec.LeafBorder.Background = desiredBg;
                if (rec.LeafBorder.BorderThickness != borderThickness)
                {
                    rec.LeafBorder.BorderThickness = borderThickness;
                    MarkXamlDirtyUp(rec.Id);
                }
                if (!ReferenceEquals(rec.LeafBorder.BorderBrush, borderBrush)) rec.LeafBorder.BorderBrush = borderBrush;
                if (rec.LeafBorder.CornerRadius != cornerRadius) rec.LeafBorder.CornerRadius = cornerRadius;
            }
            else if (rec.ScrollControl != null)
            {
                Brush desiredBg = bgBrush ?? (rec.EventMask != 0 ? TransparentHitBrush : null);
                if (!ReferenceEquals(rec.ScrollControl.Background, desiredBg)) rec.ScrollControl.Background = desiredBg;
                if (rec.ScrollControl.BorderThickness != borderThickness) rec.ScrollControl.BorderThickness = borderThickness;
                if (!ReferenceEquals(rec.ScrollControl.BorderBrush, borderBrush)) rec.ScrollControl.BorderBrush = borderBrush;
                if (rec.ScrollControl.CornerRadius != cornerRadius) rec.ScrollControl.CornerRadius = cornerRadius;
            }
            else if (rec.PanelControl != null)
            {
                if (bgBrush != null || hasBorder || hasRadius)
                {
                    bool chromeCreated = !rec.PanelControl.HasChromeBorder;
                    var chrome = rec.PanelControl.EnsureChromeBorder();
                    if (!ReferenceEquals(chrome.Background, bgBrush)) chrome.Background = bgBrush;
                    if (chrome.BorderThickness != borderThickness) chrome.BorderThickness = borderThickness;
                    if (!ReferenceEquals(chrome.BorderBrush, borderBrush)) chrome.BorderBrush = borderBrush;
                    if (chrome.CornerRadius != cornerRadius) chrome.CornerRadius = cornerRadius;
                    if (chromeCreated) MarkXamlDirtyUp(rec.Id);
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
                bool transformChanged = !rec.HasActiveTransform || !TransformsEqual(ref rec.LastTransform, ref vis.Transform);
                rec.LastTransform = vis.Transform;
                rec.HasActiveTransform = true;
                rec.HasPercentTransform =
                    Math.Abs(vis.Transform.TranslatePctX) > 1e-5f ||
                    Math.Abs(vis.Transform.TranslatePctY) > 1e-5f ||
                    vis.Transform.OriginIsPct0 == 0 ||
                    vis.Transform.OriginIsPct1 == 0;
                if (transformChanged)
                {
                    rec.VisualGen++;
                    ApplyTransformVisual(outer, ref vis.Transform, knownW, knownH);
                }
            }
            else
            {
                if (rec.HasActiveTransform || rec.HasPercentTransform)
                {
                    rec.HasActiveTransform = false;
                    rec.HasPercentTransform = false;
                    rec.VisualGen++;
                }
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
                Stretch targetStretch = vis.ObjectFit switch
                {
                    0 => Stretch.Fill,
                    2 => Stretch.UniformToFill,
                    3 => Stretch.None,
                    _ => Stretch.Uniform,
                };
                if (rec.ImageControl.Stretch != targetStretch)
                {
                    rec.ImageControl.Stretch = targetStretch;
                    MarkXamlDirtyUp(rec.Id);
                }
            }
        }

        private void ApplyTextVisual(NodeRecord rec, ref NsTextVisual tv)
        {
            TextBlock tb = rec.TextControl;
            if (tb == null) return;

            bool measureRelevantChanged = false;
            bool textLayoutChanged = false;

            Brush fgBrush = GetCachedBrush(tv.Color);
            if (!ReferenceEquals(tb.Foreground, fgBrush))
            {
                tb.Foreground = fgBrush;
            }

            double fontSize = tv.FontSize > 0 ? tv.FontSize : 14.0;
            if (Math.Abs(tb.FontSize - fontSize) > 1e-4)
            {
                tb.FontSize = fontSize;
                measureRelevantChanged = true;
            }

            ushort weight = tv.FontWeight >= 100 && tv.FontWeight <= 950 ? tv.FontWeight : (ushort)400;
            bool isItalic = tv.FontStyle == 1 || tv.FontStyle == 2;
            bool fontStyleOrWeightChanged = rec.CurrentFontWeight != weight || rec.CurrentFontItalic != isItalic;
            rec.CurrentFontWeight = weight;
            rec.CurrentFontItalic = isItalic;

            if (tb.FontWeight.Weight != weight)
            {
                tb.FontWeight = new FontWeight { Weight = weight };
                measureRelevantChanged = true;
            }
            FontStyle targetFontStyle = tv.FontStyle == 1
                ? FontStyle.Italic
                : (tv.FontStyle == 2 ? FontStyle.Oblique : FontStyle.Normal);
            if (tb.FontStyle != targetFontStyle)
            {
                tb.FontStyle = targetFontStyle;
                measureRelevantChanged = true;
            }

            if (fontStyleOrWeightChanged && !string.IsNullOrEmpty(rec.CustomFontFamily))
            {
                ApplyResolvedFontFamily(rec);
            }

            TextAlignment targetAlign = tv.TextAlign switch
            {
                2 => TextAlignment.Center,
                3 => TextAlignment.Right,
                4 => TextAlignment.Right,
                5 => TextAlignment.Justify,
                _ => TextAlignment.Left,
            };
            if (tb.TextAlignment != targetAlign)
            {
                tb.TextAlignment = targetAlign;
                textLayoutChanged = true;
            }

            double targetLineHeight = tv.LineHeight > 0
                ? (tv.LineHeightIsPx != 0 ? tv.LineHeight : tv.LineHeight * fontSize)
                : 0.0;
            LineStackingStrategy targetStrategy = tv.LineHeight > 0
                ? LineStackingStrategy.BlockLineHeight
                : LineStackingStrategy.MaxHeight;
            if (Math.Abs(tb.LineHeight - targetLineHeight) > 1e-4)
            {
                tb.LineHeight = targetLineHeight;
                measureRelevantChanged = true;
            }
            if (tb.LineStackingStrategy != targetStrategy)
            {
                tb.LineStackingStrategy = targetStrategy;
                measureRelevantChanged = true;
            }

            int targetCharSpacing = Math.Abs(tv.LetterSpacing) > 1e-4f
                ? (int)Math.Round((tv.LetterSpacing / Math.Max(fontSize, 1.0)) * 1000.0)
                : 0;
            if (tb.CharacterSpacing != targetCharSpacing)
            {
                tb.CharacterSpacing = targetCharSpacing;
                measureRelevantChanged = true;
            }

            TextDecorations deco = TextDecorations.None;
            if ((tv.DecorationLine & NsMasonNative.TextDecoUnderline) != 0) deco |= TextDecorations.Underline;
            if ((tv.DecorationLine & NsMasonNative.TextDecoLineThrough) != 0) deco |= TextDecorations.Strikethrough;
            if (tb.TextDecorations != deco)
            {
                tb.TextDecorations = deco;
                textLayoutChanged = true;
            }

            if (tb.MaxLines != tv.LineClamp)
            {
                tb.MaxLines = tv.LineClamp;
                measureRelevantChanged = true;
            }

            TextTrimming targetTrimming = tv.TextOverflow == 1 ? TextTrimming.CharacterEllipsis : TextTrimming.None;
            if (tb.TextTrimming != targetTrimming)
            {
                tb.TextTrimming = targetTrimming;
                measureRelevantChanged = true;
            }

            bool noWrap = tv.WhiteSpace == 1 || tv.WhiteSpace == 2 || tv.TextWrap == 1;
            TextWrapping targetWrapping = noWrap ? TextWrapping.NoWrap : TextWrapping.WrapWholeWords;
            if (tb.TextWrapping != targetWrapping)
            {
                tb.TextWrapping = targetWrapping;
                measureRelevantChanged = true;
            }

            if (rec.TextTransform != tv.TextTransform)
            {
                rec.TextTransform = tv.TextTransform;
                tb.Text = ApplyTextTransform(rec.RawText, rec.TextTransform);
                measureRelevantChanged = true;
            }

            if (measureRelevantChanged)
            {
                rec.TextMeasureGen++;
            }
            if (measureRelevantChanged || textLayoutChanged)
            {
                MarkXamlDirtyUp(rec.Id);
            }
        }

        private void ApplyInputTypography(NodeRecord rec, ref NsTextVisual tv)
        {
            uint fgRgba = tv.Color;
            bool hasFg = (fgRgba & 0xFFu) > 0u;
            Brush fg = hasFg ? GetCachedBrush(fgRgba) : null;
            double fontSize = tv.FontSize > 0 ? tv.FontSize : 14.0;
            ushort weightVal = tv.FontWeight >= 100 && tv.FontWeight <= 950 ? tv.FontWeight : (ushort)400;
            var weight = new FontWeight { Weight = weightVal };
            var style = tv.FontStyle == 1 ? FontStyle.Italic : (tv.FontStyle == 2 ? FontStyle.Oblique : FontStyle.Normal);
            bool isItalic = tv.FontStyle == 1 || tv.FontStyle == 2;
            bool fontStyleOrWeightChanged = rec.CurrentFontWeight != weightVal || rec.CurrentFontItalic != isItalic;
            rec.CurrentFontWeight = weightVal;
            rec.CurrentFontItalic = isItalic;

            bool typoChanged = false;
            if (rec.TextBoxControl != null)
            {
                if (hasFg && !ReferenceEquals(rec.TextBoxControl.Foreground, fg)) rec.TextBoxControl.Foreground = fg;
                if (Math.Abs(rec.TextBoxControl.FontSize - fontSize) > 1e-4) { rec.TextBoxControl.FontSize = fontSize; typoChanged = true; }
                if (rec.TextBoxControl.FontWeight.Weight != weightVal) { rec.TextBoxControl.FontWeight = weight; typoChanged = true; }
                if (rec.TextBoxControl.FontStyle != style) { rec.TextBoxControl.FontStyle = style; typoChanged = true; }
                ApplyTextBoxChromeResources(rec, rec.TextBoxControl, fgRgba, hasFg);
            }
            if (rec.PasswordBoxControl != null)
            {
                if (hasFg && !ReferenceEquals(rec.PasswordBoxControl.Foreground, fg)) rec.PasswordBoxControl.Foreground = fg;
                if (Math.Abs(rec.PasswordBoxControl.FontSize - fontSize) > 1e-4) { rec.PasswordBoxControl.FontSize = fontSize; typoChanged = true; }
                if (rec.PasswordBoxControl.FontWeight.Weight != weightVal) { rec.PasswordBoxControl.FontWeight = weight; typoChanged = true; }
                if (rec.PasswordBoxControl.FontStyle != style) { rec.PasswordBoxControl.FontStyle = style; typoChanged = true; }
                ApplyTextBoxChromeResources(rec, rec.PasswordBoxControl, fgRgba, hasFg);
            }

            if (fontStyleOrWeightChanged && !string.IsNullOrEmpty(rec.CustomFontFamily))
            {
                ApplyResolvedFontFamily(rec);
            }
            if (typoChanged)
            {
                MarkXamlDirtyUp(rec.Id);
            }
        }

        /// <summary>
        /// Lightly extracts CSS properties that are not stored in fixed-size `NsVisualStyle`
        /// (`display: none`, `overflow`, `font-family`, leaf `padding`, fixed-size hints).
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
                        if (string.Equals(val, "none", StringComparison.OrdinalIgnoreCase) &&
                            rec.OuterElement != null &&
                            rec.OuterElement.Visibility != Visibility.Collapsed)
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
                    else if (prop == "width")
                    {
                        rec.HasExplicitFixedWidth = TryParsePx(val, out var wp) && wp > 0;
                    }
                    else if (prop == "height")
                    {
                        rec.HasExplicitFixedHeight = TryParsePx(val, out var hp) && hp > 0;
                    }
                    else if (prop == "flex")
                    {
                        rec.HasFlexGrow =
                            !string.Equals(val, "none", StringComparison.OrdinalIgnoreCase) &&
                            !string.Equals(val, "initial", StringComparison.OrdinalIgnoreCase) &&
                            !val.StartsWith("0", StringComparison.Ordinal);
                    }
                    else if (prop == "flex-grow")
                    {
                        rec.HasFlexGrow = double.TryParse(val, NumberStyles.Float, CultureInfo.InvariantCulture, out var fgVal) && fgVal > 0;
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

            if (sawOverflow && rec.CssWantsClip != shouldClip)
            {
                rec.CssWantsClip = shouldClip;
                rec.VisualGen++;
                double aw = rec.OuterElement != null ? rec.OuterElement.ActualWidth : 0;
                double ah = rec.OuterElement != null ? rec.OuterElement.ActualHeight : 0;
                UpdateNodeClip(rec, aw, ah);
            }

            if (padChanged)
            {
                rec.PadTop = pt;
                rec.PadRight = pr;
                rec.PadBottom = pb;
                rec.PadLeft = pl;
                if (rec.LeafBorder != null)
                {
                    var nextPad = new Thickness(pl, pt, pr, pb);
                    if (rec.LeafBorder.Padding != nextPad)
                    {
                        rec.LeafBorder.Padding = nextPad;
                        MarkXamlDirtyUp(rec.Id);
                    }
                }
            }
        }

        private void UpdateNodeClip(NodeRecord rec, double width, double height)
        {
            if (rec == null) return;
            if (rec.ScrollControl != null)
            {
                // ScrollViewer natively clips its viewport; never clip the inner scrolling content panel to viewport height.
                if (rec.PanelControl != null) rec.PanelControl.ClipToBounds = false;
                return;
            }
            bool shouldClip = rec.EffectiveClip;
            if (rec.PanelControl != null)
            {
                rec.PanelControl.ClipToBounds = shouldClip;
                rec.PanelControl.UpdateClipGeometry(width, height);
            }
            else if (rec.OuterElement != null)
            {
                if (!shouldClip ||
                    double.IsNaN(width) || double.IsInfinity(width) || width <= 0 ||
                    double.IsNaN(height) || double.IsInfinity(height) || height <= 0)
                {
                    if (rec.OuterElement.Clip != null)
                    {
                        rec.OuterElement.Clip = null;
                    }
                }
                else if (rec.OuterElement.Clip is RectangleGeometry rg)
                {
                    rg.Rect = new Rect(0, 0, width, height);
                }
                else
                {
                    rec.OuterElement.Clip = new RectangleGeometry
                    {
                        Rect = new Rect(0, 0, width, height),
                    };
                }
            }
        }

        internal void NotifyArrangedBounds(int nodeId, double width, double height)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;
            if (double.IsNaN(width) || double.IsInfinity(width) || width < 0) width = 0;
            if (double.IsNaN(height) || double.IsInfinity(height) || height < 0) height = 0;

            if (rec.LastNotifiedLayoutW >= 0 &&
                Math.Abs(width - rec.LastNotifiedLayoutW) <= 0.5 &&
                Math.Abs(height - rec.LastNotifiedLayoutH) <= 0.5)
            {
                return;
            }
            rec.LastNotifiedLayoutW = width;
            rec.LastNotifiedLayoutH = height;

            if ((rec.EventMask & EventLayout) == 0 && rec.Opcode != OpcodeScroll)
            {
                return;
            }

            string payload = string.Format(
                CultureInfo.InvariantCulture,
                "{{\"x\":0,\"y\":0,\"width\":{0:G},\"height\":{1:G}}}",
                width,
                height);

            var dq = rec.OuterElement?.DispatcherQueue;
            if (dq != null)
            {
                int capturedId = nodeId;
                string capturedPayload = payload;
                dq.TryEnqueue(() => EmitEvent(capturedId, "layoutChanged", capturedPayload));
            }
            else
            {
                EmitEvent(nodeId, "layoutChanged", payload);
            }
        }

        private static CornerRadius ResolveClampedCornerRadius(NodeRecord rec, double width, double height)
        {
            if (rec == null || !rec.HasCornerRadius)
            {
                return new CornerRadius(0);
            }

            bool hasKnownSize =
                !double.IsNaN(width) && !double.IsInfinity(width) && width > 0 &&
                !double.IsNaN(height) && !double.IsInfinity(height) && height > 0;
            double basis = hasKnownSize ? Math.Min(width, height) : 0.0;
            double maxRadius = hasKnownSize ? basis / 2.0 : double.PositiveInfinity;

            double tl = rec.RadiusIsPctTL ? (hasKnownSize ? basis * (rec.RadiusValTL / 100.0) : 0.0) : rec.RadiusValTL;
            double tr = rec.RadiusIsPctTR ? (hasKnownSize ? basis * (rec.RadiusValTR / 100.0) : 0.0) : rec.RadiusValTR;
            double br = rec.RadiusIsPctBR ? (hasKnownSize ? basis * (rec.RadiusValBR / 100.0) : 0.0) : rec.RadiusValBR;
            double bl = rec.RadiusIsPctBL ? (hasKnownSize ? basis * (rec.RadiusValBL / 100.0) : 0.0) : rec.RadiusValBL;

            if (hasKnownSize)
            {
                // CSS Backgrounds & Borders Level 3: clamp corner radii to min(w, h) / 2 so large
                // pill radii (e.g. border-radius: 999) render as true circular-cap stadium pills.
                tl = Math.Min(tl, maxRadius);
                tr = Math.Min(tr, maxRadius);
                br = Math.Min(br, maxRadius);
                bl = Math.Min(bl, maxRadius);
            }

            return new CornerRadius(Math.Max(0.0, tl), Math.Max(0.0, tr), Math.Max(0.0, br), Math.Max(0.0, bl));
        }

        internal void UpdateSizeDependentVisuals(int nodeId, double width, double height)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;

            if (rec.LastVisualAppliedGen == rec.VisualGen &&
                Math.Abs(rec.LastVisualW - width) <= 0.01 &&
                Math.Abs(rec.LastVisualH - height) <= 0.01)
            {
                return;
            }
            rec.LastVisualW = width;
            rec.LastVisualH = height;
            rec.LastVisualAppliedGen = rec.VisualGen;

            UpdateNodeClip(rec, width, height);

            if (rec.HasCornerRadius && width > 0 && height > 0)
            {
                var cr = ResolveClampedCornerRadius(rec, width, height);

                if (rec.LeafBorder != null)
                {
                    if (rec.LeafBorder.CornerRadius != cr) rec.LeafBorder.CornerRadius = cr;
                }
                else if (rec.ScrollControl != null)
                {
                    if (rec.ScrollControl.CornerRadius != cr) rec.ScrollControl.CornerRadius = cr;
                }
                else if (rec.PanelControl != null)
                {
                    var chrome = rec.PanelControl.EnsureChromeBorder();
                    if (chrome.CornerRadius != cr) chrome.CornerRadius = cr;
                }
            }

            if (rec.HasPercentTransform && rec.OuterElement != null)
            {
                ApplyTransformVisual(rec.OuterElement, ref rec.LastTransform, width, height);
            }
        }

        private static bool TransformsEqual(ref NsTransformVisual a, ref NsTransformVisual b)
        {
            return a.HasTransform == b.HasTransform &&
                   a.M0 == b.M0 && a.M1 == b.M1 && a.M2 == b.M2 && a.M3 == b.M3 && a.M4 == b.M4 && a.M5 == b.M5 &&
                   a.OriginX == b.OriginX && a.OriginY == b.OriginY &&
                   a.TranslatePctX == b.TranslatePctX && a.TranslatePctY == b.TranslatePctY &&
                   a.OriginIsPct0 == b.OriginIsPct0 && a.OriginIsPct1 == b.OriginIsPct1;
        }

        private static bool GradientsEqual(ref NsGradient a, ref NsGradient b)
        {
            if (a.Kind != b.Kind || a.Repeating != b.Repeating || a.Shape != b.Shape ||
                a.StopCount != b.StopCount || a.AngleDeg != b.AngleDeg ||
                a.CenterX != b.CenterX || a.CenterY != b.CenterY ||
                a.CenterIsPct0 != b.CenterIsPct0 || a.CenterIsPct1 != b.CenterIsPct1)
            {
                return false;
            }
            int count = Math.Min((int)a.StopCount, 8);
            for (int i = 0; i < count; i++)
            {
                var sa = a.GetStop(i);
                var sb = b.GetStop(i);
                if (sa.ColorRgba != sb.ColorRgba || sa.Position != sb.Position ||
                    sa.HasPosition != sb.HasPosition || sa.PositionIsPx != sb.PositionIsPx)
                {
                    return false;
                }
            }
            return true;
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

        private static uint PickBorderColorRgba(NsBorderSpec b)
        {
            if (b.Width0 > 0 && b.Style0 != 0) return b.Color0;
            if (b.Width1 > 0 && b.Style1 != 0) return b.Color1;
            if (b.Width2 > 0 && b.Style2 != 0) return b.Color2;
            if (b.Width3 > 0 && b.Style3 != 0) return b.Color3;
            return b.Color0;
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
            double clamped = Math.Clamp(opacity, 0.0, 1.0);
            if (Math.Abs(rec.OuterElement.Opacity - clamped) > 1e-4)
            {
                rec.OuterElement.Opacity = clamped;
            }
        }

        private void SetClipInternal(int nodeId, bool clip)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec)) return;
            if (rec.ExplicitClipSet && rec.ExplicitClipValue == clip) return;
            rec.ExplicitClipSet = true;
            rec.ExplicitClipValue = clip;
            rec.VisualGen++;
            double aw = rec.OuterElement != null ? rec.OuterElement.ActualWidth : 0;
            double ah = rec.OuterElement != null ? rec.OuterElement.ActualHeight : 0;
            UpdateNodeClip(rec, aw, ah);
        }

        private void SetTransformInternal(int nodeId, double tx, double ty, double sx, double sy, double rotateDeg)
        {
            if (!_nodes.TryGetValue(nodeId, out var rec) || rec.OuterElement == null) return;
            rec.HasPercentTransform = false;
            rec.HasActiveTransform = false;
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
            if (string.Equals(rec.RawText, next, StringComparison.Ordinal)) return;
            string prev = rec.RawText;
            rec.RawText = next;
            if (rec.TextControl != null)
            {
                rec.TextMeasureGen++;
                rec.TextControl.Text = ApplyTextTransform(next, rec.TextTransform);

                // Skip Rust relayout ONLY when the TextBlock's Rust-computed box truly cannot change,
                // while still marking XAML dirty so WinUI 3 re-measures & re-arranges this TextBlock.
                if (rec.LastArrangedW > 0 && rec.LastArrangedH > 0)
                {
                    if (rec.HasExplicitFixedWidth && rec.HasExplicitFixedHeight)
                    {
                        MarkXamlDirtyUp(nodeId);
                        return;
                    }
                    if (rec.TextControl.TextWrapping == TextWrapping.NoWrap &&
                        rec.TextControl.TextTrimming == TextTrimming.CharacterEllipsis &&
                        (rec.HasExplicitFixedWidth || rec.HasFlexGrow) &&
                        !string.IsNullOrEmpty(prev) && !string.IsNullOrEmpty(next))
                    {
                        MarkXamlDirtyUp(nodeId);
                        return;
                    }
                }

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
            rec.CustomFontFamily = raw;
            ApplyResolvedFontFamily(rec);
        }

        private void ApplyResolvedFontFamily(NodeRecord rec)
        {
            if (rec == null || string.IsNullOrWhiteSpace(rec.CustomFontFamily)) return;

            FontFamily resolved = ResolveFontFamily(rec.CustomFontFamily, rec.CurrentFontWeight, rec.CurrentFontItalic);
            if (resolved == null) return;
            string nextSource = resolved.Source ?? string.Empty;
            if (string.Equals(rec.LastAppliedFontSource, nextSource, StringComparison.Ordinal)) return;
            rec.LastAppliedFontSource = nextSource;

            if (rec.TextControl != null)
            {
                rec.TextControl.FontFamily = resolved;
                MarkDirtyInternal(rec.Id);
            }
            else if (rec.TextBoxControl != null)
            {
                rec.TextBoxControl.FontFamily = resolved;
                MarkXamlDirtyUp(rec.Id);
            }
            else if (rec.PasswordBoxControl != null)
            {
                rec.PasswordBoxControl.FontFamily = resolved;
                MarkXamlDirtyUp(rec.Id);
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
            Stretch target = s switch
            {
                "fill" => Stretch.Fill,
                "aspectfill" or "cover" => Stretch.UniformToFill,
                "none" => Stretch.None,
                _ => Stretch.Uniform,
            };
            if (rec.ImageControl.Stretch != target)
            {
                rec.ImageControl.Stretch = target;
                MarkXamlDirtyUp(nodeId);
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
                        Background = TransparentHitBrush,
                        BorderThickness = new Thickness(0),
                    };
                    rec.TextBoxChromeInitialized = false;
                    ApplyTextBoxChromeResources(rec, pb, 0u, false);
                    if (!string.IsNullOrEmpty(rec.CustomFontFamily))
                    {
                        var ff = ResolveFontFamily(rec.CustomFontFamily, rec.CurrentFontWeight, rec.CurrentFontItalic);
                        if (ff != null) pb.FontFamily = ff;
                    }
                    rec.TextBoxControl = null;
                    rec.PasswordBoxControl = pb;
                    rec.LeafBorder.Child = pb;
                }
                else
                {
                    var tb = CreateConfiguredTextBox(multiline, rec.InputRows);
                    rec.TextBoxChromeInitialized = true;
                    rec.LastTextBoxTransparent = true;
                    rec.LastTextBoxHasFg = false;
                    rec.LastTextBoxFgRgba = 0;
                    if (!string.IsNullOrEmpty(rec.CustomFontFamily))
                    {
                        var ff = ResolveFontFamily(rec.CustomFontFamily, rec.CurrentFontWeight, rec.CurrentFontItalic);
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

        private TextBox CreateConfiguredTextBox(bool multiline, int rows)
        {
            var tb = new TextBox
            {
                AcceptsReturn = multiline,
                TextWrapping = multiline ? TextWrapping.Wrap : TextWrapping.NoWrap,
                VerticalContentAlignment = multiline ? VerticalAlignment.Top : VerticalAlignment.Center,
                Background = TransparentHitBrush,
                BorderBrush = TransparentHitBrush,
                BorderThickness = new Thickness(0),
            };
            ApplyTextBoxChromeResources(null, tb, 0u, false);
            return tb;
        }

        private void ApplyTextBoxChromeResources(NodeRecord rec, Control ctrl, uint fgRgba, bool hasFg)
        {
            if (ctrl == null) return;
            if (rec != null &&
                rec.TextBoxChromeInitialized &&
                rec.LastTextBoxTransparent &&
                rec.LastTextBoxHasFg == hasFg &&
                (!hasFg || rec.LastTextBoxFgRgba == fgRgba))
            {
                return;
            }

            if (!ReferenceEquals(ctrl.Background, TransparentHitBrush)) ctrl.Background = TransparentHitBrush;
            if (!ReferenceEquals(ctrl.BorderBrush, TransparentHitBrush)) ctrl.BorderBrush = TransparentHitBrush;
            var zeroThick = new Thickness(0);
            if (ctrl.BorderThickness != zeroThick) ctrl.BorderThickness = zeroThick;

            var res = ctrl.Resources;
            if (res != null)
            {
                if (rec == null || !rec.TextBoxChromeInitialized || !rec.LastTextBoxTransparent)
                {
                    res["TextControlBackground"] = TransparentHitBrush;
                    res["TextControlBackgroundPointerOver"] = TransparentHitBrush;
                    res["TextControlBackgroundFocused"] = TransparentHitBrush;
                    res["TextControlBackgroundDisabled"] = TransparentHitBrush;
                    res["TextControlBorderBrush"] = TransparentHitBrush;
                    res["TextControlBorderBrushPointerOver"] = TransparentHitBrush;
                    res["TextControlBorderBrushFocused"] = TransparentHitBrush;
                    res["TextControlBorderBrushDisabled"] = TransparentHitBrush;
                    res["TextControlBorderThemeThicknessFocused"] = zeroThick;
                }

                if (hasFg)
                {
                    Color c = ColorFromRgba(fgRgba);
                    var fgBrush = GetCachedBrush(fgRgba);
                    byte phA = (byte)Math.Clamp((int)(c.A * 0.6), 96, 220);
                    uint phRgba = ((uint)c.R << 24) | ((uint)c.G << 16) | ((uint)c.B << 8) | phA;
                    var phBrush = GetCachedBrush(phRgba);

                    res["TextControlForeground"] = fgBrush;
                    res["TextControlForegroundPointerOver"] = fgBrush;
                    res["TextControlForegroundFocused"] = fgBrush;
                    res["TextControlPlaceholderForeground"] = phBrush;
                    res["TextControlPlaceholderForegroundPointerOver"] = phBrush;
                    res["TextControlPlaceholderForegroundFocused"] = phBrush;

                    if (ctrl is TextBox tb && !ReferenceEquals(tb.PlaceholderForeground, phBrush))
                    {
                        tb.PlaceholderForeground = phBrush;
                    }
                }
            }

            if (rec != null)
            {
                rec.TextBoxChromeInitialized = true;
                rec.LastTextBoxTransparent = true;
                rec.LastTextBoxHasFg = hasFg;
                rec.LastTextBoxFgRgba = hasFg ? fgRgba : 0u;
            }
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
                Brush desired = eventMask != 0 ? TransparentHitBrush : null;
                if (!ReferenceEquals(rec.LeafBorder.Background, desired))
                {
                    rec.LeafBorder.Background = desired;
                }
            }
            if (rec.ScrollControl != null && !rec.HasExplicitVisualBg)
            {
                Brush desired = eventMask != 0 ? TransparentHitBrush : null;
                if (!ReferenceEquals(rec.ScrollControl.Background, desired))
                {
                    rec.ScrollControl.Background = desired;
                }
            }

            bool needPointer = (eventMask & (EventTap | EventPointer | EventContextMenu)) != 0;
            bool needPointerMove = (eventMask & EventPointerMove) != 0;
            bool needHover = (eventMask & EventHover) != 0;
            bool needWheel = (eventMask & EventWheel) != 0;
            bool needScroll = (eventMask & EventScroll) != 0;
            bool needInput = (eventMask & EventInput) != 0;
            bool needFocus = (eventMask & EventFocus) != 0;

            if (needPointer && !rec.PointerHandlersHooked) HookPointerEvents(rec);
            if (needPointerMove && !rec.PointerMoveHandlerHooked)
            {
                HookPointerMoveEvent(rec);
            }
            else if (!needPointerMove && rec.PointerMoveHandlerHooked)
            {
                UnhookPointerMoveEvent(rec);
            }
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
            Brush desired = needsHitTest ? TransparentHitBrush : null;
            if (!ReferenceEquals(rec.PanelControl.Background, desired))
            {
                rec.PanelControl.Background = desired;
            }
        }

        private void HookPointerEvents(NodeRecord rec)
        {
            FrameworkElement el = rec.OuterElement;
            if (el == null) return;
            rec.PointerHandlersHooked = true;
            el.PointerPressed += OnElementPointerPressed;
            el.PointerReleased += OnElementPointerReleased;
            el.PointerCanceled += OnElementPointerCanceled;
            el.Tag = rec.Id;
        }

        private void HookPointerMoveEvent(NodeRecord rec)
        {
            FrameworkElement el = rec.OuterElement;
            if (el == null) return;
            rec.PointerMoveHandlerHooked = true;
            el.PointerMoved += OnElementPointerMoved;
            el.Tag = rec.Id;
        }

        private void UnhookPointerMoveEvent(NodeRecord rec)
        {
            if (!rec.PointerMoveHandlerHooked) return;
            rec.PointerMoveHandlerHooked = false;
            if (rec.OuterElement != null)
            {
                rec.OuterElement.PointerMoved -= OnElementPointerMoved;
            }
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
            else if (rec.PasswordBoxControl != null)
            {
                rec.PasswordBoxControl.Tag = rec.Id;
                rec.PasswordBoxControl.PasswordChanged += OnPasswordBoxChanged;
                rec.PasswordBoxControl.KeyDown += OnInputKeyDown;
            }
            else if (rec.OuterElement != null)
            {
                rec.OuterElement.Tag = rec.Id;
                rec.OuterElement.KeyDown += OnInputKeyDown;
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
            if (rec.OuterElement != null)
            {
                rec.OuterElement.KeyDown -= OnInputKeyDown;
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
                    rec.OuterElement.PointerReleased -= OnElementPointerReleased;
                    rec.OuterElement.PointerCanceled -= OnElementPointerCanceled;
                    rec.PointerHandlersHooked = false;
                }
                if (rec.PointerMoveHandlerHooked)
                {
                    rec.OuterElement.PointerMoved -= OnElementPointerMoved;
                    rec.PointerMoveHandlerHooked = false;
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

        private bool HasSelfOrAncestorEventMask(int nodeId, int bit)
        {
            int cur = nodeId;
            int guard = 0;
            while (cur != 0 && guard++ < 512 && _nodes.TryGetValue(cur, out var r))
            {
                if ((r.EventMask & bit) != 0) return true;
                cur = r.ParentId;
            }
            return false;
        }

        private void OnElementPointerPressed(object sender, PointerRoutedEventArgs e)
        {
            if (e.Handled) return;
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            int pid = (int)e.Pointer.PointerId;
            _activePointers[pid] = e.Pointer;

            PointerPoint localPt = e.GetCurrentPoint(el);
            PointerPoint rootPt = e.GetCurrentPoint(null);
            int button = ExtractButtonIndex(localPt.Properties);

            rec.PointerPressedInside = true;
            if (button == 0)
            {
                _pressedNodeId = nodeId;
                _pressedPointerId = pid;
                _pressedRootX = rootPt.Position.X;
                _pressedRootY = rootPt.Position.Y;
            }

            if (HasSelfOrAncestorEventMask(nodeId, EventPointer))
            {
                EmitEvent(nodeId, "pointerdown", BuildPointerPayloadJson(el, e, false));
            }
            e.Handled = true;
        }

        private void OnElementPointerMoved(object sender, PointerRoutedEventArgs e)
        {
            if (e.Handled) return;
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            _activePointers[(int)e.Pointer.PointerId] = e.Pointer;
            if (HasSelfOrAncestorEventMask(nodeId, EventPointerMove))
            {
                EmitEvent(nodeId, "pointermove", BuildPointerPayloadJson(el, e, false));
                e.Handled = true;
            }
        }

        private void OnElementPointerReleased(object sender, PointerRoutedEventArgs e)
        {
            if (e.Handled) return;
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            int pid = (int)e.Pointer.PointerId;
            bool wasPressed = rec.PointerPressedInside || (_pressedNodeId == nodeId && _pressedPointerId == pid);
            rec.PointerPressedInside = false;

            PointerPoint pt = e.GetCurrentPoint(el);
            PointerPoint rootPt = e.GetCurrentPoint(null);
            int button = ExtractButtonIndex(pt.Properties);
            string payload = BuildPointerPayloadJson(el, e, false);

            if (HasSelfOrAncestorEventMask(nodeId, EventPointer))
            {
                EmitEvent(nodeId, "pointerup", payload);
            }
            if (button == 2 && HasSelfOrAncestorEventMask(nodeId, EventContextMenu))
            {
                EmitEvent(nodeId, "contextmenu", payload);
            }
            else if (wasPressed && button == 0 && HasSelfOrAncestorEventMask(nodeId, EventTap))
            {
                const double boundsSlop = 12.0;
                const double dragSlop = 16.0;
                bool insideBounds =
                    el.ActualWidth <= 0 || el.ActualHeight <= 0 ||
                    (pt.Position.X >= -boundsSlop && pt.Position.Y >= -boundsSlop &&
                     pt.Position.X <= el.ActualWidth + boundsSlop && pt.Position.Y <= el.ActualHeight + boundsSlop);
                bool withinDragSlop =
                    _pressedPointerId == pid &&
                    Math.Abs(rootPt.Position.X - _pressedRootX) <= dragSlop &&
                    Math.Abs(rootPt.Position.Y - _pressedRootY) <= dragSlop;
                if (insideBounds || withinDragSlop)
                {
                    EmitEvent(nodeId, "tap", payload);
                }
            }

            if (_pressedPointerId == pid)
            {
                _pressedNodeId = 0;
                _pressedPointerId = -1;
            }
            _activePointers.Remove(pid);
            e.Handled = true;
        }

        private void OnElementPointerCanceled(object sender, PointerRoutedEventArgs e)
        {
            if (e.Handled) return;
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            rec.PointerPressedInside = false;
            int pid = (int)e.Pointer.PointerId;
            if (_pressedPointerId == pid)
            {
                _pressedNodeId = 0;
                _pressedPointerId = -1;
            }
            if (HasSelfOrAncestorEventMask(nodeId, EventPointer))
            {
                EmitEvent(nodeId, "pointercancel", BuildPointerPayloadJson(el, e, false));
            }
            _activePointers.Remove(pid);
            e.Handled = true;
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
            if (e.Handled) return;
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            if (HasSelfOrAncestorEventMask(nodeId, EventWheel))
            {
                EmitEvent(nodeId, "wheel", BuildPointerPayloadJson(el, e, true));
                e.Handled = true;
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
            if (!(sender is FrameworkElement el) || !(el.Tag is int nodeId) || !_nodes.TryGetValue(nodeId, out var rec)) return;
            if ((rec.EventMask & EventInput) == 0) return;

            bool ctrl = IsKeyDownSafe(VirtualKey.Control);
            bool shift = IsKeyDownSafe(VirtualKey.Shift);
            bool alt = IsKeyDownSafe(VirtualKey.Menu);
            bool meta = IsKeyDownSafe(VirtualKey.LeftWindows) || IsKeyDownSafe(VirtualKey.RightWindows);

            MapVirtualKey(e.Key, shift, out string keyStr, out string codeStr);
            string val = rec.PasswordBoxControl != null
                ? rec.PasswordBoxControl.Password
                : (rec.TextBoxControl?.Text ?? string.Empty);

            string keyPayload = string.Format(
                CultureInfo.InvariantCulture,
                "{{\"key\":\"{0}\",\"code\":\"{1}\",\"ctrlKey\":{2},\"shiftKey\":{3},\"altKey\":{4},\"metaKey\":{5},\"value\":\"{6}\"}}",
                EscapeJsonString(keyStr),
                EscapeJsonString(codeStr),
                ctrl ? "true" : "false",
                shift ? "true" : "false",
                alt ? "true" : "false",
                meta ? "true" : "false",
                EscapeJsonString(val));
            EmitEvent(nodeId, "keydown", keyPayload);

            if (e.Key == VirtualKey.Enter && !rec.InputMultiline)
            {
                EmitEvent(nodeId, "returnPress", BuildValueJson(val));
            }
        }

        private static bool IsKeyDownSafe(VirtualKey key)
        {
            try
            {
                return (InputKeyboardSource.GetKeyStateForCurrentThread(key) & CoreVirtualKeyStates.Down) != 0;
            }
            catch
            {
                return false;
            }
        }

        private static void MapVirtualKey(VirtualKey key, bool shift, out string keyStr, out string codeStr)
        {
            switch (key)
            {
                case VirtualKey.Escape: keyStr = "Escape"; codeStr = "Escape"; return;
                case VirtualKey.Enter: keyStr = "Enter"; codeStr = "Enter"; return;
                case VirtualKey.Tab: keyStr = "Tab"; codeStr = "Tab"; return;
                case VirtualKey.Back: keyStr = "Backspace"; codeStr = "Backspace"; return;
                case VirtualKey.Delete: keyStr = "Delete"; codeStr = "Delete"; return;
                case VirtualKey.Space: keyStr = " "; codeStr = "Space"; return;
                case VirtualKey.Left: keyStr = "ArrowLeft"; codeStr = "ArrowLeft"; return;
                case VirtualKey.Right: keyStr = "ArrowRight"; codeStr = "ArrowRight"; return;
                case VirtualKey.Up: keyStr = "ArrowUp"; codeStr = "ArrowUp"; return;
                case VirtualKey.Down: keyStr = "ArrowDown"; codeStr = "ArrowDown"; return;
                case VirtualKey.Home: keyStr = "Home"; codeStr = "Home"; return;
                case VirtualKey.End: keyStr = "End"; codeStr = "End"; return;
                case VirtualKey.PageUp: keyStr = "PageUp"; codeStr = "PageUp"; return;
                case VirtualKey.PageDown: keyStr = "PageDown"; codeStr = "PageDown"; return;
                default:
                    if (key >= VirtualKey.A && key <= VirtualKey.Z)
                    {
                        char c = (char)('a' + ((int)key - (int)VirtualKey.A));
                        keyStr = (shift ? char.ToUpperInvariant(c) : c).ToString();
                        codeStr = "Key" + char.ToUpperInvariant(c);
                        return;
                    }
                    if (key >= VirtualKey.Number0 && key <= VirtualKey.Number9)
                    {
                        char d = (char)('0' + ((int)key - (int)VirtualKey.Number0));
                        keyStr = d.ToString();
                        codeStr = "Digit" + d;
                        return;
                    }
                    keyStr = key.ToString();
                    codeStr = keyStr;
                    return;
            }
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
        // Font Resolution (Custom app/fonts/*.ttf|*.otf + OS/2 Weight/Italic + ms-appx:///)
        // =====================================================================

        private static FontFamily ResolveFontFamily(string rawCssFamily, int requestedWeight = 400, bool requestedItalic = false)
        {
            if (string.IsNullOrWhiteSpace(rawCssFamily)) return null;
            int normWeight = requestedWeight >= 100 && requestedWeight <= 950 ? requestedWeight : 400;
            string cacheKey = string.Concat(normWeight.ToString(CultureInfo.InvariantCulture), ":", requestedItalic ? "1:" : "0:", rawCssFamily);

            lock (FontCacheLock)
            {
                if (_resolvedFontCache.TryGetValue(cacheKey, out var cached))
                {
                    return cached;
                }

                EnsureBundledFontIndexLocked();

                string[] parts = rawCssFamily.Split(',');
                var resolvedList = new List<string>(parts.Length);

                for (int i = 0; i < parts.Length; i++)
                {
                    string name = parts[i].Trim().Trim('\'', '"');
                    if (string.IsNullOrEmpty(name)) continue;

                    string lower = name.ToLowerInvariant();
                    if (lower == "sans-serif" || lower == "system-ui" || lower == "-apple-system")
                    {
                        resolvedList.Add("Segoe UI");
                        continue;
                    }
                    if (lower == "monospace" || lower == "ui-monospace")
                    {
                        resolvedList.Add("Cascadia Mono, Consolas");
                        continue;
                    }
                    if (lower == "serif")
                    {
                        resolvedList.Add("Georgia");
                        continue;
                    }

                    string norm = NormalizeFontKey(name);
                    if (_bundledFontByStem != null && _bundledFontByStem.TryGetValue(norm, out var stemEntry))
                    {
                        resolvedList.Add(stemEntry.FontUri);
                        continue;
                    }

                    if (_bundledFontFamilies != null && _bundledFontFamilies.TryGetValue(norm, out var candidates) && candidates.Count > 0)
                    {
                        BundledFontEntry best = PickBestFontEntry(candidates, normWeight, requestedItalic);
                        if (best != null)
                        {
                            resolvedList.Add(best.FontUri);
                            continue;
                        }
                    }

                    // Fallback to WinUI installed system font family name
                    resolvedList.Add(name);
                }

                if (resolvedList.Count == 0) return null;
                var ff = new FontFamily(string.Join(", ", resolvedList));
                _resolvedFontCache[cacheKey] = ff;
                return ff;
            }
        }

        private static BundledFontEntry PickBestFontEntry(List<BundledFontEntry> entries, int requestedWeight, bool requestedItalic)
        {
            BundledFontEntry best = null;
            int bestScore = int.MaxValue;
            for (int i = 0; i < entries.Count; i++)
            {
                var entry = entries[i];
                int italicPenalty = entry.IsItalic == requestedItalic ? 0 : 10000;
                int weightDiff = Math.Abs(entry.Weight - requestedWeight) * 10;
                // Prefer exact weight, then closer to regular (400) on ties
                int tieBreaker = Math.Abs(entry.Weight - 400) / 100;
                int score = italicPenalty + weightDiff + tieBreaker;
                if (score < bestScore)
                {
                    bestScore = score;
                    best = entry;
                }
            }
            return best;
        }

        private static void EnsureBundledFontIndexLocked()
        {
            if (_bundledFontByStem != null && _bundledFontFamilies != null) return;
            _bundledFontByStem = new Dictionary<string, BundledFontEntry>(StringComparer.OrdinalIgnoreCase);
            _bundledFontFamilies = new Dictionary<string, List<BundledFontEntry>>(StringComparer.OrdinalIgnoreCase);

            string baseDir = AppContext.BaseDirectory ?? string.Empty;
            string[] dirs = new[]
            {
                Path.Combine(baseDir, "app", "fonts"),
                Path.Combine(baseDir, "fonts"),
                Path.Combine(baseDir, "assets", "fonts"),
                Path.Combine(baseDir, "Assets", "Fonts"),
            };

            var seenFiles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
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
                    string fullPath = Path.GetFullPath(file);
                    if (!seenFiles.Add(fullPath)) continue;

                    string ext = Path.GetExtension(fullPath);
                    if (!string.Equals(ext, ".ttf", StringComparison.OrdinalIgnoreCase) &&
                        !string.Equals(ext, ".otf", StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }

                    string stem = Path.GetFileNameWithoutExtension(fullPath);
                    TryReadTrueTypeInfo(fullPath, stem, out string family16, out string family1, out int weight, out bool isItalic);
                    string ttfFamily = family16 ?? family1 ?? stem;
                    string fontUri = BuildWinUIFontUri(baseDir, fullPath, ttfFamily);

                    var entry = new BundledFontEntry
                    {
                        FontUri = fontUri,
                        FamilyName = ttfFamily,
                        Stem = stem,
                        Weight = weight,
                        IsItalic = isItalic,
                    };

                    string stemKey = NormalizeFontKey(stem);
                    if (!_bundledFontByStem.ContainsKey(stemKey))
                    {
                        _bundledFontByStem[stemKey] = entry;
                    }

                    AddBundledFamilyKeyLocked(family16, entry);
                    AddBundledFamilyKeyLocked(family1, entry);
                    if (string.IsNullOrWhiteSpace(family16) && string.IsNullOrWhiteSpace(family1))
                    {
                        AddBundledFamilyKeyLocked(stem, entry);
                    }
                }
            }
        }

        private static void AddBundledFamilyKeyLocked(string familyName, BundledFontEntry entry)
        {
            if (string.IsNullOrWhiteSpace(familyName)) return;
            string famKey = NormalizeFontKey(familyName);
            if (string.IsNullOrEmpty(famKey)) return;
            if (!_bundledFontFamilies.TryGetValue(famKey, out var list))
            {
                list = new List<BundledFontEntry>();
                _bundledFontFamilies[famKey] = list;
            }
            if (!list.Contains(entry))
            {
                list.Add(entry);
            }
        }

        private static string BuildWinUIFontUri(string baseDir, string fullFilePath, string ttfFamily)
        {
            if (!string.IsNullOrEmpty(baseDir))
            {
                try
                {
                    string rel = Path.GetRelativePath(baseDir, fullFilePath).Replace('\\', '/').TrimStart('/');
                    if (!string.IsNullOrEmpty(rel) && !rel.StartsWith("..", StringComparison.Ordinal) && !Path.IsPathRooted(rel))
                    {
                        // WinUI 3 (packaged MSIX and unpackaged Windows App SDK 1.6) resolves `ms-appx:///`
                        // relative to the package / app base directory and silently rejects raw `C:\...` paths in MSIX.
                        return "ms-appx:///" + rel + "#" + ttfFamily;
                    }
                }
                catch { }
            }
            return fullFilePath + "#" + ttfFamily;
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

        /// <summary>
        /// Reads OpenType/TrueType `name` table (nameID=16 &amp; nameID=1) AND `OS/2` table
        /// (`usWeightClass` + `fsSelection` italic/oblique bits) so WinUI `ms-appx:///...#Family`
        /// selects the exact weight/style face without colliding e.g. `la-solid-900` vs `la-regular-400`.
        /// </summary>
        private static void TryReadTrueTypeInfo(
            string path,
            string stem,
            out string family16,
            out string family1,
            out int weight,
            out bool isItalic)
        {
            family16 = null;
            family1 = null;
            weight = 0;
            isItalic = false;

            try
            {
                byte[] data = File.ReadAllBytes(path);
                if (data.Length >= 12)
                {
                    int numTables = ReadU16BE(data, 4);
                    int nameOffset = -1;
                    int os2Offset = -1;
                    int os2Length = 0;

                    for (int i = 0; i < numTables; i++)
                    {
                        int entry = 12 + i * 16;
                        if (entry + 16 > data.Length) break;
                        byte b0 = data[entry], b1 = data[entry + 1], b2 = data[entry + 2], b3 = data[entry + 3];
                        if (b0 == 'n' && b1 == 'a' && b2 == 'm' && b3 == 'e')
                        {
                            nameOffset = (int)ReadU32BE(data, entry + 8);
                        }
                        else if (b0 == 'O' && b1 == 'S' && b2 == '/' && b3 == '2')
                        {
                            os2Offset = (int)ReadU32BE(data, entry + 8);
                            os2Length = (int)ReadU32BE(data, entry + 12);
                        }
                    }

                    if (nameOffset >= 0 && nameOffset + 6 <= data.Length)
                    {
                        int count = ReadU16BE(data, nameOffset + 2);
                        int strStorage = nameOffset + ReadU16BE(data, nameOffset + 4);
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
                    }

                    if (os2Offset >= 0 && os2Length >= 64 && os2Offset + 64 <= data.Length)
                    {
                        int usWeight = ReadU16BE(data, os2Offset + 4);
                        if (usWeight >= 1 && usWeight <= 1000)
                        {
                            weight = usWeight;
                        }
                        ushort fsSelection = ReadU16BE(data, os2Offset + 62);
                        isItalic = (fsSelection & 0x0001) != 0 || (fsSelection & 0x0200) != 0;
                    }
                }
            }
            catch { }

            if (weight == 0)
            {
                weight = InferFontWeightFromStem(stem);
            }
            if (!isItalic && !string.IsNullOrEmpty(stem))
            {
                isItalic = stem.IndexOf("italic", StringComparison.OrdinalIgnoreCase) >= 0 ||
                           stem.IndexOf("oblique", StringComparison.OrdinalIgnoreCase) >= 0;
            }
        }

        private static int InferFontWeightFromStem(string stem)
        {
            if (string.IsNullOrEmpty(stem)) return 400;
            string s = stem.ToLowerInvariant();
            if (s.Contains("900") || s.Contains("black") || s.Contains("heavy") || s.Contains("solid")) return 900;
            if (s.Contains("800") || s.Contains("extrabold") || s.Contains("ultrabold")) return 800;
            if (s.Contains("700") || s.Contains("bold")) return 700;
            if (s.Contains("600") || s.Contains("semibold") || s.Contains("demibold")) return 600;
            if (s.Contains("500") || s.Contains("medium")) return 500;
            if (s.Contains("300") || s.Contains("light")) return 300;
            if (s.Contains("200") || s.Contains("extralight") || s.Contains("ultralight")) return 200;
            if (s.Contains("100") || s.Contains("thin") || s.Contains("hairline")) return 100;
            return 400;
        }

        private static ushort ReadU16BE(byte[] b, int o) => (ushort)((b[o] << 8) | b[o + 1]);
        private static uint ReadU32BE(byte[] b, int o) => ((uint)b[o] << 24) | ((uint)b[o + 1] << 16) | ((uint)b[o + 2] << 8) | b[o + 3];

        // =====================================================================
        // Zero-Focus-Steal, Zero-Cursor-Touch In-Process Self-Test Helpers
        // =====================================================================

        private string DumpTreeJsonInternal()
        {
            var ids = new List<int>(_nodes.Keys);
            ids.Sort();

            var sb = new StringBuilder(Math.Max(256, ids.Count * 160));
            sb.Append('[');
            for (int i = 0; i < ids.Count; i++)
            {
                if (i > 0) sb.Append(',');
                int id = ids[i];
                NodeRecord rec = _nodes[id];
                NsLayoutRect r = GetNodeRect(id);

                double actualW = 0, actualH = 0, clipW = -1, clipH = -1, opacity = 1.0;
                bool visible = true;

                if (rec.OuterElement != null)
                {
                    actualW = SanitizePositive(rec.OuterElement.ActualWidth);
                    actualH = SanitizePositive(rec.OuterElement.ActualHeight);
                    opacity = rec.OuterElement.Opacity;
                    visible = rec.OuterElement.Visibility == Visibility.Visible;
                    if (rec.OuterElement.Clip is RectangleGeometry rg)
                    {
                        clipW = rg.Rect.Width;
                        clipH = rg.Rect.Height;
                    }
                }

                string text = rec.TextControl != null
                    ? (rec.TextControl.Text ?? string.Empty)
                    : (rec.TextBoxControl != null
                        ? (rec.TextBoxControl.Text ?? string.Empty)
                        : (rec.RawText ?? string.Empty));

                string fontFamily = rec.TextControl?.FontFamily?.Source
                    ?? rec.TextBoxControl?.FontFamily?.Source
                    ?? rec.PasswordBoxControl?.FontFamily?.Source
                    ?? rec.CustomFontFamily
                    ?? string.Empty;

                sb.AppendFormat(
                    CultureInfo.InvariantCulture,
                    "{{\"nodeId\":{0},\"opcode\":{1},\"parentId\":{2},\"x\":{3:G},\"y\":{4:G},\"width\":{5:G},\"height\":{6:G},\"actualWidth\":{7:G},\"actualHeight\":{8:G},\"clipW\":{9:G},\"clipH\":{10:G},\"text\":\"{11}\",\"fontFamily\":\"{12}\",\"opacity\":{13:G},\"visible\":{14},\"eventMask\":{15}}}",
                    rec.Id,
                    rec.Opcode,
                    rec.ParentId,
                    r.X,
                    r.Y,
                    r.Width,
                    r.Height,
                    actualW,
                    actualH,
                    clipW,
                    clipH,
                    EscapeJsonString(text),
                    EscapeJsonString(fontFamily),
                    opacity,
                    visible ? "true" : "false",
                    rec.EventMask);
            }
            sb.Append(']');
            return sb.ToString();
        }

        private bool SimulateEventInternal(int nodeId, string eventType, string payloadJson)
        {
            if (string.IsNullOrEmpty(eventType) || !_nodes.TryGetValue(nodeId, out var rec))
            {
                return false;
            }

            string payload = string.IsNullOrEmpty(payloadJson) ? "{}" : payloadJson;
            Action dispatch = () =>
            {
                if ((string.Equals(eventType, "textChange", StringComparison.Ordinal) ||
                     string.Equals(eventType, "input", StringComparison.Ordinal)) &&
                    TryExtractJsonStringProp(payload, "value", out string newVal))
                {
                    SetInputTextInternal(nodeId, newVal);
                }
                EmitEvent(nodeId, eventType, payload);
            };

            var dq = rec.OuterElement?.DispatcherQueue;
            if (dq != null && !dq.HasThreadAccess)
            {
                return dq.TryEnqueue(() => dispatch());
            }

            dispatch();
            return true;
        }

        private static bool TryExtractJsonStringProp(string json, string propName, out string value)
        {
            value = null;
            if (string.IsNullOrEmpty(json) || string.IsNullOrEmpty(propName)) return false;
            string needle = "\"" + propName + "\"";
            int keyIdx = json.IndexOf(needle, StringComparison.Ordinal);
            if (keyIdx < 0) return false;
            int colonIdx = json.IndexOf(':', keyIdx + needle.Length);
            if (colonIdx < 0) return false;
            int i = colonIdx + 1;
            while (i < json.Length && char.IsWhiteSpace(json[i])) i++;
            if (i >= json.Length || json[i] != '"') return false;
            i++;

            var sb = new StringBuilder();
            while (i < json.Length)
            {
                char c = json[i++];
                if (c == '"')
                {
                    value = sb.ToString();
                    return true;
                }
                if (c == '\\' && i < json.Length)
                {
                    char esc = json[i++];
                    switch (esc)
                    {
                        case '"': sb.Append('"'); break;
                        case '\\': sb.Append('\\'); break;
                        case '/': sb.Append('/'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'u':
                            if (i + 4 <= json.Length &&
                                int.TryParse(json.Substring(i, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out int cp))
                            {
                                sb.Append((char)cp);
                                i += 4;
                            }
                            break;
                        default: sb.Append(esc); break;
                    }
                }
                else
                {
                    sb.Append(c);
                }
            }
            return false;
        }

        private static async Task<string> CaptureElementPngAsyncInternal(UIElement element, string pngPath)
        {
            if (element == null || string.IsNullOrWhiteSpace(pngPath)) return string.Empty;
            string fullPath = Path.GetFullPath(pngPath);
            string dir = Path.GetDirectoryName(fullPath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);

            var rtb = new RenderTargetBitmap();
            await rtb.RenderAsync(element);
            int width = rtb.PixelWidth;
            int height = rtb.PixelHeight;
            if (width <= 0 || height <= 0) return string.Empty;

            var pixelBuffer = await rtb.GetPixelsAsync();
            byte[] bgra = pixelBuffer.ToArray();
            WriteBgraToPngFile(fullPath, bgra, width, height);
            return fullPath;
        }

        private string CaptureRootPngInternal(string pngPath)
        {
            if (string.IsNullOrWhiteSpace(pngPath)) return string.Empty;
            string fullPath = Path.GetFullPath(pngPath);
            string dir = Path.GetDirectoryName(fullPath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);

            FrameworkElement rootEl = _rootNodeId != 0 ? GetOuterElement(_rootNodeId) : null;
            if (rootEl == null)
            {
                foreach (var rec in _nodes.Values)
                {
                    if (rec.ParentId == 0 && rec.OuterElement != null)
                    {
                        rootEl = rec.OuterElement;
                        break;
                    }
                }
            }

            // Off-UI-thread caller: safely marshal RenderTargetBitmap onto DispatcherQueue without deadlock
            var dq = rootEl?.DispatcherQueue;
            if (rootEl != null && dq != null && !dq.HasThreadAccess)
            {
                var tcs = new TaskCompletionSource<string>();
                if (dq.TryEnqueue(async () =>
                {
                    try
                    {
                        string saved = await CaptureElementPngAsyncInternal(rootEl, fullPath);
                        tcs.TrySetResult(saved);
                    }
                    catch
                    {
                        tcs.TrySetResult(string.Empty);
                    }
                }))
                {
                    string rtbResult = tcs.Task.Wait(TimeSpan.FromSeconds(5)) ? tcs.Task.Result : string.Empty;
                    if (!string.IsNullOrEmpty(rtbResult)) return rtbResult;
                }
            }

            // Synchronous background-safe capture via PrintWindow(..., PW_RENDERFULLCONTENT) —
            // never activates, raises, moves, or steals focus from any window.
            if (TryCaptureCurrentThreadWindowPng(fullPath))
            {
                return fullPath;
            }

            // Last-resort async fire-and-save on UI thread if no top-level HWND was found
            if (rootEl != null && dq != null && dq.HasThreadAccess)
            {
                _ = CaptureElementPngAsyncInternal(rootEl, fullPath);
                return fullPath;
            }

            return string.Empty;
        }

        // Read-only Win32 P/Invoke for zero-focus-steal background PrintWindow capture
        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        private struct Win32Rect
        {
            public int Left, Top, Right, Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct BitmapInfoHeader
        {
            public uint biSize;
            public int biWidth;
            public int biHeight;
            public ushort biPlanes;
            public ushort biBitCount;
            public uint biCompression;
            public uint biSizeImage;
            public int biXPelsPerMeter;
            public int biYPelsPerMeter;
            public uint biClrUsed;
            public uint biClrImportant;
        }

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentThreadId();

        [DllImport("user32.dll")]
        private static extern bool EnumThreadWindows(uint dwThreadId, EnumWindowsProc lpfn, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out Win32Rect lpRect);

        [DllImport("user32.dll")]
        private static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);

        [DllImport("user32.dll")]
        private static extern IntPtr GetDC(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

        [DllImport("gdi32.dll")]
        private static extern IntPtr CreateCompatibleDC(IntPtr hdc);

        [DllImport("gdi32.dll")]
        private static extern bool DeleteDC(IntPtr hdc);

        [DllImport("gdi32.dll")]
        private static extern IntPtr SelectObject(IntPtr hdc, IntPtr h);

        [DllImport("gdi32.dll")]
        private static extern bool DeleteObject(IntPtr ho);

        [DllImport("gdi32.dll")]
        private static extern IntPtr CreateDIBSection(
            IntPtr hdc,
            ref BitmapInfoHeader pbmi,
            uint usage,
            out IntPtr ppvBits,
            IntPtr hSection,
            uint offset);

        private const uint PwRenderFullContent = 0x00000002;

        private static bool TryCaptureCurrentThreadWindowPng(string fullPath)
        {
            IntPtr bestHwnd = IntPtr.Zero;
            int bestArea = 0;
            uint tid = GetCurrentThreadId();

            EnumThreadWindows(tid, (hWnd, _) =>
            {
                if (!IsWindowVisible(hWnd)) return true;
                if (GetWindowRect(hWnd, out var rc))
                {
                    int w = rc.Right - rc.Left;
                    int h = rc.Bottom - rc.Top;
                    int area = w * h;
                    if (w > 0 && h > 0 && area > bestArea)
                    {
                        bestArea = area;
                        bestHwnd = hWnd;
                    }
                }
                return true;
            }, IntPtr.Zero);

            if (bestHwnd == IntPtr.Zero || !GetWindowRect(bestHwnd, out var rect)) return false;
            int width = rect.Right - rect.Left;
            int height = rect.Bottom - rect.Top;
            if (width <= 0 || height <= 0) return false;

            IntPtr screenDc = GetDC(IntPtr.Zero);
            if (screenDc == IntPtr.Zero) return false;
            IntPtr memDc = IntPtr.Zero;
            IntPtr hBitmap = IntPtr.Zero;
            IntPtr prevObj = IntPtr.Zero;

            try
            {
                memDc = CreateCompatibleDC(screenDc);
                if (memDc == IntPtr.Zero) return false;

                var bmi = new BitmapInfoHeader
                {
                    biSize = (uint)Marshal.SizeOf<BitmapInfoHeader>(),
                    biWidth = width,
                    biHeight = -height, // top-down BGRA32
                    biPlanes = 1,
                    biBitCount = 32,
                    biCompression = 0, // BI_RGB
                };

                hBitmap = CreateDIBSection(memDc, ref bmi, 0, out IntPtr bitsPtr, IntPtr.Zero, 0);
                if (hBitmap == IntPtr.Zero || bitsPtr == IntPtr.Zero) return false;

                prevObj = SelectObject(memDc, hBitmap);
                if (!PrintWindow(bestHwnd, memDc, PwRenderFullContent))
                {
                    return false;
                }

                byte[] bgra = new byte[width * height * 4];
                Marshal.Copy(bitsPtr, bgra, 0, bgra.Length);
                WriteBgraToPngFile(fullPath, bgra, width, height);
                return true;
            }
            catch
            {
                return false;
            }
            finally
            {
                if (prevObj != IntPtr.Zero && memDc != IntPtr.Zero) SelectObject(memDc, prevObj);
                if (hBitmap != IntPtr.Zero) DeleteObject(hBitmap);
                if (memDc != IntPtr.Zero) DeleteDC(memDc);
                ReleaseDC(IntPtr.Zero, screenDc);
            }
        }

        private static readonly uint[] Crc32Table = BuildCrc32Table();

        private static uint[] BuildCrc32Table()
        {
            var table = new uint[256];
            for (uint n = 0; n < 256; n++)
            {
                uint c = n;
                for (int k = 0; k < 8; k++)
                {
                    c = (c & 1) != 0 ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
                }
                table[n] = c;
            }
            return table;
        }

        private static void WriteBgraToPngFile(string fullPath, byte[] bgra, int width, int height)
        {
            using var fs = new FileStream(fullPath, FileMode.Create, FileAccess.Write, FileShare.Read);
            // PNG signature
            fs.Write(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }, 0, 8);

            // IHDR
            var ihdr = new byte[13];
            WriteU32BE(ihdr, 0, (uint)width);
            WriteU32BE(ihdr, 4, (uint)height);
            ihdr[8] = 8; // bit depth
            ihdr[9] = 6; // RGBA
            WritePngChunk(fs, "IHDR", ihdr);

            // IDAT (ZLib-compressed scanlines converting BGRA -> RGBA)
            byte[] idatBytes;
            using (var ms = new MemoryStream())
            {
                using (var z = new ZLibStream(ms, CompressionLevel.Fastest, leaveOpen: true))
                {
                    int rowBytes = 1 + width * 4;
                    var row = new byte[rowBytes];
                    row[0] = 0; // Filter None
                    for (int y = 0; y < height; y++)
                    {
                        int srcOff = y * width * 4;
                        int dstOff = 1;
                        for (int x = 0; x < width; x++)
                        {
                            byte b = bgra[srcOff++];
                            byte g = bgra[srcOff++];
                            byte r = bgra[srcOff++];
                            byte a = bgra[srcOff++];
                            row[dstOff++] = r;
                            row[dstOff++] = g;
                            row[dstOff++] = b;
                            row[dstOff++] = a;
                        }
                        z.Write(row, 0, rowBytes);
                    }
                }
                idatBytes = ms.ToArray();
            }
            WritePngChunk(fs, "IDAT", idatBytes);

            // IEND
            WritePngChunk(fs, "IEND", Array.Empty<byte>());
        }

        private static void WritePngChunk(Stream s, string type, byte[] data)
        {
            var lenBuf = new byte[4];
            WriteU32BE(lenBuf, 0, (uint)data.Length);
            s.Write(lenBuf, 0, 4);

            byte[] typeBytes = Encoding.ASCII.GetBytes(type);
            s.Write(typeBytes, 0, 4);
            if (data.Length > 0) s.Write(data, 0, data.Length);

            uint crc = 0xFFFFFFFFu;
            for (int i = 0; i < 4; i++) crc = Crc32Table[(crc ^ typeBytes[i]) & 0xFF] ^ (crc >> 8);
            for (int i = 0; i < data.Length; i++) crc = Crc32Table[(crc ^ data[i]) & 0xFF] ^ (crc >> 8);
            crc ^= 0xFFFFFFFFu;

            var crcBuf = new byte[4];
            WriteU32BE(crcBuf, 0, crc);
            s.Write(crcBuf, 0, 4);
        }

        private static void WriteU32BE(byte[] buf, int offset, uint val)
        {
            buf[offset] = (byte)((val >> 24) & 0xFF);
            buf[offset + 1] = (byte)((val >> 16) & 0xFF);
            buf[offset + 2] = (byte)((val >> 8) & 0xFF);
            buf[offset + 3] = (byte)(val & 0xFF);
        }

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
