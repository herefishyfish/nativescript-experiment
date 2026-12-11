import { computed, defineComponent, h, onUnmounted, ref, type PropType } from '@vue/runtime-core';
import { useNsVueHost } from '@ns-experiment/vue';
import { SHARED_STYLES, THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';

export const ReactivityDemo = defineComponent({
  name: 'ReactivityDemo',
  props: {
    onBack: { type: Function as PropType<() => void>, required: true },
  },
  setup(props) {
    const host = useNsVueHost();

    const count = ref(1);
    const doubled = computed(() => count.value * 2);
    const squared = computed(() => count.value * count.value);
    const isEven = computed(() => count.value % 2 === 0);
    const parityLabel = computed(() => (isEven.value ? 'EVEN' : 'ODD'));

    const lastDrained = ref(host?.lastFlushed ?? 0);
    const totalDrained = ref(host?.totalFlushed ?? 0);
    const activeNodes = ref(host?.getActiveNodeCount() ?? 0);
    const lastFlushUs = ref(host?.lastFlushUs ?? 0);
    const isNativeNapi = ref(host?.isNativeNapiBackend ?? false);

    const flushTimingText = computed(() => {
      const us = lastFlushUs.value;
      const backend = isNativeNapi.value ? 'C11 N-API Flush' : 'SAB JS Flush';
      const formatted = us >= 1000 ? `${(us / 1000).toFixed(2)} ms` : `${us} µs`;
      return `${backend}: ${formatted} (1 call/frame)`;
    });

    let skipNextFlush = false;
    const unregFlush = host?.registerAfterFlush((drained) => {
      if (!host) return;
      if (skipNextFlush) {
        skipNextFlush = false;
        return;
      }
      const total = host.totalFlushed;
      const nodes = host.getActiveNodeCount();
      const us = host.lastFlushUs;
      if (
        lastDrained.value === drained &&
        totalDrained.value === total &&
        activeNodes.value === nodes &&
        lastFlushUs.value === us
      ) {
        return;
      }
      skipNextFlush = true;
      lastDrained.value = drained;
      totalDrained.value = total;
      activeNodes.value = nodes;
      lastFlushUs.value = us;
    });

    onUnmounted(() => {
      unregFlush?.();
    });

    const add = (delta: number): void => {
      count.value += delta;
    };

    const reset = (): void => {
      count.value = 0;
    };

    const baseActionBtn = {
      flexGrow: 1,
      height: 46,
      fontSize: 15,
      color: THEME.textPrimary,
      textAlign: 'center',
      fontWeight: 'bold',
      backgroundColor: THEME.card,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: THEME.border,
    } as const;

    return () =>
      h('div', { style: SHARED_STYLES.screenHost }, [
        h(DemoTopbar, {
          title: 'Vue Reactivity',
          icon: 'V',
          color: THEME.emerald,
          iconTextColor: THEME.textDark,
          onBack: props.onBack,
        }),
        h('Scroll', { style: SHARED_STYLES.pageScroll }, [
          h('main', { style: SHARED_STYLES.pageBody }, [
            // Hero Counter Card
            h(
              'section',
              {
                style: {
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
                },
              },
              [
                h(
                  'span',
                  {
                    style: {
                      width: 240,
                      height: 20,
                      fontSize: 12,
                      color: THEME.textMuted,
                      textAlign: 'center',
                      fontWeight: 'bold',
                    },
                  },
                  'REF COUNT.VALUE',
                ),
                h(
                  'span',
                  {
                    style: {
                      width: 260,
                      height: 52,
                      fontSize: 40,
                      color: THEME.textPrimary,
                      textAlign: 'center',
                      fontWeight: 'bold',
                    },
                  },
                  String(count.value),
                ),
                h(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 110,
                      height: 28,
                      borderRadius: 14,
                      backgroundColor: isEven.value ? THEME.emerald : THEME.pink,
                    },
                  },
                  [
                    h(
                      'span',
                      {
                        style: {
                          width: 96,
                          height: 20,
                          fontSize: 12,
                          textAlign: 'center',
                          fontWeight: 'bold',
                          color: isEven.value ? THEME.textDark : THEME.textPrimary,
                        },
                      },
                      parityLabel.value,
                    ),
                  ],
                ),
              ],
            ),

            // Computed Metrics Row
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
                      'computed doubled',
                    ),
                    h(
                      'span',
                      {
                        style: {
                          width: 140,
                          height: 28,
                          fontSize: 22,
                          textAlign: 'center',
                          fontWeight: 'bold',
                          color: THEME.cyan,
                        },
                      },
                      String(doubled.value),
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
                      'computed squared',
                    ),
                    h(
                      'span',
                      {
                        style: {
                          width: 140,
                          height: 28,
                          fontSize: 22,
                          textAlign: 'center',
                          fontWeight: 'bold',
                          color: THEME.purple,
                        },
                      },
                      String(squared.value),
                    ),
                  ],
                ),
              ],
            ),

            // Action Buttons
            h(
              'section',
              {
                style: {
                  display: 'flex',
                  flexDirection: 'row',
                  flexShrink: 0,
                  height: 46,
                  gap: 8,
                },
              },
              [
                h('button', { onTap: () => add(-1), style: baseActionBtn }, '-1'),
                h(
                  'button',
                  {
                    onTap: () => add(1),
                    style: {
                      ...baseActionBtn,
                      backgroundColor: THEME.emerald,
                      borderColor: THEME.emerald,
                      color: THEME.textDark,
                    },
                  },
                  '+1',
                ),
                h(
                  'button',
                  {
                    onTap: () => add(10),
                    style: {
                      ...baseActionBtn,
                      backgroundColor: THEME.blue,
                      borderColor: THEME.blue,
                      color: THEME.textPrimary,
                    },
                  },
                  '+10',
                ),
                h(
                  'button',
                  {
                    onTap: reset,
                    style: {
                      ...baseActionBtn,
                      borderColor: THEME.pink,
                      color: THEME.pink,
                    },
                  },
                  'Reset',
                ),
              ],
            ),

            // Telemetry Card
            h(
              'section',
              {
                style: {
                  ...SHARED_STYLES.card,
                  height: 126,
                  gap: 6,
                },
              },
              [
                h('span', { style: SHARED_STYLES.sectionLabel }, 'LIVE N-API + SAB RING TELEMETRY'),
                h(
                  'span',
                  {
                    style: {
                      height: 22,
                      fontSize: 13,
                      color: THEME.emerald,
                      fontWeight: 'bold',
                    },
                  },
                  flushTimingText.value,
                ),
                h(
                  'span',
                  {
                    style: {
                      height: 20,
                      fontSize: 12,
                      color: THEME.textSecondary,
                    },
                  },
                  `Total SAB Commands Drained: ${totalDrained.value}`,
                ),
                h(
                  'span',
                  {
                    style: {
                      height: 20,
                      fontSize: 12,
                      color: THEME.textSecondary,
                    },
                  },
                  `Last Flush: ${lastDrained.value} cmds  •  Live Nodes: ${activeNodes.value}`,
                ),
              ],
            ),
          ]),
        ]),
      ]);
  },
});
