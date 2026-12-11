import { useState } from 'react';
import { Scroll, Text, View } from '@ns-experiment/react';
import { THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';
import {
  blockStyle,
  cardStyle,
  chipRowStyle,
  getChipLabelStyle,
  getChipStyle,
  pageBodyStyle,
  pageScrollStyle,
  screenStyle,
  sectionLabelStyle,
} from '../shared/styles.js';

type AlignOption = 'left' | 'center' | 'right';

const FONT_SIZES = [12, 16, 20, 26] as const;
const ALIGN_OPTIONS: readonly { label: string; value: AlignOption }[] = [
  { label: 'Left', value: 'left' },
  { label: 'Center', value: 'center' },
  { label: 'Right', value: 'right' },
];
const RADII = [0, 8, 16, 28] as const;
const SWATCHES = [
  { name: 'Cyan', color: '#38BDF8', dark: true },
  { name: 'Purple', color: '#6C5CE7', dark: false },
  { name: 'Mint', color: '#00B894', dark: true },
  { name: 'Pink', color: '#E84393', dark: false },
  { name: 'Gold', color: '#FDCB6E', dark: true },
] as const;

export function TypographyDemo({ onBack }: { readonly onBack: () => void }) {
  const [fontSize, setFontSize] = useState(20);
  const [textAlign, setTextAlign] = useState<AlignOption>('center');
  const [borderRadius, setBorderRadius] = useState(16);
  const [borderColor, setBorderColor] = useState('#38BDF8');

  return (
    <View style={screenStyle}>
      <DemoTopbar
        title="Typography & Borders"
        icon="T"
        color={THEME.cyan}
        iconTextColor={THEME.textDark}
        onBack={onBack}
      />

      <Scroll style={pageScrollStyle}>
        <View style={pageBodyStyle}>
          <View
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              flexShrink: 0,
              height: 124,
              padding: 14,
              gap: 6,
              backgroundColor: THEME.card,
              borderWidth: 3,
              borderRadius,
              borderColor,
              boxShadow: '0 8px 20px rgba(0, 0, 0, 0.35)',
            }}
          >
            <Text
              maxLines={2}
              style={{
                height: 62,
                color: THEME.textPrimary,
                fontWeight: 'bold',
                fontSize,
                textAlign,
              }}
            >
              NativeScript Experiment
            </Text>
            <Text
              style={{
                height: 22,
                fontSize: 12,
                color: THEME.textMuted,
                textAlign,
              }}
            >
              {fontSize}sp • {textAlign} • radius {borderRadius}dp
            </Text>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>FONT SIZE</Text>
            <View style={chipRowStyle}>
              {FONT_SIZES.map((size) => {
                const active = fontSize === size;
                return (
                  <View
                    key={size}
                    onTap={() => setFontSize(size)}
                    style={getChipStyle(active, 'cyan')}
                  >
                    <Text style={getChipLabelStyle(active, 'cyan')}>{size}sp</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>TEXT ALIGN</Text>
            <View style={chipRowStyle}>
              {ALIGN_OPTIONS.map((opt) => {
                const active = textAlign === opt.value;
                return (
                  <View
                    key={opt.value}
                    onTap={() => setTextAlign(opt.value)}
                    style={getChipStyle(active, 'cyan')}
                  >
                    <Text style={getChipLabelStyle(active, 'cyan')}>{opt.label}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>CORNER RADIUS</Text>
            <View style={chipRowStyle}>
              {RADII.map((r) => {
                const active = borderRadius === r;
                return (
                  <View
                    key={r}
                    onTap={() => setBorderRadius(r)}
                    style={getChipStyle(active, 'cyan')}
                  >
                    <Text style={getChipLabelStyle(active, 'cyan')}>{r} dp</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>BORDER COLOR</Text>
            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                flexShrink: 0,
                height: 42,
                gap: 8,
              }}
            >
              {SWATCHES.map((sw) => {
                const selected = borderColor === sw.color;
                return (
                  <View
                    key={sw.color}
                    onTap={() => setBorderColor(sw.color)}
                    style={{
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexGrow: 1,
                      height: 42,
                      borderRadius: 12,
                      backgroundColor: sw.color,
                      borderWidth: selected ? 3 : 1,
                      borderColor: selected ? THEME.textPrimary : THEME.border,
                    }}
                  >
                    <Text
                      style={{
                        flexGrow: 1,
                        height: 20,
                        fontSize: 11,
                        textAlign: 'center',
                        fontWeight: 'bold',
                        color: sw.dark ? THEME.textDark : THEME.textPrimary,
                      }}
                    >
                      {sw.name}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={{ ...cardStyle, height: 136, gap: 6 }}>
            <Text
              style={{
                height: 30,
                fontSize: 24,
                color: THEME.textPrimary,
                fontWeight: 'bold',
              }}
            >
              Display 24sp Bold
            </Text>
            <Text
              style={{
                height: 24,
                fontSize: 18,
                color: THEME.textSecondary,
                fontWeight: 'bold',
              }}
            >
              Heading 18sp SemiBold
            </Text>
            <Text
              style={{
                height: 20,
                fontSize: 14,
                color: THEME.textMuted,
              }}
            >
              Body 14sp Regular — crisp native MasonKit TextView
            </Text>
            <Text
              style={{
                height: 18,
                fontSize: 11,
                color: '#64748B',
              }}
            >
              Caption 11sp • Zero DOM • Direct C11 N-API SAB Props
            </Text>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
