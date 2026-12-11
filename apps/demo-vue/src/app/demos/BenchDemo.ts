import { computed, defineComponent, h, ref, type PropType } from '@vue/runtime-core';
import { useNsVueHost, type NsLayoutBenchmarkResult } from '@ns-experiment/vue';
import { SHARED_STYLES, THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';

const PRESETS = [50, 200, 500] as const;

export const BenchDemo = defineComponent({
  name: 'BenchDemo',
  props: {
    onBack: { type: Function as PropType<() => void>, required: true },
  },
  setup(props) {
    const host = useNsVueHost();

    const selectedNodes = ref(50);
    const result = ref<NsLayoutBenchmarkResult | null>(null);
    const runCount = ref(0);

    const runPreset = (nodeCount: number): void => {
      selectedNodes.value = nodeCount;
      if (!host) return;
      result.value = host.runLayoutBenchmark(nodeCount);
      runCount.value += 1;
    };

    const primaryTitle = computed(() => {
      const r = result.value;
      return r?.napiElapsedMs !== null && r?.napiElapsedMs !== undefined
        ? 'C11 N-API + RUST MASONKIT LAYOUT & FLUSH'
        : 'BUILD + MASONKIT LAYOUT + SAB FLUSH';
    });

    const elapsedText = computed(() => {
      const r = result.value;
      if (!r) return 'Tap a preset';
      const ms = r.napiElapsedMs ?? r.jsElapsedMs;
      return ms < 1 ? `${Math.round(ms * 1000)} µs` : `${ms.toFixed(2)} ms`;
    });

    const throughputText = computed(() => {
      const r = result.value;
      if (!r) return '—';
      const ms = r.napiElapsedMs ?? r.jsElapsedMs;
      const cmds = r.napiDrained > 0 ? r.napiDrained : r.sabCommands;
      return `${Math.round(cmds / Math.max(0.01, ms)).toLocaleString()} cmds/ms`;
    });

    const sabText = computed(() => {
      const r = result.value;
      return r ? `${r.sabCommands} SAB commands (${r.nodeCount} nodes)` : 'Ready to run benchmark';
    });

    const napiText = computed(() => {
      const r = result.value;
      if (!r) return 'C11 N-API ns_kernel_flush: waiting...';
      if (r.napiElapsedMs === null) return 'C11 N-API ns_kernel_flush: JS fallback mode';
      return `Rust MasonKit N-API flush: ${r.napiElapsedMs.toFixed(2)} ms (${r.napiDrained} cmds)`;
    });

    const jsComparisonText = computed(() => {
      const r = result.value;
      if (!r) return 'Single-call SAB batching enabled';
      return `JS reference layout: ${r.jsElapsedMs.toFixed(2)} ms  •  UI backend: ${r.isNativeUiBackend ? 'Native N-API' : 'JS'}`;
    });

    // Run initial 50-node benchmark on open
    runPreset(50);

    return () =>
      h('div', { style: SHARED_STYLES.screenHost }, [
        h(DemoTopbar, {
          title: 'Layout Benchmark',
          icon: 'B',
          color: THEME.emerald,
          iconTextColor: THEME.textDark,
          onBack: props.onBack,
        }),
        h('Scroll', { style: SHARED_STYLES.pageScroll }, [
          h('main', { style: SHARED_STYLES.pageBody }, [
            // Preset Row
            h('section', { style: SHARED_STYLES.block }, [
              h(
                'span',
                { style: SHARED_STYLES.sectionLabel },
                'RUST MASONKIT + C11 N-API SINGLE-FLUSH BENCHMARK',
              ),
              h(
                'div',
                {
                  style: {
                    display: 'flex',
                    flexDirection: 'row',
                    flexShrink: 0,
                    height: 46,
                    gap: 8,
                  },
                },
                PRESETS.map((n) => {
                  const active = selectedNodes.value === n;
                  return h(
                    'button',
                    {
                      key: n,
                      onTap: () => runPreset(n),
                      style: {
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
                      },
                    },
                    `${n} Nodes`,
                  );
                }),
              ),
            ]),

            // Hero Result Card
            h(
              'section',
              {
                style: {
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
                },
              },
              [
                h(
                  'span',
                  {
                    style: {
                      width: 280,
                      height: 18,
                      fontSize: 11,
                      color: THEME.textMuted,
                      textAlign: 'center',
                      fontWeight: 'bold',
                    },
                  },
                  primaryTitle.value,
                ),
                h(
                  'span',
                  {
                    style: {
                      width: 260,
                      height: 48,
                      fontSize: 36,
                      color: THEME.emerald,
                      textAlign: 'center',
                      fontWeight: 'bold',
                    },
                  },
                  elapsedText.value,
                ),
                h(
                  'span',
                  {
                    style: {
                      width: 280,
                      height: 22,
                      fontSize: 13,
                      color: THEME.textSecondary,
                      textAlign: 'center',
                    },
                  },
                  sabText.value,
                ),
              ],
            ),

            // Metric Cards
            h(
              'section',
              {
                style: {
                  display: 'flex',
                  flexDirection: 'row',
                  flexShrink: 0,
                  height: 76,
                  gap: 10,
                },
              },
              [
                h(
                  'div',
                  {
                    style: {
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
                    },
                  },
                  [
                    h(
                      'span',
                      {
                        style: {
                          width: 140,
                          height: 18,
                          fontSize: 11,
                          color: THEME.textMuted,
                          textAlign: 'center',
                        },
                      },
                      'SAB Throughput',
                    ),
                    h(
                      'span',
                      {
                        style: {
                          width: 150,
                          height: 26,
                          fontSize: 16,
                          textAlign: 'center',
                          fontWeight: 'bold',
                          color: THEME.cyan,
                        },
                      },
                      throughputText.value,
                    ),
                  ],
                ),
                h(
                  'div',
                  {
                    style: {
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
                    },
                  },
                  [
                    h(
                      'span',
                      {
                        style: {
                          width: 140,
                          height: 18,
                          fontSize: 11,
                          color: THEME.textMuted,
                          textAlign: 'center',
                        },
                      },
                      'Bench Runs',
                    ),
                    h(
                      'span',
                      {
                        style: {
                          width: 150,
                          height: 26,
                          fontSize: 16,
                          textAlign: 'center',
                          fontWeight: 'bold',
                          color: THEME.purple,
                        },
                      },
                      `#${runCount.value}`,
                    ),
                  ],
                ),
              ],
            ),

            // N-API Comparison Card
            h(
              'section',
              {
                style: {
                  ...SHARED_STYLES.card,
                  height: 94,
                  justifyContent: 'center',
                  gap: 4,
                  borderColor: THEME.cyan,
                },
              },
              [
                h(
                  'span',
                  {
                    style: {
                      height: 18,
                      fontSize: 11,
                      color: THEME.cyan,
                      fontWeight: 'bold',
                    },
                  },
                  'NATIVE C11 N-API + RUST MASONKIT',
                ),
                h(
                  'span',
                  {
                    style: {
                      height: 22,
                      fontSize: 13,
                      color: THEME.textPrimary,
                      fontWeight: 'bold',
                    },
                  },
                  napiText.value,
                ),
                h(
                  'span',
                  {
                    style: {
                      height: 18,
                      fontSize: 11,
                      color: THEME.textMuted,
                    },
                  },
                  jsComparisonText.value,
                ),
              ],
            ),
          ]),
        ]),
      ]);
  },
});
