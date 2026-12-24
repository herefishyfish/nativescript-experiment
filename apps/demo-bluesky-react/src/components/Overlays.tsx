import { useCallback, useEffect, useRef } from 'react';
import {
  Image,
  Text,
  View,
  useNsReactHost,
  useOptionalNavigation,
  type NavBackInterceptor,
  type NavBackRegistrationOptions,
  type NsReactInstance,
} from '@ns-experiment/react';
import type { BskyImageEmbed, BskyPost } from '../models/bluesky.js';
import {
  SPRING_BOUNCY,
  SPRING_SHEET,
  SPRING_SNAPPY,
  animateBatch,
  animateInstance,
} from '../services/animations.js';
import type { ThemePalette } from '../services/theme.js';

export interface SheetAction {
  readonly label: string;
  readonly icon: string;
  readonly tint?: string;
  readonly onPress: () => void;
}

export type BackInterceptorRegistrar = (
  interceptor: NavBackInterceptor,
  options?: NavBackRegistrationOptions,
) => () => void;

export const BACK_PRIORITY_ACTION_SHEET = 150;
export const BACK_PRIORITY_LIGHTBOX = 200;

export function ActionSheetOverlay({
  title,
  subtitle,
  actions,
  palette,
  registerBackInterceptor,
  onClose,
}: {
  readonly title: string;
  readonly subtitle?: string;
  readonly actions: readonly SheetAction[];
  readonly palette: ThemePalette;
  readonly registerBackInterceptor?: BackInterceptorRegistrar;
  readonly onClose: () => void;
}) {
  const host = useNsReactHost();
  const nav = useOptionalNavigation();
  const backdropRef = useRef<NsReactInstance | null>(null);
  const sheetRef = useRef<NsReactInstance | null>(null);
  const rowRefs = useRef<(NsReactInstance | null)[]>([]);
  const closingRef = useRef(false);

  useEffect(() => {
    if (!host) return;
    const entries: { instance: NsReactInstance | null | undefined; spec: any }[] = [
      {
        instance: backdropRef.current,
        spec: {
          kind: 'timing',
          durationMs: 180,
          curve: 'easeOut',
          fill: 'forwards',
          from: { opacity: 0 },
          to: { opacity: 1 },
        },
      },
      {
        instance: sheetRef.current,
        spec: {
          ...SPRING_SHEET,
          fill: 'forwards',
          from: { translateY: 280, scaleX: 0.96, scaleY: 0.96 },
          to: { translateY: 0, scaleX: 1, scaleY: 1 },
        },
      },
    ];
    for (let i = 0; i < actions.length; i++) {
      entries.push({
        instance: rowRefs.current[i],
        spec: {
          ...SPRING_SNAPPY,
          delayMs: 40 + i * 38,
          fill: 'both',
          from: { translateY: 22, opacity: 0 },
          to: { translateY: 0, opacity: 1 },
        },
      });
    }
    const handles = animateBatch(host, entries);
    return () => {
      for (const h of handles) h.cancel({ commit: true });
      host.kernel.flush();
    };
  }, [host, actions.length]);

  const dismiss = useCallback(
    (after?: () => void) => {
      if (closingRef.current) return;
      closingRef.current = true;
      const isNativeAnim = Boolean(host && (host.isNativeNapiBackend || host.androidRuntime));
      if (!host || !isNativeAnim) {
        onClose();
        after?.();
        return;
      }
      animateBatch(host, [
        {
          instance: backdropRef.current,
          spec: {
            kind: 'timing',
            durationMs: 155,
            curve: 'easeIn',
            fill: 'forwards',
            from: { opacity: 1 },
            to: { opacity: 0 },
          },
        },
        {
          instance: sheetRef.current,
          spec: {
            kind: 'timing',
            durationMs: 155,
            curve: 'easeIn',
            fill: 'forwards',
            from: { translateY: 0 },
            to: { translateY: 280 },
          },
        },
      ]);
      setTimeout(() => {
        onClose();
        after?.();
      }, 160);
    },
    [host, onClose],
  );

  const registerBack = registerBackInterceptor ?? nav?.registerBackInterceptor;
  useEffect(() => {
    if (!registerBack) return;
    return registerBack(
      () => {
        dismiss();
        return true;
      },
      { priority: BACK_PRIORITY_ACTION_SHEET },
    );
  }, [dismiss, registerBack]);

  return (
    <View
      ref={backdropRef}
      onTap={() => dismiss()}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        backgroundColor: '#99000000',
        justifyContent: 'flex-end',
      }}
    >
      <View
        ref={sheetRef}
        onTap={() => {}}
        style={{
          width: '100%',
          backgroundColor: palette.surface,
          borderRadius: 20,
          paddingTop: 10,
          paddingBottom: 22,
          paddingLeft: 16,
          paddingRight: 16,
          gap: 6,
          borderWidth: 1,
          borderColor: palette.border,
        }}
      >
        <View
          style={{
            width: 36,
            height: 4,
            borderRadius: 2,
            backgroundColor: palette.border,
            alignSelf: 'center',
            marginBottom: 8,
          }}
        />
        <Text
          text={title}
          style={{ fontSize: 16, fontWeight: 'bold', color: palette.textPrimary }}
        />
        {subtitle ? (
          <Text
            text={subtitle}
            style={{ fontSize: 13, color: palette.textSecondary, marginBottom: 4 }}
          />
        ) : null}
        {actions.map((act, idx) => (
          <View
            key={act.label}
            ref={(el) => {
              rowRefs.current[idx] = el;
            }}
            onTap={() => dismiss(act.onPress)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingTop: 12,
              paddingBottom: 12,
              paddingLeft: 12,
              paddingRight: 12,
              borderRadius: 12,
              backgroundColor: palette.surfaceElevated,
            }}
          >
            <Image
              src={act.icon}
              stretch="aspectFit"
              tintColor={act.tint ?? palette.textPrimary}
              style={{ width: 20, height: 20 }}
            />
            <Text
              text={act.label}
              style={{ fontSize: 15, fontWeight: 'bold', color: act.tint ?? palette.textPrimary }}
            />
          </View>
        ))}
        <View
          onTap={() => dismiss()}
          style={{
            alignItems: 'center',
            paddingTop: 11,
            paddingBottom: 11,
            borderRadius: 12,
            marginTop: 4,
            borderWidth: 1,
            borderColor: palette.border,
          }}
        >
          <Text text="Cancel" style={{ fontSize: 14, fontWeight: 'bold', color: palette.textSecondary }} />
        </View>
      </View>
    </View>
  );
}

