/**
 * Cross-platform React 19 live showcase component running on `@ns-experiment/react`
 * through `PlatformHostDriver` — ZERO OS branching!
 *
 * The exact same React component tree drives real native Win32 HWNDs on Windows
 * and real native GTK4 widgets on Linux (and Android Views on Android).
 */

import { createElement, useState, type ReactElement } from 'react';
import {
  Button,
  Slider,
  Switch,
  Text,
  TextField,
  View,
  type NsReactInstance,
} from '@ns-experiment/react';
import type { ThemePalette } from './theme.js';

export interface DesktopReactShowcaseRefs {
  incrementButtonNodeId: number | null;
  textFieldNodeId: number | null;
  switchNodeId: number | null;
  sliderNodeId: number | null;
  counterTextNodeId: number | null;
  getCount(): number;
  getInputText(): string;
  getChecked(): boolean;
  getSliderValue(): number;
}

export interface DesktopReactShowcaseProps {
  readonly palette: ThemePalette;
  readonly osLabel: string;
  readonly backendLabel: string;
  readonly refs?: DesktopReactShowcaseRefs;
}

export function DesktopReactShowcase({
  palette,
  osLabel,
  backendLabel,
  refs,
}: DesktopReactShowcaseProps): ReactElement {
  const [count, setCount] = useState(0);
  const [text, setText] = useState('React 19 on Real Native OS Views');
  const [enabled, setEnabled] = useState(true);
  const [sliderVal, setSliderVal] = useState(65);

  if (refs) {
    refs.getCount = () => count;
    refs.getInputText = () => text;
    refs.getChecked = () => enabled;
    refs.getSliderValue = () => sliderVal;
  }

  return createElement(
    View,
    {
      flexDirection: 'column',
      width: '100%',
      height: '100%',
      padding: 24,
      gap: 16,
      backgroundColor: palette.windowBg,
    },
    // Hero banner
    createElement(
      View,
      {
        flexDirection: 'column',
        padding: 20,
        gap: 8,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: palette.accent,
        backgroundColor: palette.surface,
      },
      createElement(Text, {
        text: `NATIVESCRIPT NEXT  •  REACT 19 LIVE (${osLabel.toUpperCase()})`,
        fontSize: 11,
        bold: true,
        height: 18,
        color: palette.accent,
      }),
      createElement(Text, {
        text: 'React 19 Reconciler -> PlatformHostDriver -> Real Native Views',
        fontSize: 22,
        bold: true,
        height: 32,
        color: palette.textPrimary,
      }),
      createElement(Text, {
        text: `Host: ${backendLabel}  •  Zero OS branching inside @ns-experiment/react`,
        fontSize: 13,
        height: 20,
        color: palette.textSecondary,
      }),
    ),
    // Counter card
    createElement(
      View,
      {
        flexDirection: 'column',
        padding: 18,
        gap: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surface,
      },
      createElement(Text, {
        ref: (inst: NsReactInstance | null) => {
          if (refs) refs.counterTextNodeId = inst ? Number(inst.id) : null;
        },
        text: `React Counter: ${count}`,
        fontSize: 26,
        bold: true,
        height: 38,
        color: palette.textPrimary,
      }),
      createElement(
        View,
        {
          flexDirection: 'row',
          gap: 12,
          height: 40,
        },
        createElement(Button, {
          ref: (inst: NsReactInstance | null) => {
            if (refs) refs.incrementButtonNodeId = inst ? Number(inst.id) : null;
          },
          text: '+1 Increment',
          width: 150,
          height: 38,
          backgroundColor: palette.accent,
          color: palette.mode === 'dark' && palette.variant === 'fluent' ? '#0C1824' : palette.textOnAccent,
          borderRadius: 6,
          onTap: () => setCount((c) => c + 1),
        }),
        createElement(Button, {
          text: '-1 Decrement',
          width: 150,
          height: 38,
          backgroundColor: palette.secondaryBtnBg,
          color: palette.secondaryBtnText,
          borderRadius: 6,
          onTap: () => setCount((c) => c - 1),
        }),
        createElement(Button, {
          text: 'Reset',
          width: 100,
          height: 38,
          backgroundColor: palette.danger,
          color: palette.textOnAccent,
          borderRadius: 6,
          onTap: () => setCount(0),
        }),
      ),
    ),
    // Native Controls card (TextField, Switch, Slider)
    createElement(
      View,
      {
        flexDirection: 'column',
        padding: 18,
        gap: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surface,
      },
      createElement(Text, {
        text: `Live Input Echo: "${text}"`,
        fontSize: 14,
        bold: true,
        height: 22,
        color: palette.accent,
      }),
      createElement(TextField, {
        ref: (inst: NsReactInstance | null) => {
          if (refs) refs.textFieldNodeId = inst ? Number(inst.id) : null;
        },
        text,
        hint: 'Type in native OS TextField...',
        height: 38,
        fontSize: 14,
        backgroundColor: palette.inputBg,
        color: palette.textPrimary,
        onTextChange: (ev) => setText(String(ev.text ?? ev.value ?? '')),
      }),
      createElement(
        View,
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 16,
          height: 36,
        },
        createElement(Switch, {
          ref: (inst: NsReactInstance | null) => {
            if (refs) refs.switchNodeId = inst ? Number(inst.id) : null;
          },
          checked: enabled,
          width: 52,
          height: 28,
          color: palette.accent,
          onCheckedChange: (ev) => setEnabled(Boolean(ev.value)),
        }),
        createElement(Text, {
          text: `Native Switch: ${enabled ? 'ON' : 'OFF'}  •  Slider: ${Math.round(sliderVal)}%`,
          fontSize: 13,
          height: 22,
          color: palette.textSecondary,
        }),
      ),
      createElement(Slider, {
        ref: (inst: NsReactInstance | null) => {
          if (refs) refs.sliderNodeId = inst ? Number(inst.id) : null;
        },
        minValue: 0,
        maxValue: 100,
        value: sliderVal,
        height: 30,
        color: palette.accent,
        onValueChange: (ev) => setSliderVal(Number(ev.value) || 0),
      }),
    ),
  );
}
