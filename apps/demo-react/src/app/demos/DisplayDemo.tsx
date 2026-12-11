import { useMemo, useState } from 'react';
import { Button, Scroll, Text, View } from '@ns-experiment/react';
import { THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';
import {
  blockStyle,
  cardStyle,
  pageBodyStyle,
  pageScrollStyle,
  screenStyle,
  sectionLabelStyle,
  stageStyle,
  summaryStyle,
} from '../shared/styles.js';

export function DisplayDemo({ onBack }: { readonly onBack: () => void }) {
  const [boxAOpacity, setBoxAOpacity] = useState<1 | 0.6 | 0.25>(1);
  const [boxBDisplay, setBoxBDisplay] = useState<'flex' | 'none'>('flex');
  const [boxCVisibility, setBoxCVisibility] = useState<'visible' | 'hidden'>('visible');

  const summary = useMemo(
    () =>
      `A opacity: ${boxAOpacity.toFixed(2)}  •  B display: ${boxBDisplay}  •  C visibility: ${boxCVisibility}`,
    [boxAOpacity, boxBDisplay, boxCVisibility],
  );

  const cycleOpacity = (): void => {
    setBoxAOpacity((cur) => (cur === 1 ? 0.6 : cur === 0.6 ? 0.25 : 1));
  };

  const toggleDisplay = (): void => {
    setBoxBDisplay((d) => (d === 'flex' ? 'none' : 'flex'));
  };

  const toggleVisibility = (): void => {
    setBoxCVisibility((v) => (v === 'visible' ? 'hidden' : 'visible'));
  };

  const baseCtrlBtn = {
    flexShrink: 0,
    height: 44,
    fontSize: 13,
    fontWeight: 'bold' as const,
    textAlign: 'center' as const,
    color: THEME.textPrimary,
    backgroundColor: THEME.card,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: THEME.border,
  };

  return (
    <View style={screenStyle}>
      <DemoTopbar
        title="Display & Opacity"
        icon="D"
        color={THEME.pink}
        iconTextColor={THEME.textPrimary}
        onBack={onBack}
      />

      <Scroll style={pageScrollStyle}>
        <View style={pageBodyStyle}>
          <View
            style={{
              ...stageStyle,
              flexDirection: 'row',
              alignItems: 'center',
              height: 148,
              padding: 14,
              gap: 10,
              borderColor: THEME.pink,
            }}
          >
            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                flexGrow: 1,
                height: 104,
                borderRadius: 12,
                backgroundColor: THEME.purple,
                opacity: boxAOpacity,
              }}
            >
              <Text
                maxLines={2}
                style={{
                  width: 80,
                  height: 36,
                  fontSize: 13,
                  color: THEME.textPrimary,
                  textAlign: 'center',
                  fontWeight: 'bold',
                }}
              >
                Box A α={boxAOpacity}
              </Text>
            </View>

            <View
              style={{
                display: boxBDisplay,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                flexGrow: 1,
                height: 104,
                borderRadius: 12,
                backgroundColor: THEME.pink,
              }}
            >
              <Text
                maxLines={2}
                style={{
                  width: 80,
                  height: 36,
                  fontSize: 13,
                  color: THEME.textPrimary,
                  textAlign: 'center',
                  fontWeight: 'bold',
                }}
              >
                Box B {boxBDisplay}
              </Text>
            </View>

            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                flexGrow: 1,
                height: 104,
                borderRadius: 12,
                backgroundColor: THEME.emerald,
                visibility: boxCVisibility,
              }}
            >
              <Text
                maxLines={2}
                style={{
                  width: 80,
                  height: 36,
                  fontSize: 13,
                  color: THEME.textDark,
                  textAlign: 'center',
                  fontWeight: 'bold',
                }}
              >
                Box C {boxCVisibility}
              </Text>
            </View>
          </View>

          <Text style={summaryStyle}>{summary}</Text>

          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>INTERACTIVE CONTROLS</Text>

            <Button
              onTap={cycleOpacity}
              style={
                boxAOpacity < 1
                  ? { ...baseCtrlBtn, backgroundColor: THEME.purple, borderColor: THEME.purple }
                  : baseCtrlBtn
              }
            >
              Box A Opacity: {boxAOpacity}  (Cycle 1.0 / 0.6 / 0.25)
            </Button>

            <Button
              onTap={toggleDisplay}
              style={
                boxBDisplay === 'none'
                  ? { ...baseCtrlBtn, backgroundColor: THEME.pink, borderColor: THEME.pink }
                  : baseCtrlBtn
              }
            >
              Box B Display: {boxBDisplay}  (Toggle flex / none)
            </Button>

            <Button
              onTap={toggleVisibility}
              style={
                boxCVisibility === 'hidden'
                  ? {
                      ...baseCtrlBtn,
                      backgroundColor: THEME.emerald,
                      borderColor: THEME.emerald,
                      color: THEME.textDark,
                    }
                  : baseCtrlBtn
              }
            >
              Box C Visibility: {boxCVisibility}  (Toggle visible / hidden)
            </Button>
          </View>

          <View style={cardStyle}>
            <Text
              maxLines={3}
              style={{
                height: 44,
                fontSize: 12,
                color: THEME.textMuted,
              }}
            >
              display:none collapses Box B out of MasonKit layout (Box A & Box C expand). visibility:hidden hides Box C while preserving its flex space.
            </Text>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
