#nullable disable
// NativeScript Mason Modular — CSS Declaration Splitting, Injection Sanitization, Color Parsing & Bundled Fonts

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Security;
using System.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Windows.UI;

namespace NativeScript.Experiment.Mason
{
    internal static class NsMasonCssHelper
    {
        /// <summary>
        /// Splits a CSS declaration block on top-level `;` while respecting single/double-quoted
        /// strings (with backslash escapes), balanced parentheses (e.g., `url(data:image/png;base64,...)`),
        /// and `/* ... */` comments.
        /// </summary>
        internal static List<string> SplitCssDeclarations(string cssBlock)
        {
            var result = new List<string>();
            if (string.IsNullOrEmpty(cssBlock)) return result;

            int start = 0;
            int parenDepth = 0;
            char quote = '\0';
            bool inComment = false;

            for (int i = 0; i < cssBlock.Length; i++)
            {
                char c = cssBlock[i];

                if (inComment)
                {
                    if (c == '*' && i + 1 < cssBlock.Length && cssBlock[i + 1] == '/')
                    {
                        inComment = false;
                        i++;
                    }
                    continue;
                }

                if (quote != '\0')
                {
                    if (c == '\\' && i + 1 < cssBlock.Length)
                    {
                        i++;
                        continue;
                    }
                    if (c == quote)
                    {
                        quote = '\0';
                    }
                    continue;
                }

                if (c == '/' && i + 1 < cssBlock.Length && cssBlock[i + 1] == '*')
                {
                    inComment = true;
                    i++;
                    continue;
                }

                if (c == '\\' && i + 1 < cssBlock.Length)
                {
                    i++;
                    continue;
                }

                if (c == '"' || c == '\'')
                {
                    quote = c;
                    continue;
                }

                if (c == '(')
                {
                    parenDepth++;
                    continue;
                }

                if (c == ')')
                {
                    if (parenDepth > 0) parenDepth--;
                    continue;
                }

                if (c == ';' && parenDepth == 0)
                {
                    result.Add(cssBlock.Substring(start, i - start));
                    start = i + 1;
                }
            }

            if (start < cssBlock.Length)
            {
                result.Add(cssBlock.Substring(start));
            }

            return result;
        }

        /// <summary>
        /// Splits a comma-separated CSS value list (e.g., `font-family`) while respecting
        /// quoted strings and balanced parentheses.
        /// </summary>
        internal static List<string> SplitCssCommaList(string value)
        {
            var result = new List<string>();
            if (string.IsNullOrEmpty(value)) return result;

            int start = 0;
            int parenDepth = 0;
            char quote = '\0';

            for (int i = 0; i < value.Length; i++)
            {
                char c = value[i];
                if (quote != '\0')
                {
                    if (c == '\\' && i + 1 < value.Length)
                    {
                        i++;
                        continue;
                    }
                    if (c == quote) quote = '\0';
                    continue;
                }

                if (c == '\\' && i + 1 < value.Length)
                {
                    i++;
                    continue;
                }

                if (c == '"' || c == '\'')
                {
                    quote = c;
                }
                else if (c == '(')
                {
                    parenDepth++;
                }
                else if (c == ')')
                {
                    if (parenDepth > 0) parenDepth--;
                }
                else if (c == ',' && parenDepth == 0)
                {
                    result.Add(value.Substring(start, i - start));
                    start = i + 1;
                }
            }

            if (start <= value.Length)
            {
                result.Add(value.Substring(start));
            }

            return result;
        }

