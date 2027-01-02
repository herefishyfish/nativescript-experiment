import { useEffect, useMemo, useRef } from 'react';
import {
  ActivityIndicatorController,
  SPAN_TAP_EVENT,
  TextViewController,
  applyFormattedSpans,
  parseMarkdownToSpans,
} from '@ns-experiment/core';
import {
  StyleProp,
  StyleUnit,
  destroyNode,
  getActiveWireRegistry,
  setStyleF32,
  syncWireRegistry,
} from '@ns-experiment/kernel';
import {
  ContentView,
  Text,
  TextField,
  View,
  useNsReactHost,
  type NsReactInstance,
  type NsReactStyle,
} from '@ns-experiment/react';
import type { ThemePalette } from '../services/theme.js';

function isDynamicWidgetRegistered(widgetName: string, platform: string | undefined): boolean {
  if (platform === 'windows' || platform === 'linux' || platform === 'macos') {
    const reg = getActiveWireRegistry();
    return Boolean(reg && Object.prototype.hasOwnProperty.call(reg.widgets, widgetName));
  }
  return true;
}

export interface NativeTextViewProps {
  readonly text: string;
  readonly hint?: string;
  readonly textColor?: string;
  readonly hintColor?: string;
  readonly fontSize?: number;
  readonly minLines?: number;
  readonly maxLines?: number;
  readonly maxLength?: number;
  readonly editable?: boolean;
  readonly backgroundColor?: string;
  readonly cornerRadius?: number;
  readonly focus?: boolean;
  readonly style?: NsReactStyle;
  readonly testID?: string;
  readonly onTextChange?: (text: string) => void;
}

/**
 * Direct-to-SAB React 19 wrapper around `@ns-experiment/core`'s `"ns/TextView"`
 * (`NsTextViewWidgetPlugin` — native Android multiline `EditText` with `Gravity.TOP | START`).
 */