export function LightboxOverlay({
  images,
  index,
  registerBackInterceptor,
  onChangeIndex,
  onClose,
}: {
  readonly images: readonly BskyImageEmbed[];
  readonly index: number;
  readonly registerBackInterceptor?: BackInterceptorRegistrar;
  readonly onChangeIndex: (next: number) => void;
  readonly onClose: () => void;
}) {
  const host = useNsReactHost();
  const nav = useOptionalNavigation();
  const backdropRef = useRef<NsReactInstance | null>(null);
  const photoRef = useRef<NsReactInstance | null>(null);
  const prevIdxRef = useRef<number>(index);
  const closingRef = useRef(false);

  useEffect(() => {
    if (!host) return;
    const handles = animateBatch(host, [
      {
        instance: backdropRef.current,
        spec: {
          kind: 'timing',
          durationMs: 180,
          curve: 'easeOut',
          fill: 'forwards',
          from: { opacity: 0 },
          to: { opacity: 1 },
        },
      },
      {
        instance: photoRef.current,
        spec: {
          ...SPRING_SNAPPY,
          fill: 'forwards',
          from: { scaleX: 0.72, scaleY: 0.72, opacity: 0 },
          to: { scaleX: 1, scaleY: 1, opacity: 1 },
        },
      },
    ]);
    return () => {
      for (const h of handles) h.cancel({ commit: true });
      host.kernel.flush();
    };
  }, [host]);

  useEffect(() => {
    if (!host || prevIdxRef.current === index) return;
    const dir = index > prevIdxRef.current ? 1 : -1;
    prevIdxRef.current = index;
    animateInstance(host, photoRef.current, {
      ...SPRING_SNAPPY,
      fill: 'forwards',
      from: { translateX: dir * 64, scaleX: 0.93, scaleY: 0.93, opacity: 0.2 },
      to: { translateX: 0, scaleX: 1, scaleY: 1, opacity: 1 },
    });
  }, [host, index]);

  const dismiss = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    const isNativeAnim = Boolean(host && (host.isNativeNapiBackend || host.androidRuntime));
    if (!host || !isNativeAnim) {
      onClose();
      return;
    }
    animateBatch(host, [
      {
        instance: backdropRef.current,
        spec: {
          kind: 'timing',
          durationMs: 150,
          curve: 'easeIn',
          fill: 'forwards',
          from: { opacity: 1 },
          to: { opacity: 0 },
        },
      },
      {
        instance: photoRef.current,
        spec: {
          kind: 'timing',
          durationMs: 150,
          curve: 'easeIn',
          fill: 'forwards',
          from: { scaleX: 1, scaleY: 1, opacity: 1 },
          to: { scaleX: 0.78, scaleY: 0.78, opacity: 0 },
        },
      },
    ]);
    setTimeout(onClose, 155);
  }, [host, onClose]);

  const registerBack = registerBackInterceptor ?? nav?.registerBackInterceptor;
  useEffect(() => {
    if (!registerBack) return;
    return registerBack(
      () => {
        dismiss();
        return true;
      },
      { priority: BACK_PRIORITY_LIGHTBOX },
    );
  }, [dismiss, registerBack]);

  const current = images[index] ?? images[0];
  if (!current) return null;

  return (
    <View
      ref={backdropRef}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        backgroundColor: '#F2000000',
        flexDirection: 'column',
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 12,
          paddingBottom: 12,
          paddingLeft: 16,
          paddingRight: 16,
        }}
      >
        <Text
          text={images.length > 1 ? `${index + 1} / ${images.length}` : 'Photo'}
          style={{ fontSize: 15, fontWeight: 'bold', color: '#FFFFFF' }}
        />
        <View
          onTap={dismiss}
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: '#33FFFFFF',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Image src="res://ic_close" stretch="aspectFit" tintColor="#FFFFFF" style={{ width: 18, height: 18 }} />
        </View>
      </View>

      <View ref={photoRef} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 8 }}>
        <Image
          src={current.fullsize || current.thumb}
          stretch="aspectFit"
          style={{ width: '100%', height: '100%' }}
        />
      </View>

      {images.length > 1 ? (
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingLeft: 20,
            paddingRight: 20,
            paddingBottom: 10,
          }}
        >
          <View
            onTap={() => onChangeIndex((index - 1 + images.length) % images.length)}
            style={{
              paddingTop: 8,
              paddingBottom: 8,
              paddingLeft: 18,
              paddingRight: 18,
              borderRadius: 18,
              backgroundColor: '#33FFFFFF',
            }}
          >
            <Text text="‹ Prev" style={{ fontSize: 14, fontWeight: 'bold', color: '#FFFFFF' }} />
          </View>
          <View
            onTap={() => onChangeIndex((index + 1) % images.length)}
            style={{
              paddingTop: 8,
              paddingBottom: 8,
              paddingLeft: 18,
              paddingRight: 18,
              borderRadius: 18,
              backgroundColor: '#33FFFFFF',
            }}
          >
            <Text text="Next ›" style={{ fontSize: 14, fontWeight: 'bold', color: '#FFFFFF' }} />
          </View>
        </View>
      ) : null}

      {current.alt ? (
        <View
          style={{
            paddingTop: 10,
            paddingBottom: 16,
            paddingLeft: 16,
            paddingRight: 16,
            backgroundColor: '#99000000',
          }}
        >
          <Text
            text={`ALT: ${current.alt}`}
            style={{ fontSize: 13, color: '#E2E8F0', textWrap: true }}
          />
        </View>
      ) : null}
    </View>
  );
}

