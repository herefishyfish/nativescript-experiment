#nullable disable
// NativeScript Mason Modular — Batch Execution, Node Operations & Native WinUI Queries

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media;
using Windows.Foundation;
using Windows.UI;
using WinRT;

namespace NativeScript.Experiment.Mason
{
    internal sealed class NsMasonNodeController : IDisposable
    {
        private readonly NsMasonBatchWinUIBackend _backend;
        private readonly BatchBufferWriter _writer;
        private readonly Dictionary<uint, BatchNodeMeta> _nodes;
        private readonly NsMasonFontResolver _fontResolver;
        private readonly MasonWinBatchEventFn _nativeEventCallback;
        private readonly HashSet<uint> _pendingInputPlaceholderSync = new HashSet<uint>();

        private const int TimingRingCapacity = 64;
        private static readonly double StopwatchTickToMs = 1000.0 / Stopwatch.Frequency;

        private readonly double[] _execTimingRingMs = new double[TimingRingCapacity];
        private readonly double[] _execTimingScratchMs = new double[TimingRingCapacity];
        private int _execTimingHead;
        private int _execTimingCount;

        private IntPtr _ctx;
        private uint _nextNodeId = 1;
        private uint _rootNodeId;
        private long _batchExecCalls;
        private long _batchCommandsExecuted;
        private long _rewriteCount;
        private double _totalExecMs;
        private double _lastExecMs;
        private double _maxExecMs;
        private double _viewportWidth;
        private double _viewportHeight;
        private double _baseFontSize = 16.0;
        private double _deviceScale = 1.0;

        public NsMasonNodeController(
            NsMasonBatchWinUIBackend backend,
            BatchBufferWriter writer,
            Dictionary<uint, BatchNodeMeta> nodes,
            NsMasonFontResolver fontResolver)
        {
            _backend = backend;
            _writer = writer;
            _nodes = nodes;
            _fontResolver = fontResolver;
            _nativeEventCallback = OnNativeEvent;
            EnsureContext();
        }

        public bool HasContext => _ctx != IntPtr.Zero;
        public IntPtr ContextHandle => _ctx;
        public uint RootNodeId => _rootNodeId;
        public long BatchExecCalls => _batchExecCalls;
        public long BatchCommandsExecuted => _batchCommandsExecuted;
        public long RewriteCount => _rewriteCount;
        public double TotalExecMs => _totalExecMs;
        public double LastExecMs => _lastExecMs;
        public double MaxExecMs => _maxExecMs;
        public double ViewportWidth => _viewportWidth;
        public double ViewportHeight => _viewportHeight;
        public double BaseFontSize => _baseFontSize;
        public double DeviceScale => _deviceScale;

        private void RecordExecTiming(long startTimestamp)
        {
            long delta = Stopwatch.GetTimestamp() - startTimestamp;
            double elapsedMs = delta > 0 ? delta * StopwatchTickToMs : 0.0;
            _lastExecMs = elapsedMs;
            _totalExecMs += elapsedMs;
            if (elapsedMs > _maxExecMs)
            {
                _maxExecMs = elapsedMs;
            }
            _execTimingRingMs[_execTimingHead] = elapsedMs;
            _execTimingHead = (_execTimingHead + 1) % TimingRingCapacity;
            if (_execTimingCount < TimingRingCapacity)
            {
                _execTimingCount++;
            }
        }

        public double ComputeP95ExecMs()
        {
            int count = _execTimingCount;
            if (count <= 0) return 0.0;
            Array.Copy(_execTimingRingMs, 0, _execTimingScratchMs, 0, count);
            Array.Sort(_execTimingScratchMs, 0, count);
            int idx = (int)Math.Ceiling(count * 0.95) - 1;
            if (idx < 0) idx = 0;
            if (idx >= count) idx = count - 1;
            return _execTimingScratchMs[idx];
        }