        /// <summary>
        /// Validates that an interpolated CSS declaration value contains no unescaped `;`, `{`, `}`,
        /// control newlines/NULs outside balanced quotes/parentheses, no dangling trailing backslash
        /// escape (odd trailing backslash run), and has balanced quotes, parentheses, and comments.
        /// Returns false on unsafe input.
        /// </summary>
        internal static bool TrySanitizeCssValue(string value, out string sanitized)
        {
            sanitized = string.Empty;
            if (string.IsNullOrWhiteSpace(value)) return false;

            string trimmed = value.Trim();
            int parenDepth = 0;
            char quote = '\0';
            bool inComment = false;

            for (int i = 0; i < trimmed.Length; i++)
            {
                char c = trimmed[i];
                if (c == '\0' || c == '\r' || c == '\n')
                {
                    return false;
                }

                if (inComment)
                {
                    if (c == '*' && i + 1 < trimmed.Length && trimmed[i + 1] == '/')
                    {
                        inComment = false;
                        i++;
                    }
                    continue;
                }

                if (quote != '\0')
                {
                    if (c == '\\')
                    {
                        if (i + 1 >= trimmed.Length) return false;
                        i++;
                        char next = trimmed[i];
                        if (next == '\0' || next == '\r' || next == '\n') return false;
                        continue;
                    }
                    if (c == quote)
                    {
                        quote = '\0';
                    }
                    continue;
                }

                if (c == '\\')
                {
                    if (i + 1 >= trimmed.Length) return false;
                    i++;
                    char next = trimmed[i];
                    if (next == '\0' || next == '\r' || next == '\n') return false;
                    continue;
                }

                if (c == '/' && i + 1 < trimmed.Length && trimmed[i + 1] == '*')
                {
                    inComment = true;
                    i++;
                    continue;
                }

                if (c == '"' || c == '\'')
                {
                    quote = c;
                    continue;
                }

                if (c == '(')
                {
                    parenDepth++;
                    continue;
                }

                if (c == ')')
                {
                    if (parenDepth == 0) return false;
                    parenDepth--;
                    continue;
                }

                if (parenDepth == 0 && (c == ';' || c == '{' || c == '}'))
                {
                    return false;
                }
            }

            if (quote != '\0' || parenDepth != 0 || inComment)
            {
                return false;
            }

            sanitized = trimmed;
            return true;
        }

        internal static string BuildCssDeclaration(string property, string value)
        {
            if (string.IsNullOrWhiteSpace(property)) return string.Empty;
            if (!TrySanitizeCssValue(value, out string safeValue)) return string.Empty;
            return string.Concat(property.Trim(), ":", safeValue, ";");
        }

        internal static string FormatSafeFontFamilyToken(string token)
        {
            if (string.IsNullOrWhiteSpace(token)) return string.Empty;
            bool needsQuotes = false;
            for (int i = 0; i < token.Length; i++)
            {
                char c = token[i];
                if (c == '\0' || c == '\r' || c == '\n') return string.Empty;
                if (c == ';' || c == ',' || c == '{' || c == '}' || c == '\'' || c == '"' || c == '\\')
                {
                    needsQuotes = true;
                }
            }
            if (!needsQuotes) return token;

            var sb = new StringBuilder(token.Length + 4);
            sb.Append('"');
            for (int i = 0; i < token.Length; i++)
            {
                char c = token[i];
                if (c == '"' || c == '\\') sb.Append('\\');
                sb.Append(c);
            }
            sb.Append('"');
            return sb.ToString();
        }