export function NativeTextView({
  text,
  hint,
  textColor,
  hintColor,
  fontSize = 16,
  minLines = 5,
  maxLines = 12,
  maxLength,
  editable = true,
  backgroundColor,
  cornerRadius = 12,
  focus = false,
  style,
  testID,
  onTextChange,
}: NativeTextViewProps) {
  const host = useNsReactHost();
  const useNativeTextView = isDynamicWidgetRegistered('ns/TextView', host?.platform);
  const containerRef = useRef<NsReactInstance | null>(null);
  const ctrlRef = useRef<TextViewController | null>(null);

  const onTextChangeRef = useRef(onTextChange);
  onTextChangeRef.current = onTextChange;

  const initialPropsRef = useRef({
    text,
    hint,
    textColor,
    hintColor,
    fontSize,
    minLines,
    maxLines,
    maxLength,
    editable,
    backgroundColor,
    cornerRadius,
    focus,
  });

  useEffect(() => {
    if (!useNativeTextView) return;
    const parent = containerRef.current;
    if (!host || !parent) return;

    if (getActiveWireRegistry() === null) {
      syncWireRegistry();
    }

    const init = initialPropsRef.current;
    const ctrl = new TextViewController(host.kernel, {
      text: init.text,
      hint: init.hint,
      textColor: init.textColor,
      hintColor: init.hintColor,
      fontSize: init.fontSize,
      minLines: init.minLines,
      maxLines: init.maxLines,
      maxLength: init.maxLength,
      editable: init.editable,
      backgroundColor: init.backgroundColor,
      cornerRadius: init.cornerRadius,
      focus: init.focus,
      registerNodeValueListener: (nodeId, listener) =>
        host.registerNodeValueListener(nodeId, listener),
      onTextChange: (next) => {
        onTextChangeRef.current?.(next);
      },
    });

    setStyleF32(host.kernel, ctrl.nodeId, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
    setStyleF32(host.kernel, ctrl.nodeId, StyleProp.HEIGHT, 100, StyleUnit.PERCENT);
    host.kernel.appendChild(parent.id, ctrl.nodeId);

    ctrlRef.current = ctrl;
    host.hostConfig.flush();

    return () => {
      ctrlRef.current = null;
      ctrl.dispose();
      try {
        host.kernel.removeChild(parent.id, ctrl.nodeId);
        destroyNode(host.kernel, ctrl.nodeId);
        host.hostConfig.flush();
      } catch {
        // Ignore teardown races if root already unmounted.
      }
    };
  }, [host, useNativeTextView]);

  useEffect(() => {
    if (!useNativeTextView) return;
    const ctrl = ctrlRef.current;
    if (!ctrl || !host) return;
    if (ctrl.text !== text) {
      ctrl.setText(text);
      host.hostConfig.flush();
    }
  }, [host, text, useNativeTextView]);

  useEffect(() => {
    if (!useNativeTextView) return;
    const ctrl = ctrlRef.current;
    if (!ctrl || !host) return;
    if (hint !== undefined) ctrl.setHint(hint);
    if (textColor !== undefined) ctrl.setTextColor(textColor);
    if (hintColor !== undefined) ctrl.setHintColor(hintColor);
    if (backgroundColor !== undefined) ctrl.setBackgroundColor(backgroundColor);
    ctrl.setEditable(editable);
    host.hostConfig.flush();
  }, [backgroundColor, editable, hint, hintColor, host, textColor, useNativeTextView]);

  if (!useNativeTextView) {
    return (
      <TextField
        testID={testID}
        text={text}
        hint={hint}
        editable={editable}
        onTextChange={(ev) => onTextChangeRef.current?.(String(ev.value ?? ''))}
        style={{
          width: '100%',
          height: 180,
          fontSize,
          color: textColor,
          backgroundColor,
          borderRadius: cornerRadius,
          padding: 12,
          ...style,
        }}
      />
    );
  }

  return (
    <ContentView
      ref={containerRef}
      testID={testID}
      style={{
        width: '100%',
        height: 180,
        backgroundColor,
        borderRadius: cornerRadius,
        overflow: 'hidden',
        ...style,
      }}
    />
  );
}

export interface NativeActivityIndicatorProps {
  readonly busy?: boolean;
  readonly color?: string;
  readonly size?: number;
  readonly style?: NsReactStyle;
  readonly testID?: string;
}

/**
 * Direct-to-SAB React 19 wrapper around `@ns-experiment/core`'s `"ns/ActivityIndicator"`
 * (`NsProgressWidgetPlugin` — native indeterminate Android `ProgressBar`).
 */
export function NativeActivityIndicator({
  busy = true,
  color,
  size = 18,
  style,
  testID,
}: NativeActivityIndicatorProps) {
  const host = useNsReactHost();
  const useNativeIndicator = isDynamicWidgetRegistered('ns/ActivityIndicator', host?.platform);
  const containerRef = useRef<NsReactInstance | null>(null);
  const ctrlRef = useRef<ActivityIndicatorController | null>(null);

  const initBusyRef = useRef(busy);
  const initColorRef = useRef(color);

  useEffect(() => {
    if (!useNativeIndicator) return;
    const parent = containerRef.current;
    if (!host || !parent) return;

    if (getActiveWireRegistry() === null) {
      syncWireRegistry();
    }

    const ctrl = new ActivityIndicatorController(host.kernel, {
      busy: initBusyRef.current,
      color: initColorRef.current,
    });

    setStyleF32(host.kernel, ctrl.nodeId, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
    setStyleF32(host.kernel, ctrl.nodeId, StyleProp.HEIGHT, 100, StyleUnit.PERCENT);
    host.kernel.appendChild(parent.id, ctrl.nodeId);

    ctrlRef.current = ctrl;
    host.hostConfig.flush();

    return () => {
      ctrlRef.current = null;
      ctrl.dispose();
      try {
        host.kernel.removeChild(parent.id, ctrl.nodeId);
        destroyNode(host.kernel, ctrl.nodeId);
        host.hostConfig.flush();
      } catch {
        // Ignore teardown races.
      }
    };
  }, [host, useNativeIndicator]);

  useEffect(() => {
    if (!useNativeIndicator) return;
    const ctrl = ctrlRef.current;
    if (!ctrl || !host) return;
    ctrl.setBusy(busy);
    if (color !== undefined) ctrl.setColor(color);
    host.hostConfig.flush();
  }, [busy, color, host, useNativeIndicator]);

  if (!useNativeIndicator) {
    if (!busy) return null;
    return (
      <View
        testID={testID}
        style={{
          width: size,
          height: size,
          borderRadius: Math.round(size / 2),
          borderWidth: 2,
          borderColor: color ?? '#38BDF8',
          flexShrink: 0,
          ...style,
        }}
      />
    );
  }

  return (
    <ContentView
      ref={containerRef}
      testID={testID}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        ...style,
      }}
    />
  );
}

