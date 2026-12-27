import { createEffect, createMemo, onCleanup } from 'solid-js';
import {
  SPAN_TAP_EVENT,
  applyFormattedSpans,
  type FormattedSpanInput,
} from '@ns-experiment/core';
import {
  Text,
  useNsSolidHost,
  type NsSolidNode,
  type NsSolidStyle,
} from '@ns-experiment/solid';

export interface RichTextProps {
  readonly spans: readonly FormattedSpanInput[];
  readonly testID?: string | undefined;
  readonly style?: NsSolidStyle | undefined;
  readonly onSpanTap?: ((link: string) => void) | undefined;
}

/**
 * Renders native Android `FormattedString` / `SpannableStringBuilder` rich text
 * (`OP_WIDGET_TEXT = 0xA1`, `propId = 120`) with colored, bold, monospace, and
 * clickable spans (`spanTap` value event) plus plain-text fallback for accessibility.
 */
export function RichText(props: RichTextProps) {
  const host = useNsSolidHost();
  let textNode: NsSolidNode | null = null;

  const plainText = createMemo(() =>
    props.spans.map((s) => ('t' in s ? s.t : s.text)).join(''),
  );

  createEffect(() => {
    const node = textNode;
    const spans = props.spans;
    if (!host || !node) return;
    applyFormattedSpans(host.kernel, node.id, spans);
  });

  createEffect(() => {
    const node = textNode;
    const onTap = props.onSpanTap;
    if (!host || !node || !onTap) return;
    const unsub = host.registerNodeValueListener(node.id, (eventName, rawValue) => {
      if (eventName === SPAN_TAP_EVENT && rawValue) {
        onTap(rawValue);
      }
    });
    onCleanup(unsub);
  });

  return (
    <Text
      testID={props.testID}
      ref={(el: NsSolidNode) => (textNode = el)}
      style={props.style}
    >
      {plainText()}
    </Text>
  );
}
