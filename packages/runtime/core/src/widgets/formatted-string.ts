/**
 * Compact wire-protocol `FormattedString` / `Span` rich-text encoder and inline
 * Markdown/social-text parser for `WidgetOpcode.TEXT` (`0xA1`, `propId = 120`).
 *
 * Wire format synchronized with Android `NsMasonBackend.kt` & `NsStandardUniversalAdapter.kt`:
 * `[{ "t": "text", "c": "#58A6FF", "b": true, "i": false, "u": false, "strike": false, "s": 14, "bg": "#1F2937", "mono": false, "link": "id" }]`
 * Tapping a span with `"link"` emits `emitNodeValueEvent(nodeId, "spanTap", link)`.
 */

import { WidgetOpcode, type DynamicCommandTarget, type NodeId } from '@ns-experiment/kernel';
import type { CommandRingBuffer } from '@ns-experiment/kernel';

/** Canonical string property ID on `WidgetOpcode.TEXT` (`0xA1`) for rich `FormattedString` JSON. */
export const FORMATTED_STRING_PROP_ID = 120 as const;

/** Native value event name emitted when a clickable rich-text span (`link`) is tapped. */
export const SPAN_TAP_EVENT = 'spanTap' as const;

export interface FormattedSpan {
  readonly text: string;
  readonly color?: string | undefined;
  readonly bold?: boolean | undefined;
  readonly italic?: boolean | undefined;
  readonly underline?: boolean | undefined;
  readonly strikethrough?: boolean | undefined;
  readonly fontSize?: number | undefined;
  readonly backgroundColor?: string | undefined;
  readonly monospace?: boolean | undefined;
  readonly link?: string | undefined;
}

export interface WireFormattedSpan {
  readonly t: string;
  readonly c?: string | undefined;
  readonly b?: boolean | undefined;
  readonly i?: boolean | undefined;
  readonly u?: boolean | undefined;
  readonly strike?: boolean | undefined;
  readonly s?: number | undefined;
  readonly bg?: string | undefined;
  readonly mono?: boolean | undefined;
  readonly link?: string | undefined;
}

export type FormattedSpanInput = FormattedSpan | WireFormattedSpan;

export interface ParseMarkdownOptions {
  /** Color applied to links and URLs. Default: `"#58A6FF"`. */
  readonly linkColor?: string | undefined;
  /** Color applied to `@mentions`. Default: `"#58A6FF"`. */
  readonly mentionColor?: string | undefined;
  /** Color applied to `#hashtags` and `#123` issue references. Default: `"#79C0FF"`. */
  readonly hashtagColor?: string | undefined;
  /** Foreground color applied to `` `inline code` ``. Default: `"#E2E8F0"`. */
  readonly codeColor?: string | undefined;
  /** Background color applied to `` `inline code` ``. Default: `"#1F2937"`. */
  readonly codeBackgroundColor?: string | undefined;
  /** Color applied to clickable `MM:SS` / `HH:MM:SS` timestamps. Default: `"#A78BFA"`. */
  readonly timestampColor?: string | undefined;
  /** Enable `@mention` detection (`link = "mention:<handle>"`). Default: `true`. */
  readonly detectMentions?: boolean | undefined;
  /** Enable `#hashtag` / `#123` detection (`link = "issue:<num>"` or `"hashtag:<tag>"`). Default: `true`. */
  readonly detectHashtags?: boolean | undefined;
  /** Enable `MM:SS` / `HH:MM:SS` timestamp detection (`link = "timestamp:<seconds>"`). Default: `false`. */
  readonly detectTimestamps?: boolean | undefined;
  /** Base text color applied to plain unstyled runs, if desired. */
  readonly baseColor?: string | undefined;
}

function isWireSpan(span: FormattedSpanInput): span is WireFormattedSpan {
  return 't' in span && typeof span.t === 'string';
}

/**
 * Encodes an array of `FormattedSpan` (or compact `WireFormattedSpan`) descriptors into
 * minimal JSON for `OP_WIDGET_TEXT` (`0xA1`) `propId = 120`.
 */
