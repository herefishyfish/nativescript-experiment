#nullable disable
// NativeScript Mason Modular — Native WinUI 3 Batch Backend (.NET 10 / Microsoft.WindowsAppSDK 1.6)
//
// Calls modular `NativeScript.Mason.dll` directly via P/Invoke C ABI (`mason_win_batch_*`)
// implementing `MASON_BATCH_PROTOCOL v1` (`0x4D424154`, "MBAT") with ZERO `.winmd` projection
// overhead on hot paths.
//
// Exposed to JS via `@nativescript/windows` DotNetBridge as:
//   globalThis.NativeScript.Experiment.MasonV2.NsMasonBatchWinUIBackend

using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Text;
using System.Threading.Tasks;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.Foundation;
using Windows.UI;
using WinRT;

namespace NativeScript.Experiment.MasonV2
{
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    internal delegate void MasonWinBatchEventFn(
        IntPtr userCtx,
        uint nodeId,
        IntPtr eventTypeUtf8,
        IntPtr payloadJsonUtf8);

    internal static class NsMasonBatchNative
    {
        private const string DllName = "NativeScript.Mason.dll";

        internal const uint ProtocolMagic = 0x4D424154u; // "MBAT"
        internal const ushort ProtocolVersion = 1;

        // MASON_BATCH_PROTOCOL v1 opcodes
        internal const byte OpCreateNode = 0x01;
        internal const byte OpDestroyNode = 0x02;
        internal const byte OpInsertChild = 0x03;
        internal const byte OpRemoveChild = 0x04;
        internal const byte OpWriteStyleBytes = 0x05;
        internal const byte OpCommitStyle = 0x06;
        internal const byte OpApplyCssDecls = 0x07;
        internal const byte OpSetText = 0x08;
        internal const byte OpSetImageSrc = 0x09;
        internal const byte OpSetScrollOptions = 0x0A;
        internal const byte OpSetInputProp = 0x0B;
        internal const byte OpSetEventMask = 0x0C;
        internal const byte OpLayoutRoot = 0x0D;
        internal const byte OpSetPseudoState = 0x0E;
        internal const byte OpSetAria = 0x0F;

        // Node kinds
        internal const byte KindView = 0;
        internal const byte KindText = 1;
        internal const byte KindTextNode = 2;
        internal const byte KindImage = 3;
        internal const byte KindScroll = 4;
        internal const byte KindButton = 5;
        internal const byte KindInput = 6;
        internal const byte KindTextArea = 7;
        internal const byte KindList = 8;
        internal const byte KindLi = 9;
        internal const byte KindBr = 10;
        internal const byte KindForeign = 11;

        // Scroll flags & extra
        internal const uint ScrollFlagX = 1u << 0;
        internal const uint ScrollFlagY = 1u << 1;
        internal const uint ScrollFlagShowIndicator = 1u << 2;
        internal const ushort ScrollExtraApplyScrollTo = 1 << 0;
        internal const ushort ScrollExtraAnimated = 1 << 1;

        // Input prop IDs
        internal const ushort InputPropValue = 1;
        internal const ushort InputPropPlaceholder = 2;
        internal const ushort InputPropDisabled = 3;
        internal const ushort InputPropReadonly = 4;
        internal const ushort InputPropSecure = 5;
        internal const ushort InputPropMultiline = 6;
        internal const ushort InputPropMaxLength = 7;
        internal const ushort InputPropChecked = 8;
        internal const ushort InputPropFocus = 9;

        // Batch event mask bits (MASON_BATCH_PROTOCOL v1)
        internal const uint BatchEventTapClick = 1u << 0;
        internal const uint BatchEventPointer = 1u << 1;
        internal const uint BatchEventHover = 1u << 2;
        internal const uint BatchEventInputChange = 1u << 3;
        internal const uint BatchEventFocusBlur = 1u << 4;
        internal const uint BatchEventScroll = 1u << 5;
        internal const uint BatchEventLayout = 1u << 6;
        internal const uint BatchEventKey = 1u << 7;

        // Shared ARIA prop IDs (MasonBatchAriaProp v1)
        internal const ushort AriaLabel = 1;
        internal const ushort AriaRole = 2;
        internal const ushort AriaChecked = 3;
        internal const ushort AriaDisabled = 4;
        internal const ushort AriaExpanded = 5;
        internal const ushort AriaHidden = 6;
        internal const ushort AriaSelected = 7;
        internal const ushort AriaLive = 8;
        internal const ushort AriaValueMin = 9;
        internal const ushort AriaValueMax = 10;
        internal const ushort AriaValueNow = 11;
        internal const ushort AriaValueText = 12;

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr mason_win_batch_create();

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern void mason_win_batch_destroy(IntPtr ctx);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int mason_win_batch_exec(
            IntPtr ctx,
            byte[] cmdPtr,
            uint cmdLen,
            byte[] strPtr,
            uint strLen);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr mason_win_batch_get_ui_abi(IntPtr ctx, uint nodeId);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int mason_win_batch_set_foreign_ui_abi(
            IntPtr ctx,
            uint nodeId,
            IntPtr uiInspectableAbi);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern void mason_win_batch_set_event_callback(
            IntPtr ctx,
            MasonWinBatchEventFn cb,
            IntPtr userCtx);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int mason_win_batch_get_rect(
            IntPtr ctx,
            uint nodeId,
            [Out] float[] outXywh4);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int mason_win_batch_get_scroll_offset(
            IntPtr ctx,
            uint nodeId,
            [Out] float[] outXy2);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern uint mason_win_batch_version();
    }

    public sealed class NsMasonBatchWinUIBackend : IDisposable
    {
        public const int OpcodeView = 0xA0;
        public const int OpcodeText = 0xA1;
        public const int OpcodeImage = 0xA2;
        public const int OpcodeScroll = 0xA3;
        public const int OpcodeInput = 0xA4;
        public const int OpcodeTextArea = 0xA5;
        public const int OpcodeButton = 0xAA;
        public const int OpcodeForeign = 0xFE;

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

        private static NsMasonBatchWinUIBackend _instance;
        private static readonly object _instanceLock = new object();

        public static NsMasonBatchWinUIBackend Instance
        {
            get
            {
                if (_instance == null)
                {
                    lock (_instanceLock)
                    {
                        _instance ??= new NsMasonBatchWinUIBackend();
                    }
                }
                return _instance;
            }
        }

        /// <summary>
        /// Reads `NS_MASON_BACKEND` without instantiating `Instance` or loading `NativeScript.Mason.dll`.
        /// </summary>
        public static string GetConfiguredBackend()
            => (Environment.GetEnvironmentVariable("NS_MASON_BACKEND") ?? string.Empty).Trim();

        /// <summary>Optional .NET EventHandler mirror for hosts preferring event subscription.</summary>
        public event EventHandler<string> NodeEvent;

        /// <summary>
        /// When true, individual mutation methods flush immediately instead of coalescing until
        /// FlushBatch(), next UI dispatcher tick, or synchronous read.
        /// </summary>
        public static bool AutoFlush { get; set; }

        private sealed class BatchNodeMeta
        {
            public uint Id;
            public byte Kind;
            public int Opcode;
            public uint ParentId;
            public uint ScrollFlags = NsMasonBatchNative.ScrollFlagY | NsMasonBatchNative.ScrollFlagShowIndicator;
            public uint EventMask;
            public int V2EventMask;
            public int FontWeight = 400;
            public bool FontItalic;
            public bool HasTextColor;
            public Color TextColor;
            public string Text = string.Empty;
            public string FontFamily = string.Empty;
        }

        private sealed class BatchBufferWriter
        {
            private byte[] _cmdBuf;
            private int _cmdPos;
            private byte[] _strBuf;
            private int _strPos;
            private readonly Dictionary<string, (uint Offset, uint Length)> _strTable =
                new Dictionary<string, (uint, uint)>(StringComparer.Ordinal);
            private int _count;

            public BatchBufferWriter(int initialCmdBytes = 4096, int initialStrBytes = 1024)
            {
                _cmdBuf = new byte[Math.Max(64, initialCmdBytes)];
                _strBuf = new byte[Math.Max(64, initialStrBytes)];
                Reset();
            }

            public int CommandCount => _count;
            public byte[] CommandBytes => _cmdBuf;
            public int CommandLength => _cmdPos;
            public byte[] StringBytes => _strBuf;
            public int StringLength => _strPos;

            public void Reset()
            {
                _cmdPos = 0;
                _strPos = 0;
                _count = 0;
                _strTable.Clear();
                EnsureCmd(8);
                WriteU32(0, NsMasonBatchNative.ProtocolMagic);
                WriteU16(4, NsMasonBatchNative.ProtocolVersion);
                WriteU16(6, 0);
                _cmdPos = 8;
            }

            private void EnsureCmd(int extra)
            {
                int needed = _cmdPos + extra;
                if (needed <= _cmdBuf.Length) return;
                int next = _cmdBuf.Length * 2;
                while (next < needed) next *= 2;
                Array.Resize(ref _cmdBuf, next);
            }

            private void EnsureStr(int extra)
            {
                int needed = _strPos + extra;
                if (needed <= _strBuf.Length) return;
                int next = _strBuf.Length * 2;
                while (next < needed) next *= 2;
                Array.Resize(ref _strBuf, next);
            }

            private void WriteU16(int pos, ushort val)
            {
                _cmdBuf[pos] = (byte)(val & 0xFF);
                _cmdBuf[pos + 1] = (byte)((val >> 8) & 0xFF);
            }

            private void WriteU32(int pos, uint val)
            {
                _cmdBuf[pos] = (byte)(val & 0xFF);
                _cmdBuf[pos + 1] = (byte)((val >> 8) & 0xFF);
                _cmdBuf[pos + 2] = (byte)((val >> 16) & 0xFF);
                _cmdBuf[pos + 3] = (byte)((val >> 24) & 0xFF);
            }

            private void WriteI32(int pos, int val) => WriteU32(pos, unchecked((uint)val));

            private void WriteF32(int pos, float val) => WriteU32(pos, BitConverter.SingleToUInt32Bits(val));

            private (uint Offset, uint Length) InternString(string value)
            {
                if (string.IsNullOrEmpty(value)) return (0u, 0u);
                if (_strTable.TryGetValue(value, out var cached)) return cached;
                int byteCount = Encoding.UTF8.GetByteCount(value);
                EnsureStr(byteCount);
                uint offset = (uint)_strPos;
                Encoding.UTF8.GetBytes(value, 0, value.Length, _strBuf, _strPos);
                _strPos += byteCount;
                var entry = (offset, (uint)byteCount);
                _strTable[value] = entry;
                return entry;
            }

            private void WriteRecordHeader(byte opcode, uint nodeId, byte flags = 0, ushort extra = 0)
            {
                _cmdBuf[_cmdPos] = opcode;
                _cmdBuf[_cmdPos + 1] = flags;
                WriteU16(_cmdPos + 2, extra);
                WriteU32(_cmdPos + 4, nodeId);
                _cmdPos += 8;
                _count++;
            }

            public void CreateNode(uint nodeId, byte kind, byte subkind = 0, ushort nodeFlags = 0)
            {
                EnsureCmd(12);
                WriteRecordHeader(NsMasonBatchNative.OpCreateNode, nodeId);
                _cmdBuf[_cmdPos] = kind;
                _cmdBuf[_cmdPos + 1] = subkind;
                WriteU16(_cmdPos + 2, nodeFlags);
                _cmdPos += 4;
            }

            public void DestroyNode(uint nodeId)
            {
                EnsureCmd(8);
                WriteRecordHeader(NsMasonBatchNative.OpDestroyNode, nodeId);
            }

            public void InsertChild(uint parentId, uint childId, int index)
            {
                EnsureCmd(16);
                WriteRecordHeader(NsMasonBatchNative.OpInsertChild, parentId);
                WriteU32(_cmdPos, childId);
                WriteI32(_cmdPos + 4, index);
                _cmdPos += 8;
            }