export interface ToastState {
  readonly message: string;
  readonly actionText?: string;
  readonly onAction?: () => void;
}

export function SnackbarOverlay({
  toast,
  palette,
  onDismiss,
}: {
  readonly toast: ToastState;
  readonly palette: ThemePalette;
  readonly onDismiss: () => void;
}) {
  const host = useNsReactHost();
  const barRef = useRef<NsReactInstance | null>(null);

  useEffect(() => {
    if (!host) return;
    const handle = animateInstance(host, barRef.current, {
      ...SPRING_BOUNCY,
      fill: 'forwards',
      from: { translateY: 68, scaleX: 0.9, scaleY: 0.9, opacity: 0 },
      to: { translateY: 0, scaleX: 1, scaleY: 1, opacity: 1 },
    });
    return () => {
      handle?.cancel({ commit: true });
      host.kernel.flush();
    };
  }, [host, toast.message]);

  return (
    <View
      ref={barRef}
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: 76,
        backgroundColor: palette.surfaceElevated,
        borderColor: palette.border,
        borderWidth: 1,
        borderRadius: 14,
        paddingTop: 12,
        paddingBottom: 12,
        paddingLeft: 16,
        paddingRight: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <Text
        text={toast.message}
        style={{ flex: 1, fontSize: 14, color: palette.textPrimary }}
      />
      {toast.actionText && toast.onAction ? (
        <View
          onTap={() => {
            const fn = toast.onAction;
            onDismiss();
            fn?.();
          }}
          style={{ paddingLeft: 12 }}
        >
          <Text
            text={toast.actionText}
            style={{ fontSize: 14, fontWeight: 'bold', color: palette.accent }}
          />
        </View>
      ) : null}
    </View>
  );
}

export function buildRepostSheetActions(
  post: BskyPost,
  palette: ThemePalette,
  handlers: { onRepost: () => void; onQuote: () => void },
): readonly SheetAction[] {
  return [
    {
      label: post.reposted ? 'Remove Repost' : 'Repost',
      icon: 'res://ic_repost',
      tint: post.reposted ? palette.danger : palette.repost,
      onPress: handlers.onRepost,
    },
    {
      label: 'Quote Post',
      icon: 'res://ic_quote',
      tint: palette.accent,
      onPress: handlers.onQuote,
    },
  ];
}