export interface RichPostTextProps {
  readonly text: string;
  readonly palette: ThemePalette;
  readonly style?: NsReactStyle;
  readonly testID?: string;
  readonly onMentionTap?: (handle: string) => void;
  readonly onHashtagTap?: (hashtag: string) => void;
  readonly onUrlTap?: (url: string) => void;
}

/**
 * Native `FormattedString` / `Span` rich social text (`OP_WIDGET_TEXT` `propId = 120`):
 * renders colored clickable `@mentions`, `#hashtags`, URLs, bold/italic, and inline code
 * directly via Android `SpannableStringBuilder` + `spanTap` value events.
 */
export function RichPostText({
  text,
  palette,
  style,
  testID,
  onMentionTap,
  onHashtagTap,
  onUrlTap,
}: RichPostTextProps) {
  const host = useNsReactHost();
  const textRef = useRef<NsReactInstance | null>(null);

  const mentionCbRef = useRef(onMentionTap);
  const hashtagCbRef = useRef(onHashtagTap);
  const urlCbRef = useRef(onUrlTap);
  mentionCbRef.current = onMentionTap;
  hashtagCbRef.current = onHashtagTap;
  urlCbRef.current = onUrlTap;

  const spans = useMemo(
    () =>
      parseMarkdownToSpans(text, {
        baseColor: (typeof style?.color === 'string' ? style.color : undefined) ?? palette.textPrimary,
        linkColor: palette.accent,
        mentionColor: palette.accent,
        hashtagColor: palette.accent,
        codeColor: palette.textPrimary,
        codeBackgroundColor: palette.surfaceElevated,
        detectMentions: true,
        detectHashtags: true,
        detectTimestamps: false,
      }),
    [palette.accent, palette.surfaceElevated, palette.textPrimary, style?.color, text],
  );

  useEffect(() => {
    const node = textRef.current;
    if (!host || !node) return;
    applyFormattedSpans(host.kernel, node.id, spans);
    host.hostConfig.flush();
  }, [host, spans]);

  useEffect(() => {
    const node = textRef.current;
    if (!host || !node) return;
    return host.registerNodeValueListener(node.id, (eventName, rawValue) => {
      if (eventName !== SPAN_TAP_EVENT || !rawValue) return;
      if (rawValue.startsWith('mention:')) {
        const handle = rawValue.slice('mention:'.length);
        if (handle) mentionCbRef.current?.(handle);
      } else if (rawValue.startsWith('hashtag:')) {
        const tag = rawValue.slice('hashtag:'.length);
        if (tag) hashtagCbRef.current?.(`#${tag}`);
      } else if (rawValue.startsWith('issue:')) {
        const issue = rawValue.slice('issue:'.length);
        if (issue) hashtagCbRef.current?.(`#${issue}`);
      } else if (rawValue.startsWith('http://') || rawValue.startsWith('https://')) {
        urlCbRef.current?.(rawValue);
      }
    });
  }, [host]);

  return (
    <Text
      ref={textRef}
      testID={testID}
      text={text}
      style={{
        fontSize: 15,
        color: palette.textPrimary,
        textWrap: true,
        ...style,
      }}
    />
  );
}
