import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Scroll, Text, View, useNsReactHost } from '@ns-experiment/react';
import { THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';
import {
  cardStyle,
  pageBodyStyle,
  pageScrollStyle,
  screenStyle,
  sectionLabelStyle,
} from '../shared/styles.js';

export function HooksDemo({ onBack }: { readonly onBack: () => void }) {
  const host = useNsReactHost();

  const [count, setCount] = useState(1);
  const doubled = useMemo(() => count * 2, [count]);
  const squared = useMemo(() => count * count, [count]);
  const isEven = count % 2 === 0;
  const parityLabel = isEven ? 'EVEN' : 'ODD';

  const [telemetry, setTelemetry] = useState(() => ({
    lastDrained: host?.lastFlushed ?? 0,
    totalDrained: host?.totalFlushed ?? 0,
    activeNodes: host?.activeNodeCount ?? 0,
    lastFlushUs: host?.lastFlushUs ?? 0,
  }));
  const isNativeNapi = host?.isNativeNapiBackend ?? false;

  const prevRef = useRef(telemetry);

  useEffect(() => {
    if (!host) return;
    let mounted = true;
    let skipNextFlush = false;

    const unregFlush = host.registerAfterFlush((drained) => {
      if (skipNextFlush) {
        skipNextFlush = false;
        return;
      }
      const next = {
        lastDrained: drained,
        totalDrained: host.totalFlushed,
        activeNodes: host.activeNodeCount,
        lastFlushUs: host.lastFlushUs,
      };
      if (
        prevRef.current.lastDrained === next.lastDrained &&
        prevRef.current.totalDrained === next.totalDrained &&
        prevRef.current.activeNodes === next.activeNodes &&
        prevRef.current.lastFlushUs === next.lastFlushUs
      ) {
        return;
      }
      prevRef.current = next;
      queueMicrotask(() => {
        if (!mounted) return;
        skipNextFlush = true;
        host.flushSync(() => {
          setTelemetry(next);
        });
      });
    });

    return () => {
      mounted = false;
      unregFlush();
    };
  }, [host]);

  const flushTimingText = useMemo(() => {
    const us = telemetry.lastFlushUs;
    const backend = isNativeNapi ? 'C11 N-API Flush' : 'SAB JS Flush';
    const formatted = us >= 1000 ? `${(us / 1000).toFixed(2)} ms` : `${us} µs`;
    return `${backend}: ${formatted} (1 call/frame)`;
  }, [telemetry.lastFlushUs, isNativeNapi]);

  const actionBtnBase = {
    flexGrow: 1,
    height: 46,
    fontSize: 15,
    color: THEME.textPrimary,
    textAlign: 'center' as const,
    fontWeight: 'bold' as const,
    backgroundColor: THEME.card,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: THEME.border,
  };

  return (
    <View style={screenStyle}>
      <DemoTopbar
        title="React Hooks"
        icon="R"
        color={THEME.emerald}
        iconTextColor={THEME.textDark}
        onBack={onBack}
      />

      <Scroll style={pageScrollStyle}>
        <View style={pageBodyStyle}>
          <View
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              height: 158,
              padding: 16,
              gap: 8,
              backgroundColor: THEME.card,
              borderRadius: 18,
              borderWidth: 1.5,
              borderColor: THEME.emerald,
            }}
          >
            <Text
              style={{
                width: 240,
                height: 20,
                fontSize: 12,
                color: THEME.textMuted,
                textAlign: 'center',
                fontWeight: 'bold',
              }}
            >
              USESTATE COUNT
            </Text>
            <Text
              style={{
                width: 260,
                height: 52,
                fontSize: 40,
                color: THEME.textPrimary,
                textAlign: 'center',
                fontWeight: 'bold',
              }}
            >
              {count}
            </Text>
            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                width: 110,
                height: 28,
                borderRadius: 14,
                backgroundColor: isEven ? THEME.emerald : THEME.pink,
              }}
            >
              <Text
                style={{
                  width: 96,
                  height: 20,
                  fontSize: 12,
                  textAlign: 'center',
                  fontWeight: 'bold',
                  color: isEven ? THEME.textDark : THEME.textPrimary,
                }}
              >
                {parityLabel}
              </Text>
            </View>
          </View>

          <View
            style={{
              display: 'flex',
              flexDirection: 'row',
              flexShrink: 0,
              height: 76,
              gap: 10,
            }}
          >
            <View
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                flexGrow: 1,
                height: 76,
                gap: 4,
                backgroundColor: THEME.card,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: THEME.border,
              }}
            >
              <Text
                style={{
                  width: 140,
                  height: 18,
                  fontSize: 11,
                  color: THEME.textMuted,
                  textAlign: 'center',
                }}
              >
                useMemo doubled
              </Text>
              <Text
                style={{
                  width: 140,
                  height: 28,
                  fontSize: 22,
                  textAlign: 'center',
                  fontWeight: 'bold',
                  color: THEME.cyan,
                }}
              >
                {doubled}
              </Text>
            </View>

            <View
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                flexGrow: 1,
                height: 76,
                gap: 4,
                backgroundColor: THEME.card,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: THEME.border,
              }}
            >
              <Text
                style={{
                  width: 140,
                  height: 18,
                  fontSize: 11,
                  color: THEME.textMuted,
                  textAlign: 'center',
                }}
              >
                useMemo squared
              </Text>
              <Text
                style={{
                  width: 140,
                  height: 28,
                  fontSize: 22,
                  textAlign: 'center',
                  fontWeight: 'bold',
                  color: THEME.purple,
                }}
              >
                {squared}
              </Text>
            </View>
          </View>

          <View
            style={{
              display: 'flex',
              flexDirection: 'row',
              flexShrink: 0,
              height: 46,
              gap: 8,
            }}
          >
            <Button style={actionBtnBase} onTap={() => setCount((n) => n - 1)}>
              -1
            </Button>
            <Button
              style={{
                ...actionBtnBase,
                backgroundColor: THEME.emerald,
                borderColor: THEME.emerald,
                color: THEME.textDark,
              }}
              onTap={() => setCount((n) => n + 1)}
            >
              +1
            </Button>
            <Button
              style={{
                ...actionBtnBase,
                backgroundColor: THEME.blue,
                borderColor: THEME.blue,
                color: THEME.textPrimary,
              }}
              onTap={() => setCount((n) => n + 10)}
            >
              +10
            </Button>
            <Button
              style={{
                ...actionBtnBase,
                borderColor: THEME.pink,
                color: THEME.pink,
              }}
              onTap={() => setCount(0)}
            >
              Reset
            </Button>
          </View>

          <View style={{ ...cardStyle, height: 126, gap: 6 }}>
            <Text style={sectionLabelStyle}>LIVE N-API + SAB RING TELEMETRY</Text>
            <Text
              style={{
                height: 22,
                fontSize: 13,
                color: THEME.emerald,
                fontWeight: 'bold',
              }}
            >
              {flushTimingText}
            </Text>
            <Text
              style={{
                height: 20,
                fontSize: 12,
                color: THEME.textSecondary,
              }}
            >
              Total SAB Commands Drained: {telemetry.totalDrained}
            </Text>
            <Text
              style={{
                height: 20,
                fontSize: 12,
                color: THEME.textSecondary,
              }}
            >
              Last Flush: {telemetry.lastDrained} cmds  •  Live Nodes: {telemetry.activeNodes}
            </Text>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
