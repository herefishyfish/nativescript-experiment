import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Scroll, Text, View, useNsReactHost } from '@ns-experiment/react';
import { THEME, demoGroups, type DemoPath } from '../demos.js';
import {
  pageBodyStyle,
  pageScrollStyle,
  screenStyle,
  sectionLabelStyle,
} from '../shared/styles.js';

export interface HomeScreenProps {
  readonly onNavigate: (path: DemoPath) => void;
}

export function HomeScreen({ onNavigate }: HomeScreenProps) {
  const host = useNsReactHost();

  const [nodeCount, setNodeCount] = useState(() => host?.activeNodeCount ?? 0);
  const [viewportWidth, setViewportWidth] = useState(() => host?.viewport.width ?? 393);
  const [viewportHeight, setViewportHeight] = useState(() => host?.viewport.height ?? 800);
  const [lastFlushUs, setLastFlushUs] = useState(() => host?.lastFlushUs ?? 0);
  const nativeNapiUi = host?.isNativeNapiBackend ?? false;

  const lastTelemetryRef = useRef({ nodeCount, lastFlushUs });

  useEffect(() => {
    if (!host) return;
    let mounted = true;

    const unregFlush = host.registerAfterFlush(() => {
      const nextCount = host.activeNodeCount;
      const nextUs = host.lastFlushUs;
      if (
        lastTelemetryRef.current.nodeCount === nextCount &&
        lastTelemetryRef.current.lastFlushUs === nextUs
      ) {
        return;
      }
      lastTelemetryRef.current = { nodeCount: nextCount, lastFlushUs: nextUs };
      queueMicrotask(() => {
        if (!mounted) return;
        setNodeCount(nextCount);
        setLastFlushUs(nextUs);
      });
    });

    const unregVp = host.registerViewportListener((w, h) => {
      if (!mounted) return;
      setViewportWidth(w);
      setViewportHeight(h);
    });

    return () => {
      mounted = false;
      unregFlush();
      unregVp();
    };
  }, [host]);

  const statusPill = useMemo(() => {
    const mode = nativeNapiUi ? 'N-API + Rust MasonKit' : 'SAB JS Fallback';
    const timing = lastFlushUs > 0 ? `  •  ${lastFlushUs} µs` : '';
    return `${mode}  •  ${nodeCount} nodes${timing}`;
  }, [nativeNapiUi, nodeCount, lastFlushUs]);

  const viewportLabel = useMemo(
    () => `Viewport ${viewportWidth}×${viewportHeight} dp  •  @triniwiz/nativescript-masonkit`,
    [viewportWidth, viewportHeight],
  );

  return (
    <View style={screenStyle}>
      <Scroll style={pageScrollStyle}>
        <View style={pageBodyStyle}>
          <View
            style={{
              display: 'flex',
              flexDirection: 'column',
              flexShrink: 0,
              padding: 16,
              gap: 12,
              backgroundColor: THEME.card,
              borderRadius: 18,
              borderWidth: 1.5,
              borderColor: THEME.cyan,
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
            }}
          >
            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                height: 62,
                gap: 12,
              }}
            >
              <Image
                src="res://ns_experiment_logo"
                stretch="aspectFit"
                style={{ width: 52, height: 52, flexShrink: 0 }}
              />
              <View
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  flexGrow: 1,
                  height: 62,
                  gap: 2,
                }}
              >
                <Text
                  maxLines={1}
                  style={{
                    height: 16,
                    fontSize: 11,
                    fontWeight: 'bold',
                    color: THEME.gold,
                  }}
                >
                  NativeScript React 19
                </Text>
                <Text
                  maxLines={1}
                  role="header"
                  testId="hero-title"
                  style={{
                    height: 28,
                    fontSize: 22,
                    fontWeight: 'bold',
                    color: THEME.textPrimary,
                  }}
                >
                  MasonKit
                </Text>
                <Text
                  maxLines={1}
                  style={{
                    height: 16,
                    fontSize: 11,
                    color: THEME.textMuted,
                  }}
                >
                  Flexbox, Grid & native elements on Android views
                </Text>
              </View>
            </View>

            <View
              aria-live="polite"
              testId="status-pill"
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                height: 30,
                padding: '0 10',
                backgroundColor: THEME.canvas,
                borderRadius: 15,
                borderWidth: 1,
                borderColor: THEME.border,
              }}
            >
              <Text
                maxLines={1}
                style={{
                  flexGrow: 1,
                  height: 20,
                  fontSize: 12,
                  fontWeight: 'bold',
                  color: THEME.emerald,
                  textAlign: 'center',
                }}
              >
                {statusPill}
              </Text>
            </View>
          </View>

          {demoGroups.map((group) => (
            <View
              key={group.title}
              style={{
                display: 'flex',
                flexDirection: 'column',
                flexShrink: 0,
                gap: 8,
              }}
            >
              <Text style={sectionLabelStyle}>{group.title}</Text>
              <View
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  flexShrink: 0,
                  gap: 8,
                }}
              >
                {group.items.map((item) => (
                  <View
                    key={item.path}
                    role="button"
                    aria-label={`${item.title}, ${item.desc}`}
                    testId={`nav-${item.path}`}
                    onTap={() => onNavigate(item.path)}
                    style={{
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      flexShrink: 0,
                      height: 70,
                      padding: '0 12',
                      gap: 12,
                      backgroundColor: THEME.card,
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
                        width: 44,
                        height: 44,
                        flexShrink: 0,
                        borderRadius: 12,
                        backgroundColor: item.color,
                      }}
                    >
                      <Text
                        style={{
                          width: 36,
                          height: 26,
                          fontSize: 18,
                          fontWeight: 'bold',
                          textAlign: 'center',
                          color: item.iconTextColor,
                        }}
                      >
                        {item.icon}
                      </Text>
                    </View>

                    <View
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        flexGrow: 1,
                        height: 48,
                        gap: 2,
                      }}
                    >
                      <Text
                        maxLines={1}
                        style={{
                          height: 22,
                          fontSize: 16,
                          fontWeight: 'bold',
                          color: THEME.textPrimary,
                        }}
                      >
                        {item.title}
                      </Text>
                      <Text
                        maxLines={1}
                        style={{
                          height: 18,
                          fontSize: 12,
                          color: THEME.textMuted,
                        }}
                      >
                        {item.desc}
                      </Text>
                    </View>

                    <Text
                      style={{
                        width: 20,
                        height: 28,
                        flexShrink: 0,
                        fontSize: 22,
                        color: THEME.textMuted,
                        textAlign: 'center',
                      }}
                    >
                      ›
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ))}

          <View
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              height: 30,
              marginTop: 4,
            }}
          >
            <Text
              style={{
                flexGrow: 1,
                height: 22,
                fontSize: 11,
                color: THEME.textMuted,
                textAlign: 'center',
              }}
            >
              {viewportLabel}
            </Text>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
