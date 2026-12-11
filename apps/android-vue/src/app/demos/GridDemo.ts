import { computed, defineComponent, h, ref, type PropType } from '@vue/runtime-core';
import { SHARED_STYLES, THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';

type GridTemplate = 'repeat(3, 1fr)' | '1fr 2fr' | '80px 1fr 1fr';
type GridGap = 4 | 8 | 12;

const CELLS = [
  { color: '#00B894', dark: false },
  { color: '#E17055', dark: false },
  { color: '#74B9FF', dark: true },
  { color: '#A29BFE', dark: false },
  { color: '#FDCB6E', dark: true },
  { color: '#FF6B6B', dark: false },
] as const;

const TEMPLATE_OPTIONS: readonly { label: string; value: GridTemplate }[] = [
  { label: 'repeat(3, 1fr)', value: 'repeat(3, 1fr)' },
  { label: '1fr 2fr', value: '1fr 2fr' },
  { label: '80 1fr 1fr', value: '80px 1fr 1fr' },
];

const GAP_OPTIONS: readonly GridGap[] = [4, 8, 12];

export const GridDemo = defineComponent({
  name: 'GridDemo',
  props: {
    onBack: { type: Function as PropType<() => void>, required: true },
  },
  setup(props) {
    const template = ref<GridTemplate>('repeat(3, 1fr)');
    const gap = ref<GridGap>(8);

    const summary = computed(
      () => `display: grid  |  grid-template-columns: ${template.value}  |  gap: ${gap.value}dp`,
    );

    const renderChip = (label: string, active: boolean, onTap: () => void) =>
      h(
        'div',
        {
          key: label,
          role: 'button',
          onTap,
          style: {
            ...SHARED_STYLES.chip,
            backgroundColor: active ? THEME.blue : THEME.card,
            borderColor: active ? THEME.blue : THEME.border,
          },
        },
        [
          h(
            'span',
            {
              style: {
                ...SHARED_STYLES.chipLabel,
                color: active ? THEME.textPrimary : THEME.textSecondary,
              },
            },
            label,
          ),
        ],
      );

    return () =>
      h('div', { style: SHARED_STYLES.screenHost }, [
        h(DemoTopbar, {
          title: 'CSS Grid',
          icon: 'G',
          color: THEME.blue,
          iconTextColor: THEME.textPrimary,
          onBack: props.onBack,
        }),
        h('Scroll', { style: SHARED_STYLES.pageScroll }, [
          h('main', { style: SHARED_STYLES.pageBody }, [
            // Interactive Rust Taffy CSS Grid
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'INTERACTIVE CSS GRID (RUST TAFFY)'),
              h(
                'div',
                {
                  style: {
                    display: 'grid',
                    flexShrink: 0,
                    padding: 12,
                    backgroundColor: THEME.stage,
                    borderRadius: 16,
                    borderWidth: 1.5,
                    borderColor: THEME.blue,
                    gridTemplateColumns: template.value,
                    gap: gap.value,
                  },
                },
                CELLS.map((c, idx) =>
                  h(
                    'div',
                    {
                      key: idx,
                      style: {
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: 58,
                        borderRadius: 10,
                        backgroundColor: c.color,
                      },
                    },
                    [
                      h(
                        'span',
                        {
                          style: {
                            ...SHARED_STYLES.cellLabel,
                            color: c.dark ? THEME.textDark : '#FFFFFF',
                          },
                        },
                        String(idx + 1),
                      ),
                    ],
                  ),
                ),
              ),
              h('span', { maxLines: 2, style: SHARED_STYLES.summary }, summary.value),
            ]),

            // Grid Template Columns Switcher
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'GRID-TEMPLATE-COLUMNS'),
              h(
                'div',
                { style: SHARED_STYLES.chipRow },
                TEMPLATE_OPTIONS.map((opt) =>
                  renderChip(opt.label, template.value === opt.value, () => {
                    template.value = opt.value;
                  }),
                ),
              ),
            ]),

            // Grid Gap Switcher
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'GRID GAP'),
              h(
                'div',
                { style: SHARED_STYLES.chipRow },
                GAP_OPTIONS.map((g) =>
                  renderChip(`${g} dp`, gap.value === g, () => {
                    gap.value = g;
                  }),
                ),
              ),
            ]),

            // Column Span
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'COLUMN SPAN (3-COL GRID)'),
              h(
                'div',
                {
                  style: {
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 8,
                    flexShrink: 0,
                    padding: 12,
                    backgroundColor: THEME.stage,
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
                        height: 48,
                        borderRadius: 8,
                        gridColumn: '1 / 3',
                        backgroundColor: '#0984E3',
                      },
                    },
                    [
                      h(
                        'span',
                        {
                          style: {
                            ...SHARED_STYLES.cellLabel,
                            width: 68,
                            height: 20,
                            fontSize: 12,
                          },
                        },
                        'Span 2 cols',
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
                        height: 48,
                        borderRadius: 8,
                        backgroundColor: '#A29BFE',
                      },
                    },
                    [h('span', { style: SHARED_STYLES.cellLabel }, '1')],
                  ),
                  h(
                    'div',
                    {
                      style: {
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: 48,
                        borderRadius: 8,
                        backgroundColor: '#FF6B6B',
                      },
                    },
                    [h('span', { style: SHARED_STYLES.cellLabel }, '2')],
                  ),
                  h(
                    'div',
                    {
                      style: {
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: 48,
                        borderRadius: 8,
                        gridColumn: '2 / 4',
                        backgroundColor: '#00B894',
                      },
                    },
                    [
                      h(
                        'span',
                        {
                          style: {
                            ...SHARED_STYLES.cellLabel,
                            width: 68,
                            height: 20,
                            fontSize: 12,
                          },
                        },
                        'Span 2 cols',
                      ),
                    ],
                  ),
                ],
              ),
            ]),

            // Mixed Sizing
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'MIXED SIZING · 80dp / 1fr / 2fr'),
              h(
                'div',
                {
                  style: {
                    display: 'grid',
                    gridTemplateColumns: '80px 1fr 2fr',
                    gap: 8,
                    flexShrink: 0,
                    padding: 12,
                    backgroundColor: THEME.stage,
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
                        height: 44,
                        borderRadius: 8,
                        backgroundColor: '#FF6B6B',
                      },
                    },
                    [h('span', { style: SHARED_STYLES.cellLabel }, '80')],
                  ),
                  h(
                    'div',
                    {
                      style: {
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: 44,
                        borderRadius: 8,
                        backgroundColor: '#4ECDC4',
                      },
                    },
                    [
                      h(
                        'span',
                        { style: { ...SHARED_STYLES.cellLabel, color: THEME.textDark } },
                        '1fr',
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
                        height: 44,
                        borderRadius: 8,
                        backgroundColor: '#FFD93D',
                      },
                    },
                    [
                      h(
                        'span',
                        { style: { ...SHARED_STYLES.cellLabel, color: THEME.textDark } },
                        '2fr',
                      ),
                    ],
                  ),
                ],
              ),
            ]),
          ]),
        ]),
      ]);
  },
});
