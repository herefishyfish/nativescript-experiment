import { useMemo, useState } from 'react';
import {
  Button,
  Scroll,
  Text,
  View,
  useNsReactHost,
  type NsLayoutBenchmarkResult,
} from '@ns-experiment/react';
import { THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';
import {
  blockStyle,
  cardStyle,
  pageBodyStyle,
  pageScrollStyle,
  screenStyle,
  sectionLabelStyle,
} from '../shared/styles.js';

const PRESETS = [50, 200, 500] as const;

export function BenchDemo({ onBack }: { readonly onBack: () => void }) {
  const host = useNsReactHost();

  const [selectedNodes, setSelectedNodes] = useState(50);
  const [result, setResult] = useState<NsLayoutBenchmarkResult | null>(() =>
    host ? host.runLayoutBenchmark(50) : null,
  );
  const [runCount, setRunCount] = useState(() => (host ? 1 : 0));

  const runPreset = (nodeCount: number): void => {
    setSelectedNodes(nodeCount);
    if (!host) return;
    const metrics = host.runLayoutBenchmark(nodeCount);
    setResult(metrics);
    setRunCount((c) => c + 1);
  };

  const primaryTitle = useMemo(() => {
    return result?.napiElapsedMs !== null && result?.napiElapsedMs !== undefined
      ? 'C11 N-API + RUST MASONKIT LAYOUT & FLUSH'
      : 'BUILD + MASONKIT LAYOUT + SAB FLUSH';
  }, [result]);

  const elapsedText = useMemo(() => {
    if (!result) return 'Tap a preset';
    const ms = result.napiElapsedMs ?? result.jsElapsedMs;
    return ms < 1 ? `${Math.round(ms * 1000)} µs` : `${ms.toFixed(2)} ms`;
  }, [result]);

  const throughputText = useMemo(() => {
    if (!result) return '—';
    const ms = result.napiElapsedMs ?? result.jsElapsedMs;
    const cmds = result.napiDrained > 0 ? result.napiDrained : result.sabCommands;
    return `${Math.round(cmds / Math.max(0.01, ms)).toLocaleString()} cmds/ms`;
  }, [result]);

  const sabText = useMemo(
    () =>
      result
        ? `${result.sabCommands} SAB commands (${result.nodeCount} nodes)`
        : 'Ready to run benchmark',
    [result],
  );

  const napiText = useMemo(() => {
    if (!result) return 'C11 N-API ns_kernel_flush: waiting...';
    if (result.napiElapsedMs === null) return 'C11 N-API ns_kernel_flush: JS fallback mode';
    return `Rust MasonKit N-API flush: ${result.napiElapsedMs.toFixed(2)} ms (${result.napiDrained} cmds)`;
  }, [result]);

  const jsComparisonText = useMemo(() => {
    if (!result) return 'Single-call SAB batching enabled';
    return `JS reference layout: ${result.jsElapsedMs.toFixed(2)} ms  •  UI backend: ${result.isNativeUiBackend ? 'Native N-API' : 'JS'}`;
  }, [result]);

  return (
    <View style={screenStyle}>
      <DemoTopbar
        title="Layout Benchmark"
        icon="B"
        color={THEME.emerald}
        iconTextColor={THEME.textDark}
        onBack={onBack}
      />

      <Scroll style={pageScrollStyle}>
        <View style={pageBodyStyle}>
          <View style={blockStyle}>
            <Text style={sectionLabelStyle}>
              RUST MASONKIT + C11 N-API SINGLE-FLUSH BENCHMARK
            </Text>
            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                flexShrink: 0,
                height: 46,
                gap: 8,
              }}
            >
              {PRESETS.map((n) => {
                const active = selectedNodes === n;
                return (
                  <Button
                    key={n}
                    onTap={() => runPreset(n)}
                    style={{
                      flexGrow: 1,
                      height: 46,
                      fontSize: 13,
                      fontWeight: 'bold',
                      textAlign: 'center',
                      color: active ? THEME.textDark : THEME.textPrimary,
                      backgroundColor: active ? THEME.emerald : THEME.card,
                      borderRadius: 12,
                      borderWidth: 1.5,
                      borderColor: active ? THEME.emerald : THEME.border,
                    }}
                  >
                    {n} Nodes
                  </Button>
                );
              })}
            </View>
          </View>

          <View
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              height: 148,
              padding: 16,
              gap: 6,
              backgroundColor: THEME.card,
              borderRadius: 18,
              borderWidth: 1.5,
              borderColor: THEME.emerald,
            }}
          >
            <Text
              style={{
                width: 280,
                height: 18,
                fontSize: 11,
                color: THEME.textMuted,
                textAlign: 'center',
                fontWeight: 'bold',
              }}
            >
              {primaryTitle}
            </Text>
            <Text
              style={{
                width: 260,
                height: 48,
                fontSize: 36,
                color: THEME.emerald,
                textAlign: 'center',
                fontWeight: 'bold',
              }}
            >
              {elapsedText}
            </Text>
            <Text
              style={{
                width: 280,
                height: 22,
                fontSize: 13,
                color: THEME.textSecondary,
                textAlign: 'center',
              }}
            >
              {sabText}
            </Text>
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
                SAB Throughput
              </Text>
              <Text
                style={{
                  width: 150,
                  height: 26,
                  fontSize: 16,
                  textAlign: 'center',
                  fontWeight: 'bold',
                  color: THEME.cyan,
                }}
              >
                {throughputText}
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
                Bench Runs
              </Text>
              <Text
                style={{
                  width: 150,
                  height: 26,
                  fontSize: 16,
                  textAlign: 'center',
                  fontWeight: 'bold',
                  color: THEME.purple,
                }}
              >
                #{runCount}
              </Text>
            </View>
          </View>

          <View
            style={{
              ...cardStyle,
              height: 94,
              justifyContent: 'center',
              gap: 4,
              borderColor: THEME.cyan,
            }}
          >
            <Text
              style={{
                height: 18,
                fontSize: 11,
                color: THEME.cyan,
                fontWeight: 'bold',
              }}
            >
              NATIVE C11 N-API + RUST MASONKIT
            </Text>
            <Text
              style={{
                height: 22,
                fontSize: 13,
                color: THEME.textPrimary,
                fontWeight: 'bold',
              }}
            >
              {napiText}
            </Text>
            <Text
              style={{
                height: 18,
                fontSize: 11,
                color: THEME.textMuted,
              }}
            >
              {jsComparisonText}
            </Text>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
