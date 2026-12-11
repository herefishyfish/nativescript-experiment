import { defineComponent, h, onMounted, onUnmounted, ref, type PropType } from '@vue/runtime-core';
import { useNsVueHost, type NsVueElement } from '@ns-experiment/vue';
import { SHARED_STYLES, THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';

function formatRect(label: string, r: { x: number; y: number; width: number; height: number }): string {
  return `${label}: (${Math.round(r.x)}, ${Math.round(r.y)}, ${Math.round(r.width)}×${Math.round(r.height)})`;
}

export const SpacingDemo = defineComponent({
  name: 'SpacingDemo',
  props: {
    onBack: { type: Function as PropType<() => void>, required: true },
  },
  setup(props) {
    const host = useNsVueHost();

    const paddingBoxRef = ref<NsVueElement | null>(null);
    const childARef = ref<NsVueElement | null>(null);
    const childBRef = ref<NsVueElement | null>(null);

    const padding = ref(12);
    const margin = ref(12);
    const gap = ref(8);

    const boxRectLine = ref('Padded Box: measuring...');
    const childrenRectLine = ref('Children: measuring...');

    let syncingRects = false;
    const syncRects = (): void => {
      if (!host || syncingRects) return;
      const box = paddingBoxRef.value;
      const a = childARef.value;
      const b = childBRef.value;
      if (!box || !a || !b) return;

      const nextBox = formatRect('Padded Box', host.getRect(box.id));
      const nextChildren = `${formatRect('Item A', host.getRect(a.id))}  •  ${formatRect('Item B', host.getRect(b.id))}`;
      if (boxRectLine.value === nextBox && childrenRectLine.value === nextChildren) return;

      syncingRects = true;
      try {
        boxRectLine.value = nextBox;
        childrenRectLine.value = nextChildren;
      } finally {
        syncingRects = false;
      }
    };

    const unregFlush = host?.registerAfterFlush(() => {
      syncRects();
    });

    onMounted(() => {
      syncRects();
    });

    onUnmounted(() => {
      unregFlush?.();
    });

    const renderStepper = (
      label: string,
      onDec: () => void,
      onInc: () => void,
    ) =>
      h(
        'section',
        {
          style: {
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            flexShrink: 0,
            height: 48,
            padding: '0 12',
            gap: 8,
            backgroundColor: THEME.card,
            borderRadius: 12,
          },
        },
        [
          h(
            'span',
            {
              style: {
                width: 136,
                height: 24,
                flexShrink: 0,
                fontSize: 14,
                color: THEME.textPrimary,
                fontWeight: 'bold',
              },
            },
            label,
          ),
          h(
            'button',
            {
              onTap: onDec,
              style: {
                flexGrow: 1,
                height: 34,
                fontSize: 14,
                fontWeight: 'bold',
                textAlign: 'center',
                color: THEME.textSecondary,
                backgroundColor: THEME.canvas,
                borderRadius: 10,
                borderWidth: 1.5,
                borderColor: THEME.border,
              },
            },
            '- 4',
          ),
          h(
            'button',
            {
              onTap: onInc,
              style: {
                flexGrow: 1,
                height: 34,
                fontSize: 14,
                fontWeight: 'bold',
                textAlign: 'center',
                color: THEME.textDark,
                backgroundColor: THEME.gold,
                borderRadius: 10,
                borderWidth: 1.5,
                borderColor: THEME.gold,
              },
            },
            '+ 4',
          ),
        ],
      );

    return () =>
      h('div', { style: SHARED_STYLES.screenHost }, [
        h(DemoTopbar, {
          title: 'Spacing',
          icon: 'S',
          color: THEME.gold,
          iconTextColor: THEME.textDark,
          onBack: props.onBack,
        }),
        h('Scroll', { style: SHARED_STYLES.pageScroll }, [
          h('main', { style: SHARED_STYLES.pageBody }, [
            h(
              'section',
              {
                style: {
                  ...SHARED_STYLES.stage,
                  flexDirection: 'column',
                  height: 210,
                  padding: 0,
                },
              },
              [
                h(
                  'div',
                  {
                    ref: (el: unknown) => {
                      paddingBoxRef.value = (el as NsVueElement | null) ?? null;
                    },
                    style: {
                      display: 'flex',
                      flexDirection: 'row',
                      flexGrow: 1,
                      backgroundColor: '#2A251B',
                      borderRadius: 12,
                      borderWidth: 2,
                      borderColor: THEME.gold,
                      margin: margin.value,
                      padding: padding.value,
                      gap: gap.value,
                    },
                  },
                  [
                    h(
                      'div',
                      {
                        ref: (el: unknown) => {
                          childARef.value = (el as NsVueElement | null) ?? null;
                        },
                        style: {
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexGrow: 1,
                          borderRadius: 10,
                          backgroundColor: THEME.purple,
                        },
                      },
                      [
                        h(
                          'span',
                          {
                            style: {
                              width: 64,
                              height: 24,
                              fontSize: 14,
                              color: THEME.textPrimary,
                              textAlign: 'center',
                              fontWeight: 'bold',
                            },
                          },
                          'Item A',
                        ),
                      ],
                    ),
                    h(
                      'div',
                      {
                        ref: (el: unknown) => {
                          childBRef.value = (el as NsVueElement | null) ?? null;
                        },
                        style: {
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexGrow: 1,
                          borderRadius: 10,
                          backgroundColor: THEME.blue,
                        },
                      },
                      [
                        h(
                          'span',
                          {
                            style: {
                              width: 64,
                              height: 24,
                              fontSize: 14,
                              color: THEME.textPrimary,
                              textAlign: 'center',
                              fontWeight: 'bold',
                            },
                          },
                          'Item B',
                        ),
                      ],
                    ),
                  ],
                ),
              ],
            ),

            h(
              'section',
              {
                style: {
                  ...SHARED_STYLES.card,
                  height: 64,
                  padding: 10,
                  gap: 4,
                },
              },
              [
                h(
                  'span',
                  {
                    style: {
                      height: 20,
                      fontSize: 12,
                      color: THEME.gold,
                      fontWeight: 'bold',
                    },
                  },
                  boxRectLine.value,
                ),
                h(
                  'span',
                  {
                    style: {
                      height: 20,
                      fontSize: 11,
                      color: THEME.textSecondary,
                    },
                  },
                  childrenRectLine.value,
                ),
              ],
            ),

            renderStepper(
              `Padding: ${padding.value} dp`,
              () => {
                padding.value = Math.max(0, padding.value - 4);
              },
              () => {
                padding.value = Math.min(32, padding.value + 4);
              },
            ),
            renderStepper(
              `Margin: ${margin.value} dp`,
              () => {
                margin.value = Math.max(0, margin.value - 4);
              },
              () => {
                margin.value = Math.min(32, margin.value + 4);
              },
            ),
            renderStepper(
              `Gap: ${gap.value} dp`,
              () => {
                gap.value = Math.max(0, gap.value - 4);
              },
              () => {
                gap.value = Math.min(32, gap.value + 4);
              },
            ),
          ]),
        ]),
      ]);
  },
});
