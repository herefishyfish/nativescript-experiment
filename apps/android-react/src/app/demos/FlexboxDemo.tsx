import { useMemo, useState } from 'react';
import { Scroll, Text, View } from '@ns-experiment/react';
import { THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';
import {
  blockStyle,
  cellLabelDarkStyle,
  cellLabelStyle,
  chipRowStyle,
  getChipLabelStyle,
  getChipStyle,
  pageBodyStyle,
  pageScrollStyle,
  screenStyle,
  sectionLabelStyle,
  stageStyle,
  summaryStyle,
} from '../shared/styles.js';

type FlexDir = 'row' | 'row-reverse' | 'column' | 'column-reverse';
type Justify = 'flex-start' | 'center' | 'space-between' | 'space-evenly';
type Align = 'flex-start' | 'center' | 'stretch';
type GapVal = 0 | 8 | 16;

const BOXES = [
  { label: 'A', color: '#6C5CE7', dark: false },
  { label: 'B', color: '#0984E3', dark: false },
  { label: 'C', color: '#00B894', dark: false },
  { label: 'D', color: '#FDCB6E', dark: true },
] as const;

const WRAP_COLORS = [
  { color: '#FF6B6B', dark: false },
  { color: '#4ECDC4', dark: true },
  { color: '#FFD93D', dark: true },
  { color: '#6C5CE7', dark: false },
  { color: '#E84393', dark: false },
  { color: '#00B894', dark: false },
  { color: '#0984E3', dark: false },
] as const;

const GROW_ITEMS = [
  { grow: 1, color: '#FF6B6B', dark: false },
  { grow: 2, color: '#4ECDC4', dark: true },
  { grow: 1, color: '#FFD93D', dark: true },
] as const;

const DIRECTION_OPTIONS: readonly { label: string; value: FlexDir }[] = [
  { label: 'Row', value: 'row' },
  { label: 'Row Rev', value: 'row-reverse' },
  { label: 'Column', value: 'column' },
  { label: 'Col Rev', value: 'column-reverse' },
];

const JUSTIFY_OPTIONS: readonly { label: string; value: Justify }[] = [
  { label: 'Start', value: 'flex-start' },
  { label: 'Center', value: 'center' },
  { label: 'Between', value: 'space-between' },
  { label: 'Evenly', value: 'space-evenly' },
];

const ALIGN_OPTIONS: readonly { label: string; value: Align }[] = [
  { label: 'Start', value: 'flex-start' },
  { label: 'Center', value: 'center' },
  { label: 'Stretch', value: 'stretch' },
];

const GAP_OPTIONS: readonly GapVal[] = [0, 8, 16];

export function FlexboxDemo({ onBack }: { readonly onBack: () => void }) {
  const [direction, setDirection] = useState<FlexDir>('row');
  const [justify, setJustify] = useState<Justify>('flex-start');
  const [align, setAlign] = useState<Align>('center');
  const [gap, setGap] = useState<GapVal>(8);

  const boxWidth = direction.startsWith('row')
    ? 54
    : align === 'stretch'
      ? 'auto'
      : 110;

  const boxHeight = direction.startsWith('row')
    ? align === 'stretch'
      ? 'auto'
      : 52
    : 36;

  const summary = useMemo(
    () =>
      `flex-direction: ${direction}  |  justify: ${justify}  |  align: ${align}  |  gap: ${gap}dp`,
    [direction, justify, align, gap],
  );

  return (
    <View style={screenStyle}>
      <DemoTopbar
        title="Flexbox"
        icon="F"
        color={THEME.purple}
        iconTextColor={THEME.textPrimary}
        onBack={onBack}
      />

      <Scroll style={pageScrollStyle}>
        <View style={pageBodyStyle}>
          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>INTERACTIVE STAGE</Text>
            <View
              style={{
                ...stageStyle,
                height: 220,
                borderColor: THEME.purple,
                flexDirection: direction,
                justifyContent: justify,
                alignItems: align,
                gap,
              }}
            >
              {BOXES.map((box) => (
                <View
                  key={box.label}
                  style={{
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    borderRadius: 10,
                    backgroundColor: box.color,
                    width: boxWidth,
                    height: boxHeight,
                  }}
                >
                  <Text style={box.dark ? cellLabelDarkStyle : cellLabelStyle}>{box.label}</Text>
                </View>
              ))}
            </View>
            <Text maxLines={2} style={summaryStyle}>
              {summary}
            </Text>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>FLEX DIRECTION</Text>
            <View style={chipRowStyle}>
              {DIRECTION_OPTIONS.map((opt) => {
                const active = direction === opt.value;
                return (
                  <View
                    key={opt.value}
                    onTap={() => setDirection(opt.value)}
                    style={getChipStyle(active, 'purple')}
                  >
                    <Text style={getChipLabelStyle(active, 'purple')}>{opt.label}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>JUSTIFY CONTENT</Text>
            <View style={chipRowStyle}>
              {JUSTIFY_OPTIONS.map((opt) => {
                const active = justify === opt.value;
                return (
                  <View
                    key={opt.value}
                    onTap={() => setJustify(opt.value)}
                    style={getChipStyle(active, 'purple')}
                  >
                    <Text style={getChipLabelStyle(active, 'purple')}>{opt.label}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>ALIGN ITEMS</Text>
            <View style={chipRowStyle}>
              {ALIGN_OPTIONS.map((opt) => {
                const active = align === opt.value;
                return (
                  <View
                    key={opt.value}
                    onTap={() => setAlign(opt.value)}
                    style={getChipStyle(active, 'purple')}
                  >
                    <Text style={getChipLabelStyle(active, 'purple')}>{opt.label}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>GAP</Text>
            <View style={chipRowStyle}>
              {GAP_OPTIONS.map((g) => {
                const active = gap === g;
                return (
                  <View
                    key={g}
                    onTap={() => setGap(g)}
                    style={getChipStyle(active, 'purple')}
                  >
                    <Text style={getChipLabelStyle(active, 'purple')}>{g} dp</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>FLEX WRAP · 7 ITEMS</Text>
            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                flexWrap: 'wrap',
                flexShrink: 0,
                backgroundColor: THEME.stage,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: THEME.border,
                padding: 10,
                gap: 8,
              }}
            >
              {WRAP_COLORS.map((c, idx) => (
                <View
                  key={idx}
                  style={{
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    borderRadius: 10,
                    width: 68,
                    height: 44,
                    backgroundColor: c.color,
                  }}
                >
                  <Text style={c.dark ? cellLabelDarkStyle : cellLabelStyle}>{idx + 1}</Text>
                </View>
              ))}
            </View>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>FLEX GROW · 1 : 2 : 1 RATIO</Text>
            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                flexShrink: 0,
                height: 68,
                backgroundColor: THEME.stage,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: THEME.border,
                padding: 10,
                gap: 8,
              }}
            >
              {GROW_ITEMS.map((item, idx) => (
                <View
                  key={idx}
                  style={{
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    borderRadius: 10,
                    height: 46,
                    flexBasis: 0,
                    flexGrow: item.grow,
                    backgroundColor: item.color,
                  }}
                >
                  <Text style={item.dark ? cellLabelDarkStyle : cellLabelStyle}>{item.grow}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
