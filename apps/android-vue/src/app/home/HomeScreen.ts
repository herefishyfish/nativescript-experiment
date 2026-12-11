import { computed, defineComponent, h, onUnmounted, ref, type PropType } from '@vue/runtime-core';
import { useNsVueHost } from '@ns-experiment/vue';
import { SHARED_STYLES, THEME, demoGroups, type DemoPath } from '../demos.js';

export const HomeScreen = defineComponent({
  name: 'HomeScreen',
  props: {
    onNavigate: { type: Function as PropType<(path: DemoPath) => void>, required: true },
  },
  setup(props) {
    const host = useNsVueHost();

    const nodeCount = ref(host?.getActiveNodeCount() ?? 0);
    const viewportWidth = ref(host?.viewport.width ?? 393);
    const viewportHeight = ref(host?.viewport.height ?? 800);
    const nativeNapiUi = ref(host?.isNativeNapiBackend ?? false);
    const lastFlushUs = ref(host?.lastFlushUs ?? 0);

    const statusPill = computed(() => {
      const mode = nativeNapiUi.value ? 'N-API + Rust MasonKit' : 'SAB JS Fallback';
      const timing = lastFlushUs.value > 0 ? `  •  ${lastFlushUs.value} µs` : '';
      return `${mode}  •  ${nodeCount.value} nodes${timing}`;
    });

    const viewportLabel = computed(
      () =>
        `Viewport ${viewportWidth.value}×${viewportHeight.value} dp  •  @triniwiz/nativescript-masonkit`,
    );

    let skipNextFlush = false;
    const unregFlush = host?.registerAfterFlush(() => {
      if (!host) return;
      if (skipNextFlush) {
        skipNextFlush = false;
        return;
      }
      const count = host.getActiveNodeCount();
      const us = host.lastFlushUs;
      if (nodeCount.value !== count || lastFlushUs.value !== us) {
        skipNextFlush = true;
        nodeCount.value = count;
        lastFlushUs.value = us;
      }
    });

    const unregVp = host?.registerViewportListener((w, hVal) => {
      viewportWidth.value = w;
      viewportHeight.value = hVal;
    });

    onUnmounted(() => {
      unregFlush?.();
      unregVp?.();
    });

    return () =>
      h('div', { style: SHARED_STYLES.screenHost }, [
        h('Scroll', { style: SHARED_STYLES.pageScroll }, [
          h('main', { style: SHARED_STYLES.pageBody }, [
            // Hero Card
            h(
              'header',
              {
                style: {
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
                },
              },
              [
                h(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      height: 62,
                      gap: 12,
                    },
                  },
                  [
                    h('img', {
                      src: 'res://ns_experiment_logo',
                      stretch: 'aspectFit',
                      style: {
                        width: 52,
                        height: 52,
                        flexShrink: 0,
                      },
                    }),
                    h(
                      'div',
                      {
                        style: {
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'center',
                          flexGrow: 1,
                          height: 62,
                          gap: 2,
                        },
                      },
                      [
                        h(
                          'span',
                          {
                            maxLines: 1,
                            style: {
                              height: 16,
                              fontSize: 11,
                              fontWeight: 'bold',
                              color: THEME.gold,
                            },
                          },
                          'NativeScript Vue 3',
                        ),
                        h(
                          'span',
                          {
                            maxLines: 1,
                            role: 'header',
                            testId: 'hero-title',
                            style: {
                              height: 28,
                              fontSize: 22,
                              fontWeight: 'bold',
                              color: THEME.textPrimary,
                            },
                          },
                          'MasonKit',
                        ),
                        h(
                          'span',
                          {
                            maxLines: 1,
                            style: {
                              height: 16,
                              fontSize: 11,
                              color: THEME.textMuted,
                            },
                          },
                          'Flexbox, Grid & web-shaped elements on native views',
                        ),
                      ],
                    ),
                  ],
                ),
                h(
                  'div',
                  {
                    'aria-live': 'polite',
                    testId: 'status-pill',
                    style: {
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
                    },
                  },
                  [
                    h(
                      'span',
                      {
                        maxLines: 1,
                        style: {
                          flexGrow: 1,
                          height: 20,
                          fontSize: 12,
                          fontWeight: 'bold',
                          color: THEME.emerald,
                          textAlign: 'center',
                        },
                      },
                      statusPill.value,
                    ),
                  ],
                ),
              ],
            ),

            // 3 Groups / 9 Demo Cards
            ...demoGroups.map((group) =>
              h(
                'section',
                {
                  key: group.title,
                  style: {
                    display: 'flex',
                    flexDirection: 'column',
                    flexShrink: 0,
                    gap: 8,
                  },
                },
                [
                  h('span', { style: SHARED_STYLES.sectionLabel }, group.title),
                  h(
                    'div',
                    {
                      style: {
                        display: 'flex',
                        flexDirection: 'column',
                        flexShrink: 0,
                        gap: 8,
                      },
                    },
                    group.items.map((item) =>
                      h(
                        'div',
                        {
                          key: item.path,
                          role: 'button',
                          'aria-label': `${item.title}, ${item.desc}`,
                          testId: `nav-${item.path}`,
                          onTap: () => props.onNavigate(item.path),
                          style: {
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
                          },
                        },
                        [
                          h(
                            'div',
                            {
                              style: {
                                display: 'flex',
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: 44,
                                height: 44,
                                flexShrink: 0,
                                borderRadius: 12,
                                backgroundColor: item.color,
                              },
                            },
                            [
                              h(
                                'span',
                                {
                                  style: {
                                    width: 36,
                                    height: 26,
                                    fontSize: 18,
                                    fontWeight: 'bold',
                                    textAlign: 'center',
                                    color: item.iconTextColor,
                                  },
                                },
                                item.icon,
                              ),
                            ],
                          ),
                          h(
                            'div',
                            {
                              style: {
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'center',
                                flexGrow: 1,
                                height: 48,
                                gap: 2,
                              },
                            },
                            [
                              h(
                                'span',
                                {
                                  maxLines: 1,
                                  style: {
                                    height: 22,
                                    fontSize: 16,
                                    fontWeight: 'bold',
                                    color: THEME.textPrimary,
                                  },
                                },
                                item.title,
                              ),
                              h(
                                'span',
                                {
                                  maxLines: 1,
                                  style: {
                                    height: 18,
                                    fontSize: 12,
                                    color: THEME.textMuted,
                                  },
                                },
                                item.desc,
                              ),
                            ],
                          ),
                          h(
                            'span',
                            {
                              style: {
                                width: 20,
                                height: 28,
                                flexShrink: 0,
                                fontSize: 22,
                                color: THEME.textMuted,
                                textAlign: 'center',
                              },
                            },
                            '›',
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),

            // Footer
            h(
              'footer',
              {
                style: {
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: 30,
                  marginTop: 4,
                },
              },
              [
                h(
                  'span',
                  {
                    style: {
                      flexGrow: 1,
                      height: 22,
                      fontSize: 11,
                      color: THEME.textMuted,
                      textAlign: 'center',
                    },
                  },
                  viewportLabel.value,
                ),
              ],
            ),
          ]),
        ]),
      ]);
  },
});