            public void RemoveChild(uint parentId, uint childId)
            {
                EnsureCmd(12);
                WriteRecordHeader(NsMasonBatchNative.OpRemoveChild, parentId);
                WriteU32(_cmdPos, childId);
                _cmdPos += 4;
            }

            public void ApplyCssDecls(uint nodeId, string css)
            {
                var (off, len) = InternString(css ?? string.Empty);
                EnsureCmd(16);
                WriteRecordHeader(NsMasonBatchNative.OpApplyCssDecls, nodeId);
                WriteU32(_cmdPos, off);
                WriteU32(_cmdPos + 4, len);
                _cmdPos += 8;
            }

            public void SetText(uint nodeId, string text)
            {
                var (off, len) = InternString(text ?? string.Empty);
                EnsureCmd(16);
                WriteRecordHeader(NsMasonBatchNative.OpSetText, nodeId);
                WriteU32(_cmdPos, off);
                WriteU32(_cmdPos + 4, len);
                _cmdPos += 8;
            }

            public void SetImageSrc(uint nodeId, string src)
            {
                var (off, len) = InternString(src ?? string.Empty);
                EnsureCmd(16);
                WriteRecordHeader(NsMasonBatchNative.OpSetImageSrc, nodeId);
                WriteU32(_cmdPos, off);
                WriteU32(_cmdPos + 4, len);
                _cmdPos += 8;
            }

            public void SetScrollOptions(uint nodeId, uint scrollFlags, float scrollX, float scrollY, bool applyScrollTo, bool animated = false)
            {
                EnsureCmd(20);
                ushort extra = 0;
                if (applyScrollTo) extra |= NsMasonBatchNative.ScrollExtraApplyScrollTo;
                if (animated) extra |= NsMasonBatchNative.ScrollExtraAnimated;
                WriteRecordHeader(NsMasonBatchNative.OpSetScrollOptions, nodeId, 0, extra);
                WriteU32(_cmdPos, scrollFlags);
                WriteF32(_cmdPos + 4, scrollX);
                WriteF32(_cmdPos + 8, scrollY);
                _cmdPos += 12;
            }

            public void SetInputProp(uint nodeId, ushort propId, ushort intVal, string strVal)
            {
                var (off, len) = strVal != null ? InternString(strVal) : (0u, 0u);
                EnsureCmd(20);
                WriteRecordHeader(NsMasonBatchNative.OpSetInputProp, nodeId);
                WriteU16(_cmdPos, propId);
                WriteU16(_cmdPos + 2, intVal);
                WriteU32(_cmdPos + 4, off);
                WriteU32(_cmdPos + 8, len);
                _cmdPos += 12;
            }

            public void SetEventMask(uint nodeId, uint eventMask)
            {
                EnsureCmd(12);
                WriteRecordHeader(NsMasonBatchNative.OpSetEventMask, nodeId);
                WriteU32(_cmdPos, eventMask);
                _cmdPos += 4;
            }

            public void LayoutRoot(uint nodeId, float availWidth, float availHeight, float dpiScale)
            {
                EnsureCmd(20);
                WriteRecordHeader(NsMasonBatchNative.OpLayoutRoot, nodeId);
                WriteF32(_cmdPos, availWidth);
                WriteF32(_cmdPos + 4, availHeight);
                WriteF32(_cmdPos + 8, dpiScale);
                _cmdPos += 12;
            }

            public void SetPseudoState(uint nodeId, ushort pseudoMask)
            {
                EnsureCmd(12);
                WriteRecordHeader(NsMasonBatchNative.OpSetPseudoState, nodeId);
                WriteU16(_cmdPos, pseudoMask);
                WriteU16(_cmdPos + 2, 0);
                _cmdPos += 4;
            }

            public void SetAria(uint nodeId, ushort propId, string value)
            {
                var (off, len) = InternString(value ?? string.Empty);
                EnsureCmd(20);
                WriteRecordHeader(NsMasonBatchNative.OpSetAria, nodeId);
                WriteU16(_cmdPos, propId);
                WriteU16(_cmdPos + 2, 0);
                WriteU32(_cmdPos + 4, off);
                WriteU32(_cmdPos + 8, len);
                _cmdPos += 12;
            }

            public void AppendRawRecord(byte[] src, int offset, int length)
            {
                EnsureCmd(length);
                Buffer.BlockCopy(src, offset, _cmdBuf, _cmdPos, length);
                _cmdPos += length;
                _count++;
            }
        }

        private IntPtr _ctx;
        private readonly MasonWinBatchEventFn _nativeEventCallback;
        private readonly BatchBufferWriter _writer = new BatchBufferWriter();
        private readonly Dictionary<uint, BatchNodeMeta> _nodes = new Dictionary<uint, BatchNodeMeta>();
        private uint _nextNodeId = 1;
        private uint _rootNodeId;
        private bool _flushScheduled;
        private DispatcherQueue _uiDispatcherQueue;
        private string _fontDir = string.Empty;
        private Action<int, string, string> _eventCallback;
        private long _batchExecCalls;
        private long _batchCommandsExecuted;
        private readonly HashSet<uint> _pendingInputPlaceholderSync = new HashSet<uint>();
        private readonly Dictionary<int, Microsoft.UI.Xaml.Input.Pointer> _activePointers =
            new Dictionary<int, Microsoft.UI.Xaml.Input.Pointer>();
        private readonly Dictionary<uint, UIElement> _pointerHookedElements = new Dictionary<uint, UIElement>();
        private readonly HashSet<uint> _pointerPressedHookedNodes = new HashSet<uint>();
        private readonly HashSet<uint> _pointerReleaseHookedNodes = new HashSet<uint>();
        private readonly HashSet<uint> _pendingPointerReleaseHooks = new HashSet<uint>();
        private readonly PointerEventHandler _onPointerCaptureTrackPressed;
        private readonly PointerEventHandler _onPointerCaptureTrackReleased;
        private readonly PointerEventHandler _onPointerCaptureTrackCanceled;
        private readonly PointerEventHandler _onPointerCaptureTrackLost;

        public NsMasonBatchWinUIBackend()
        {
            _nativeEventCallback = OnNativeEvent;
            _onPointerCaptureTrackPressed = OnTrackedPointerPressed;
            _onPointerCaptureTrackReleased = OnTrackedPointerReleased;
            _onPointerCaptureTrackCanceled = OnTrackedPointerCanceled;
            _onPointerCaptureTrackLost = OnTrackedPointerCaptureLost;
            _uiDispatcherQueue = DispatcherQueue.GetForCurrentThread();
            EnsureContext();
        }

        private void CaptureUiDispatcher()
        {
            if (_uiDispatcherQueue == null)
            {
                _uiDispatcherQueue = DispatcherQueue.GetForCurrentThread();
            }
        }

        private void EnsureContext()
        {
            if (_ctx != IntPtr.Zero) return;
            _ctx = NsMasonBatchNative.mason_win_batch_create();
            if (_ctx != IntPtr.Zero)
            {
                NsMasonBatchNative.mason_win_batch_set_event_callback(_ctx, _nativeEventCallback, IntPtr.Zero);
            }
        }

        private void OnNativeEvent(IntPtr userCtx, uint nodeId, IntPtr eventTypeUtf8, IntPtr payloadJsonUtf8)
        {
            string eventType = eventTypeUtf8 != IntPtr.Zero
                ? (Marshal.PtrToStringUTF8(eventTypeUtf8) ?? string.Empty)
                : string.Empty;
            string payloadJson = payloadJsonUtf8 != IntPtr.Zero
                ? (Marshal.PtrToStringUTF8(payloadJsonUtf8) ?? "{}")
                : "{}";
            EmitEvent((int)nodeId, eventType, payloadJson);
        }

        private void EmitEvent(int nodeId, string eventType, string payloadJson)
        {
            string normalizedType = string.Equals(eventType, "layout", StringComparison.Ordinal)
                ? "layoutChanged"
                : eventType;
            try
            {
                _eventCallback?.Invoke(nodeId, normalizedType, payloadJson ?? "{}");
            }
            catch { }
            try
            {
                NodeEvent?.Invoke(this, $"{nodeId}|{normalizedType}|{payloadJson ?? "{}"}");
            }
            catch { }
        }

        private void ScheduleOrFlush()
        {
            if (AutoFlush)
            {
                FlushBatchInternal();
                return;
            }
            if (_flushScheduled) return;
            var dq = DispatcherQueue.GetForCurrentThread();
            if (dq != null)
            {
                _flushScheduled = true;
                if (!dq.TryEnqueue(DispatcherQueuePriority.High, () =>
                {
                    _flushScheduled = false;
                    FlushBatchInternal();
                }))
                {
                    _flushScheduled = false;
                }
            }
        }

        public void Dispose()
        {
            ClearAllPointerCaptureTracking();
            if (_ctx != IntPtr.Zero)
            {
                NsMasonBatchNative.mason_win_batch_set_event_callback(_ctx, null, IntPtr.Zero);
                NsMasonBatchNative.mason_win_batch_destroy(_ctx);
                _ctx = IntPtr.Zero;
            }
            _nodes.Clear();
            _writer.Reset();
        }

        // =====================================================================
        // Public Static Bridge API — Direct Batch + Full Host Surface
        // =====================================================================

        public static uint GetProtocolVersion() => NsMasonBatchNative.mason_win_batch_version();

        public static uint GetAbiVersion() => NsMasonBatchNative.mason_win_batch_version();

        public static string GetBatchStatsJson()
        {
            if (_instance == null)
            {
                return "{\"backend\":\"modular\",\"dll\":\"NativeScript.Mason.dll\",\"initialized\":false,\"protocolVersion\":0,\"batchExecCalls\":0,\"batchCommandsExecuted\":0,\"liveNodes\":0}";
            }
            var inst = _instance;
            uint ver = NsMasonBatchNative.mason_win_batch_version();
            return string.Create(
                CultureInfo.InvariantCulture,
                $"{{\"backend\":\"modular\",\"dll\":\"NativeScript.Mason.dll\",\"initialized\":true,\"protocolVersion\":{ver},\"batchExecCalls\":{inst._batchExecCalls},\"batchCommandsExecuted\":{inst._batchCommandsExecuted},\"liveNodes\":{inst._nodes.Count}}}");
        }

        public static int ExecBatch(byte[] cmdBytes, byte[] strBytes)
            => Instance.ExecBatchInternal(cmdBytes, cmdBytes?.Length ?? 0, strBytes, strBytes?.Length ?? 0);

        public static int ExecBatch(byte[] cmdBytes, int cmdLen, byte[] strBytes, int strLen)
            => Instance.ExecBatchInternal(cmdBytes, cmdLen, strBytes, strLen);

        public static int ExecBatchSlice(byte[] cmdBytes, int cmdLen, byte[] strBytes, int strLen)
            => Instance.ExecBatchInternal(cmdBytes, cmdLen, strBytes, strLen);

        public static int FlushBatch() => Instance.FlushBatchInternal();

        public static void Reset() => Instance.ResetInternal();

        public static int CreateView() => Instance.CreateTypedNodeInternal(NsMasonBatchNative.KindView, 0, 0);

        public static int CreateText(int subkind = 0, bool isAnonymous = false)
            => Instance.CreateTypedNodeInternal(NsMasonBatchNative.KindText, (byte)subkind, (ushort)(isAnonymous ? 1 : 0));

        public static int CreateImage() => Instance.CreateTypedNodeInternal(NsMasonBatchNative.KindImage, 0, 0);

        public static int CreateScroll() => Instance.CreateTypedNodeInternal(NsMasonBatchNative.KindScroll, 0, 0);

        public static int CreateButton() => Instance.CreateTypedNodeInternal(NsMasonBatchNative.KindButton, 0, 0);

        public static int CreateInput(int subkind = 0)
            => Instance.CreateTypedNodeInternal(NsMasonBatchNative.KindInput, (byte)subkind, 0);