export function encodeFormattedSpans(spans: readonly FormattedSpanInput[]): string {
  if (!Array.isArray(spans) || spans.length === 0) {
    return '[]';
  }
  const compact: Record<string, string | number | boolean>[] = [];
  for (let i = 0; i < spans.length; i++) {
    const raw = spans[i];
    if (!raw) continue;
    const text = isWireSpan(raw) ? raw.t : raw.text;
    if (typeof text !== 'string' || text.length === 0) continue;

    const color = isWireSpan(raw) ? raw.c : raw.color;
    const bold = isWireSpan(raw) ? raw.b : raw.bold;
    const italic = isWireSpan(raw) ? raw.i : raw.italic;
    const underline = isWireSpan(raw) ? raw.u : raw.underline;
    const strike = isWireSpan(raw) ? raw.strike : raw.strikethrough;
    const fontSize = isWireSpan(raw) ? raw.s : raw.fontSize;
    const bg = isWireSpan(raw) ? raw.bg : raw.backgroundColor;
    const mono = isWireSpan(raw) ? raw.mono : raw.monospace;
    const link = raw.link;

    const out: Record<string, string | number | boolean> = { t: text };
    if (color) out['c'] = color;
    if (bold) out['b'] = true;
    if (italic) out['i'] = true;
    if (underline) out['u'] = true;
    if (strike) out['strike'] = true;
    if (typeof fontSize === 'number' && Number.isFinite(fontSize) && fontSize > 0) {
      out['s'] = fontSize;
    }
    if (bg) out['bg'] = bg;
    if (mono) out['mono'] = true;
    if (link) out['link'] = link;
    compact.push(out);
  }
  return JSON.stringify(compact);
}

/**
 * Applies `FormattedSpan[]` directly onto a `WidgetOpcode.TEXT` (`0xA1`) node via `propId = 120`.
 */
export function applyFormattedSpans(
  producer: DynamicCommandTarget,
  nodeId: NodeId | number,
  spans: readonly FormattedSpanInput[],
): string {
  const encoded = encodeFormattedSpans(spans);
  const id = (Number(nodeId) >>> 0) as NodeId;
  if (typeof (producer as CommandRingBuffer).pushString === 'function') {
    (producer as CommandRingBuffer).pushString(
      WidgetOpcode.TEXT,
      id,
      FORMATTED_STRING_PROP_ID,
      encoded,
    );
  } else {
    (producer as Exclude<DynamicCommandTarget, CommandRingBuffer>).setWidgetStringProp(
      id,
      WidgetOpcode.TEXT,
      FORMATTED_STRING_PROP_ID,
      encoded,
    );
  }
  return encoded;
}

function parseTimestampSeconds(token: string): number {
  const parts = token.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.length === 2) {
    return (parts[0] ?? 0) * 60 + (parts[1] ?? 0);
  }
  if (parts.length === 3) {
    return (parts[0] ?? 0) * 3600 + (parts[1] ?? 0) * 60 + (parts[2] ?? 0);
  }
  return 0;
}

/**
 * Parses lightweight inline Markdown & social text into `FormattedSpan[]`:
 * - `` `code` `` -> monospace + background badge
 * - `**bold**` -> bold
 * - `*italic*` -> italic
 * - `~~strike~~` -> strikethrough
 * - `[label](url)` & bare `https://...` -> colored underlined clickable link
 * - `@mention` -> colored clickable `mention:<handle>` span
 * - `#123` / `#hashtag` -> colored clickable `issue:123` / `hashtag:<tag>` span
 * - Optional `MM:SS` / `HH:MM:SS` timestamps -> colored clickable `timestamp:<seconds>` span
 */
