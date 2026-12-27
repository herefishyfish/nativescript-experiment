import { createEffect, onCleanup } from 'solid-js';
import {
  Image,
  Text,
  View,
  useNsSolidHost,
  type NsSolidNode,
} from '@ns-experiment/solid';
import type { ToastNotice } from '../models/market.js';
import { SPRING_BOUNCY, animateNode } from '../services/animations.js';
import type { ThemePalette } from '../services/theme.js';

export interface ToastOverlayProps {
  readonly toast: ToastNotice;
  readonly palette: ThemePalette;
  readonly onDismiss: () => void;
}

export function ToastOverlay(props: ToastOverlayProps) {
  const host = useNsSolidHost();
  let barNode: NsSolidNode | null = null;

  const toneColor = () =>
    props.toast.tone === 'bull'
      ? props.palette.bull
      : props.toast.tone === 'bear'
        ? props.palette.bear
        : props.palette.accent;

  createEffect(() => {
    void props.toast.id;
    if (!host || !barNode) return;
    const handle = animateNode(host, barNode, {
      ...SPRING_BOUNCY,
      fill: 'forwards',
      from: { translateY: 48, scaleX: 0.94, scaleY: 0.94 },
      to: { translateY: 0, scaleX: 1, scaleY: 1 },
    });
    onCleanup(() => {
      handle?.cancel({ commit: true });
      host.kernel.flush();
    });
  });

  return (
    <View
      testID="floating-toast"
      ref={(el: NsSolidNode) => (barNode = el)}
      onTap={props.onDismiss}
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: 78,
        minHeight: 50,
        backgroundColor: props.palette.mode === 'light' ? '#FFFFFF' : '#111827',
        borderColor: toneColor(),
        borderWidth: 2,
        borderRadius: 14,
        boxShadow: '0 6px 16px rgba(0, 0, 0, 0.42)',
        paddingTop: 12,
        paddingBottom: 12,
        paddingLeft: 14,
        paddingRight: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          backgroundColor: toneColor(),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Image
          src={props.toast.tone === 'bear' ? 'res://ic_bolt' : 'res://ic_check'}
          stretch="aspectFit"
          tintColor="#07090E"
          style={{ width: 14, height: 14 }}
        />
      </View>
      <Text
        testID="floating-toast-text"
        style={{ flexGrow: 1, fontSize: 13, bold: true, color: props.palette.textPrimary }}
      >
        {props.toast.message}
      </Text>
    </View>
  );
}