        public static int CreateTextArea() => Instance.CreateTypedNodeInternal(NsMasonBatchNative.KindTextArea, 0, 0);

        public static int CreateForeign(object nativeElement = null)
            => Instance.CreateForeignInternal(nativeElement);

        public static int CreateNode(int opcode) => Instance.CreateNodeByOpcodeInternal(opcode);

        public static int AdoptForeignElement(object nativeElement) => Instance.CreateForeignInternal(nativeElement);

        public static void DestroyNode(int nodeId) => Instance.DestroyNodeInternal(nodeId);

        public static void AppendChild(int parentId, int childId) => Instance.InsertChildInternal(parentId, childId, -1);

        public static void InsertChild(int parentId, int childId, int index = -1)
            => Instance.InsertChildInternal(parentId, childId, index);

        public static void RemoveChild(int parentId, int childId) => Instance.RemoveChildInternal(parentId, childId);

        public static void SetRoot(int nodeId) => Instance.SetRootInternal(nodeId);

        public static void MarkDirty(int nodeId)
        {
            if (nodeId <= 0) return;
            Instance.FlushBatchInternal();
            if (Instance.GetNativeElementInternal(nodeId) is UIElement el)
            {
                el.InvalidateMeasure();
                el.InvalidateArrange();
            }
        }

        public static void LayoutRoot(int nodeId, float availWidth = -1f, float availHeight = -1f, float dpiScale = 1f)
            => Instance.LayoutRootInternal(nodeId, availWidth, availHeight, dpiScale);

        public static void ApplyCssBlock(int nodeId, string cssBlock)
            => Instance.ApplyCssBlockInternal(nodeId, cssBlock);

        public static void SetOpacity(int nodeId, double opacity)
            => Instance.ApplyCssBlockInternal(nodeId, string.Create(CultureInfo.InvariantCulture, $"opacity:{opacity:G};"));

        public static void SetClip(int nodeId, bool clip)
            => Instance.ApplyCssBlockInternal(nodeId, clip ? "overflow:hidden;" : "overflow:visible;");

        public static void SetTransform(int nodeId, double tx, double ty, double sx, double sy, double rotateDeg)
        {
            string css = string.Create(
                CultureInfo.InvariantCulture,
                $"transform:translate({tx:G}px, {ty:G}px) rotate({rotateDeg:G}deg) scale({sx:G}, {sy:G});");
            Instance.ApplyCssBlockInternal(nodeId, css);
        }

        public static void SetText(int nodeId, string text) => Instance.SetTextInternal(nodeId, text);

        public static void SetFontFamily(int nodeId, string fontFamily)
            => Instance.SetFontFamilyInternal(nodeId, fontFamily);

        public static void SetImageSrc(int nodeId, string src) => Instance.SetImageSrcInternal(nodeId, src);

        public static void SetImageStretch(int nodeId, string stretch)
            => Instance.SetImageStretchInternal(nodeId, stretch);

        public static void SetScrollOptionsRaw(int nodeId, int scrollFlags, float scrollX = 0f, float scrollY = 0f, bool applyScrollTo = false)
            => Instance.SetScrollOptionsInternal((uint)Math.Max(0, nodeId), unchecked((uint)scrollFlags), scrollX, scrollY, applyScrollTo, false);

        public static void SetScrollOptions(int nodeId, string orientation, bool showIndicator)
            => Instance.SetScrollOptionsStringInternal(nodeId, orientation, showIndicator);

        public static void ScrollTo(int nodeId, double x, double y, bool animated = false)
            => Instance.ScrollToInternal(nodeId, (float)x, (float)y, animated);

        public static void SetInputProp(int nodeId, int propId, int intVal = 0, string strVal = null)
            => Instance.SetInputPropInternal(nodeId, (ushort)propId, unchecked((ushort)intVal), strVal);

        public static void SetInputProps(int nodeId, string text, string hint, bool editable, bool secure, bool multiline, int rows)
            => Instance.SetInputPropsInternal(nodeId, text, hint, editable, secure, multiline, rows);

        public static void SetInputText(int nodeId, string text)
            => Instance.SetInputPropInternal(nodeId, NsMasonBatchNative.InputPropValue, 0, text ?? string.Empty);

        public static void SetInputHint(int nodeId, string hint)
            => Instance.SetInputPropInternal(nodeId, NsMasonBatchNative.InputPropPlaceholder, 0, hint ?? string.Empty);

        public static void FocusNode(int nodeId)
            => Instance.SetInputPropInternal(nodeId, NsMasonBatchNative.InputPropFocus, 1, null);

        public static void BlurNode(int nodeId)
            => Instance.SetInputPropInternal(nodeId, NsMasonBatchNative.InputPropFocus, 0, null);

        public static void SetEventMask(int nodeId, int eventMask)
            => Instance.SetEventMaskInternal(nodeId, unchecked((uint)eventMask));

        public static void EnableEvents(int nodeId, int v2EventMask)
            => Instance.EnableV2EventsInternal(nodeId, v2EventMask);

        public static void SetEventCallback(Action<int, string, string> callback)
            => Instance._eventCallback = callback;

        public static void SetPseudoState(int nodeId, int pseudoMask)
            => Instance.SetPseudoStateInternal(nodeId, unchecked((ushort)pseudoMask));

        public static void SetAria(int nodeId, int propId, string value)
            => Instance.SetAriaInternal(nodeId, unchecked((ushort)propId), value ?? string.Empty);

        public static float[] GetRect(int nodeId) => Instance.GetRectInternal(nodeId);

        public static string GetBoundingRectJson(int nodeId)
            => Instance.GetBoundingRectJsonInternal(nodeId);

        public static float[] GetScrollOffset(int nodeId) => Instance.GetScrollOffsetInternal(nodeId);

        public static string GetScrollOffsetJson(int nodeId)
        {
            float[] s = Instance.GetScrollOffsetInternal(nodeId);
            return string.Create(CultureInfo.InvariantCulture, $"{{\"x\":{s[0]:G},\"y\":{s[1]:G}}}");
        }

        public static UIElement GetNativeElement(int nodeId) => Instance.GetNativeElementInternal(nodeId);

        public static object GetNativeView(int nodeId) => Instance.GetNativeElementInternal(nodeId);

        public static bool SetPointerCapture(int nodeId, int pointerId)
            => Instance.SetPointerCaptureInternal(nodeId, pointerId);

        public static void ReleasePointerCapture(int nodeId, int pointerId)
            => Instance.ReleasePointerCaptureInternal(nodeId, pointerId);

        public static void SetFontDir(string fontDir) => Instance.SetFontDirInternal(fontDir);

        public static string GetFontDir() => Instance._fontDir;

        public static string DumpTreeJson() => Instance.DumpTreeJsonInternal();

        public static bool SimulateEvent(int nodeId, string eventType, string payloadJson)
            => Instance.SimulateEventInternal(nodeId, eventType, payloadJson);

        public static Task<string> CaptureElementPngAsync(UIElement element, string pngPath)
            => CaptureElementPngAsyncInternal(element, pngPath);

        public static string CaptureRootPng(string pngPath) => Instance.CaptureRootPngInternal(pngPath);

        // =====================================================================
        // Internal Implementation
        // =====================================================================

        private static ushort ReadU16LE(byte[] buf, int pos)
            => (ushort)(buf[pos] | (buf[pos + 1] << 8));

        private static uint ReadU32LE(byte[] buf, int pos)
            => (uint)(buf[pos] | (buf[pos + 1] << 8) | (buf[pos + 2] << 16) | (buf[pos + 3] << 24));

        private static int ReadI32LE(byte[] buf, int pos) => unchecked((int)ReadU32LE(buf, pos));

        private static string DecodeBatchString(byte[] strBytes, int safeStrLen, uint off, uint len)
        {
            if (len == 0 || strBytes == null || safeStrLen <= 0) return string.Empty;
            if (off > (uint)safeStrLen || len > (uint)safeStrLen - off) return string.Empty;
            return Encoding.UTF8.GetString(strBytes, (int)off, (int)len);
        }

        private static int GetBatchRecordLength(byte[] cmdBytes, int pos, int safeCmdLen)
        {
            if (pos + 8 > safeCmdLen) return -1;
            byte op = cmdBytes[pos];
            switch (op)
            {
                case NsMasonBatchNative.OpCreateNode: return 12;
                case NsMasonBatchNative.OpDestroyNode: return 8;
                case NsMasonBatchNative.OpInsertChild: return 16;
                case NsMasonBatchNative.OpRemoveChild: return 12;
                case NsMasonBatchNative.OpWriteStyleBytes:
                {
                    if (pos + 12 > safeCmdLen) return -1;
                    int byteLen = ReadU16LE(cmdBytes, pos + 10);
                    return 12 + ((byteLen + 3) & ~3);
                }
                case NsMasonBatchNative.OpCommitStyle: return 24;
                case NsMasonBatchNative.OpApplyCssDecls: return 16;
                case NsMasonBatchNative.OpSetText: return 16;
                case NsMasonBatchNative.OpSetImageSrc: return 16;
                case NsMasonBatchNative.OpSetScrollOptions: return 20;
                case NsMasonBatchNative.OpSetInputProp: return 20;
                case NsMasonBatchNative.OpSetEventMask: return 12;
                case NsMasonBatchNative.OpLayoutRoot: return 20;
                case NsMasonBatchNative.OpSetPseudoState: return 12;
                case NsMasonBatchNative.OpSetAria: return 20;
                default: return -1;
            }
        }

