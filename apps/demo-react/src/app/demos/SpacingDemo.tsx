import { useEffect, useRef, useState } from 'react';
import { Button, Scroll, Text, View, useNsReactHost, type NsReactInstance } from '@ns-experiment/react';
import { THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';
import {
  cardStyle,
  pageBodyStyle,
  pageScrollStyle,
  screenStyle,
  stageStyle,
} from '../shared/styles.js';

function formatRect(
  label: string,
  r: { x: number; y: number; width: number; height: number },
): string {
  return `${label}: (${Math.round(r.x)}, ${Math.round(r.y)}, ${Math.round(r.width)}×${Math.round(r.height)})`;
}

export function SpacingDemo({ onBack }: { readonly onBack: () => void }) {
  const host = useNsReactHost();

  const paddingBoxRef = useRef<NsReactInstance | null>(null);
  const childARef = useRef<NsReactInstance | null>(null);
  const childBRef = useRef<NsReactInstance | null>(null);

  const [padding, setPadding] = useState(12);
  const [margin, setMargin] = useState(12);
  const [gap, setGap] = useState(8);

  const [boxRectLine, setBoxRectLine] = useState('Padded Box: measuring...');
  const [childrenRectLine, setChildrenRectLine] = useState('Children: measuring...');

  const lastLinesRef = useRef({ box: boxRectLine, children: childrenRectLine });

  useEffect(() => {
    if (!host) return;
    let mounted = true;

    const syncRects = (): void => {
      const box = paddingBoxRef.current;
      const a = childARef.current;
      const b = childBRef.current;
      if (!box || !a || !b) return;

      const nextBox = formatRect('Padded Box', host.getRect(box.id));
      const nextChildren = `${formatRect('Item A', host.getRect(a.id))}  •  ${formatRect('Item B', host.getRect(b.id))}`;

      if (
        lastLinesRef.current.box === nextBox &&
        lastLinesRef.current.children === nextChildren
      ) {
        return;
      }
      lastLinesRef.current = { box: nextBox, children: nextChildren };
      queueMicrotask(() => {
        if (!mounted) return;
        setBoxRectLine(nextBox);
        setChildrenRectLine(nextChildren);
      });
    };

    const unregFlush = host.registerAfterFlush(() => {
      syncRects();
    });
    syncRects();

    return () => {
      mounted = false;
      unregFlush();
    };
  }, [host, padding, margin, gap]);

  const stepperRowStyle = {
    display: 'flex' as const,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    flexShrink: 0,
    height: 48,
    padding: '0 12',
    gap: 8,
    backgroundColor: THEME.card,
    borderRadius: 12,
  };

  const stepperLabelStyle = {
    width: 136,
    height: 24,
    flexShrink: 0,
    fontSize: 14,
    color: THEME.textPrimary,
    fontWeight: 'bold' as const,
  };

  const stepBtnStyle = {
    flexGrow: 1,
    height: 34,
    fontSize: 14,
    fontWeight: 'bold' as const,
    textAlign: 'center' as const,
    color: THEME.textSecondary,
    backgroundColor: THEME.canvas,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: THEME.border,
  };

  const stepAccentStyle = {
    ...stepBtnStyle,
    backgroundColor: THEME.gold,
    borderColor: THEME.gold,
    color: THEME.textDark,
  };

  return (
    <View style={screenStyle}>
      <DemoTopbar
        title="Spacing"
        icon="S"
        color={THEME.gold}
        iconTextColor={THEME.textDark}
        onBack={onBack}
      />

      <Scroll style={pageScrollStyle}>
        <View style={pageBodyStyle}>
          <View
            style={{
              ...stageStyle,
              flexDirection: 'column',
              height: 210,
              padding: 0,
            }}
          >
            <View
              ref={paddingBoxRef}
              style={{
                display: 'flex',
                flexDirection: 'row',
                flexGrow: 1,
                backgroundColor: '#2A251B',
                borderRadius: 12,
                borderWidth: 2,
                borderColor: THEME.gold,
                margin,
                padding,
                gap,
              }}
            >
              <View
                ref={childARef}
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexGrow: 1,
                  borderRadius: 10,
                  backgroundColor: THEME.purple,
                }}
              >
                <Text
                  style={{
                    width: 64,
                    height: 24,
                    fontSize: 14,
                    color: THEME.textPrimary,
                    textAlign: 'center',
                    fontWeight: 'bold',
                  }}
                >
                  Item A
                </Text>
              </View>

              <View
                ref={childBRef}
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexGrow: 1,
                  borderRadius: 10,
                  backgroundColor: THEME.blue,
                }}
              >
                <Text
                  style={{
                    width: 64,
                    height: 24,
                    fontSize: 14,
                    color: THEME.textPrimary,
                    textAlign: 'center',
                    fontWeight: 'bold',
                  }}
                >
                  Item B
                </Text>
              </View>
            </View>
          </View>

          <View
            style={{
              ...cardStyle,
              height: 64,
              padding: 10,
              gap: 4,
            }}
          >
            <Text
              style={{
                height: 20,
                fontSize: 12,
                color: THEME.gold,
                fontWeight: 'bold',
              }}
            >
              {boxRectLine}
            </Text>
            <Text
              style={{
                height: 20,
                fontSize: 11,
                color: THEME.textSecondary,
              }}
            >
              {childrenRectLine}
            </Text>
          </View>

          <View style={stepperRowStyle}>
            <Text style={stepperLabelStyle}>Padding: {padding} dp</Text>
            <Button
              style={stepBtnStyle}
              onTap={() => setPadding((v) => Math.max(0, v - 4))}
            >
              - 4
            </Button>
            <Button
              style={stepAccentStyle}
              onTap={() => setPadding((v) => Math.min(32, v + 4))}
            >
              + 4
            </Button>
          </View>

          <View style={stepperRowStyle}>
            <Text style={stepperLabelStyle}>Margin: {margin} dp</Text>
            <Button
              style={stepBtnStyle}
              onTap={() => setMargin((v) => Math.max(0, v - 4))}
            >
              - 4
            </Button>
            <Button
              style={stepAccentStyle}
              onTap={() => setMargin((v) => Math.min(32, v + 4))}
            >
              + 4
            </Button>
          </View>

          <View style={stepperRowStyle}>
            <Text style={stepperLabelStyle}>Gap: {gap} dp</Text>
            <Button
              style={stepBtnStyle}
              onTap={() => setGap((v) => Math.max(0, v - 4))}
            >
              - 4
            </Button>
            <Button
              style={stepAccentStyle}
              onTap={() => setGap((v) => Math.min(32, v + 4))}
            >
              + 4
            </Button>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
