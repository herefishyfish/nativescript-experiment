/**
 * Reusable cross-platform desktop UI builders on top of `@ns-experiment/compat`.
 */

import {
  Button,
  Label,
  StackLayout,
  type HorizontalAlignmentValue,
  type TextAlignmentValue,
  type VerticalAlignmentValue,
  type View,
} from '@ns-experiment/compat';
import type { ThemeController, ThemePalette } from './theme.js';

export interface TextOpts {
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  width?: number;
  height?: number;
  textAlignment?: TextAlignmentValue;
  textWrap?: boolean;
  marginTop?: number;
  marginBottom?: number;
  marginLeft?: number;
  marginRight?: number;
  padding?: number;
  horizontalAlignment?: HorizontalAlignmentValue;
  verticalAlignment?: VerticalAlignmentValue;
  color?: (p: ThemePalette) => string;
  backgroundColor?: (p: ThemePalette) => string;
  borderRadius?: number;
}

export function makeLabel(theme: ThemeController, text: string, opts?: TextOpts): Label {
  const lbl = new Label();
  lbl.text = text;
  lbl.fontSize = opts?.fontSize ?? 13;
  if (opts?.bold) {
    lbl.fontWeight = 'bold';
  }
  if (opts?.italic) {
    lbl.fontStyle = 'italic';
  }
  if (opts?.width !== undefined) lbl.width = opts.width;
  if (opts?.height !== undefined) lbl.height = opts.height;
  if (opts?.textAlignment !== undefined) lbl.textAlignment = opts.textAlignment;
  if (opts?.textWrap !== undefined) lbl.textWrap = opts.textWrap;
  if (opts?.marginTop !== undefined) lbl.marginTop = opts.marginTop;
  if (opts?.marginBottom !== undefined) lbl.marginBottom = opts.marginBottom;
  if (opts?.marginLeft !== undefined) lbl.marginLeft = opts.marginLeft;
  if (opts?.marginRight !== undefined) lbl.marginRight = opts.marginRight;
  if (opts?.padding !== undefined) lbl.padding = opts.padding;
  if (opts?.horizontalAlignment !== undefined) lbl.horizontalAlignment = opts.horizontalAlignment;
  if (opts?.verticalAlignment !== undefined) lbl.verticalAlignment = opts.verticalAlignment;
  if (opts?.borderRadius !== undefined) lbl.borderRadius = opts.borderRadius;

  theme.bind((p) => {
    lbl.color = opts?.color ? opts.color(p) : p.textPrimary;
    if (opts?.backgroundColor) {
      lbl.backgroundColor = opts.backgroundColor(p);
    }
  });

  return lbl;
}

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export interface ButtonOpts {
  variant?: ButtonVariant;
  width?: number;
  height?: number;
  fontSize?: number;
  bold?: boolean;
  borderRadius?: number;
  marginRight?: number;
  marginLeft?: number;
  marginTop?: number;
  marginBottom?: number;
  paddingLeft?: number;
  paddingRight?: number;
  horizontalAlignment?: HorizontalAlignmentValue;
  verticalAlignment?: VerticalAlignmentValue;
  onTap?: () => void;
}

export function makeButton(theme: ThemeController, text: string, opts?: ButtonOpts): Button {
  const btn = new Button();
  btn.text = text;
  btn.fontSize = opts?.fontSize ?? 13;
  if (opts?.bold ?? true) {
    btn.fontWeight = 'bold';
  }
  btn.height = opts?.height ?? 36;
  btn.borderRadius = opts?.borderRadius ?? 6;
  btn.borderWidth = 1;
  btn.textAlignment = 'center';
  if (opts?.width !== undefined) btn.width = opts.width;
  if (opts?.marginRight !== undefined) btn.marginRight = opts.marginRight;
  if (opts?.marginLeft !== undefined) btn.marginLeft = opts.marginLeft;
  if (opts?.marginTop !== undefined) btn.marginTop = opts.marginTop;
  if (opts?.marginBottom !== undefined) btn.marginBottom = opts.marginBottom;
  if (opts?.paddingLeft !== undefined) btn.paddingLeft = opts.paddingLeft;
  if (opts?.paddingRight !== undefined) btn.paddingRight = opts.paddingRight;
  if (opts?.horizontalAlignment !== undefined) btn.horizontalAlignment = opts.horizontalAlignment;
  if (opts?.verticalAlignment !== undefined) btn.verticalAlignment = opts.verticalAlignment;

  const variant = opts?.variant ?? 'secondary';
  theme.bind((p) => {
    if (variant === 'primary') {
      btn.backgroundColor = p.accent;
      btn.color = p.mode === 'dark' && p.variant === 'fluent' ? '#0C1824' : p.textOnAccent;
      btn.borderColor = p.accent;
    } else if (variant === 'danger') {
      btn.backgroundColor = p.danger;
      btn.color = p.textOnAccent;
      btn.borderColor = p.danger;
    } else if (variant === 'ghost') {
      btn.backgroundColor = 'transparent';
      btn.color = p.textSecondary;
      btn.borderColor = 'transparent';
    } else {
      btn.backgroundColor = p.secondaryBtnBg;
      btn.color = p.secondaryBtnText;
      btn.borderColor = p.border;
    }
  });

  if (opts?.onTap) {
    btn.on('tap', opts.onTap);
  }
  return btn;
}