        private int ExecBatchInternal(byte[] cmdBytes, int cmdLen, byte[] strBytes, int strLen)
        {
            CaptureUiDispatcher();
            EnsureContext();
            if (_ctx == IntPtr.Zero || cmdBytes == null || cmdLen <= 0) return -1;

            if (_writer.CommandCount > 0)
            {
                FlushBatchInternal();
            }

            int safeCmdLen = Math.Min(cmdLen, cmdBytes.Length);
            int safeStrLen = strBytes != null ? Math.Min(Math.Max(0, strLen), strBytes.Length) : 0;

            bool validHeader = safeCmdLen >= 8 &&
                               ReadU32LE(cmdBytes, 0) == NsMasonBatchNative.ProtocolMagic &&
                               ReadU16LE(cmdBytes, 4) == NsMasonBatchNative.ProtocolVersion;

            bool needsRewriteOrSplit = false;
            Dictionary<int, string> rewrittenCssByPos = null;

            if (validHeader)
            {
                int pos = 8;
                while (pos < safeCmdLen)
                {
                    int recLen = GetBatchRecordLength(cmdBytes, pos, safeCmdLen);
                    if (recLen < 8 || pos + recLen > safeCmdLen) break;

                    byte op = cmdBytes[pos];
                    uint nodeId = ReadU32LE(cmdBytes, pos + 4);

                    switch (op)
                    {
                        case NsMasonBatchNative.OpCreateNode:
                        {
                            byte kind = cmdBytes[pos + 8];
                            if (nodeId >= _nextNodeId) _nextNodeId = nodeId + 1;
                            _nodes[nodeId] = new BatchNodeMeta
                            {
                                Id = nodeId,
                                Kind = kind,
                                Opcode = MapKindToV2Opcode(kind),
                            };
                            break;
                        }
                        case NsMasonBatchNative.OpDestroyNode:
                        {
                            UnhookPointerCaptureTracking(nodeId);
                            _nodes.Remove(nodeId);
                            if (_rootNodeId == nodeId) _rootNodeId = 0;
                            break;
                        }
                        case NsMasonBatchNative.OpInsertChild:
                        {
                            uint childId = ReadU32LE(cmdBytes, pos + 8);
                            if (_nodes.TryGetValue(childId, out var childMeta))
                            {
                                childMeta.ParentId = nodeId;
                            }
                            break;
                        }
                        case NsMasonBatchNative.OpRemoveChild:
                        {
                            uint childId = ReadU32LE(cmdBytes, pos + 8);
                            if (_nodes.TryGetValue(childId, out var childMeta) && childMeta.ParentId == nodeId)
                            {
                                childMeta.ParentId = 0;
                            }
                            break;
                        }
                        case NsMasonBatchNative.OpApplyCssDecls:
                        {
                            uint off = ReadU32LE(cmdBytes, pos + 8);
                            uint len = ReadU32LE(cmdBytes, pos + 12);
                            if (len > 0)
                            {
                                string css = DecodeBatchString(strBytes, safeStrLen, off, len);
                                if (!string.IsNullOrEmpty(css))
                                {
                                    string processed = RewriteCssFontFamilyIfBundled(nodeId, css);
                                    if (!string.Equals(processed, css, StringComparison.Ordinal))
                                    {
                                        needsRewriteOrSplit = true;
                                        rewrittenCssByPos ??= new Dictionary<int, string>();
                                        rewrittenCssByPos[pos] = processed;
                                    }
                                    if (_nodes.TryGetValue(nodeId, out var meta) &&
                                        (meta.Kind == NsMasonBatchNative.KindInput || meta.Kind == NsMasonBatchNative.KindTextArea) &&
                                        css.IndexOf("color", StringComparison.OrdinalIgnoreCase) >= 0)
                                    {
                                        if (TryExtractCssTextColor(css, out Color parsedColor))
                                        {
                                            meta.HasTextColor = true;
                                            meta.TextColor = parsedColor;
                                        }
                                        _pendingInputPlaceholderSync.Add(nodeId);
                                    }
                                }
                            }
                            break;
                        }
                        case NsMasonBatchNative.OpSetText:
                        {
                            uint off = ReadU32LE(cmdBytes, pos + 8);
                            uint len = ReadU32LE(cmdBytes, pos + 12);
                            if (_nodes.TryGetValue(nodeId, out var meta))
                            {
                                meta.Text = DecodeBatchString(strBytes, safeStrLen, off, len);
                            }
                            break;
                        }
                        case NsMasonBatchNative.OpSetScrollOptions:
                        {
                            uint scrollFlags = ReadU32LE(cmdBytes, pos + 8);
                            if (_nodes.TryGetValue(nodeId, out var meta))
                            {
                                meta.ScrollFlags = scrollFlags;
                            }
                            break;
                        }
                        case NsMasonBatchNative.OpSetInputProp:
                        {
                            ushort propId = ReadU16LE(cmdBytes, pos + 8);
                            uint off = ReadU32LE(cmdBytes, pos + 12);
                            uint len = ReadU32LE(cmdBytes, pos + 16);
                            if (propId == NsMasonBatchNative.InputPropValue && _nodes.TryGetValue(nodeId, out var meta))
                            {
                                meta.Text = DecodeBatchString(strBytes, safeStrLen, off, len);
                            }
                            else if (propId == NsMasonBatchNative.InputPropPlaceholder)
                            {
                                _pendingInputPlaceholderSync.Add(nodeId);
                            }
                            break;
                        }
                        case NsMasonBatchNative.OpSetEventMask:
                        {
                            uint eventMask = ReadU32LE(cmdBytes, pos + 8);
                            if (_nodes.TryGetValue(nodeId, out var meta))
                            {
                                meta.EventMask = eventMask;
                            }
                            if ((eventMask & NsMasonBatchNative.BatchEventPointer) != 0)
                            {
                                if (!_pointerPressedHookedNodes.Contains(nodeId))
                                {
                                    needsRewriteOrSplit = true;
                                }
                                if (!_pointerReleaseHookedNodes.Contains(nodeId))
                                {
                                    _pendingPointerReleaseHooks.Add(nodeId);
                                }
                            }
                            break;
                        }
                    }

                    pos += recLen;
                }
            }

            int res;
            if (!needsRewriteOrSplit)
            {
                res = NsMasonBatchNative.mason_win_batch_exec(
                    _ctx,
                    cmdBytes,
                    (uint)safeCmdLen,
                    safeStrLen > 0 ? strBytes : null,
                    (uint)safeStrLen);
                _batchExecCalls++;
                if (res > 0) _batchCommandsExecuted += res;
            }
            else
            {
                res = ExecBatchRewrittenOrSplitInternal(cmdBytes, safeCmdLen, strBytes, safeStrLen, rewrittenCssByPos);
            }

            SyncPendingInputPlaceholders();
            SyncPendingPointerCaptureHooks();
            return res;
        }

        private int ExecBatchRewrittenOrSplitInternal(
            byte[] cmdBytes,
            int safeCmdLen,
            byte[] strBytes,
            int safeStrLen,
            Dictionary<int, string> rewrittenCssByPos)
        {
            var tmp = new BatchBufferWriter(Math.Max(safeCmdLen, 256), Math.Max(safeStrLen + 128, 256));
            int totalExecuted = 0;

            int FlushTmp()
            {
                if (tmp.CommandCount == 0) return 0;
                int chunkRes = NsMasonBatchNative.mason_win_batch_exec(
                    _ctx,
                    tmp.CommandBytes,
                    (uint)tmp.CommandLength,
                    tmp.StringLength > 0 ? tmp.StringBytes : null,
                    (uint)tmp.StringLength);
                _batchExecCalls++;
                if (chunkRes > 0)
                {
                    _batchCommandsExecuted += chunkRes;
                    totalExecuted += chunkRes;
                }
                tmp.Reset();
                return chunkRes;
            }

            int pos = 8;
            while (pos < safeCmdLen)
            {
                int recLen = GetBatchRecordLength(cmdBytes, pos, safeCmdLen);
                if (recLen < 8 || pos + recLen > safeCmdLen) break;

                byte op = cmdBytes[pos];
                uint nodeId = ReadU32LE(cmdBytes, pos + 4);

                switch (op)
                {
                    case NsMasonBatchNative.OpApplyCssDecls:
                    {
                        string css = rewrittenCssByPos != null && rewrittenCssByPos.TryGetValue(pos, out string rw)
                            ? rw
                            : DecodeBatchString(strBytes, safeStrLen, ReadU32LE(cmdBytes, pos + 8), ReadU32LE(cmdBytes, pos + 12));
                        tmp.ApplyCssDecls(nodeId, css);
                        break;
                    }
                    case NsMasonBatchNative.OpSetText:
                    {
                        string text = DecodeBatchString(strBytes, safeStrLen, ReadU32LE(cmdBytes, pos + 8), ReadU32LE(cmdBytes, pos + 12));
                        tmp.SetText(nodeId, text);
                        break;
                    }
                    case NsMasonBatchNative.OpSetImageSrc:
                    {
                        string src = DecodeBatchString(strBytes, safeStrLen, ReadU32LE(cmdBytes, pos + 8), ReadU32LE(cmdBytes, pos + 12));
                        tmp.SetImageSrc(nodeId, src);
                        break;
                    }
                    case NsMasonBatchNative.OpSetInputProp:
                    {
                        ushort propId = ReadU16LE(cmdBytes, pos + 8);
                        ushort intVal = ReadU16LE(cmdBytes, pos + 10);
                        uint off = ReadU32LE(cmdBytes, pos + 12);
                        uint len = ReadU32LE(cmdBytes, pos + 16);
                        string val = len > 0 ? DecodeBatchString(strBytes, safeStrLen, off, len) : null;
                        tmp.SetInputProp(nodeId, propId, intVal, val);
                        break;
                    }
                    case NsMasonBatchNative.OpSetAria:
                    {
                        ushort propId = ReadU16LE(cmdBytes, pos + 8);
                        string val = DecodeBatchString(strBytes, safeStrLen, ReadU32LE(cmdBytes, pos + 12), ReadU32LE(cmdBytes, pos + 16));
                        tmp.SetAria(nodeId, propId, val);
                        break;
                    }
                    case NsMasonBatchNative.OpSetEventMask:
                    {
                        uint eventMask = ReadU32LE(cmdBytes, pos + 8);
                        if ((eventMask & NsMasonBatchNative.BatchEventPointer) != 0 && !_pointerPressedHookedNodes.Contains(nodeId))
                        {
                            FlushTmp();
                            AttachPointerPressedTracking(nodeId);
                        }
                        tmp.SetEventMask(nodeId, eventMask);
                        break;
                    }
                    default:
                    {
                        tmp.AppendRawRecord(cmdBytes, pos, recLen);
                        break;
                    }
                }

                pos += recLen;
            }

            int last = FlushTmp();
            return totalExecuted > 0 ? totalExecuted : last;
        }

        private int FlushBatchInternal()
        {
            _flushScheduled = false;
            if (_writer.CommandCount == 0) return 0;
            EnsureContext();
            if (_ctx == IntPtr.Zero)
            {
                _writer.Reset();
                return -1;
            }
            int res = NsMasonBatchNative.mason_win_batch_exec(
                _ctx,
                _writer.CommandBytes,
                (uint)_writer.CommandLength,
                _writer.StringLength > 0 ? _writer.StringBytes : null,
                (uint)_writer.StringLength);
            _batchExecCalls++;
            if (res > 0) _batchCommandsExecuted += res;
            _writer.Reset();
            SyncPendingInputPlaceholders();
            SyncPendingPointerCaptureHooks();
            return res;
        }

        private void SyncPendingInputPlaceholders()
        {
            if (_pendingInputPlaceholderSync.Count == 0 || _ctx == IntPtr.Zero) return;
            var ids = new List<uint>(_pendingInputPlaceholderSync);
            _pendingInputPlaceholderSync.Clear();
            foreach (uint id in ids)
            {
                if (!_nodes.TryGetValue(id, out var meta)) continue;
                if (meta.Kind != NsMasonBatchNative.KindInput && meta.Kind != NsMasonBatchNative.KindTextArea) continue;
                UIElement ui = GetNativeElementInternal((int)id);
                if (ui == null) continue;
                if (!ApplyInputPlaceholderBrush(ui, meta) && ui is FrameworkElement fe)
                {
                    uint capturedId = id;
                    RoutedEventHandler onLoaded = null;
                    onLoaded = (s, e) =>
                    {
                        fe.Loaded -= onLoaded;
                        if (_nodes.TryGetValue(capturedId, out var m))
                        {
                            ApplyInputPlaceholderBrush(fe, m);
                        }
                    };
                    fe.Loaded += onLoaded;
                }
            }
        }

        private static bool ApplyInputPlaceholderBrush(UIElement root, BatchNodeMeta meta)
        {
            TextBox tb = FindDescendantTextBox(root, 4);
            if (tb == null) return false;
            Color fg = meta.HasTextColor
                ? meta.TextColor
                : (tb.Foreground is SolidColorBrush scb ? scb.Color : Color.FromArgb(255, 224, 226, 236));
            byte phAlpha = (byte)Math.Clamp((int)(fg.A * 0.65), 140, 220);
            var phBrush = new SolidColorBrush(Color.FromArgb(phAlpha, fg.R, fg.G, fg.B));
            tb.PlaceholderForeground = phBrush;
            if (tb.Resources != null)
            {
                tb.Resources["TextControlPlaceholderForeground"] = phBrush;
                tb.Resources["TextControlPlaceholderForegroundPointerOver"] = phBrush;
                tb.Resources["TextControlPlaceholderForegroundFocused"] = phBrush;
                tb.Resources["TextControlPlaceholderForegroundDisabled"] = phBrush;
            }
            return true;
        }

        private static TextBox FindDescendantTextBox(DependencyObject current, int maxDepth)
        {
            if (current == null || maxDepth < 0) return null;
            if (current is TextBox tb) return tb;
            if (current is Panel panel)
            {
                for (int i = 0; i < panel.Children.Count; i++)
                {
                    var found = FindDescendantTextBox(panel.Children[i], maxDepth - 1);
                    if (found != null) return found;
                }
            }
            int count = VisualTreeHelper.GetChildrenCount(current);
            for (int i = 0; i < count; i++)
            {
                var found = FindDescendantTextBox(VisualTreeHelper.GetChild(current, i), maxDepth - 1);
                if (found != null) return found;
            }
            return null;
        }

