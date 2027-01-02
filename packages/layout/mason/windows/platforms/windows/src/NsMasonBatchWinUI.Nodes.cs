#nullable disable
// NativeScript Mason Modular — Batch Execution, Node Operations & Native WinUI Queries

using System;
using System.Collections.Generic;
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

        private IntPtr _ctx;
        private uint _nextNodeId = 1;
        private uint _rootNodeId;
        private long _batchExecCalls;
        private long _batchCommandsExecuted;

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

            int safeCmdLen = Math.Min(cmdLen, cmdBytes.Length);
            int safeStrLen = strBytes != null ? Math.Min(Math.Max(0, strLen), strBytes.Length) : 0;

            bool validHeader = safeCmdLen >= 8 &&
                               NsMasonBatchWire.ReadU32LE(cmdBytes, 0) == NsMasonBatchNative.ProtocolMagic &&
                               NsMasonBatchWire.ReadU16LE(cmdBytes, 4) == NsMasonBatchNative.ProtocolVersion;

            bool needsRewriteOrSplit = false;
            Dictionary<int, string> rewrittenCssByPos = null;

            if (validHeader)
            {
                int pos = 8;
                while (pos < safeCmdLen)
                {
                    int recLen = NsMasonBatchWire.GetBatchRecordLength(cmdBytes, pos, safeCmdLen);
                    if (recLen < 8 || pos + recLen > safeCmdLen) break;

                    byte op = cmdBytes[pos];
                    uint nodeId = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 4);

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
                            _backend.UnhookPointerCaptureTracking(nodeId);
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
                                        needsRewriteOrSplit = true;
                                        rewrittenCssByPos ??= new Dictionary<int, string>();
                                        rewrittenCssByPos[pos] = processed;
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
                                if (_backend.NeedsPointerPressedHook(nodeId))
                                {
                                    needsRewriteOrSplit = true;
                                }
                                _backend.QueuePointerReleaseHookIfNeeded(nodeId);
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
                res = ExecBatchRewrittenOrSplit(cmdBytes, safeCmdLen, strBytes, safeStrLen, rewrittenCssByPos);
            }

            SyncPendingInputPlaceholders();
            _backend.SyncPendingPointerCaptureHooks();
            return res;
        }

        private int ExecBatchRewrittenOrSplit(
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
                int recLen = NsMasonBatchWire.GetBatchRecordLength(cmdBytes, pos, safeCmdLen);
                if (recLen < 8 || pos + recLen > safeCmdLen) break;

                byte op = cmdBytes[pos];
                uint nodeId = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 4);

                switch (op)
                {
                    case NsMasonBatchNative.OpApplyCssDecls:
                    {
                        string css = rewrittenCssByPos != null && rewrittenCssByPos.TryGetValue(pos, out string rw)
                            ? rw
                            : NsMasonBatchWire.DecodeBatchString(
                                strBytes, safeStrLen,
                                NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 8),
                                NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 12));
                        tmp.ApplyCssDecls(nodeId, css);
                        break;
                    }
                    case NsMasonBatchNative.OpSetText:
                    {
                        string text = NsMasonBatchWire.DecodeBatchString(
                            strBytes, safeStrLen,
                            NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 8),
                            NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 12));
                        tmp.SetText(nodeId, text);
                        break;
                    }
                    case NsMasonBatchNative.OpSetImageSrc:
                    {
                        string src = NsMasonBatchWire.DecodeBatchString(
                            strBytes, safeStrLen,
                            NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 8),
                            NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 12));
                        tmp.SetImageSrc(nodeId, src);
                        break;
                    }
                    case NsMasonBatchNative.OpSetInputProp:
                    {
                        ushort propId = NsMasonBatchWire.ReadU16LE(cmdBytes, pos + 8);
                        ushort intVal = NsMasonBatchWire.ReadU16LE(cmdBytes, pos + 10);
                        uint off = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 12);
                        uint len = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 16);
                        string val = len > 0 ? NsMasonBatchWire.DecodeBatchString(strBytes, safeStrLen, off, len) : null;
                        tmp.SetInputProp(nodeId, propId, intVal, val);
                        break;
                    }
                    case NsMasonBatchNative.OpSetAria:
                    {
                        ushort propId = NsMasonBatchWire.ReadU16LE(cmdBytes, pos + 8);
                        string val = NsMasonBatchWire.DecodeBatchString(
                            strBytes, safeStrLen,
                            NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 12),
                            NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 16));
                        tmp.SetAria(nodeId, propId, val);
                        break;
                    }
                    case NsMasonBatchNative.OpSetEventMask:
                    {
                        uint eventMask = NsMasonBatchWire.ReadU32LE(cmdBytes, pos + 8);
                        if ((eventMask & NsMasonBatchNative.BatchEventPointer) != 0 && _backend.NeedsPointerPressedHook(nodeId))
                        {
                            FlushTmp();
                            _backend.AttachPointerPressedTracking(nodeId);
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

        public int CreateTypedNode(byte kind, byte subkind, ushort nodeFlags, int opcode = -1)
        {
            _backend.CaptureUiDispatcher();
            uint id = _nextNodeId++;
            int resolvedOpcode = opcode >= 0 ? opcode : NsMasonBatchWire.MapKindToV2Opcode(kind);
            _nodes[id] = new BatchNodeMeta { Id = id, Kind = kind, Opcode = resolvedOpcode };
            _writer.CreateNode(id, kind, subkind, nodeFlags);
            _backend.ScheduleOrFlush();
            return (int)id;
        }

        public int CreateNodeByOpcode(int opcode)
            => CreateTypedNode(NsMasonBatchWire.MapV2OpcodeToKind(opcode), 0, 0, opcode);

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

        public void DestroyNode(int nodeId)
        {
            if (nodeId <= 0) return;
            uint id = (uint)nodeId;
            _backend.UnhookPointerCaptureTracking(id);
            _nodes.Remove(id);
            if (_rootNodeId == id) _rootNodeId = 0;
            _writer.DestroyNode(id);
            _backend.ScheduleOrFlush();
        }

        public void InsertChild(int parentId, int childId, int index)
        {
            if (parentId <= 0 || childId <= 0) return;
            uint pid = (uint)parentId;
            uint cid = (uint)childId;
            if (_nodes.TryGetValue(cid, out var childMeta))
            {
                childMeta.ParentId = pid;
            }
            _writer.InsertChild(pid, cid, index);
            _backend.ScheduleOrFlush();
        }

        public void RemoveChild(int parentId, int childId)
        {
            if (parentId <= 0 || childId <= 0) return;
            uint pid = (uint)parentId;
            uint cid = (uint)childId;
            if (_nodes.TryGetValue(cid, out var childMeta) && childMeta.ParentId == pid)
            {
                childMeta.ParentId = 0;
            }
            _writer.RemoveChild(pid, cid);
            _backend.ScheduleOrFlush();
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

        public void LayoutRoot(int nodeId, float availWidth, float availHeight, float dpiScale)
        {
            if (nodeId <= 0) return;
            _writer.LayoutRoot((uint)nodeId, availWidth, availHeight, dpiScale);
            FlushBatch();
        }

        public void ApplyCssBlock(int nodeId, string cssBlock)
        {
            if (nodeId <= 0 || string.IsNullOrEmpty(cssBlock)) return;
            uint id = (uint)nodeId;
            string processed = _fontResolver.RewriteCssFontFamilyIfBundled(id, cssBlock);
            _writer.ApplyCssDecls(id, processed);
            TrackInputColorIfNeeded(id, cssBlock);
            _backend.ScheduleOrFlush();
        }

        public void SetText(int nodeId, string text)
        {
            if (nodeId <= 0) return;
            uint id = (uint)nodeId;
            string safe = text ?? string.Empty;
            if (_nodes.TryGetValue(id, out var meta)) meta.Text = safe;
            _writer.SetText(id, safe);
            _backend.ScheduleOrFlush();
        }

        public void SetFontFamily(int nodeId, string fontFamily)
        {
            if (nodeId <= 0) return;
            uint id = (uint)nodeId;
            if (string.IsNullOrWhiteSpace(fontFamily))
            {
                if (_nodes.TryGetValue(id, out var clearMeta)) clearMeta.FontFamily = string.Empty;
                return;
            }
            if (!NsMasonCssHelper.TrySanitizeCssValue(fontFamily, out string safeFamily))
            {
                return;
            }

            int weight = 400;
            bool italic = false;
            if (_nodes.TryGetValue(id, out var meta))
            {
                meta.FontFamily = safeFamily;
                weight = meta.FontWeight;
                italic = meta.FontItalic;
            }

            string resolved = _fontResolver.ResolveBundledFontSource(safeFamily, weight, italic);
            string decl = NsMasonCssHelper.BuildCssDeclaration("font-family", resolved);
            if (!string.IsNullOrEmpty(decl))
            {
                _writer.ApplyCssDecls(id, decl);
                _backend.ScheduleOrFlush();
            }
        }

        public void SetImageSrc(int nodeId, string src)
        {
            if (nodeId <= 0) return;
            _writer.SetImageSrc((uint)nodeId, src ?? string.Empty);
            _backend.ScheduleOrFlush();
        }

        public void SetImageStretch(int nodeId, string stretch)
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
            _backend.ScheduleOrFlush();
        }

        public void SetScrollOptions(uint nodeId, uint scrollFlags, float scrollX, float scrollY, bool applyScrollTo, bool animated)
        {
            if (nodeId == 0) return;
            if (_nodes.TryGetValue(nodeId, out var meta)) meta.ScrollFlags = scrollFlags;
            _writer.SetScrollOptions(nodeId, scrollFlags, scrollX, scrollY, applyScrollTo, animated);
            _backend.ScheduleOrFlush();
        }

        public void SetScrollOptionsString(int nodeId, string orientation, bool showIndicator)
        {
            if (nodeId <= 0) return;
            string o = (orientation ?? "vertical").Trim().ToLowerInvariant();
            uint flags = 0;
            if (o == "horizontal" || o == "both") flags |= NsMasonBatchNative.ScrollFlagX;
            if (o != "horizontal") flags |= NsMasonBatchNative.ScrollFlagY;
            if (showIndicator) flags |= NsMasonBatchNative.ScrollFlagShowIndicator;
            SetScrollOptions((uint)nodeId, flags, 0f, 0f, false, false);
        }

        public void ScrollTo(int nodeId, float x, float y, bool animated)
        {
            if (nodeId <= 0) return;
            uint id = (uint)nodeId;
            uint flags = _nodes.TryGetValue(id, out var meta)
                ? meta.ScrollFlags
                : (NsMasonBatchNative.ScrollFlagY | NsMasonBatchNative.ScrollFlagShowIndicator);
            _writer.SetScrollOptions(id, flags, x, y, true, animated);
            _backend.ScheduleOrFlush();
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

        public void SetInputProps(int nodeId, string text, string hint, bool editable, bool secure, bool multiline, int rows)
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
            _backend.ScheduleOrFlush();
        }

        public void SetPseudoState(int nodeId, ushort pseudoMask)
        {
            if (nodeId <= 0) return;
            _writer.SetPseudoState((uint)nodeId, pseudoMask);
            _backend.ScheduleOrFlush();
        }

        public void SetAria(int nodeId, ushort propId, string value)
        {
            if (nodeId <= 0 || propId < NsMasonBatchNative.AriaLabel || propId > NsMasonBatchNative.AriaValueText) return;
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
                catch { }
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