export interface CardOpts {
  padding?: number;
  gap?: number;
  marginBottom?: number;
  marginRight?: number;
  height?: number;
  borderRadius?: number;
  accentBorder?: boolean;
}

export function makeCard(theme: ThemeController, opts?: CardOpts): StackLayout {
  const card = new StackLayout();
  card.orientation = 'vertical';
  card.padding = opts?.padding ?? 16;
  card.gap = opts?.gap ?? 10;
  card.borderRadius = opts?.borderRadius ?? 10;
  card.borderWidth = 1;
  if (opts?.marginBottom !== undefined) card.marginBottom = opts.marginBottom;
  if (opts?.marginRight !== undefined) card.marginRight = opts.marginRight;
  if (opts?.height !== undefined) card.height = opts.height;

  theme.bind((p) => {
    card.backgroundColor = p.surface;
    card.borderColor = opts?.accentBorder ? p.accent : p.border;
  });

  return card;
}

export function makeBadge(
  theme: ThemeController,
  text: string,
  colorFn?: (p: ThemePalette) => { bg: string; fg: string },
  width?: number,
): Label {
  const badge = new Label();
  badge.text = text;
  badge.fontSize = 11;
  badge.fontWeight = 'bold';
  badge.height = 24;
  badge.paddingLeft = 10;
  badge.paddingRight = 10;
  badge.borderRadius = 12;
  badge.textAlignment = 'center';
  if (width !== undefined) {
    badge.width = width;
  }

  theme.bind((p) => {
    const resolved = colorFn ? colorFn(p) : { bg: p.accentSoft, fg: p.accent };
    badge.backgroundColor = resolved.bg;
    badge.color = resolved.fg;
  });

  return badge;
}

export function makeTile(
  text: string,
  bg: string,
  fg = '#FFFFFF',
  opts?: {
    width?: number;
    height?: number;
    fontSize?: number;
    marginRight?: number;
    marginBottom?: number;
    borderRadius?: number;
  },
): Label {
  const tile = new Label();
  tile.text = text;
  tile.backgroundColor = bg;
  tile.color = fg;
  tile.fontSize = opts?.fontSize ?? 11;
  tile.fontWeight = 'bold';
  tile.textAlignment = 'center';
  tile.borderRadius = opts?.borderRadius ?? 6;
  if (opts?.width !== undefined) tile.width = opts.width;
  if (opts?.height !== undefined) tile.height = opts.height;
  if (opts?.marginRight !== undefined) tile.marginRight = opts.marginRight;
  if (opts?.marginBottom !== undefined) tile.marginBottom = opts.marginBottom;
  return tile;
}

export function makePageHeader(
  theme: ThemeController,
  title: string,
  subtitle: string,
): StackLayout {
  const header = new StackLayout();
  header.orientation = 'vertical';
  header.gap = 4;
  header.marginBottom = 6;

  header.addChild(
    makeLabel(theme, title, {
      fontSize: 22,
      bold: true,
      height: 30,
      color: (p) => p.textPrimary,
    }),
  );
  header.addChild(
    makeLabel(theme, subtitle, {
      fontSize: 13,
      height: 20,
      color: (p) => p.textMuted,
    }),
  );
  return header;
}

export interface ShowcasePage {
  readonly id: 'overview' | 'layouts' | 'widgets' | 'feed' | 'motion' | 'web-grid' | 'web-css';
  readonly title: string;
  readonly navLabel: string;
  readonly view: View;
  onActivate?(): void;
  onDeactivate?(): void;
  dispose?(): void;
}
