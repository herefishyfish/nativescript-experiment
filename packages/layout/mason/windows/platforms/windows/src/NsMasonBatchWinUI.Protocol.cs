#nullable disable
// NativeScript Mason Modular — MBAT v1 Protocol Encoding, Wire Readers & Node Metadata

using System;
using System.Collections.Generic;
using System.Text;
using Windows.UI;

namespace NativeScript.Experiment.Mason
{
    internal sealed class BatchNodeMeta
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

    internal sealed class BatchBufferWriter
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
            ushort extra = NsMasonBatchNative.ScrollExtraNone;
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

    internal static class NsMasonBatchWire
    {
        internal static ushort ReadU16LE(byte[] buf, int pos)
            => (ushort)(buf[pos] | (buf[pos + 1] << 8));

        internal static uint ReadU32LE(byte[] buf, int pos)
            => (uint)(buf[pos] | (buf[pos + 1] << 8) | (buf[pos + 2] << 16) | (buf[pos + 3] << 24));

        internal static int ReadI32LE(byte[] buf, int pos) => unchecked((int)ReadU32LE(buf, pos));

        internal static string DecodeBatchString(byte[] strBytes, int safeStrLen, uint off, uint len)
        {
            if (len == 0 || strBytes == null || safeStrLen <= 0) return string.Empty;
            if (off > (uint)safeStrLen || len > (uint)safeStrLen - off) return string.Empty;
            return Encoding.UTF8.GetString(strBytes, (int)off, (int)len);
        }

        internal static int GetBatchRecordLength(byte[] cmdBytes, int pos, int safeCmdLen)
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

        internal static int MapKindToV2Opcode(byte kind)
        {
            return kind switch
            {
                NsMasonBatchNative.KindView => NsMasonBatchWinUIBackend.OpcodeView,
                NsMasonBatchNative.KindText => NsMasonBatchWinUIBackend.OpcodeText,
                NsMasonBatchNative.KindImage => NsMasonBatchWinUIBackend.OpcodeImage,
                NsMasonBatchNative.KindScroll => NsMasonBatchWinUIBackend.OpcodeScroll,
                NsMasonBatchNative.KindInput => NsMasonBatchWinUIBackend.OpcodeInput,
                NsMasonBatchNative.KindTextArea => NsMasonBatchWinUIBackend.OpcodeTextArea,
                NsMasonBatchNative.KindButton => NsMasonBatchWinUIBackend.OpcodeButton,
                NsMasonBatchNative.KindForeign => NsMasonBatchWinUIBackend.OpcodeForeign,
                _ => NsMasonBatchWinUIBackend.OpcodeView,
            };
        }

        internal static byte MapV2OpcodeToKind(int opcode)
        {
            return opcode switch
            {
                NsMasonBatchWinUIBackend.OpcodeView => NsMasonBatchNative.KindView,
                NsMasonBatchWinUIBackend.OpcodeText => NsMasonBatchNative.KindText,
                NsMasonBatchWinUIBackend.OpcodeImage => NsMasonBatchNative.KindImage,
                NsMasonBatchWinUIBackend.OpcodeScroll => NsMasonBatchNative.KindScroll,
                NsMasonBatchWinUIBackend.OpcodeInput => NsMasonBatchNative.KindInput,
                NsMasonBatchWinUIBackend.OpcodeTextArea => NsMasonBatchNative.KindTextArea,
                NsMasonBatchWinUIBackend.OpcodeButton => NsMasonBatchNative.KindButton,
                NsMasonBatchWinUIBackend.OpcodeForeign => NsMasonBatchNative.KindForeign,
                _ => NsMasonBatchNative.KindView,
            };
        }

        internal static uint TranslateV2EventMaskToBatch(int v2Mask)
        {
            uint m = 0;
            if ((v2Mask & NsMasonBatchWinUIBackend.EventTap) != 0) m |= NsMasonBatchNative.BatchEventTapClick;
            if ((v2Mask & (NsMasonBatchWinUIBackend.EventPointer | NsMasonBatchWinUIBackend.EventPointerMove | NsMasonBatchWinUIBackend.EventContextMenu)) != 0)
                m |= NsMasonBatchNative.BatchEventPointer;
            if ((v2Mask & NsMasonBatchWinUIBackend.EventHover) != 0) m |= NsMasonBatchNative.BatchEventHover;
            if ((v2Mask & NsMasonBatchWinUIBackend.EventInput) != 0) m |= NsMasonBatchNative.BatchEventInputChange | NsMasonBatchNative.BatchEventKey;
            if ((v2Mask & NsMasonBatchWinUIBackend.EventFocus) != 0) m |= NsMasonBatchNative.BatchEventFocusBlur;
            if ((v2Mask & (NsMasonBatchWinUIBackend.EventScroll | NsMasonBatchWinUIBackend.EventWheel)) != 0)
                m |= NsMasonBatchNative.BatchEventScroll;
            if ((v2Mask & NsMasonBatchWinUIBackend.EventLayout) != 0) m |= NsMasonBatchNative.BatchEventLayout;
            return m;
        }
    }
}