        public void SetViewportBasis(double width, double height, double baseFontSize, double deviceScale)
        {
            double nextW = double.IsFinite(width) && width > 0.0 ? width : _viewportWidth;
            double nextH = double.IsFinite(height) && height > 0.0 ? height : _viewportHeight;
            double nextRem = double.IsFinite(baseFontSize) && baseFontSize > 0.0 ? baseFontSize : _baseFontSize;
            double nextScale = double.IsFinite(deviceScale) && deviceScale > 0.0 ? deviceScale : _deviceScale;

            bool layoutChanged =
                Math.Abs(nextW - _viewportWidth) >= 0.5 ||
                Math.Abs(nextH - _viewportHeight) >= 0.5 ||
                Math.Abs(nextScale - _deviceScale) >= 0.001;

            _viewportWidth = nextW;
            _viewportHeight = nextH;
            _baseFontSize = nextRem;
            _deviceScale = nextScale;

            if (layoutChanged && _rootNodeId != 0 && _ctx != IntPtr.Zero && nextW > 0.0 && nextH > 0.0)
            {
                _writer.LayoutRoot(_rootNodeId, (float)nextW, (float)nextH, (float)nextScale);
                _backend.ScheduleOrFlush();
            }
        }

        public void EnsureContext()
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
            _backend.EmitEvent((int)nodeId, eventType, payloadJson);
        }

        public void Dispose()
        {
            if (_ctx != IntPtr.Zero)
            {
                NsMasonBatchNative.mason_win_batch_set_event_callback(_ctx, null, IntPtr.Zero);
                NsMasonBatchNative.mason_win_batch_destroy(_ctx);
                _ctx = IntPtr.Zero;
            }
            _pendingInputPlaceholderSync.Clear();
            _nodes.Clear();
            _writer.Reset();
        }

        public void Reset()
        {
            _backend.ClearAllPointerCaptureTracking();
            _writer.Reset();
            _nodes.Clear();
            _pendingInputPlaceholderSync.Clear();
            _nextNodeId = 1;
            _rootNodeId = 0;
            _batchExecCalls = 0;
            _batchCommandsExecuted = 0;
            _rewriteCount = 0;
            _totalExecMs = 0.0;
            _lastExecMs = 0.0;
            _maxExecMs = 0.0;
            _execTimingHead = 0;
            _execTimingCount = 0;
            Array.Clear(_execTimingRingMs, 0, TimingRingCapacity);
            _backend.ResetFlushScheduled();
            if (_ctx != IntPtr.Zero)
            {
                NsMasonBatchNative.mason_win_batch_set_event_callback(_ctx, null, IntPtr.Zero);
                NsMasonBatchNative.mason_win_batch_destroy(_ctx);
                _ctx = IntPtr.Zero;
            }
            EnsureContext();
        }

        public int ExecBatch(byte[] cmdBytes, int cmdLen, byte[] strBytes, int strLen)
        {
            _backend.CaptureUiDispatcher();
            EnsureContext();
            if (_ctx == IntPtr.Zero || cmdBytes == null || cmdLen <= 0) return -1;

            if (_writer.CommandCount > 0)
            {
                FlushBatch();
            }

            int res = ExecuteBatchSinglePass(
                cmdBytes,
                cmdLen,
                strBytes,
                strLen,
                (cBytes, cLen, sBytes, sLen) => NsMasonBatchNative.mason_win_batch_exec(_ctx, cBytes, cLen, sBytes, sLen),
                id => _backend.NeedsPointerPressedHook(id),
                id => _backend.AttachPointerPressedTracking(id),
                id => _backend.QueuePointerReleaseHookIfNeeded(id),
                id => _backend.UnhookPointerCaptureTracking(id));

            SyncPendingInputPlaceholders();
            _backend.SyncPendingPointerCaptureHooks();
            return res;
        }

