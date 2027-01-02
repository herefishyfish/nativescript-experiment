#nullable disable
// NativeScript Mason Modular — Native WinUI 3 Batch Backend (.NET 10 / Microsoft.WindowsAppSDK 1.6)
//
// Calls modular `NativeScript.Mason.dll` directly via P/Invoke C ABI (`mason_win_batch_*`)
// implementing `MASON_BATCH_PROTOCOL v1` (`0x4D424154`, "MBAT") with ZERO `.winmd` projection
// overhead on hot paths.
//
// Exposed to JS via `@nativescript/windows` DotNetBridge as:
//   globalThis.NativeScript.Experiment.Mason.NsMasonBatchWinUIBackend

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Input;

namespace NativeScript.Experiment.Mason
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

        // Node kinds (MasonBatchNodeKind v1)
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

        // Node flags (MasonBatchNodeFlag v1)
        internal const ushort NodeFlagNone = 0;
        internal const ushort NodeFlagIsAnonymous = 1 << 0;

        // Scroll flags & extra (MasonBatchScrollFlag / MasonBatchScrollExtra v1)
        internal const uint ScrollFlagNone = 0;
        internal const uint ScrollFlagX = 1u << 0;
        internal const uint ScrollFlagY = 1u << 1;
        internal const uint ScrollFlagShowIndicator = 1u << 2;
        internal const ushort ScrollExtraNone = 0;
        internal const ushort ScrollExtraApplyScrollTo = 1 << 0;
        internal const ushort ScrollExtraAnimated = 1 << 1;

        // Input prop IDs (MasonBatchInputProp v1)
        internal const ushort InputPropValue = 1;
        internal const ushort InputPropPlaceholder = 2;
        internal const ushort InputPropDisabled = 3;
        internal const ushort InputPropReadonly = 4;
        internal const ushort InputPropSecure = 5;
        internal const ushort InputPropMultiline = 6;
        internal const ushort InputPropMaxLength = 7;
        internal const ushort InputPropChecked = 8;
        internal const ushort InputPropFocus = 9;

        // Batch event mask bits (MasonBatchEventMask / MasonBatchEventBit v1)
        internal const uint BatchEventNone = 0;
        internal const uint BatchEventTapClick = 1u << 0;
        internal const uint BatchEventPointer = 1u << 1;
        internal const uint BatchEventHover = 1u << 2;
        internal const uint BatchEventInputChange = 1u << 3;
        internal const uint BatchEventFocusBlur = 1u << 4;
        internal const uint BatchEventScroll = 1u << 5;
        internal const uint BatchEventLayout = 1u << 6;
        internal const uint BatchEventKey = 1u << 7;

        // Pseudo-state bitmask (MasonBatchPseudoState v1)
        internal const ushort PseudoNone = 0;
        internal const ushort PseudoHover = 1 << 0;
        internal const ushort PseudoActive = 1 << 1;
        internal const ushort PseudoFocus = 1 << 2;
        internal const ushort PseudoFocusWithin = 1 << 3;
        internal const ushort PseudoFocusVisible = 1 << 4;
        internal const ushort PseudoEnabled = 1 << 5;
        internal const ushort PseudoDisabled = 1 << 6;
        internal const ushort PseudoChecked = 1 << 7;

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

        private readonly BatchBufferWriter _writer = new BatchBufferWriter();
        private readonly Dictionary<uint, BatchNodeMeta> _nodes = new Dictionary<uint, BatchNodeMeta>();
        private readonly NsMasonFontResolver _fontResolver;
        private readonly NsMasonNodeController _nodeController;
        private int _flushScheduled;
        private DispatcherQueue _uiDispatcherQueue;
        private Action<int, string, string> _eventCallback;

        private readonly Dictionary<int, Microsoft.UI.Xaml.Input.Pointer> _activePointers =
            new Dictionary<int, Microsoft.UI.Xaml.Input.Pointer>();
        private readonly Dictionary<uint, UIElement> _pointerHookedElements = new Dictionary<uint, UIElement>();
        private readonly HashSet<uint> _pointerPressedHookedNodes = new HashSet<uint>();
        private readonly HashSet<uint> _pointerReleaseHookedNodes = new HashSet<uint>();
        private readonly HashSet<uint> _pendingPointerReleaseHooks = new HashSet<uint>();
        private readonly PointerEventHandler _onPointerCaptureTrackPressed;
        private readonly PointerEventHandler _onPointerCaptureTrackEnded;

        public NsMasonBatchWinUIBackend()
        {
            _onPointerCaptureTrackPressed = OnTrackedPointerPressed;
            _onPointerCaptureTrackEnded = OnTrackedPointerEnded;
            _uiDispatcherQueue = DispatcherQueue.GetForCurrentThread();
            _fontResolver = new NsMasonFontResolver(_nodes);
            _nodeController = new NsMasonNodeController(this, _writer, _nodes, _fontResolver);
        }

        internal void CaptureUiDispatcher()
        {
            if (_uiDispatcherQueue == null)
            {
                _uiDispatcherQueue = DispatcherQueue.GetForCurrentThread();
            }
        }

        internal void ResetFlushScheduled()
            => Interlocked.Exchange(ref _flushScheduled, 0);

        private static bool IsExpectedWinUIException(Exception ex)
            => ex is COMException || ex is InvalidOperationException || ex is ArgumentException || ex is UnauthorizedAccessException;

        internal void EmitEvent(int nodeId, string eventType, string payloadJson)
        {
            string normalizedType = string.Equals(eventType, "layout", StringComparison.Ordinal)
                ? "layoutChanged"
                : eventType;
            try
            {
                _eventCallback?.Invoke(nodeId, normalizedType, payloadJson ?? "{}");
            }
            catch (Exception ex) when (IsExpectedWinUIException(ex))
            {
                Debug.WriteLine($"[NsMasonBatchWinUI] Event callback failed (node={nodeId}, type={normalizedType}): {ex.Message}");
            }
            try
            {
                NodeEvent?.Invoke(this, $"{nodeId}|{normalizedType}|{payloadJson ?? "{}"}");
            }
            catch (Exception ex) when (IsExpectedWinUIException(ex))
            {
                Debug.WriteLine($"[NsMasonBatchWinUI] NodeEvent handler failed (node={nodeId}, type={normalizedType}): {ex.Message}");
            }
        }

        internal void ScheduleOrFlush()
        {
            if (AutoFlush)
            {
                _nodeController.FlushBatch();
                return;
            }
            var currentDq = DispatcherQueue.GetForCurrentThread();
            if (currentDq != null && _uiDispatcherQueue == null)
            {
                _uiDispatcherQueue = currentDq;
            }
            var dq = currentDq ?? _uiDispatcherQueue;
            if (dq == null) return;
            if (Interlocked.CompareExchange(ref _flushScheduled, 1, 0) != 0) return;
            if (!dq.TryEnqueue(DispatcherQueuePriority.High, () =>
            {
                Interlocked.Exchange(ref _flushScheduled, 0);
                _nodeController.FlushBatch();
            }))
            {
                Interlocked.Exchange(ref _flushScheduled, 0);
            }
        }

        public void Dispose()
        {
            ClearAllPointerCaptureTracking();
            ResetFlushScheduled();
            _nodeController.Dispose();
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
                return "{\"backend\":\"modular\",\"dll\":\"NativeScript.Mason.dll\",\"initialized\":false,\"protocolVersion\":0,\"batchExecCalls\":0,\"batchCommandsExecuted\":0,\"liveNodes\":0,\"totalExecMs\":0,\"lastExecMs\":0,\"maxExecMs\":0,\"p95ExecMs\":0,\"rewriteCount\":0}";
            }
            var inst = _instance;
            var ctrl = inst._nodeController;
            uint ver = NsMasonBatchNative.mason_win_batch_version();
            double p95 = ctrl.ComputeP95ExecMs();
            return string.Create(
                CultureInfo.InvariantCulture,
                $"{{\"backend\":\"modular\",\"dll\":\"NativeScript.Mason.dll\",\"initialized\":true,\"protocolVersion\":{ver},\"batchExecCalls\":{ctrl.BatchExecCalls},\"batchCommandsExecuted\":{ctrl.BatchCommandsExecuted},\"liveNodes\":{inst._nodes.Count},\"totalExecMs\":{ctrl.TotalExecMs:F3},\"lastExecMs\":{ctrl.LastExecMs:F3},\"maxExecMs\":{ctrl.MaxExecMs:F3},\"p95ExecMs\":{p95:F3},\"rewriteCount\":{ctrl.RewriteCount}}}");
        }

        public static void SetViewportBasis(double width, double height, double baseFontSize, double deviceScale)
            => Instance._nodeController.SetViewportBasis(width, height, baseFontSize, deviceScale);

        public static int ExecBatch(byte[] cmdBytes, byte[] strBytes)
            => Instance._nodeController.ExecBatch(cmdBytes, cmdBytes?.Length ?? 0, strBytes, strBytes?.Length ?? 0);

        public static int ExecBatch(byte[] cmdBytes, int cmdLen, byte[] strBytes, int strLen)
            => Instance._nodeController.ExecBatch(cmdBytes, cmdLen, strBytes, strLen);

        public static int ExecBatchSlice(byte[] cmdBytes, int cmdLen, byte[] strBytes, int strLen)
            => Instance._nodeController.ExecBatch(cmdBytes, cmdLen, strBytes, strLen);

        public static int FlushBatch() => Instance._nodeController.FlushBatch();

        public static void Reset() => Instance._nodeController.Reset();

        public static int AdoptForeignElement(object nativeElement) => Instance._nodeController.CreateForeign(nativeElement);

        public static void SetRoot(int nodeId) => Instance._nodeController.SetRoot(nodeId);

        public static void SetInputProp(int nodeId, int propId, int intVal = 0, string strVal = null)
        {
            if (propId < 0 || propId > ushort.MaxValue)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(propId),
                    propId,
                    $"MasonBatch OP_SET_INPUT_PROP propId {propId} out of uint16 range [0..65535].");
            }
            if (intVal < 0 || intVal > ushort.MaxValue)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(intVal),
                    intVal,
                    $"MasonBatch OP_SET_INPUT_PROP intVal {intVal} out of uint16 range [0..65535].");
            }
            Instance._nodeController.SetInputProp(nodeId, (ushort)propId, (ushort)intVal, strVal);
        }

        public static void SetEventCallback(Action<int, string, string> callback)
            => Instance._eventCallback = callback;

        public static void SetAria(int nodeId, int propId, string value)
        {
            if (propId < NsMasonBatchNative.AriaLabel || propId > NsMasonBatchNative.AriaValueText)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(propId),
                    propId,
                    $"MasonBatch OP_SET_ARIA propId {propId} out of valid range [{NsMasonBatchNative.AriaLabel}..{NsMasonBatchNative.AriaValueText}].");
            }
            Instance._nodeController.SetAria(nodeId, (ushort)propId, value ?? string.Empty);
        }

        public static float[] GetRect(int nodeId) => Instance._nodeController.GetRect(nodeId);

        public static string GetBoundingRectJson(int nodeId)
            => Instance._nodeController.GetBoundingRectJson(nodeId);

        public static float[] GetScrollOffset(int nodeId) => Instance._nodeController.GetScrollOffset(nodeId);

        public static string GetScrollOffsetJson(int nodeId)
        {
            float[] s = Instance._nodeController.GetScrollOffset(nodeId);
            return string.Create(CultureInfo.InvariantCulture, $"{{\"x\":{s[0]:G},\"y\":{s[1]:G}}}");
        }

        public static UIElement GetNativeElement(int nodeId) => Instance._nodeController.GetNativeElement(nodeId);

        public static object GetNativeView(int nodeId) => Instance._nodeController.GetNativeElement(nodeId);

        public static bool SetPointerCapture(int nodeId, int pointerId)
            => Instance.SetPointerCaptureInternal(nodeId, pointerId);

        public static void ReleasePointerCapture(int nodeId, int pointerId)
            => Instance.ReleasePointerCaptureInternal(nodeId, pointerId);

        public static void SetFontDir(string fontDir) => Instance._fontResolver.SetFontDir(fontDir);

        public static string GetFontDir() => Instance._fontResolver.FontDir;

        public static string DumpTreeJson()
            => NsMasonDiagnosticsHelper.DumpTreeJson(Instance._nodeController, Instance._nodes);

        public static bool SimulateEvent(int nodeId, string eventType, string payloadJson)
            => Instance._nodeController.SimulateEvent(nodeId, eventType, payloadJson);

        public static Task<string> CaptureElementPngAsync(UIElement element, string pngPath)
            => NsMasonDiagnosticsHelper.CaptureElementPngAsync(element, pngPath);

        public static string CaptureRootPng(string pngPath)
            => NsMasonDiagnosticsHelper.CaptureRootPng(
                Instance._nodeController,
                Instance._nodes,
                Instance._uiDispatcherQueue,
                pngPath);

        // =====================================================================
        // WinUI 3 Event Mask & Pointer Capture Tracking
        // =====================================================================

        internal bool NeedsPointerPressedHook(uint nodeId)
            => !_pointerPressedHookedNodes.Contains(nodeId);

        internal void QueuePointerReleaseHookIfNeeded(uint nodeId)
        {
            if (!_pointerReleaseHookedNodes.Contains(nodeId))
            {
                _pendingPointerReleaseHooks.Add(nodeId);
            }
        }

        internal void QueuePointerReleaseHook(uint nodeId)
            => _pendingPointerReleaseHooks.Add(nodeId);

        private void OnTrackedPointerPressed(object sender, PointerRoutedEventArgs e)
        {
            if (e?.Pointer == null) return;
            _activePointers[(int)e.Pointer.PointerId] = e.Pointer;
        }

        private void OnTrackedPointerEnded(object sender, PointerRoutedEventArgs e)
        {
            if (e?.Pointer == null) return;
            _activePointers.Remove((int)e.Pointer.PointerId);
        }

        internal void AttachPointerPressedTracking(uint id)
        {
            if (id == 0 || _pointerPressedHookedNodes.Contains(id)) return;
            UIElement el = _nodeController.GetNativeElement((int)id);
            if (el == null) return;
            try
            {
                el.AddHandler(UIElement.PointerPressedEvent, _onPointerCaptureTrackPressed, true);
                _pointerPressedHookedNodes.Add(id);
                _pointerHookedElements[id] = el;
            }
            catch (Exception ex) when (IsExpectedWinUIException(ex))
            {
                Debug.WriteLine($"[NsMasonBatchWinUI] AttachPointerPressedTracking failed (node={id}): {ex.Message}");
            }
        }

        internal void SyncPendingPointerCaptureHooks()
        {
            if (_pendingPointerReleaseHooks.Count == 0 || !_nodeController.HasContext) return;
            var ids = new List<uint>(_pendingPointerReleaseHooks);
            _pendingPointerReleaseHooks.Clear();
            foreach (uint id in ids)
            {
                if (id == 0) continue;
                if (id != _nodeController.RootNodeId && !_nodes.ContainsKey(id)) continue;
                UIElement el = _nodeController.GetNativeElement((int)id);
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
                    catch (Exception ex) when (IsExpectedWinUIException(ex))
                    {
                        Debug.WriteLine($"[NsMasonBatchWinUI] SyncPendingPointerCaptureHooks press handler failed (node={id}): {ex.Message}");
                    }
                }

                if (!_pointerReleaseHookedNodes.Contains(id))
                {
                    try
                    {
                        el.AddHandler(UIElement.PointerReleasedEvent, _onPointerCaptureTrackEnded, true);
                        el.AddHandler(UIElement.PointerCanceledEvent, _onPointerCaptureTrackEnded, true);
                        el.AddHandler(UIElement.PointerCaptureLostEvent, _onPointerCaptureTrackEnded, true);
                        _pointerReleaseHookedNodes.Add(id);
                        _pointerHookedElements[id] = el;
                    }
                    catch (Exception ex) when (IsExpectedWinUIException(ex))
                    {
                        Debug.WriteLine($"[NsMasonBatchWinUI] SyncPendingPointerCaptureHooks release handlers failed (node={id}): {ex.Message}");
                    }
                }
            }
        }

        private void RemovePointerCaptureHandlers(uint id, UIElement el, bool removePressed, bool removeRelease)
        {
            if (el == null) return;
            try
            {
                if (removePressed)
                {
                    el.RemoveHandler(UIElement.PointerPressedEvent, _onPointerCaptureTrackPressed);
                }
                if (removeRelease)
                {
                    el.RemoveHandler(UIElement.PointerReleasedEvent, _onPointerCaptureTrackEnded);
                    el.RemoveHandler(UIElement.PointerCanceledEvent, _onPointerCaptureTrackEnded);
                    el.RemoveHandler(UIElement.PointerCaptureLostEvent, _onPointerCaptureTrackEnded);
                }
            }
            catch (Exception ex) when (IsExpectedWinUIException(ex))
            {
                Debug.WriteLine($"[NsMasonBatchWinUI] RemovePointerCaptureHandlers failed (node={id}): {ex.Message}");
            }
        }

        internal void UnhookPointerCaptureTracking(uint id)
        {
            _pendingPointerReleaseHooks.Remove(id);
            bool hadPressed = _pointerPressedHookedNodes.Remove(id);
            bool hadRelease = _pointerReleaseHookedNodes.Remove(id);
            if (_pointerHookedElements.TryGetValue(id, out var el))
            {
                _pointerHookedElements.Remove(id);
                RemovePointerCaptureHandlers(id, el, hadPressed, hadRelease);
            }
        }

        internal void ClearAllPointerCaptureTracking()
        {
            foreach (var kvp in _pointerHookedElements)
            {
                RemovePointerCaptureHandlers(
                    kvp.Key,
                    kvp.Value,
                    _pointerPressedHookedNodes.Contains(kvp.Key),
                    _pointerReleaseHookedNodes.Contains(kvp.Key));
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
            UIElement el = _nodeController.GetNativeElement(nodeId);
            if (el == null) return false;
            try
            {
                return el.CapturePointer(pointer);
            }
            catch (Exception ex) when (IsExpectedWinUIException(ex))
            {
                Debug.WriteLine($"[NsMasonBatchWinUI] SetPointerCapture failed (node={nodeId}, pointer={pointerId}): {ex.Message}");
                return false;
            }
        }

        private void ReleasePointerCaptureInternal(int nodeId, int pointerId)
        {
            if (nodeId <= 0) return;
            UIElement el = _nodeController.GetNativeElement(nodeId);
            if (el == null) return;
            if (_activePointers.TryGetValue(pointerId, out var pointer) && pointer != null)
            {
                try
                {
                    el.ReleasePointerCapture(pointer);
                }
                catch (Exception ex) when (IsExpectedWinUIException(ex))
                {
                    Debug.WriteLine($"[NsMasonBatchWinUI] ReleasePointerCapture failed (node={nodeId}, pointer={pointerId}): {ex.Message}");
                }
            }
            else
            {
                try
                {
                    el.ReleasePointerCaptures();
                }
                catch (Exception ex) when (IsExpectedWinUIException(ex))
                {
                    Debug.WriteLine($"[NsMasonBatchWinUI] ReleasePointerCaptures failed (node={nodeId}): {ex.Message}");
                }
            }
        }
    }
}
