import { For, createEffect, onCleanup } from 'solid-js';
import {
  Image,
  View,
  useNsSolidHost,
  type NsSolidNode,
} from '@ns-experiment/solid';
import type { TradeCelebrationState } from '../models/market.js';
import { animateBatch } from '../services/animations.js';

const BUY_COLORS = [
  '#00E5A0',
  '#34D399',
  '#38BDF8',
  '#22C55E',
  '#06B6D4',
  '#A7F3D0',
  '#00E5A0',
  '#60A5FA',
];

const SELL_COLORS = [
  '#FF4D6D',
  '#FB7185',
  '#F59E0B',
  '#EC4899',
  '#38BDF8',
  '#FDA4AF',
  '#FF4D6D',
  '#FBBF24',
];

export interface CelebrationFxProps {
  readonly burst: TradeCelebrationState;
  readonly onDone: (id: number) => void;
}

/**
 * 90Hz UI-thread Choreographer trade-filled particle burst (`"NSA1"` native SAB batch).
 */
export function CelebrationFx(props: CelebrationFxProps) {
  const host = useNsSolidHost();
  let badgeNode: NsSolidNode | null = null;
  let ringNode: NsSolidNode | null = null;
  const particleNodes: (NsSolidNode | null)[] = [];

  const isBuy = () => props.burst.side === 'buy';
  const accent = () => (isBuy() ? '#00E5A0' : '#FF4D6D');
  const colors = () => (isBuy() ? BUY_COLORS : SELL_COLORS);

  createEffect(() => {
    const id = props.burst.id;
    const buy = isBuy();
    if (!host) return;

    const entries: Array<{ node: NsSolidNode | null | undefined; spec: Parameters<typeof animateBatch>[1][number]['spec'] }> = [
      {
        node: badgeNode,
        spec: {
          kind: 'keyframes',
          durationMs: 620,
          fill: 'forwards',
          keyframes: [
            { offset: 0, scaleX: 0.25, scaleY: 0.25, rotate: buy ? -24 : 24, opacity: 0 },
            { offset: 0.34, scaleX: 1.24, scaleY: 1.24, rotate: 0, opacity: 1 },
            { offset: 0.65, scaleX: 1.0, scaleY: 1.0, rotate: 0, opacity: 1 },
            { offset: 1, scaleX: 0.72, scaleY: 0.72, rotate: 0, opacity: 0 },
          ],
        },
      },
      {
        node: ringNode,
        spec: {
          kind: 'timing',
          durationMs: 480,
          curve: 'easeOut',
          fill: 'forwards',
          from: { scaleX: 0.4, scaleY: 0.4, opacity: 0.9 },
          to: { scaleX: 2.35, scaleY: 2.35, opacity: 0 },
        },
      },
    ];

    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI * 2) / 8 + (buy ? 0.15 : 0);
      const radius = i % 2 === 0 ? 88 : 64;
      entries.push({
        node: particleNodes[i],
        spec: {
          kind: 'timing',
          delayMs: (i % 2) * 32,
          durationMs: 520,
          curve: 'easeOut',
          fill: 'forwards',
          from: { translateX: 0, translateY: 0, scaleX: 1.2, scaleY: 1.2, opacity: 1 },
          to: {
            translateX: Math.round(Math.cos(angle) * radius),
            translateY: Math.round(Math.sin(angle) * radius),
            scaleX: 0.15,
            scaleY: 0.15,
            opacity: 0,
          },
        },
      });
    }

    const handles = animateBatch(host, entries);
    const timer = setTimeout(() => props.onDone(id), 680);
    onCleanup(() => {
      clearTimeout(timer);
      for (const h of handles) h.cancel({ commit: false });
      host.kernel.flush();
    });
  });

  const stageSize = 220;
  const stageCenter = stageSize / 2;
  const badgeSize = 72;
  const badgeOffset = stageCenter - badgeSize / 2;

  return (
    <View
      testID="trade-celebration-fx"
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View style={{ width: stageSize, height: stageSize }}>
        <View
          ref={(el: NsSolidNode) => (ringNode = el)}
          style={{
            position: 'absolute',
            left: badgeOffset,
            top: badgeOffset,
            width: badgeSize,
            height: badgeSize,
            borderRadius: badgeSize / 2,
            borderWidth: 3,
            borderColor: accent(),
            backgroundColor: 'transparent',
            opacity: 0,
          }}
        />

        <For each={colors()}>
          {(c, idx) => {
            const size = idx() % 2 === 0 ? 12 : 9;
            const offset = stageCenter - size / 2;
            return (
              <View
                ref={(el: NsSolidNode) => {
                  particleNodes[idx()] = el;
                }}
                style={{
                  position: 'absolute',
                  left: offset,
                  top: offset,
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  backgroundColor: c,
                  opacity: 0,
                }}
              />
            );
          }}
        </For>

        <View
          testID="celebration-center-badge"
          ref={(el: NsSolidNode) => (badgeNode = el)}
          style={{
            position: 'absolute',
            left: badgeOffset,
            top: badgeOffset,
            width: badgeSize,
            height: badgeSize,
            borderRadius: badgeSize / 2,
            backgroundColor: accent(),
            borderWidth: 3,
            borderColor: '#F8FAFC',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: 0,
          }}
        >
          <Image
            src={isBuy() ? 'res://ic_check' : 'res://ic_bolt'}
            stretch="aspectFit"
            tintColor="#07090E"
            style={{ width: 34, height: 34 }}
          />
        </View>
      </View>
    </View>
  );
}
