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
  summaryStyle,
} from '../shared/styles.js';

type GridTemplate = 'repeat(3, 1fr)' | '1fr 2fr' | '80 1fr 1fr';
type GridGap = 4 | 8 | 12;

const CELLS = [
  { color: '#00B894', dark: false },
  { color: '#E17055', dark: false },
  { color: '#74B9FF', dark: true },
  { color: '#A29BFE', dark: false },
  { color: '#FDCB6E', dark: true },
  { color: '#FF6B6B', dark: false },
] as const;

const TEMPLATE_OPTIONS: readonly { label: string; value: GridTemplate }[] = [
  { label: 'repeat(3, 1fr)', value: 'repeat(3, 1fr)' },
  { label: '1fr 2fr', value: '1fr 2fr' },
  { label: '80 1fr 1fr', value: '80 1fr 1fr' },
];

const GAP_OPTIONS: readonly GridGap[] = [4, 8, 12];

export function GridDemo({ onBack }: { readonly onBack: () => void }) {
  const [template, setTemplate] = useState<GridTemplate>('repeat(3, 1fr)');
  const [gap, setGap] = useState<GridGap>(8);

  const summary = useMemo(
    () => `display: grid  |  grid-template-columns: ${template}  |  gap: ${gap}dp`,
    [template, gap],
  );

  return (
    <View style={screenStyle}>
      <DemoTopbar
        title="CSS Grid"
        icon="G"
        color={THEME.blue}
        iconTextColor={THEME.textPrimary}
        onBack={onBack}
      />

      <Scroll style={pageScrollStyle}>
        <View style={pageBodyStyle}>
          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>INTERACTIVE CSS GRID (RUST TAFFY)</Text>
            <View
              style={{
                display: 'grid',
                gridTemplateColumns: template,
                gap,
                flexShrink: 0,
                padding: 12,
                backgroundColor: THEME.stage,
                borderRadius: 16,
                borderWidth: 1.5,
                borderColor: THEME.blue,
              }}
            >
              {CELLS.map((c, idx) => (
                <View
                  key={idx}
                  style={{
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    height: 58,
                    borderRadius: 10,
                    backgroundColor: c.color,
                  }}
                >
                  <Text style={c.dark ? cellLabelDarkStyle : cellLabelStyle}>{idx + 1}</Text>
                </View>
              ))}
            </View>
            <Text maxLines={2} style={summaryStyle}>
              {summary}
            </Text>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>GRID-TEMPLATE-COLUMNS</Text>
            <View style={chipRowStyle}>
              {TEMPLATE_OPTIONS.map((opt) => {
                const active = template === opt.value;
                return (
                  <View
                    key={opt.value}
                    onTap={() => setTemplate(opt.value)}
                    style={getChipStyle(active, 'blue')}
                  >
                    <Text style={getChipLabelStyle(active, 'blue')}>{opt.label}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>GRID GAP</Text>
            <View style={chipRowStyle}>
              {GAP_OPTIONS.map((g) => {
                const active = gap === g;
                return (
                  <View
                    key={g}
                    onTap={() => setGap(g)}
                    style={getChipStyle(active, 'blue')}
                  >
                    <Text style={getChipLabelStyle(active, 'blue')}>{g} dp</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>COLUMN SPAN (3-COL GRID)</Text>
            <View
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 8,
                flexShrink: 0,
                padding: 12,
                backgroundColor: THEME.stage,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: THEME.border,
              }}
            >
              <View
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: 48,
                  borderRadius: 8,
                  gridColumn: '1 / 3',
                  backgroundColor: '#0984E3',
                }}
              >
                <Text style={{ ...cellLabelStyle, width: 68, height: 20, fontSize: 12 }}>
                  Span 2 cols
                </Text>
              </View>
              <View
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: 48,
                  borderRadius: 8,
                  backgroundColor: '#A29BFE',
                }}
              >
                <Text style={cellLabelStyle}>1</Text>
              </View>
              <View
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: 48,
                  borderRadius: 8,
                  backgroundColor: '#FF6B6B',
                }}
              >
                <Text style={cellLabelStyle}>2</Text>
              </View>
              <View
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: 48,
                  borderRadius: 8,
                  gridColumn: '2 / 4',
                  backgroundColor: '#00B894',
                }}
              >
                <Text style={{ ...cellLabelStyle, width: 68, height: 20, fontSize: 12 }}>
                  Span 2 cols
                </Text>
              </View>
            </View>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>MIXED SIZING · 80dp / 1fr / 2fr</Text>
            <View
              style={{
                display: 'grid',
                gridTemplateColumns: '80px 1fr 2fr',
                gap: 8,
                flexShrink: 0,
                padding: 12,
                backgroundColor: THEME.stage,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: THEME.border,
              }}
            >
              <View
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: 44,
                  borderRadius: 8,
                  backgroundColor: '#FF6B6B',
                }}
              >
                <Text style={cellLabelStyle}>80</Text>
              </View>
              <View
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: 44,
                  borderRadius: 8,
                  backgroundColor: '#4ECDC4',
                }}
              >
                <Text style={cellLabelDarkStyle}>1fr</Text>
              </View>
              <View
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: 44,
                  borderRadius: 8,
                  backgroundColor: '#FFD93D',
                }}
              >
                <Text style={cellLabelDarkStyle}>2fr</Text>
              </View>
            </View>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
