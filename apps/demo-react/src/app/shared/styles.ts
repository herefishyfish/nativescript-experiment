import type { NsReactStyle } from '@ns-experiment/react';
import { THEME } from '../demos.js';

export const screenStyle: NsReactStyle = {
  display: 'flex',
  flexDirection: 'column',
  flexGrow: 1,
  flexShrink: 1,
  flexBasis: 0,
  minHeight: 0,
  overflow: 'hidden',
  backgroundColor: THEME.canvas,
};

export const pageScrollStyle: NsReactStyle = {
  display: 'flex',
  flexDirection: 'column',
  flexGrow: 1,
  flexShrink: 1,
  flexBasis: 0,
  minHeight: 0,
  overflowX: 'hidden',
  overflowY: 'scroll',
  backgroundColor: THEME.canvas,
};

export const pageBodyStyle: NsReactStyle = {
  display: 'flex',
  flexDirection: 'column',
  flexShrink: 0,
  padding: 16,
  gap: 14,
  backgroundColor: THEME.canvas,
};

export const blockStyle: NsReactStyle = {
  display: 'flex',
  flexDirection: 'column',
  flexShrink: 0,
  gap: 8,
};

export const sectionLabelStyle: NsReactStyle = {
  height: 18,
  fontSize: 11,
  fontWeight: 'bold',
  color: THEME.textMuted,
};

export const cardStyle: NsReactStyle = {
  display: 'flex',
  flexDirection: 'column',
  flexShrink: 0,
  padding: 14,
  gap: 8,
  backgroundColor: THEME.card,
  borderRadius: 14,
  borderWidth: 1,
  borderColor: THEME.border,
};

export const stageStyle: NsReactStyle = {
  display: 'flex',
  flexShrink: 0,
  padding: 12,
  backgroundColor: THEME.stage,
  borderRadius: 16,
  borderWidth: 1.5,
  borderColor: THEME.border,
};

export const chipRowStyle: NsReactStyle = {
  display: 'flex',
  flexDirection: 'row',
  flexShrink: 0,
  height: 38,
  gap: 8,
};

export type ChipAccent = 'purple' | 'blue' | 'cyan' | 'emerald' | 'orange';

const CHIP_ACCENT_COLOR: Readonly<Record<ChipAccent, string>> = {
  purple: THEME.purple,
  blue: THEME.blue,
  cyan: THEME.cyan,
  emerald: THEME.emerald,
  orange: THEME.orange,
};

export function getChipStyle(active: boolean, accent: ChipAccent = 'purple'): NsReactStyle {
  const accentColor = CHIP_ACCENT_COLOR[accent];
  return {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
    height: 38,
    backgroundColor: active ? accentColor : THEME.card,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: active ? accentColor : THEME.border,
  };
}

export function getChipLabelStyle(active: boolean, accent: ChipAccent = 'purple'): NsReactStyle {
  const isLightAccent = accent === 'cyan' || accent === 'emerald';
  return {
    flexGrow: 1,
    height: 22,
    fontSize: 12,
    color: active ? (isLightAccent ? THEME.textDark : THEME.textPrimary) : THEME.textSecondary,
    textAlign: 'center',
    fontWeight: 'bold',
  };
}

export const summaryStyle: NsReactStyle = {
  height: 28,
  fontSize: 11,
  color: THEME.textMuted,
  textAlign: 'center',
};

export const cellLabelStyle: NsReactStyle = {
  width: 44,
  height: 22,
  fontSize: 14,
  color: '#FFFFFF',
  textAlign: 'center',
  fontWeight: 'bold',
};

export const cellLabelDarkStyle: NsReactStyle = {
  ...cellLabelStyle,
  color: THEME.textDark,
};