        internal static bool TryExtractCssTextColor(string cssBlock, out Color color)
        {
            color = default;
            if (string.IsNullOrEmpty(cssBlock)) return false;
            var decls = SplitCssDeclarations(cssBlock);
            bool found = false;
            for (int i = 0; i < decls.Count; i++)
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

        // Scoped helper for TryExtractCssTextColor placeholder foreground fallback (#rgb/#rrggbb/#rrggbbaa & rgb/rgba).
        private static bool TryParseSimpleCssColor(string raw, out Color color)
        {
            color = default;
            if (string.IsNullOrWhiteSpace(raw)) return false;
            string s = raw.Trim();
            if (s.StartsWith("#", StringComparison.Ordinal))
            {
                string hex = s.Substring(1);
                if (hex.Length == 3 &&
                    uint.TryParse(hex, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out uint v3))
                {
                    byte r = (byte)(((v3 >> 8) & 0xF) * 17);
                    byte g = (byte)(((v3 >> 4) & 0xF) * 17);
                    byte b = (byte)((v3 & 0xF) * 17);
                    color = Color.FromArgb(255, r, g, b);
                    return true;
                }
                if (hex.Length == 6 &&
                    uint.TryParse(hex, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out uint v6))
                {
                    color = Color.FromArgb(255, (byte)((v6 >> 16) & 0xFF), (byte)((v6 >> 8) & 0xFF), (byte)(v6 & 0xFF));
                    return true;
                }
                if (hex.Length == 8 &&
                    uint.TryParse(hex, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out uint v8))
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
                    double.TryParse(parts[0], NumberStyles.Float, CultureInfo.InvariantCulture, out double r) && double.IsFinite(r) &&
                    double.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out double g) && double.IsFinite(g) &&
                    double.TryParse(parts[2], NumberStyles.Float, CultureInfo.InvariantCulture, out double b) && double.IsFinite(b))
                {
                    double a = 1.0;
                    if (parts.Length >= 4)
                    {
                        if (!double.TryParse(parts[3], NumberStyles.Float, CultureInfo.InvariantCulture, out double pa) || !double.IsFinite(pa))
                        {
                            return false;
                        }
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

        internal static int ParseCssFontWeight(string val, int fallback)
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

        internal static bool ApplyInputPlaceholderBrush(UIElement root, BatchNodeMeta meta)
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

        internal static TextBox FindDescendantTextBox(DependencyObject current, int maxDepth)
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
    }

    internal sealed class NsMasonFontResolver
    {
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

        private readonly Dictionary<uint, BatchNodeMeta> _nodes;
        private string _fontDir = string.Empty;

        public NsMasonFontResolver(Dictionary<uint, BatchNodeMeta> nodes)
        {
            _nodes = nodes;
        }

        public string FontDir => _fontDir;

        public void SetFontDir(string fontDir)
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
            catch (Exception ex) when (ex is ArgumentException || ex is UnauthorizedAccessException || ex is SecurityException)
            {
                Debug.WriteLine($"[NsMasonFontResolver] Failed to set MASON_FONT_DIR: {ex.Message}");
            }
        }

        public string RewriteCssFontFamilyIfBundled(uint nodeId, string cssBlock)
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

            // First pass: capture font-weight / font-style updates using quote/paren-aware splitting
            var decls = NsMasonCssHelper.SplitCssDeclarations(cssBlock);
            bool hasFontFamily = false;
            for (int i = 0; i < decls.Count; i++)
            {
                string d = decls[i];
                int colon = d.IndexOf(':');
                if (colon <= 0) continue;
                string prop = d.Substring(0, colon).Trim();
                string val = d.Substring(colon + 1).Trim();
                if (string.Equals(prop, "font-weight", StringComparison.OrdinalIgnoreCase))
                {
                    weight = NsMasonCssHelper.ParseCssFontWeight(val, weight);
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
                        string decl = NsMasonCssHelper.BuildCssDeclaration("font-family", reResolved);
                        if (!string.IsNullOrEmpty(decl))
                        {
                            return cssBlock.TrimEnd().EndsWith(";", StringComparison.Ordinal)
                                ? cssBlock + decl
                                : cssBlock + ";" + decl;
                        }
                    }
                }
                return cssBlock;
            }

            var sb = new StringBuilder(cssBlock.Length + 64);
            for (int i = 0; i < decls.Count; i++)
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
                        if (NsMasonCssHelper.TrySanitizeCssValue(rawFamily, out string safeRawFamily))
                        {
                            if (meta != null) meta.FontFamily = safeRawFamily;
                            string resolved = ResolveBundledFontSource(safeRawFamily, weight, italic);
                            string decl = NsMasonCssHelper.BuildCssDeclaration("font-family", resolved);
                            if (!string.IsNullOrEmpty(decl))
                            {
                                sb.Append(decl);
                            }
                        }
                        continue;
                    }
                }
                sb.Append(d).Append(';');
            }
            return sb.ToString();
        }

        public string ResolveBundledFontSource(string rawCssFamily, int requestedWeight, bool requestedItalic)
        {
            if (string.IsNullOrWhiteSpace(rawCssFamily)) return rawCssFamily ?? string.Empty;
            if (!NsMasonCssHelper.TrySanitizeCssValue(rawCssFamily, out string safeFamily))
            {
                return string.Empty;
            }

            int normWeight = requestedWeight >= 100 && requestedWeight <= 950 ? requestedWeight : 400;
            string cacheKey = string.Concat(normWeight.ToString(CultureInfo.InvariantCulture), ":", requestedItalic ? "1:" : "0:", safeFamily);

            lock (BundledFontLock)
            {
                if (_resolvedFontSourceCache.TryGetValue(cacheKey, out string cached)) return cached;
                EnsureBundledFontsIndexedLocked();

                var parts = NsMasonCssHelper.SplitCssCommaList(safeFamily);
                var resolved = new List<string>(parts.Count);
                for (int i = 0; i < parts.Count; i++)
                {
                    string rawPart = parts[i].Trim();
                    string name = UnquoteCssString(rawPart);
                    if (string.IsNullOrEmpty(name)) continue;
                    if (name.IndexOf(':') >= 0)
                    {
                        string safeToken = NsMasonCssHelper.FormatSafeFontFamilyToken(name);
                        if (!string.IsNullOrEmpty(safeToken)) resolved.Add(safeToken);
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
                        string safeToken = NsMasonCssHelper.FormatSafeFontFamilyToken(stemEntry.FileSource);
                        if (!string.IsNullOrEmpty(safeToken)) resolved.Add(safeToken);
                        continue;
                    }
                    if (_bundledByFamily != null && _bundledByFamily.TryGetValue(norm, out var list) && list.Count > 0)
                    {
                        BatchFontEntry best = PickBestBatchFont(list, normWeight, requestedItalic);
                        if (best != null)
                        {
                            string safeToken = NsMasonCssHelper.FormatSafeFontFamilyToken(best.FileSource);
                            if (!string.IsNullOrEmpty(safeToken)) resolved.Add(safeToken);
                            continue;
                        }
                    }
                    string fallbackToken = NsMasonCssHelper.FormatSafeFontFamilyToken(name);
                    if (!string.IsNullOrEmpty(fallbackToken)) resolved.Add(fallbackToken);
                }

                string result = resolved.Count > 0 ? string.Join(", ", resolved) : safeFamily;
                _resolvedFontSourceCache[cacheKey] = result;
                return result;
            }
        }

        private static string UnquoteCssString(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return string.Empty;
            if (raw.Length >= 2 && ((raw[0] == '"' && raw[raw.Length - 1] == '"') ||
                                    (raw[0] == '\'' && raw[raw.Length - 1] == '\'')))
            {
                var sb = new StringBuilder(raw.Length - 2);
                for (int i = 1; i < raw.Length - 1; i++)
                {
                    if (raw[i] == '\\' && i + 1 < raw.Length - 1)
                    {
                        i++;
                    }
                    sb.Append(raw[i]);
                }
                return sb.ToString();
            }
            return raw;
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
                catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException || ex is ArgumentException)
                {
                    Debug.WriteLine($"[NsMasonFontResolver] Failed to enumerate font dir '{dir}': {ex.Message}");
                    continue;
                }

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
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException || ex is ArgumentException || ex is IndexOutOfRangeException)
            {
                Debug.WriteLine($"[NsMasonFontResolver] Failed to inspect font '{path}': {ex.Message}");
            }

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
    }
}