        private static bool TryExtractCssTextColor(string cssBlock, out Color color)
        {
            color = default;
            if (string.IsNullOrEmpty(cssBlock)) return false;
            string[] decls = cssBlock.Split(';');
            bool found = false;
            for (int i = 0; i < decls.Length; i++)
            {
                string d = decls[i];
                int colon = d.IndexOf(':');
                if (colon <= 0) continue;
                string prop = d.Substring(0, colon).Trim();
                if (!string.Equals(prop, "color", StringComparison.OrdinalIgnoreCase)) continue;
                string val = d.Substring(colon + 1).Trim();
                if (TryParseSimpleCssColor(val, out Color parsed))
                {
                    color = parsed;
                    found = true;
                }
            }
            return found;
        }

        private static bool TryParseSimpleCssColor(string raw, out Color color)
        {
            color = default;
            if (string.IsNullOrWhiteSpace(raw)) return false;
            string s = raw.Trim();
            if (s.StartsWith("#", StringComparison.Ordinal))
            {
                string hex = s.Substring(1);
                if (hex.Length == 3 &&
                    uint.TryParse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out uint v3))
                {
                    byte r = (byte)(((v3 >> 8) & 0xF) * 17);
                    byte g = (byte)(((v3 >> 4) & 0xF) * 17);
                    byte b = (byte)((v3 & 0xF) * 17);
                    color = Color.FromArgb(255, r, g, b);
                    return true;
                }
                if (hex.Length == 6 &&
                    uint.TryParse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out uint v6))
                {
                    color = Color.FromArgb(255, (byte)((v6 >> 16) & 0xFF), (byte)((v6 >> 8) & 0xFF), (byte)(v6 & 0xFF));
                    return true;
                }
                if (hex.Length == 8 &&
                    uint.TryParse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out uint v8))
                {
                    color = Color.FromArgb((byte)(v8 & 0xFF), (byte)((v8 >> 24) & 0xFF), (byte)((v8 >> 16) & 0xFF), (byte)((v8 >> 8) & 0xFF));
                    return true;
                }
            }
            if ((s.StartsWith("rgba(", StringComparison.OrdinalIgnoreCase) || s.StartsWith("rgb(", StringComparison.OrdinalIgnoreCase)) &&
                s.EndsWith(")", StringComparison.Ordinal))
            {
                int open = s.IndexOf('(');
                string inner = s.Substring(open + 1, s.Length - open - 2);
                string[] parts = inner.Split(new[] { ',', '/', ' ' }, StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length >= 3 &&
                    double.TryParse(parts[0], NumberStyles.Float, CultureInfo.InvariantCulture, out double r) &&
                    double.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out double g) &&
                    double.TryParse(parts[2], NumberStyles.Float, CultureInfo.InvariantCulture, out double b))
                {
                    double a = 1.0;
                    if (parts.Length >= 4 && double.TryParse(parts[3], NumberStyles.Float, CultureInfo.InvariantCulture, out double pa))
                    {
                        a = pa <= 1.0 ? pa : pa / 255.0;
                    }
                    color = Color.FromArgb(
                        (byte)Math.Clamp((int)Math.Round(a * 255.0), 0, 255),
                        (byte)Math.Clamp((int)Math.Round(r), 0, 255),
                        (byte)Math.Clamp((int)Math.Round(g), 0, 255),
                        (byte)Math.Clamp((int)Math.Round(b), 0, 255));
                    return true;
                }
            }
            return false;
        }

        private void ResetInternal()
        {
            ClearAllPointerCaptureTracking();
            _writer.Reset();
            _nodes.Clear();
            _nextNodeId = 1;
            _rootNodeId = 0;
            _flushScheduled = false;
            if (_ctx != IntPtr.Zero)
            {
                NsMasonBatchNative.mason_win_batch_set_event_callback(_ctx, null, IntPtr.Zero);
                NsMasonBatchNative.mason_win_batch_destroy(_ctx);
                _ctx = IntPtr.Zero;
            }
            EnsureContext();
        }

        private int CreateTypedNodeInternal(byte kind, byte subkind, ushort nodeFlags, int opcode = -1)
        {
            CaptureUiDispatcher();
            uint id = _nextNodeId++;
            int resolvedOpcode = opcode >= 0 ? opcode : MapKindToV2Opcode(kind);
            _nodes[id] = new BatchNodeMeta { Id = id, Kind = kind, Opcode = resolvedOpcode };
            _writer.CreateNode(id, kind, subkind, nodeFlags);
            ScheduleOrFlush();
            return (int)id;
        }

        private static int MapKindToV2Opcode(byte kind)
        {
            return kind switch
            {
                NsMasonBatchNative.KindView => OpcodeView,
                NsMasonBatchNative.KindText => OpcodeText,
                NsMasonBatchNative.KindImage => OpcodeImage,
                NsMasonBatchNative.KindScroll => OpcodeScroll,
                NsMasonBatchNative.KindInput => OpcodeInput,
                NsMasonBatchNative.KindTextArea => OpcodeTextArea,
                NsMasonBatchNative.KindButton => OpcodeButton,
                NsMasonBatchNative.KindForeign => OpcodeForeign,
                _ => OpcodeView,
            };
        }

        private int CreateNodeByOpcodeInternal(int opcode)
        {
            byte kind = opcode switch
            {
                OpcodeView => NsMasonBatchNative.KindView,
                OpcodeText => NsMasonBatchNative.KindText,
                OpcodeImage => NsMasonBatchNative.KindImage,
                OpcodeScroll => NsMasonBatchNative.KindScroll,
                OpcodeInput => NsMasonBatchNative.KindInput,
                OpcodeTextArea => NsMasonBatchNative.KindTextArea,
                OpcodeButton => NsMasonBatchNative.KindButton,
                OpcodeForeign => NsMasonBatchNative.KindForeign,
                _ => NsMasonBatchNative.KindView,
            };
            return CreateTypedNodeInternal(kind, 0, 0, opcode);
        }

        private int CreateForeignInternal(object nativeElement)
        {
            CaptureUiDispatcher();
            uint id = _nextNodeId++;
            _nodes[id] = new BatchNodeMeta { Id = id, Kind = NsMasonBatchNative.KindForeign, Opcode = OpcodeForeign };
            _writer.CreateNode(id, NsMasonBatchNative.KindForeign, 0, 0);
            FlushBatchInternal();

            if (nativeElement != null && _ctx != IntPtr.Zero)
            {
                IntPtr abi = IntPtr.Zero;
                try
                {
                    abi = MarshalInspectable<object>.FromManaged(nativeElement);
                    if (abi != IntPtr.Zero)
                    {
                        NsMasonBatchNative.mason_win_batch_set_foreign_ui_abi(_ctx, id, abi);
                    }
                }
                finally
                {
                    if (abi != IntPtr.Zero) Marshal.Release(abi);
                }
            }
            return (int)id;
        }

        private void DestroyNodeInternal(int nodeId)
        {
            if (nodeId <= 0) return;
            uint id = (uint)nodeId;
            UnhookPointerCaptureTracking(id);
            _nodes.Remove(id);
            if (_rootNodeId == id) _rootNodeId = 0;
            _writer.DestroyNode(id);
            ScheduleOrFlush();
        }

        private void InsertChildInternal(int parentId, int childId, int index)
        {
            if (parentId <= 0 || childId <= 0) return;
            uint pid = (uint)parentId;
            uint cid = (uint)childId;
            if (_nodes.TryGetValue(cid, out var childMeta))
            {
                childMeta.ParentId = pid;
            }
            _writer.InsertChild(pid, cid, index);
            ScheduleOrFlush();
        }

        private void RemoveChildInternal(int parentId, int childId)
        {
            if (parentId <= 0 || childId <= 0) return;
            uint pid = (uint)parentId;
            uint cid = (uint)childId;
            if (_nodes.TryGetValue(cid, out var childMeta) && childMeta.ParentId == pid)
            {
                childMeta.ParentId = 0;
            }
            _writer.RemoveChild(pid, cid);
            ScheduleOrFlush();
        }

        private void SetRootInternal(int nodeId)
        {
            if (nodeId <= 0) return;
            CaptureUiDispatcher();
            _rootNodeId = (uint)nodeId;
            _pendingPointerReleaseHooks.Add(_rootNodeId);
            if (_writer.CommandCount == 0 && _ctx != IntPtr.Zero)
            {
                SyncPendingPointerCaptureHooks();
            }
        }

        private void LayoutRootInternal(int nodeId, float availWidth, float availHeight, float dpiScale)
        {
            if (nodeId <= 0) return;
            _writer.LayoutRoot((uint)nodeId, availWidth, availHeight, dpiScale);
            FlushBatchInternal();
        }

        private void ApplyCssBlockInternal(int nodeId, string cssBlock)
        {
            if (nodeId <= 0 || string.IsNullOrEmpty(cssBlock)) return;
            uint id = (uint)nodeId;
            string processed = RewriteCssFontFamilyIfBundled(id, cssBlock);
            _writer.ApplyCssDecls(id, processed);
            if (_nodes.TryGetValue(id, out var meta) &&
                (meta.Kind == NsMasonBatchNative.KindInput || meta.Kind == NsMasonBatchNative.KindTextArea) &&
                cssBlock.IndexOf("color", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                if (TryExtractCssTextColor(cssBlock, out Color parsedColor))
                {
                    meta.HasTextColor = true;
                    meta.TextColor = parsedColor;
                }
                _pendingInputPlaceholderSync.Add(id);
            }
            ScheduleOrFlush();
        }

        private void SetTextInternal(int nodeId, string text)
        {
            if (nodeId <= 0) return;
            uint id = (uint)nodeId;
            string safe = text ?? string.Empty;
            if (_nodes.TryGetValue(id, out var meta)) meta.Text = safe;
            _writer.SetText(id, safe);
            ScheduleOrFlush();
        }

        private void SetFontFamilyInternal(int nodeId, string fontFamily)
        {
            if (nodeId <= 0) return;
            uint id = (uint)nodeId;
            string family = fontFamily ?? string.Empty;
            int weight = 400;
            bool italic = false;
            if (_nodes.TryGetValue(id, out var meta))
            {
                meta.FontFamily = family;
                weight = meta.FontWeight;
                italic = meta.FontItalic;
            }
            if (!string.IsNullOrWhiteSpace(family))
            {
                string resolved = ResolveBundledFontSource(family, weight, italic);
                _writer.ApplyCssDecls(id, "font-family:" + resolved + ";");
                ScheduleOrFlush();
            }
        }

        private void SetImageSrcInternal(int nodeId, string src)
        {
            if (nodeId <= 0) return;
            _writer.SetImageSrc((uint)nodeId, src ?? string.Empty);
            ScheduleOrFlush();
        }

        private void SetImageStretchInternal(int nodeId, string stretch)
        {
            if (nodeId <= 0 || string.IsNullOrWhiteSpace(stretch)) return;
            string fit = stretch.Trim().ToLowerInvariant() switch
            {
                "aspectfill" or "cover" => "cover",
                "aspectfit" or "contain" => "contain",
                "none" => "none",
                _ => "fill",
            };
            _writer.ApplyCssDecls((uint)nodeId, "object-fit:" + fit + ";");
            ScheduleOrFlush();
        }

        private void SetScrollOptionsInternal(uint nodeId, uint scrollFlags, float scrollX, float scrollY, bool applyScrollTo, bool animated)
        {
            if (nodeId == 0) return;
            if (_nodes.TryGetValue(nodeId, out var meta)) meta.ScrollFlags = scrollFlags;
            _writer.SetScrollOptions(nodeId, scrollFlags, scrollX, scrollY, applyScrollTo, animated);
            ScheduleOrFlush();
        }

        private void SetScrollOptionsStringInternal(int nodeId, string orientation, bool showIndicator)
        {
            if (nodeId <= 0) return;
            string o = (orientation ?? "vertical").Trim().ToLowerInvariant();
            uint flags = 0;
            if (o == "horizontal" || o == "both") flags |= NsMasonBatchNative.ScrollFlagX;
            if (o != "horizontal") flags |= NsMasonBatchNative.ScrollFlagY;
            if (showIndicator) flags |= NsMasonBatchNative.ScrollFlagShowIndicator;
            SetScrollOptionsInternal((uint)nodeId, flags, 0f, 0f, false, false);
        }

        private void ScrollToInternal(int nodeId, float x, float y, bool animated)
        {
            if (nodeId <= 0) return;
            uint id = (uint)nodeId;
            uint flags = _nodes.TryGetValue(id, out var meta)
                ? meta.ScrollFlags
                : (NsMasonBatchNative.ScrollFlagY | NsMasonBatchNative.ScrollFlagShowIndicator);
            _writer.SetScrollOptions(id, flags, x, y, true, animated);
            ScheduleOrFlush();
        }

        private void SetInputPropInternal(int nodeId, ushort propId, ushort intVal, string strVal)
        {
            if (nodeId <= 0) return;
            uint id = (uint)nodeId;
            if (propId == NsMasonBatchNative.InputPropValue && _nodes.TryGetValue(id, out var meta))
            {
                meta.Text = strVal ?? string.Empty;
            }
            if (propId == NsMasonBatchNative.InputPropPlaceholder)
            {
                _pendingInputPlaceholderSync.Add(id);
            }
            _writer.SetInputProp(id, propId, intVal, strVal);
            ScheduleOrFlush();
        }

        private void SetInputPropsInternal(int nodeId, string text, string hint, bool editable, bool secure, bool multiline, int rows)
        {
            if (nodeId <= 0) return;
            uint id = (uint)nodeId;
            if (text != null)
            {
                if (_nodes.TryGetValue(id, out var meta)) meta.Text = text;
                _writer.SetInputProp(id, NsMasonBatchNative.InputPropValue, 0, text);
            }
            if (hint != null)
            {
                _writer.SetInputProp(id, NsMasonBatchNative.InputPropPlaceholder, 0, hint);
                _pendingInputPlaceholderSync.Add(id);
            }
            _writer.SetInputProp(id, NsMasonBatchNative.InputPropReadonly, (ushort)(editable ? 0 : 1), null);
            _writer.SetInputProp(id, NsMasonBatchNative.InputPropSecure, (ushort)(secure ? 1 : 0), null);
            _writer.SetInputProp(id, NsMasonBatchNative.InputPropMultiline, (ushort)(multiline ? 1 : 0), null);
            ScheduleOrFlush();
        }

        private void EnableV2EventsInternal(int nodeId, int v2EventMask)
        {
            if (nodeId <= 0) return;
            uint id = (uint)nodeId;
            if (_nodes.TryGetValue(id, out var meta)) meta.V2EventMask = v2EventMask;
            SetEventMaskInternal(nodeId, TranslateV2EventMaskToBatch(v2EventMask));
        }

        private void SetEventMaskInternal(int nodeId, uint eventMask)
        {
            if (nodeId <= 0) return;
            uint id = (uint)nodeId;
            if (_nodes.TryGetValue(id, out var meta)) meta.EventMask = eventMask;
            if ((eventMask & NsMasonBatchNative.BatchEventPointer) != 0)
            {
                if (!_pointerPressedHookedNodes.Contains(id))
                {
                    // Flush node creation first so C# attaches its handledEventsToo PointerPressed
                    // handler BEFORE C++ OpSetEventMask attaches its own PointerPressed handler.
                    // WinUI runs same-element handlers in registration order, guaranteeing
                    // _activePointers[pointerId] is populated before C++ emits pointerdown into JS.
                    FlushBatchInternal();
                    AttachPointerPressedTracking(id);
                }
                if (!_pointerReleaseHookedNodes.Contains(id))
                {
                    _pendingPointerReleaseHooks.Add(id);
                }
            }
            _writer.SetEventMask(id, eventMask);
            ScheduleOrFlush();
        }

        private void OnTrackedPointerPressed(object sender, PointerRoutedEventArgs e)
        {
            if (e?.Pointer == null) return;
            _activePointers[(int)e.Pointer.PointerId] = e.Pointer;
        }

        private void OnTrackedPointerReleased(object sender, PointerRoutedEventArgs e)
        {
            if (e?.Pointer == null) return;
            _activePointers.Remove((int)e.Pointer.PointerId);
        }

        private void OnTrackedPointerCanceled(object sender, PointerRoutedEventArgs e)
        {
            if (e?.Pointer == null) return;
            _activePointers.Remove((int)e.Pointer.PointerId);
        }

        private void OnTrackedPointerCaptureLost(object sender, PointerRoutedEventArgs e)
        {
            if (e?.Pointer == null) return;
            _activePointers.Remove((int)e.Pointer.PointerId);
        }

        private void AttachPointerPressedTracking(uint id)
        {
            if (id == 0 || _pointerPressedHookedNodes.Contains(id)) return;
            UIElement el = GetNativeElementInternal((int)id);
            if (el == null) return;
            try
            {
                el.AddHandler(UIElement.PointerPressedEvent, _onPointerCaptureTrackPressed, true);
                _pointerPressedHookedNodes.Add(id);
                _pointerHookedElements[id] = el;
            }
            catch { }
        }

        private void SyncPendingPointerCaptureHooks()
        {
            if (_pendingPointerReleaseHooks.Count == 0 || _ctx == IntPtr.Zero) return;
            var ids = new List<uint>(_pendingPointerReleaseHooks);
            _pendingPointerReleaseHooks.Clear();
            foreach (uint id in ids)
            {
                if (id == 0) continue;
                if (id != _rootNodeId && !_nodes.ContainsKey(id)) continue;
                UIElement el = GetNativeElementInternal((int)id);
                if (el == null) continue;

                if (_pointerHookedElements.TryGetValue(id, out var prevEl) && !ReferenceEquals(prevEl, el))
                {
                    UnhookPointerCaptureTracking(id);
                }

                if (!_pointerPressedHookedNodes.Contains(id))
                {
                    try
                    {
                        el.AddHandler(UIElement.PointerPressedEvent, _onPointerCaptureTrackPressed, true);
                        _pointerPressedHookedNodes.Add(id);
                        _pointerHookedElements[id] = el;
                    }
                    catch { }
                }

                if (!_pointerReleaseHookedNodes.Contains(id))
                {
                    try
                    {
                        el.AddHandler(UIElement.PointerReleasedEvent, _onPointerCaptureTrackReleased, true);
                        el.AddHandler(UIElement.PointerCanceledEvent, _onPointerCaptureTrackCanceled, true);
                        el.AddHandler(UIElement.PointerCaptureLostEvent, _onPointerCaptureTrackLost, true);
                        _pointerReleaseHookedNodes.Add(id);
                        _pointerHookedElements[id] = el;
                    }
                    catch { }
                }
            }
        }

        private void UnhookPointerCaptureTracking(uint id)
        {
            _pendingPointerReleaseHooks.Remove(id);
            bool hadPressed = _pointerPressedHookedNodes.Remove(id);
            bool hadRelease = _pointerReleaseHookedNodes.Remove(id);
            if (_pointerHookedElements.TryGetValue(id, out var el))
            {
                _pointerHookedElements.Remove(id);
                if (el != null)
                {
                    try
                    {
                        if (hadPressed) el.RemoveHandler(UIElement.PointerPressedEvent, _onPointerCaptureTrackPressed);
                        if (hadRelease)
                        {
                            el.RemoveHandler(UIElement.PointerReleasedEvent, _onPointerCaptureTrackReleased);
                            el.RemoveHandler(UIElement.PointerCanceledEvent, _onPointerCaptureTrackCanceled);
                            el.RemoveHandler(UIElement.PointerCaptureLostEvent, _onPointerCaptureTrackLost);
                        }
                    }
                    catch { }
                }
            }
        }

        private void ClearAllPointerCaptureTracking()
        {
            foreach (var kvp in _pointerHookedElements)
            {
                UIElement el = kvp.Value;
                if (el == null) continue;
                try
                {
                    if (_pointerPressedHookedNodes.Contains(kvp.Key))
                    {
                        el.RemoveHandler(UIElement.PointerPressedEvent, _onPointerCaptureTrackPressed);
                    }
                    if (_pointerReleaseHookedNodes.Contains(kvp.Key))
                    {
                        el.RemoveHandler(UIElement.PointerReleasedEvent, _onPointerCaptureTrackReleased);
                        el.RemoveHandler(UIElement.PointerCanceledEvent, _onPointerCaptureTrackCanceled);
                        el.RemoveHandler(UIElement.PointerCaptureLostEvent, _onPointerCaptureTrackLost);
                    }
                }
                catch { }
            }
            _pointerHookedElements.Clear();
            _pointerPressedHookedNodes.Clear();
            _pointerReleaseHookedNodes.Clear();
            _pendingPointerReleaseHooks.Clear();
            _activePointers.Clear();
        }

        private bool SetPointerCaptureInternal(int nodeId, int pointerId)
        {
            if (nodeId <= 0) return false;
            if (!_activePointers.TryGetValue(pointerId, out var pointer) || pointer == null) return false;
            UIElement el = GetNativeElementInternal(nodeId);
            if (el == null) return false;
            try
            {
                return el.CapturePointer(pointer);
            }
            catch
            {
                return false;
            }
        }

        private void ReleasePointerCaptureInternal(int nodeId, int pointerId)
        {
            if (nodeId <= 0) return;
            UIElement el = GetNativeElementInternal(nodeId);
            if (el == null) return;
            if (_activePointers.TryGetValue(pointerId, out var pointer) && pointer != null)
            {
                try
                {
                    el.ReleasePointerCapture(pointer);
                }
                catch { }
            }
            else
            {
                try
                {
                    el.ReleasePointerCaptures();
                }
                catch { }
            }
        }

        private void SetPseudoStateInternal(int nodeId, ushort pseudoMask)
        {
            if (nodeId <= 0) return;
            _writer.SetPseudoState((uint)nodeId, pseudoMask);
            ScheduleOrFlush();
        }

        private void SetAriaInternal(int nodeId, ushort propId, string value)
        {
            if (nodeId <= 0 || propId < NsMasonBatchNative.AriaLabel || propId > NsMasonBatchNative.AriaValueText) return;
            _writer.SetAria((uint)nodeId, propId, value ?? string.Empty);
            ScheduleOrFlush();
        }

        private string GetBoundingRectJsonInternal(int nodeId)
        {
            if (nodeId <= 0)
            {
                return "{\"left\":0,\"top\":0,\"right\":0,\"bottom\":0,\"width\":0,\"height\":0,\"x\":0,\"y\":0}";
            }

            FlushBatchInternal();
            double left = 0, top = 0, width = 0, height = 0;
            bool gotLive = false;

            UIElement ui = GetNativeElementInternal(nodeId);
            if (ui is FrameworkElement fe && fe.XamlRoot != null)
            {
                try
                {
                    GeneralTransform gt = fe.TransformToVisual(null);
                    Point pt = gt.TransformPoint(new Point(0, 0));
                    left = pt.X;
                    top = pt.Y;
                    width = double.IsFinite(fe.ActualWidth) && fe.ActualWidth > 0 ? fe.ActualWidth : 0;
                    height = double.IsFinite(fe.ActualHeight) && fe.ActualHeight > 0 ? fe.ActualHeight : 0;
                    gotLive = true;
                }
                catch { }
            }

            if (!gotLive)
            {
                float[] r = GetRectInternal(nodeId);
                left = r[0];
                top = r[1];
                width = Math.Max(0, r[2]);
                height = Math.Max(0, r[3]);
            }

            return string.Create(
                CultureInfo.InvariantCulture,
                $"{{\"left\":{left:G},\"top\":{top:G},\"right\":{left + width:G},\"bottom\":{top + height:G},\"width\":{width:G},\"height\":{height:G},\"x\":{left:G},\"y\":{top:G}}}");
        }

        private float[] GetRectInternal(int nodeId)
        {
            var rect = new float[4];
            if (nodeId <= 0) return rect;
            FlushBatchInternal();
            if (_ctx != IntPtr.Zero)
            {
                NsMasonBatchNative.mason_win_batch_get_rect(_ctx, (uint)nodeId, rect);
            }
            return rect;
        }

        private float[] GetScrollOffsetInternal(int nodeId)
        {
            var offset = new float[2];
            if (nodeId <= 0) return offset;
            FlushBatchInternal();
            if (_ctx != IntPtr.Zero)
            {
                NsMasonBatchNative.mason_win_batch_get_scroll_offset(_ctx, (uint)nodeId, offset);
            }
            return offset;
        }

        private UIElement GetNativeElementInternal(int nodeId)
        {
            if (nodeId <= 0) return null;
            FlushBatchInternal();
            if (_ctx == IntPtr.Zero) return null;
            IntPtr abi = NsMasonBatchNative.mason_win_batch_get_ui_abi(_ctx, (uint)nodeId);
            if (abi == IntPtr.Zero) return null;
            try
            {
                return MarshalInspectable<UIElement>.FromAbi(abi);
            }
            finally
            {
                Marshal.Release(abi);
            }
        }

        private void SetFontDirInternal(string fontDir)
        {
            _fontDir = fontDir ?? string.Empty;
            lock (BundledFontLock)
            {
                _bundledFontsLoaded = false;
                _bundledByStem = null;
                _bundledByFamily = null;
                _resolvedFontSourceCache.Clear();
            }
            try
            {
                if (!string.IsNullOrWhiteSpace(_fontDir))
                {
                    Environment.SetEnvironmentVariable("MASON_FONT_DIR", _fontDir);
                }
            }
            catch { }
        }

        private sealed class BatchFontEntry
        {
            public string FileSource;
            public int Weight;
            public bool IsItalic;
        }

        private static readonly object BundledFontLock = new object();
        private static bool _bundledFontsLoaded;
        private static Dictionary<string, BatchFontEntry> _bundledByStem;
        private static Dictionary<string, List<BatchFontEntry>> _bundledByFamily;
        private static readonly Dictionary<string, string> _resolvedFontSourceCache =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        private string RewriteCssFontFamilyIfBundled(uint nodeId, string cssBlock)
        {
            int idxFont = cssBlock.IndexOf("font-", StringComparison.OrdinalIgnoreCase);
            if (idxFont < 0) return cssBlock;

            int weight = 400;
            bool italic = false;
            BatchNodeMeta meta = null;
            if (_nodes.TryGetValue(nodeId, out meta))
            {
                weight = meta.FontWeight;
                italic = meta.FontItalic;
            }

            // First pass: capture font-weight / font-style updates in this block
            string[] decls = cssBlock.Split(';');
            bool hasFontFamily = false;
            for (int i = 0; i < decls.Length; i++)
            {
                string d = decls[i];
                int colon = d.IndexOf(':');
                if (colon <= 0) continue;
                string prop = d.Substring(0, colon).Trim();
                string val = d.Substring(colon + 1).Trim();
                if (string.Equals(prop, "font-weight", StringComparison.OrdinalIgnoreCase))
                {
                    weight = ParseCssFontWeight(val, weight);
                    if (meta != null) meta.FontWeight = weight;
                }
                else if (string.Equals(prop, "font-style", StringComparison.OrdinalIgnoreCase))
                {
                    italic = val.StartsWith("italic", StringComparison.OrdinalIgnoreCase) ||
                             val.StartsWith("oblique", StringComparison.OrdinalIgnoreCase);
                    if (meta != null) meta.FontItalic = italic;
                }
                else if (string.Equals(prop, "font-family", StringComparison.OrdinalIgnoreCase))
                {
                    hasFontFamily = true;
                }
            }

            if (!hasFontFamily)
            {
                // If font-weight or font-style changed on a node with a bundled font, re-emit resolved font-family
                if (meta != null && !string.IsNullOrWhiteSpace(meta.FontFamily))
                {
                    string reResolved = ResolveBundledFontSource(meta.FontFamily, weight, italic);
                    if (!string.Equals(reResolved, meta.FontFamily, StringComparison.Ordinal))
                    {
                        return cssBlock.EndsWith(";", StringComparison.Ordinal)
                            ? cssBlock + "font-family:" + reResolved + ";"
                            : cssBlock + ";font-family:" + reResolved + ";";
                    }
                }
                return cssBlock;
            }

            var sb = new StringBuilder(cssBlock.Length + 64);
            for (int i = 0; i < decls.Length; i++)
            {
                string d = decls[i];
                if (string.IsNullOrWhiteSpace(d)) continue;
                int colon = d.IndexOf(':');
                if (colon > 0)
                {
                    string prop = d.Substring(0, colon).Trim();
                    if (string.Equals(prop, "font-family", StringComparison.OrdinalIgnoreCase))
                    {
                        string rawFamily = d.Substring(colon + 1).Trim();
                        if (meta != null) meta.FontFamily = rawFamily;
                        string resolved = ResolveBundledFontSource(rawFamily, weight, italic);
                        sb.Append("font-family:").Append(resolved).Append(';');
                        continue;
                    }
                }
                sb.Append(d).Append(';');
            }
            return sb.ToString();
        }

        private static int ParseCssFontWeight(string val, int fallback)
        {
            if (string.IsNullOrWhiteSpace(val)) return fallback;
            string s = val.Trim().ToLowerInvariant();
            if (s == "bold" || s == "bolder") return 700;
            if (s == "normal") return 400;
            if (s == "lighter" || s == "light") return 300;
            if (int.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out int n) && n >= 100 && n <= 1000)
            {
                return n;
            }
            return fallback;
        }

        private string ResolveBundledFontSource(string rawCssFamily, int requestedWeight, bool requestedItalic)
        {
            if (string.IsNullOrWhiteSpace(rawCssFamily)) return rawCssFamily ?? string.Empty;
            int normWeight = requestedWeight >= 100 && requestedWeight <= 950 ? requestedWeight : 400;
            string cacheKey = string.Concat(normWeight.ToString(CultureInfo.InvariantCulture), ":", requestedItalic ? "1:" : "0:", rawCssFamily);

            lock (BundledFontLock)
            {
                if (_resolvedFontSourceCache.TryGetValue(cacheKey, out string cached)) return cached;
                EnsureBundledFontsIndexedLocked();

                string[] parts = rawCssFamily.Split(',');
                var resolved = new List<string>(parts.Length);
                for (int i = 0; i < parts.Length; i++)
                {
                    string name = parts[i].Trim().Trim('\'', '"');
                    if (string.IsNullOrEmpty(name)) continue;
                    if (name.IndexOf(':') >= 0)
                    {
                        resolved.Add(name);
                        continue;
                    }

                    string lower = name.ToLowerInvariant();
                    if (lower == "sans-serif" || lower == "system-ui" || lower == "-apple-system")
                    {
                        resolved.Add("Segoe UI");
                        continue;
                    }
                    if (lower == "monospace" || lower == "ui-monospace")
                    {
                        resolved.Add("Cascadia Mono");
                        continue;
                    }
                    if (lower == "serif")
                    {
                        resolved.Add("Georgia");
                        continue;
                    }

                    string norm = NormalizeFontKey(name);
                    if (_bundledByStem != null && _bundledByStem.TryGetValue(norm, out var stemEntry))
                    {
                        resolved.Add(stemEntry.FileSource);
                        continue;
                    }
                    if (_bundledByFamily != null && _bundledByFamily.TryGetValue(norm, out var list) && list.Count > 0)
                    {
                        BatchFontEntry best = PickBestBatchFont(list, normWeight, requestedItalic);
                        if (best != null)
                        {
                            resolved.Add(best.FileSource);
                            continue;
                        }
                    }
                    resolved.Add(name);
                }

                string result = resolved.Count > 0 ? string.Join(", ", resolved) : rawCssFamily;
                _resolvedFontSourceCache[cacheKey] = result;
                return result;
            }
        }

        private static BatchFontEntry PickBestBatchFont(List<BatchFontEntry> entries, int requestedWeight, bool requestedItalic)
        {
            BatchFontEntry best = null;
            int bestScore = int.MaxValue;
            for (int i = 0; i < entries.Count; i++)
            {
                var e = entries[i];
                int score = (e.IsItalic == requestedItalic ? 0 : 10000) +
                            Math.Abs(e.Weight - requestedWeight) * 10 +
                            Math.Abs(e.Weight - 400) / 100;
                if (score < bestScore)
                {
                    bestScore = score;
                    best = e;
                }
            }
            return best;
        }

        private void EnsureBundledFontsIndexedLocked()
        {
            if (_bundledFontsLoaded) return;
            _bundledFontsLoaded = true;
            _bundledByStem = new Dictionary<string, BatchFontEntry>(StringComparer.OrdinalIgnoreCase);
            _bundledByFamily = new Dictionary<string, List<BatchFontEntry>>(StringComparer.OrdinalIgnoreCase);

            string baseDir = AppContext.BaseDirectory ?? string.Empty;
            var dirs = new List<string>
            {
                Path.Combine(baseDir, "app", "fonts"),
                Path.Combine(baseDir, "app", "assets", "fonts"),
                Path.Combine(baseDir, "fonts"),
                Path.Combine(baseDir, "assets", "fonts"),
                Path.Combine(baseDir, "Assets", "Fonts"),
            };
            if (!string.IsNullOrWhiteSpace(_fontDir))
            {
                dirs.Insert(0, _fontDir);
            }

            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (string dir in dirs)
            {
                if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) continue;
                string[] files;
                try { files = Directory.GetFiles(dir, "*.*", SearchOption.TopDirectoryOnly); }
                catch { continue; }

                foreach (string file in files)
                {
                    string fullPath = Path.GetFullPath(file);
                    if (!seen.Add(fullPath)) continue;
                    string ext = Path.GetExtension(fullPath);
                    if (!string.Equals(ext, ".ttf", StringComparison.OrdinalIgnoreCase) &&
                        !string.Equals(ext, ".otf", StringComparison.OrdinalIgnoreCase)) continue;

                    string stem = Path.GetFileNameWithoutExtension(fullPath);
                    TryReadTtfNames(fullPath, stem, out string fam16, out string fam1, out int weight, out bool isItalic);
                    string chosen = !string.IsNullOrWhiteSpace(fam16) ? fam16 : (!string.IsNullOrWhiteSpace(fam1) ? fam1 : stem);
                    var entry = new BatchFontEntry
                    {
                        FileSource = fullPath + "#" + chosen,
                        Weight = weight,
                        IsItalic = isItalic,
                    };
                    string stemKey = NormalizeFontKey(stem);
                    if (!string.IsNullOrEmpty(stemKey) && !_bundledByStem.ContainsKey(stemKey))
                    {
                        _bundledByStem[stemKey] = entry;
                    }
                    AddBundledFontFamilyLocked(fam16, entry);
                    AddBundledFontFamilyLocked(fam1, entry);
                }
            }
        }

        private static void AddBundledFontFamilyLocked(string fam, BatchFontEntry entry)
        {
            if (string.IsNullOrWhiteSpace(fam)) return;
            string key = NormalizeFontKey(fam);
            if (string.IsNullOrEmpty(key)) return;
            if (!_bundledByFamily.TryGetValue(key, out var list))
            {
                list = new List<BatchFontEntry>();
                _bundledByFamily[key] = list;
            }
            if (!list.Contains(entry)) list.Add(entry);
        }

        private static string NormalizeFontKey(string name)
        {
            var sb = new StringBuilder(name.Length);
            for (int i = 0; i < name.Length; i++)
            {
                char c = name[i];
                if (char.IsLetterOrDigit(c)) sb.Append(char.ToLowerInvariant(c));
            }
            return sb.ToString();
        }

        private static ushort ReadU16BE(byte[] d, int o) => (ushort)((d[o] << 8) | d[o + 1]);
        private static uint ReadU32BE(byte[] d, int o) => ((uint)d[o] << 24) | ((uint)d[o + 1] << 16) | ((uint)d[o + 2] << 8) | d[o + 3];

        private static void TryReadTtfNames(string path, string stem, out string fam16, out string fam1, out int weight, out bool isItalic)
        {
            fam16 = null;
            fam1 = null;
            weight = 0;
            isItalic = false;
            try
            {
                byte[] data = File.ReadAllBytes(path);
                if (data.Length >= 12)
                {
                    int numTables = ReadU16BE(data, 4);
                    int nameOff = -1, os2Off = -1, os2Len = 0;
                    for (int i = 0; i < numTables; i++)
                    {
                        int e = 12 + i * 16;
                        if (e + 16 > data.Length) break;
                        if (data[e] == 'n' && data[e + 1] == 'a' && data[e + 2] == 'm' && data[e + 3] == 'e')
                            nameOff = (int)ReadU32BE(data, e + 8);
                        else if (data[e] == 'O' && data[e + 1] == 'S' && data[e + 2] == '/' && data[e + 3] == '2')
                        {
                            os2Off = (int)ReadU32BE(data, e + 8);
                            os2Len = (int)ReadU32BE(data, e + 12);
                        }
                    }
                    if (nameOff >= 0 && nameOff + 6 <= data.Length)
                    {
                        int count = ReadU16BE(data, nameOff + 2);
                        int strStore = nameOff + ReadU16BE(data, nameOff + 4);
                        for (int i = 0; i < count; i++)
                        {
                            int r = nameOff + 6 + i * 12;
                            if (r + 12 > data.Length) break;
                            int plat = ReadU16BE(data, r);
                            int nid = ReadU16BE(data, r + 6);
                            if (nid != 1 && nid != 16) continue;
                            int sLen = ReadU16BE(data, r + 8);
                            int sOff = strStore + ReadU16BE(data, r + 10);
                            if (sOff < 0 || sOff + sLen > data.Length || sLen == 0) continue;
                            string decoded = (plat == 3 || plat == 0)
                                ? Encoding.BigEndianUnicode.GetString(data, sOff, sLen)
                                : (plat == 1 ? Encoding.ASCII.GetString(data, sOff, sLen) : null);
                            if (!string.IsNullOrWhiteSpace(decoded))
                            {
                                if (nid == 16 && fam16 == null) fam16 = decoded.Trim();
                                else if (nid == 1 && fam1 == null) fam1 = decoded.Trim();
                            }
                        }
                    }
                    if (os2Off >= 0 && os2Len >= 64 && os2Off + 64 <= data.Length)
                    {
                        int w = ReadU16BE(data, os2Off + 4);
                        if (w >= 1 && w <= 1000) weight = w;
                        ushort fs = ReadU16BE(data, os2Off + 62);
                        isItalic = (fs & 0x0001) != 0 || (fs & 0x0200) != 0;
                    }
                }
            }
            catch { }

            if (weight == 0)
            {
                string low = (stem ?? string.Empty).ToLowerInvariant();
                if (low.Contains("900") || low.Contains("black") || low.Contains("solid")) weight = 900;
                else if (low.Contains("bold") || low.Contains("700")) weight = 700;
                else if (low.Contains("semi") || low.Contains("600")) weight = 600;
                else if (low.Contains("medium") || low.Contains("500")) weight = 500;
                else if (low.Contains("light") || low.Contains("300")) weight = 300;
                else weight = 400;
            }
            if (!isItalic && !string.IsNullOrEmpty(stem))
            {
                string low = stem.ToLowerInvariant();
                isItalic = low.Contains("italic") || low.Contains("oblique");
            }
        }

        private static uint TranslateV2EventMaskToBatch(int v2Mask)
        {
            uint m = 0;
            if ((v2Mask & EventTap) != 0) m |= NsMasonBatchNative.BatchEventTapClick;
            if ((v2Mask & (EventPointer | EventPointerMove | EventContextMenu)) != 0)
                m |= NsMasonBatchNative.BatchEventPointer;
            if ((v2Mask & EventHover) != 0) m |= NsMasonBatchNative.BatchEventHover;
            if ((v2Mask & EventInput) != 0) m |= NsMasonBatchNative.BatchEventInputChange | NsMasonBatchNative.BatchEventKey;
            if ((v2Mask & EventFocus) != 0) m |= NsMasonBatchNative.BatchEventFocusBlur;
            if ((v2Mask & (EventScroll | EventWheel)) != 0)
                m |= NsMasonBatchNative.BatchEventScroll;
            if ((v2Mask & EventLayout) != 0) m |= NsMasonBatchNative.BatchEventLayout;
            return m;
        }

        // =====================================================================
        // Zero-Focus-Steal, Zero-Cursor-Touch In-Process Self-Test Helpers
        // =====================================================================

        private string DumpTreeJsonInternal()
        {
            FlushBatchInternal();
            var ids = new List<uint>(_nodes.Keys);
            ids.Sort();

            var rectBuf = new float[4];
            var sb = new StringBuilder(Math.Max(256, ids.Count * 160));
            sb.Append('[');
            for (int i = 0; i < ids.Count; i++)
            {
                if (i > 0) sb.Append(',');
                uint id = ids[i];
                var meta = _nodes[id];
                rectBuf[0] = rectBuf[1] = rectBuf[2] = rectBuf[3] = 0f;
                if (_ctx != IntPtr.Zero)
                {
                    NsMasonBatchNative.mason_win_batch_get_rect(_ctx, id, rectBuf);
                }

                double actualW = 0, actualH = 0, opacity = 1.0, clipW = -1.0, clipH = -1.0;
                bool visible = true;
                UIElement ui = GetNativeElementInternal((int)id);
                if (ui != null)
                {
                    opacity = ui.Opacity;
                    visible = ui.Visibility == Visibility.Visible;
                    if (ui.Clip != null)
                    {
                        clipW = ui.Clip.Rect.Width;
                        clipH = ui.Clip.Rect.Height;
                    }
                    if (ui is FrameworkElement fe)
                    {
                        actualW = double.IsFinite(fe.ActualWidth) && fe.ActualWidth > 0 ? fe.ActualWidth : 0;
                        actualH = double.IsFinite(fe.ActualHeight) && fe.ActualHeight > 0 ? fe.ActualHeight : 0;
                    }
                }

                int reportedMask = meta.V2EventMask != 0 ? meta.V2EventMask : (int)meta.EventMask;
                sb.AppendFormat(
                    CultureInfo.InvariantCulture,
                    "{{\"nodeId\":{0},\"opcode\":{1},\"kind\":{2},\"parentId\":{3},\"x\":{4:G},\"y\":{5:G},\"width\":{6:G},\"height\":{7:G},\"actualWidth\":{8:G},\"actualHeight\":{9:G},\"clipW\":{10:G},\"clipH\":{11:G},\"text\":\"{12}\",\"fontFamily\":\"{13}\",\"opacity\":{14:G},\"visible\":{15},\"eventMask\":{16}}}",
                    meta.Id,
                    meta.Opcode,
                    meta.Kind,
                    meta.ParentId,
                    rectBuf[0],
                    rectBuf[1],
                    rectBuf[2],
                    rectBuf[3],
                    actualW,
                    actualH,
                    clipW,
                    clipH,
                    EscapeJsonString(meta.Text),
                    EscapeJsonString(meta.FontFamily),
                    opacity,
                    visible ? "true" : "false",
                    reportedMask);
            }
            sb.Append(']');
            return sb.ToString();
        }

        private bool SimulateEventInternal(int nodeId, string eventType, string payloadJson)
        {
            if (nodeId <= 0 || string.IsNullOrEmpty(eventType)) return false;
            FlushBatchInternal();
            uint id = (uint)nodeId;
            if (!_nodes.ContainsKey(id)) return false;

            string payload = string.IsNullOrEmpty(payloadJson) ? "{}" : payloadJson;
            UIElement ui = GetNativeElementInternal(nodeId);
            Action dispatch = () => EmitEvent(nodeId, eventType, payload);
            var dq = ui?.DispatcherQueue;
            if (dq != null && !dq.HasThreadAccess)
            {
                return dq.TryEnqueue(() => dispatch());
            }
            dispatch();
            return true;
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

            var dq = _uiDispatcherQueue ?? DispatcherQueue.GetForCurrentThread();
            if (dq != null && !dq.HasThreadAccess)
            {
                var tcs = new TaskCompletionSource<string>();
                if (dq.TryEnqueue(async () =>
                {
                    try
                    {
                        FlushBatchInternal();
                        UIElement rootEl = FindCaptureRootElementOnUiThread();
                        if (rootEl != null)
                        {
                            string saved = await CaptureElementPngAsyncInternal(rootEl, fullPath);
                            if (!string.IsNullOrEmpty(saved))
                            {
                                tcs.TrySetResult(saved);
                                return;
                            }
                        }
                        if (TryCaptureCurrentThreadWindowPng(fullPath))
                        {
                            tcs.TrySetResult(fullPath);
                            return;
                        }
                        tcs.TrySetResult(string.Empty);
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

            if (dq == null || dq.HasThreadAccess)
            {
                FlushBatchInternal();
                if (TryCaptureCurrentThreadWindowPng(fullPath))
                {
                    return fullPath;
                }
                UIElement rootEl = FindCaptureRootElementOnUiThread();
                if (rootEl != null && dq != null && dq.HasThreadAccess)
                {
                    _ = CaptureElementPngAsyncInternal(rootEl, fullPath);
                    return fullPath;
                }
            }

            return string.Empty;
        }

        private UIElement FindCaptureRootElementOnUiThread()
        {
            UIElement rootEl = _rootNodeId != 0 ? GetNativeElementInternal((int)_rootNodeId) : null;
            if (rootEl == null)
            {
                foreach (var meta in _nodes.Values)
                {
                    if (meta.ParentId == 0)
                    {
                        rootEl = GetNativeElementInternal((int)meta.Id);
                        if (rootEl != null) break;
                    }
                }
            }
            return rootEl;
        }

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        private struct Win32Rect { public int Left, Top, Right, Bottom; }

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
                    biHeight = -height,
                    biPlanes = 1,
                    biBitCount = 32,
                    biCompression = 0,
                };

                hBitmap = CreateDIBSection(memDc, ref bmi, 0, out IntPtr bitsPtr, IntPtr.Zero, 0);
                if (hBitmap == IntPtr.Zero || bitsPtr == IntPtr.Zero) return false;

                prevObj = SelectObject(memDc, hBitmap);
                if (!PrintWindow(bestHwnd, memDc, PwRenderFullContent)) return false;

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
                for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
                table[n] = c;
            }
            return table;
        }

        private static void WriteBgraToPngFile(string fullPath, byte[] bgra, int width, int height)
        {
            using var fs = new FileStream(fullPath, FileMode.Create, FileAccess.Write, FileShare.Read);
            fs.Write(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }, 0, 8);

            var ihdr = new byte[13];
            WriteU32BE(ihdr, 0, (uint)width);
            WriteU32BE(ihdr, 4, (uint)height);
            ihdr[8] = 8;
            ihdr[9] = 6;
            WritePngChunk(fs, "IHDR", ihdr);

            byte[] idatBytes;
            using (var ms = new MemoryStream())
            {
                using (var z = new ZLibStream(ms, CompressionLevel.Fastest, leaveOpen: true))
                {
                    int rowBytes = 1 + width * 4;
                    var row = new byte[rowBytes];
                    row[0] = 0;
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
