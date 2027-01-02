#nullable disable
// NativeScript Mason Modular — In-Process Tree Dump, Win32/WinUI PNG Capture & JSON Utilities

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Text;
using System.Threading.Tasks;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media.Imaging;

namespace NativeScript.Experiment.Mason
{
    internal static class NsMasonDiagnosticsHelper
    {
        internal static string DumpTreeJson(NsMasonNodeController nodesController, Dictionary<uint, BatchNodeMeta> nodes)
        {
            nodesController.FlushBatch();
            var ids = new List<uint>(nodes.Keys);
            ids.Sort();

            IntPtr ctx = nodesController.ContextHandle;
            var rectBuf = new float[4];
            var sb = new StringBuilder(Math.Max(256, ids.Count * 160));
            sb.Append('[');
            for (int i = 0; i < ids.Count; i++)
            {
                if (i > 0) sb.Append(',');
                uint id = ids[i];
                var meta = nodes[id];
                rectBuf[0] = rectBuf[1] = rectBuf[2] = rectBuf[3] = 0f;
                if (ctx != IntPtr.Zero)
                {
                    NsMasonBatchNative.mason_win_batch_get_rect(ctx, id, rectBuf);
                }

                double actualW = 0, actualH = 0, opacity = 1.0, clipW = -1.0, clipH = -1.0;
                bool visible = true;
                UIElement ui = nodesController.GetNativeElement((int)id);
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

                int reportedMask = (int)meta.EventMask;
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

        internal static async Task<string> CaptureElementPngAsync(UIElement element, string pngPath)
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

        internal static string CaptureRootPng(
            NsMasonNodeController nodesController,
            Dictionary<uint, BatchNodeMeta> nodes,
            DispatcherQueue uiDispatcherQueue,
            string pngPath)
        {
            if (string.IsNullOrWhiteSpace(pngPath)) return string.Empty;
            string fullPath = Path.GetFullPath(pngPath);
            string dir = Path.GetDirectoryName(fullPath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);

            var dq = uiDispatcherQueue ?? DispatcherQueue.GetForCurrentThread();
            if (dq != null && !dq.HasThreadAccess)
            {
                var tcs = new TaskCompletionSource<string>();
                if (dq.TryEnqueue(async () =>
                {
                    try
                    {
                        nodesController.FlushBatch();
                        UIElement rootEl = FindCaptureRootElementOnUiThread(nodesController, nodes);
                        if (rootEl != null)
                        {
                            string saved = await CaptureElementPngAsync(rootEl, fullPath);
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
                    catch (Exception ex) when (ex is COMException || ex is InvalidOperationException || ex is ArgumentException || ex is UnauthorizedAccessException || ex is IOException)
                    {
                        Debug.WriteLine($"[NsMasonDiagnostics] CaptureRootPng UI capture failed: {ex.Message}");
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
                nodesController.FlushBatch();
                if (TryCaptureCurrentThreadWindowPng(fullPath))
                {
                    return fullPath;
                }
                UIElement rootEl = FindCaptureRootElementOnUiThread(nodesController, nodes);
                if (rootEl != null && dq != null && dq.HasThreadAccess)
                {
                    _ = CaptureElementPngAsync(rootEl, fullPath);
                    return fullPath;
                }
            }

            return string.Empty;
        }

        private static UIElement FindCaptureRootElementOnUiThread(
            NsMasonNodeController nodesController,
            Dictionary<uint, BatchNodeMeta> nodes)
        {
            uint rootNodeId = nodesController.RootNodeId;
            UIElement rootEl = rootNodeId != 0 ? nodesController.GetNativeElement((int)rootNodeId) : null;
            if (rootEl == null)
            {
                foreach (var meta in nodes.Values)
                {
                    if (meta.ParentId == 0)
                    {
                        rootEl = nodesController.GetNativeElement((int)meta.Id);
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
            catch (Exception ex) when (ex is COMException || ex is InvalidOperationException || ex is ArgumentException || ex is UnauthorizedAccessException || ex is IOException)
            {
                Debug.WriteLine($"[NsMasonDiagnostics] TryCaptureCurrentThreadWindowPng failed: {ex.Message}");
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

        internal static string EscapeJsonString(string s)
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
