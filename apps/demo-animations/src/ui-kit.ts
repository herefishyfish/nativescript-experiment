/**
 * Shared dark-theme UI primitives for the spacious Pixel 7 animation showcase.
 */
import {
  AbsoluteLayout,
  Button,
  FlexboxLayout,
  Label,
  StackLayout,
} from '@ns-experiment/compat';

export interface DemoStageCard {
  readonly card: StackLayout;
  readonly stage: AbsoluteLayout;
  readonly controls: FlexboxLayout;
  readonly statusLabel: Label;
}

export function makeDemoStageCard(
  badge: string,
  title: string,
  subtitle: string,
  stageHeight: number,
  badgeColor = '#38bdf8',
): DemoStageCard {
  const card = new StackLayout();
  card.backgroundColor = '#151e30';
  card.borderRadius = 18;
  card.borderWidth = 1;
  card.borderColor = '#24324a';
  card.padding = 16;
  card.marginBottom = 20;

  const headerRow = new FlexboxLayout();
  headerRow.alignItems = 'center';
  headerRow.marginBottom = 6;

  const pill = new Label();
  pill.text = badge;
  pill.color = '#090f1d';
  pill.backgroundColor = badgeColor;
  pill.fontSize = 10;
  pill.fontWeight = 'bold';
  pill.borderRadius = 6;
  pill.paddingLeft = 8;
  pill.paddingRight = 8;
  pill.paddingTop = 3;
  pill.paddingBottom = 3;
  pill.marginRight = 8;
  headerRow.addChild(pill);

  const h = new Label();
  h.text = title;
  h.color = '#f8fafc';
  h.fontSize = 16;
  h.fontWeight = 'bold';
  headerRow.addChild(h);
  card.addChild(headerRow);

  const sub = new Label();
  sub.text = subtitle;
  sub.color = '#94a3b8';
  sub.fontSize = 12;
  sub.textWrap = true;
  sub.marginBottom = 14;
  card.addChild(sub);

  const stage = new AbsoluteLayout();
  stage.backgroundColor = '#090f1d';
  stage.borderRadius = 16;
  stage.borderWidth = 1;
  stage.borderColor = '#1e293b';
  stage.height = stageHeight;
  stage.marginBottom = 14;
  card.addChild(stage);

  const statusLabel = new Label();
  statusLabel.text = '';
  statusLabel.color = '#64748b';
  statusLabel.fontSize = 11;
  statusLabel.marginBottom = 10;
  card.addChild(statusLabel);

  const controls = new FlexboxLayout();
  controls.flexWrap = 'wrap';
  card.addChild(controls);

  return { card, stage, controls, statusLabel };
}

export function makeActionButton(text: string, bg: string, onTap: () => void): Button {
  const btn = new Button();
  btn.text = text;
  btn.backgroundColor = bg;
  btn.color = '#ffffff';
  btn.fontSize = 12;
  btn.fontWeight = 'bold';
  btn.height = 40;
  btn.borderRadius = 10;
  btn.marginRight = 8;
  btn.marginBottom = 8;
  btn.paddingLeft = 14;
  btn.paddingRight = 14;
  btn.on('tap', onTap);
  return btn;
}

export function placeAbs<T extends { left: number; top: number }>(
  view: T,
  left: number,
  top: number,
): T {
  view.left = left;
  view.top = top;
  return view;
}
