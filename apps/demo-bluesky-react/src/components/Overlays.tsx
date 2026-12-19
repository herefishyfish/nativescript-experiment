import { Image, Text, View } from '@ns-experiment/react';
import type { BskyImageEmbed, BskyPost } from '../models/bluesky.js';
import type { ThemePalette } from '../services/theme.js';

export interface SheetAction {
  readonly label: string;
  readonly icon: string;
  readonly tint?: string;
  readonly onPress: () => void;
}

export function ActionSheetOverlay({
  title,
  subtitle,
  actions,
  palette,
  onClose,
}: {
  readonly title: string;
  readonly subtitle?: string;
  readonly actions: readonly SheetAction[];
  readonly palette: ThemePalette;
  readonly onClose: () => void;
}) {
  return (
    <View
      onTap={onClose}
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
        {actions.map((act) => (
          <View
            key={act.label}
            onTap={() => {
              onClose();
              act.onPress();
            }}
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
          onTap={onClose}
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
  onChangeIndex,
  onClose,
}: {
  readonly images: readonly BskyImageEmbed[];
  readonly index: number;
  readonly onChangeIndex: (next: number) => void;
  readonly onClose: () => void;
}) {
  const current = images[index] ?? images[0];
  if (!current) return null;

  return (
    <View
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
          onTap={onClose}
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

      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 8 }}>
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
  return (
    <View
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: 76,
        backgroundColor: palette.surfaceElevated,
        borderColor: palette.border,
        borderWidth: 1,
        borderRadius: 12,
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
