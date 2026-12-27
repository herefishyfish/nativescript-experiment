/**
 * Juicy 90Hz native Choreographer micro-interaction burst for Like & Repost actions.
 * Renders a centered floating heart/repost pop surrounded by 8 radial confetti particles,
 * animated entirely on Android's UI thread via `"NSA1"` SAB batches.
 */
import { useEffect, useRef } from 'react';
import { Image, View, useNsReactHost, type NsReactInstance } from '@ns-experiment/react';
import { animateBatch } from '../services/animations.js';

export interface CelebrationBurst {
  readonly id: number;
  readonly kind: 'like' | 'repost';
}

const LIKE_COLORS = [
  '#F43F5E',
  '#FB7185',
  '#EC4899',
  '#F59E0B',
  '#38BDF8',
  '#A855F7',
  '#F43F5E',
  '#FBBF24',
];

const REPOST_COLORS = [
  '#10B981',
  '#34D399',
  '#06B6D4',
  '#22C55E',
  '#38BDF8',
  '#14B8A6',
  '#10B981',
  '#6EE7B7',
];

export function CelebrationFx({
  burst,
  onDone,
}: {
  readonly burst: CelebrationBurst;
  readonly onDone: (id: number) => void;
}) {
  const host = useNsReactHost();
  const badgeRef = useRef<NsReactInstance | null>(null);
  const ringRef = useRef<NsReactInstance | null>(null);
  const particleRefs = useRef<(NsReactInstance | null)[]>([]);

  const isLike = burst.kind === 'like';
  const colors = isLike ? LIKE_COLORS : REPOST_COLORS;
  const accent = isLike ? '#F43F5E' : '#10B981';

  useEffect(() => {
    if (!host) return;
    const entries: { instance: NsReactInstance | null | undefined; spec: any }[] = [];

    // Main heart / repost badge pop + fade out
    entries.push({
      instance: badgeRef.current,
      spec: {
        kind: 'keyframes',
        durationMs: 620,
        fill: 'forwards',
        keyframes: [
          {
            offset: 0,
            scaleX: 0.25,
            scaleY: 0.25,
            rotate: isLike ? -22 : -180,
            opacity: 0,
          },
          {
            offset: 0.35,
            scaleX: 1.28,
            scaleY: 1.28,
            rotate: isLike ? 8 : 0,
            opacity: 1,
          },
          {
            offset: 0.62,
            scaleX: 1.0,
            scaleY: 1.0,
            rotate: 0,
            opacity: 1,
          },
          {
            offset: 1,
            scaleX: 0.72,
            scaleY: 0.72,
            rotate: isLike ? 0 : 45,
            opacity: 0,
          },
        ],
      },
    });

    // Expanding shockwave ring
    entries.push({
      instance: ringRef.current,
      spec: {
        kind: 'timing',
        durationMs: 460,
        curve: 'easeOut',
        fill: 'forwards',
        from: { scaleX: 0.4, scaleY: 0.4, opacity: 0.9 },
        to: { scaleX: 2.4, scaleY: 2.4, opacity: 0 },
      },
    });

    // 8 radial confetti orbs bursting outward in a full 360deg halo
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI * 2) / 8 + (isLike ? 0.2 : 0);
      const radius = i % 2 === 0 ? 92 : 68;
      entries.push({
        instance: particleRefs.current[i],
        spec: {
          kind: 'timing',
          delayMs: (i % 2) * 35,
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
    const timer = setTimeout(() => onDone(burst.id), 680);
    return () => {
      clearTimeout(timer);
      for (const h of handles) h.cancel({ commit: false });
      host.kernel.flush();
    };
  }, [host, burst.id, isLike, onDone]);

  const stageSize = 240;
  const stageCenter = stageSize / 2;
  const badgeSize = 76;
  const badgeOffset = stageCenter - badgeSize / 2;

  return (
    <View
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
      <View
        style={{
          width: stageSize,
          height: stageSize,
        }}
      >
        {/* Expanding halo ring */}
        <View
          ref={ringRef}
          style={{
            position: 'absolute',
            left: badgeOffset,
            top: badgeOffset,
            width: badgeSize,
            height: badgeSize,
            borderRadius: badgeSize / 2,
            borderWidth: 3,
            borderColor: accent,
            backgroundColor: 'transparent',
            opacity: 0,
          }}
        />

        {/* 8 Radial confetti orbs */}
        {colors.map((c, idx) => {
          const size = idx % 2 === 0 ? 14 : 10;
          const offset = stageCenter - size / 2;
          return (
            <View
              key={idx}
              ref={(el) => {
                particleRefs.current[idx] = el;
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
        })}

        {/* Central heart / repost medallion */}
        <View
          ref={badgeRef}
          style={{
            position: 'absolute',
            left: badgeOffset,
            top: badgeOffset,
            width: badgeSize,
            height: badgeSize,
            borderRadius: badgeSize / 2,
            backgroundColor: accent,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: 0,
          }}
        >
          <Image
            src={isLike ? 'res://ic_heart_filled' : 'res://ic_repost'}
            stretch="aspectFit"
            tintColor="#FFFFFF"
            style={{ width: 38, height: 38 }}
          />
        </View>
      </View>
    </View>
  );
}