export function parseMarkdownToSpans(
  text: string,
  options: ParseMarkdownOptions = {},
): FormattedSpan[] {
  if (!text) return [];

  const linkColor = options.linkColor ?? '#58A6FF';
  const mentionColor = options.mentionColor ?? '#58A6FF';
  const hashtagColor = options.hashtagColor ?? '#79C0FF';
  const codeColor = options.codeColor ?? '#E2E8F0';
  const codeBg = options.codeBackgroundColor ?? '#1F2937';
  const timestampColor = options.timestampColor ?? '#A78BFA';
  const detectMentions = options.detectMentions !== false;
  const detectHashtags = options.detectHashtags !== false;
  const detectTimestamps = options.detectTimestamps === true;
  const baseColor = options.baseColor;

  const spans: FormattedSpan[] = [];

  const pushPlain = (segment: string): void => {
    if (!segment) return;
    const prev = spans[spans.length - 1];
    if (
      prev &&
      prev.color === baseColor &&
      !prev.bold &&
      !prev.italic &&
      !prev.underline &&
      !prev.strikethrough &&
      !prev.monospace &&
      !prev.backgroundColor &&
      !prev.link &&
      prev.fontSize === undefined
    ) {
      spans[spans.length - 1] = baseColor
        ? { text: prev.text + segment, color: baseColor }
        : { text: prev.text + segment };
      return;
    }
    spans.push(baseColor ? { text: segment, color: baseColor } : { text: segment });
  };

  // Single-pass left-to-right tokenizer (linear scan, no catastrophic regex backtracking).
  const tokenRe =
    /`([^`\n]+)`|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|\*([^*\n]+)\*|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s)<>]+)|(?<![A-Za-z0-9_])(@[A-Za-z0-9_][A-Za-z0-9_.-]*[A-Za-z0-9_]|@[A-Za-z0-9_])|(?<![A-Za-z0-9_])(#[A-Za-z0-9_]+)|(?<![:\d])(\b\d{1,2}:\d{2}(?::\d{2})?\b)/g;

  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > cursor) {
      pushPlain(text.slice(cursor, match.index));
    }

    const [
      full,
      code,
      bold,
      strike,
      italic,
      mdLinkLabel,
      mdLinkUrl,
      bareUrl,
      mention,
      hashtag,
      timestamp,
    ] = match;

    if (code !== undefined) {
      spans.push({
        text: code,
        monospace: true,
        color: codeColor,
        backgroundColor: codeBg,
      });
    } else if (bold !== undefined) {
      spans.push(baseColor ? { text: bold, bold: true, color: baseColor } : { text: bold, bold: true });
    } else if (strike !== undefined) {
      spans.push(
        baseColor
          ? { text: strike, strikethrough: true, color: baseColor }
          : { text: strike, strikethrough: true },
      );
    } else if (italic !== undefined) {
      spans.push(
        baseColor ? { text: italic, italic: true, color: baseColor } : { text: italic, italic: true },
      );
    } else if (mdLinkLabel !== undefined && mdLinkUrl !== undefined) {
      spans.push({
        text: mdLinkLabel,
        color: linkColor,
        underline: true,
        link: mdLinkUrl,
      });
    } else if (bareUrl !== undefined) {
      // Trim trailing punctuation commonly attached to prose URLs
      const cleaned = bareUrl.replace(/[.,;:!?]+$/, '');
      const trailing = bareUrl.slice(cleaned.length);
      spans.push({
        text: cleaned,
        color: linkColor,
        underline: true,
        link: cleaned,
      });
      if (trailing) {
        pushPlain(trailing);
      }
    } else if (mention !== undefined) {
      if (detectMentions) {
        spans.push({
          text: mention,
          color: mentionColor,
          bold: true,
          link: `mention:${mention.slice(1)}`,
        });
      } else {
        pushPlain(full);
      }
    } else if (hashtag !== undefined) {
      if (detectHashtags) {
        const tag = hashtag.slice(1);
        const isNumericIssue = /^\d+$/.test(tag);
        spans.push({
          text: hashtag,
          color: hashtagColor,
          bold: true,
          link: isNumericIssue ? `issue:${tag}` : `hashtag:${tag}`,
        });
      } else {
        pushPlain(full);
      }
    } else if (timestamp !== undefined) {
      if (detectTimestamps) {
        spans.push({
          text: timestamp,
          color: timestampColor,
          bold: true,
          link: `timestamp:${parseTimestampSeconds(timestamp)}`,
        });
      } else {
        pushPlain(full);
      }
    } else {
      pushPlain(full);
    }

    cursor = match.index + full.length;
  }

  if (cursor < text.length) {
    pushPlain(text.slice(cursor));
  }

  return spans;
}
