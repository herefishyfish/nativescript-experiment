import { computed, defineComponent, h, ref, type PropType } from '@vue/runtime-core';
import { SHARED_STYLES, THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';

export const DisplayDemo = defineComponent({
  name: 'DisplayDemo',
  props: {
    onBack: { type: Function as PropType<() => void>, required: true },
  },
  setup(props) {
    const boxAOpacity = ref<1 | 0.6 | 0.25>(1);
    const boxBDisplay = ref<'flex' | 'none'>('flex');
    const boxCVisibility = ref<'visible' | 'hidden'>('visible');

    const summary = computed(
      () =>
        `A opacity: ${boxAOpacity.value.toFixed(2)}  •  B display: ${boxBDisplay.value}  •  C visibility: ${boxCVisibility.value}`,
    );

    const cycleOpacity = (): void => {
      boxAOpacity.value =
        boxAOpacity.value === 1 ? 0.6 : boxAOpacity.value === 0.6 ? 0.25 : 1;
    };

    const toggleDisplay = (): void => {
      boxBDisplay.value = boxBDisplay.value === 'flex' ? 'none' : 'flex';
    };

    const toggleVisibility = (): void => {
      boxCVisibility.value = boxCVisibility.value === 'visible' ? 'hidden' : 'visible';
    };

    return () =>
      h('div', { style: SHARED_STYLES.screenHost }, [
        h(DemoTopbar, {
          title: 'Display & Opacity',
          icon: 'D',
          color: THEME.pink,
          iconTextColor: THEME.textPrimary,
          onBack: props.onBack,
        }),
        h('Scroll', { style: SHARED_STYLES.pageScroll }, [
          h('main', { style: SHARED_STYLES.pageBody }, [
            h(
              'section',
              {
                style: {
                  ...SHARED_STYLES.stage,
                  flexDirection: 'row',
                  alignItems: 'center',
                  height: 148,
                  padding: 14,
                  gap: 10,
                  borderColor: THEME.pink,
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
                      flexGrow: 1,
                      height: 104,
                      borderRadius: 12,
                      backgroundColor: THEME.purple,
                      opacity: boxAOpacity.value,
                    },
                  },
                  [
                    h(
                      'span',
                      {
                        maxLines: 2,
                        style: {
                          width: 80,
                          height: 36,
                          fontSize: 13,
                          color: THEME.textPrimary,
                          textAlign: 'center',
                          fontWeight: 'bold',
                        },
                      },
                      `Box A α=${boxAOpacity.value}`,
                    ),
                  ],
                ),
                h(
                  'div',
                  {
                    style: {
                      display: boxBDisplay.value,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexGrow: 1,
                      height: 104,
                      borderRadius: 12,
                      backgroundColor: THEME.pink,
                    },
                  },
                  [
                    h(
                      'span',
                      {
                        maxLines: 2,
                        style: {
                          width: 80,
                          height: 36,
                          fontSize: 13,
                          color: THEME.textPrimary,
                          textAlign: 'center',
                          fontWeight: 'bold',
                        },
                      },
                      `Box B ${boxBDisplay.value}`,
                    ),
                  ],
                ),
                h(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexGrow: 1,
                      height: 104,
                      borderRadius: 12,
                      backgroundColor: THEME.emerald,
                      visibility: boxCVisibility.value,
                    },
                  },
                  [
                    h(
                      'span',
                      {
                        maxLines: 2,
                        style: {
                          width: 80,
                          height: 36,
                          fontSize: 13,
                          color: THEME.textDark,
                          textAlign: 'center',
                          fontWeight: 'bold',
                        },
                      },
                      `Box C ${boxCVisibility.value}`,
                    ),
                  ],
                ),
              ],
            ),

            h('span', { style: SHARED_STYLES.summary }, summary.value),

            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'INTERACTIVE CONTROLS'),
              h(
                'button',
                {
                  onTap: cycleOpacity,
                  style: {
                    flexShrink: 0,
                    height: 44,
                    fontSize: 13,
                    fontWeight: 'bold',
                    textAlign: 'center',
                    color: THEME.textPrimary,
                    backgroundColor: boxAOpacity.value < 1 ? THEME.purple : THEME.card,
                    borderRadius: 12,
                    borderWidth: 1.5,
                    borderColor: boxAOpacity.value < 1 ? THEME.purple : THEME.border,
                  },
                },
                `Box A Opacity: ${boxAOpacity.value}  (Cycle 1.0 / 0.6 / 0.25)`,
              ),
              h(
                'button',
                {
                  onTap: toggleDisplay,
                  style: {
                    flexShrink: 0,
                    height: 44,
                    fontSize: 13,
                    fontWeight: 'bold',
                    textAlign: 'center',
                    color: THEME.textPrimary,
                    backgroundColor: boxBDisplay.value === 'none' ? THEME.pink : THEME.card,
                    borderRadius: 12,
                    borderWidth: 1.5,
                    borderColor: boxBDisplay.value === 'none' ? THEME.pink : THEME.border,
                  },
                },
                `Box B Display: ${boxBDisplay.value}  (Toggle flex / none)`,
              ),
              h(
                'button',
                {
                  onTap: toggleVisibility,
                  style: {
                    flexShrink: 0,
                    height: 44,
                    fontSize: 13,
                    fontWeight: 'bold',
                    textAlign: 'center',
                    color: boxCVisibility.value === 'hidden' ? THEME.textDark : THEME.textPrimary,
                    backgroundColor: boxCVisibility.value === 'hidden' ? THEME.emerald : THEME.card,
                    borderRadius: 12,
                    borderWidth: 1.5,
                    borderColor: boxCVisibility.value === 'hidden' ? THEME.emerald : THEME.border,
                  },
                },
                `Box C Visibility: ${boxCVisibility.value}  (Toggle visible / hidden)`,
              ),
            ]),

            h('section', { style: SHARED_STYLES.card }, [
              h(
                'span',
                {
                  maxLines: 3,
                  style: {
                    height: 44,
                    fontSize: 12,
                    color: THEME.textMuted,
                  },
                },
                'display:none collapses Box B out of MasonKit layout (Box A & Box C expand). visibility:hidden hides Box C while preserving its flex space.',
              ),
            ]),
          ]),
        ]),
      ]);
  },
});