        internal int ExecuteBatchSinglePass(
            byte[] cmdBytes,
            int cmdLen,
            byte[] strBytes,
            int strLen,
            Func<byte[], uint, byte[], uint, int> execNative,
            Func<uint, bool> needsPointerPressedHook,
            Action<uint> attachPointerPressedHook,
            Action<uint> queuePointerReleaseHook,
            Action<uint> unhookPointerTracking)
        {
            int safeCmdLen = cmdBytes != null ? Math.Min(Math.Max(0, cmdLen), cmdBytes.Length) : 0;
            int safeStrLen = strBytes != null ? Math.Min(Math.Max(0, strLen), strBytes.Length) : 0;

            bool validHeader = safeCmdLen >= 8 &&
                               NsMasonBatchWire.ReadU32LE(cmdBytes, 0) == NsMasonBatchNative.ProtocolMagic &&
                               NsMasonBatchWire.ReadU16LE(cmdBytes, 4) == NsMasonBatchNative.ProtocolVersion;
            if (!validHeader)
            {
                Debug.WriteLine($"[NsMasonNodeController] Rejected MBAT batch with invalid header (len={safeCmdLen}).");
                return 0;
            }

            BatchBufferWriter rewriteBuf = null;
            int rawRecordsBeforeRewrite = 0;
            int totalExecuted = 0;

            void EnsureRewriteBuf(int currentPos)
            {
                if (rewriteBuf != null) return;
                _rewriteCount++;
                rewriteBuf = new BatchBufferWriter(Math.Max(safeCmdLen, 256), Math.Max(safeStrLen + 128, 256));
                rewriteBuf.SeedStrings(strBytes, safeStrLen);
                if (currentPos > 8)
                {
                    rewriteBuf.AppendRawSlice(cmdBytes, 8, currentPos - 8, rawRecordsBeforeRewrite);
                }
            }

            int FlushRewriteBuf(bool reseedStrings)
            {
                if (rewriteBuf == null || rewriteBuf.CommandCount == 0) return 0;
                long startTs = Stopwatch.GetTimestamp();
                int chunkRes = execNative(
                    rewriteBuf.CommandBytes,
                    (uint)rewriteBuf.CommandLength,
                    rewriteBuf.StringLength > 0 ? rewriteBuf.StringBytes : null,
                    (uint)rewriteBuf.StringLength);
                RecordExecTiming(startTs);
                _batchExecCalls++;
                if (chunkRes > 0)
                {
                    _batchCommandsExecuted += chunkRes;
                    totalExecuted += chunkRes;
                }
                rewriteBuf.Reset();
                if (reseedStrings && safeStrLen > 0)
                {
                    rewriteBuf.SeedStrings(strBytes, safeStrLen);
                }
                return chunkRes;
            }

            int pos = 8;
            while (pos < safeCmdLen)
            {
                int recLen = NsMasonBatchWire.GetBatchRecordLength(cmdBytes, pos, safeCmdLen);
                if (recLen < 8 || pos + recLen > safeCmdLen) break;

                byte op = cmdBytes[pos];
                uint nodeId = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 4);
                bool recordEmitted = false;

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
                            Opcode = NsMasonBatchWire.MapKindToV2Opcode(kind),
                        };
                        break;
                    }
                    case NsMasonBatchNative.OpDestroyNode:
                    {
                        unhookPointerTracking(nodeId);
                        _nodes.Remove(nodeId);
                        if (_rootNodeId == nodeId) _rootNodeId = 0;
                        break;
                    }
                    case NsMasonBatchNative.OpInsertChild:
                    {
                        uint childId = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 8);
                        if (_nodes.TryGetValue(childId, out var childMeta))
                        {
                            childMeta.ParentId = nodeId;
                        }
                        break;
                    }
                    case NsMasonBatchNative.OpRemoveChild:
                    {
                        uint childId = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 8);
                        if (_nodes.TryGetValue(childId, out var childMeta) && childMeta.ParentId == nodeId)
                        {
                            childMeta.ParentId = 0;
                        }
                        break;
                    }
                    case NsMasonBatchNative.OpApplyCssDecls:
                    {
                        uint off = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 8);
                        uint len = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 12);
                        if (len > 0)
                        {
                            string css = NsMasonBatchWire.DecodeBatchString(strBytes, safeStrLen, off, len);
                            if (!string.IsNullOrEmpty(css))
                            {
                                string processed = _fontResolver.RewriteCssFontFamilyIfBundled(nodeId, css);
                                if (!string.Equals(processed, css, StringComparison.Ordinal))
                                {
                                    EnsureRewriteBuf(pos);
                                    rewriteBuf.ApplyCssDecls(nodeId, processed);
                                    recordEmitted = true;
                                }
                                TrackInputColorIfNeeded(nodeId, css);
                            }
                        }
                        break;
                    }
                    case NsMasonBatchNative.OpSetText:
                    {
                        uint off = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 8);
                        uint len = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 12);
                        if (_nodes.TryGetValue(nodeId, out var meta))
                        {
                            meta.Text = NsMasonBatchWire.DecodeBatchString(strBytes, safeStrLen, off, len);
                        }
                        break;
                    }
                    case NsMasonBatchNative.OpSetScrollOptions:
                    {
                        uint scrollFlags = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 8);
                        if (_nodes.TryGetValue(nodeId, out var meta))
                        {
                            meta.ScrollFlags = scrollFlags;
                        }
                        break;
                    }
                    case NsMasonBatchNative.OpSetInputProp:
                    {
                        ushort propId = NsMasonBatchWire.ReadU16LE(cmdBytes, pos + 8);
                        uint off = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 12);
                        uint len = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 16);
                        if (propId == NsMasonBatchNative.InputPropValue && _nodes.TryGetValue(nodeId, out var meta))
                        {
                            meta.Text = NsMasonBatchWire.DecodeBatchString(strBytes, safeStrLen, off, len);
                        }
                        else if (propId == NsMasonBatchNative.InputPropPlaceholder)
                        {
                            _pendingInputPlaceholderSync.Add(nodeId);
                        }
                        break;
                    }
                    case NsMasonBatchNative.OpSetEventMask:
                    {
                        uint eventMask = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 8);
                        if (_nodes.TryGetValue(nodeId, out var meta))
                        {
                            meta.EventMask = eventMask;
                        }
                        if ((eventMask & NsMasonBatchNative.BatchEventPointer) != 0)
                        {
                            if (needsPointerPressedHook(nodeId))
                            {
                                EnsureRewriteBuf(pos);
                                FlushRewriteBuf(reseedStrings: true);
                                attachPointerPressedHook(nodeId);
                            }
                            queuePointerReleaseHook(nodeId);
                        }
                        break;
                    }
                }

                if (!recordEmitted)
                {
                    if (rewriteBuf != null)
                    {
                        rewriteBuf.AppendRawRecord(cmdBytes, pos, recLen);
                    }
                    else
                    {
                        rawRecordsBeforeRewrite++;
                    }
                }

                pos += recLen;
            }

            if (rewriteBuf == null)
            {
                long startTs = Stopwatch.GetTimestamp();
                int directRes = execNative(
                    cmdBytes,
                    (uint)safeCmdLen,
                    safeStrLen > 0 ? strBytes : null,
                    (uint)safeStrLen);
                RecordExecTiming(startTs);
                _batchExecCalls++;
                if (directRes > 0) _batchCommandsExecuted += directRes;
                return directRes;
            }

            int last = FlushRewriteBuf(reseedStrings: false);
            return totalExecuted > 0 ? totalExecuted : last;
        }

        public int FlushBatch()
        {
            _backend.ResetFlushScheduled();
            if (_writer.CommandCount == 0) return 0;
            EnsureContext();
            if (_ctx == IntPtr.Zero)
            {
                _writer.Reset();
                return -1;
            }
            long startTs = Stopwatch.GetTimestamp();
            int res = NsMasonBatchNative.mason_win_batch_exec(
                _ctx,
                _writer.CommandBytes,
                (uint)_writer.CommandLength,
                _writer.StringLength > 0 ? _writer.StringBytes : null,
                (uint)_writer.StringLength);
            RecordExecTiming(startTs);
            _batchExecCalls++;
            if (res > 0) _batchCommandsExecuted += res;
            _writer.Reset();
            SyncPendingInputPlaceholders();
            _backend.SyncPendingPointerCaptureHooks();
            return res;
        }

        private void TrackInputColorIfNeeded(uint nodeId, string cssBlock)
        {
            if (_nodes.TryGetValue(nodeId, out var meta) &&
                (meta.Kind == NsMasonBatchNative.KindInput || meta.Kind == NsMasonBatchNative.KindTextArea) &&
                cssBlock.IndexOf("color", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                if (NsMasonCssHelper.TryExtractCssTextColor(cssBlock, out Color parsedColor))
                {
                    meta.HasTextColor = true;
                    meta.TextColor = parsedColor;
                }
                _pendingInputPlaceholderSync.Add(nodeId);
            }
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
                UIElement ui = GetNativeElement((int)id);
                if (ui == null) continue;
                if (!NsMasonCssHelper.ApplyInputPlaceholderBrush(ui, meta) && ui is FrameworkElement fe)
                {
                    uint capturedId = id;
                    RoutedEventHandler onLoaded = null;
                    onLoaded = (s, e) =>
                    {
                        fe.Loaded -= onLoaded;
                        if (_nodes.TryGetValue(capturedId, out var m))
                        {
                            NsMasonCssHelper.ApplyInputPlaceholderBrush(fe, m);
                        }
                    };
                    fe.Loaded += onLoaded;
                }
            }
        }

        public int CreateForeign(object nativeElement)
        {
            _backend.CaptureUiDispatcher();
            uint id = _nextNodeId++;
            _nodes[id] = new BatchNodeMeta
            {
                Id = id,
                Kind = NsMasonBatchNative.KindForeign,
                Opcode = NsMasonBatchWinUIBackend.OpcodeForeign,
            };
            _writer.CreateNode(id, NsMasonBatchNative.KindForeign, 0, 0);
            FlushBatch();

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

        public void SetRoot(int nodeId)
        {
            if (nodeId <= 0) return;
            _backend.CaptureUiDispatcher();
            _rootNodeId = (uint)nodeId;
            _backend.QueuePointerReleaseHook(_rootNodeId);
            if (_writer.CommandCount == 0 && _ctx != IntPtr.Zero)
            {
                _backend.SyncPendingPointerCaptureHooks();
            }
        }

        public void SetInputProp(int nodeId, ushort propId, ushort intVal, string strVal)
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
            _backend.ScheduleOrFlush();
        }

        public void SetAria(int nodeId, ushort propId, string value)
        {
            if (nodeId <= 0) return;
            _writer.SetAria((uint)nodeId, propId, value ?? string.Empty);
            _backend.ScheduleOrFlush();
        }

        public string GetBoundingRectJson(int nodeId)
        {
            if (nodeId <= 0)
            {
                return "{\"left\":0,\"top\":0,\"right\":0,\"bottom\":0,\"width\":0,\"height\":0,\"x\":0,\"y\":0}";
            }

            FlushBatch();
            double left = 0, top = 0, width = 0, height = 0;
            bool gotLive = false;

            UIElement ui = GetNativeElement(nodeId);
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
                catch (Exception ex) when (ex is COMException || ex is InvalidOperationException || ex is ArgumentException || ex is UnauthorizedAccessException)
                {
                    Debug.WriteLine($"[NsMasonNodeController] GetBoundingRectJson live transform fallback (node={nodeId}): {ex.Message}");
                }
            }

            if (!gotLive)
            {
                float[] r = GetRect(nodeId);
                left = r[0];
                top = r[1];
                width = Math.Max(0, r[2]);
                height = Math.Max(0, r[3]);
            }

            return string.Create(
                CultureInfo.InvariantCulture,
                $"{{\"left\":{left:G},\"top\":{top:G},\"right\":{left + width:G},\"bottom\":{top + height:G},\"width\":{width:G},\"height\":{height:G},\"x\":{left:G},\"y\":{top:G}}}");
        }

        public float[] GetRect(int nodeId)
        {
            var rect = new float[4];
            if (nodeId <= 0) return rect;
            FlushBatch();
            if (_ctx != IntPtr.Zero)
            {
                NsMasonBatchNative.mason_win_batch_get_rect(_ctx, (uint)nodeId, rect);
            }
            return rect;
        }

        public float[] GetScrollOffset(int nodeId)
        {
            var offset = new float[2];
            if (nodeId <= 0) return offset;
            FlushBatch();
            if (_ctx != IntPtr.Zero)
            {
                NsMasonBatchNative.mason_win_batch_get_scroll_offset(_ctx, (uint)nodeId, offset);
            }
            return offset;
        }

        public UIElement GetNativeElement(int nodeId)
        {
            if (nodeId <= 0) return null;
            FlushBatch();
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

        public bool SimulateEvent(int nodeId, string eventType, string payloadJson)
        {
            if (nodeId <= 0 || string.IsNullOrEmpty(eventType)) return false;
            FlushBatch();
            uint id = (uint)nodeId;
            if (!_nodes.ContainsKey(id)) return false;

            string payload = string.IsNullOrEmpty(payloadJson) ? "{}" : payloadJson;
            UIElement ui = GetNativeElement(nodeId);
            Action dispatch = () => _backend.EmitEvent(nodeId, eventType, payload);
            var dq = ui?.DispatcherQueue;
            if (dq != null && !dq.HasThreadAccess)
            {
                return dq.TryEnqueue(() => dispatch());
            }
            dispatch();
            return true;
        }
    }
}
