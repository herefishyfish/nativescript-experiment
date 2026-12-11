import { computed, defineComponent, h, ref, type PropType } from '@vue/runtime-core';
import { SHARED_STYLES, THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';

type FlexDir = 'row' | 'row-reverse' | 'column' | 'column-reverse';
type Justify = 'flex-start' | 'center' | 'space-between' | 'space-evenly';
type Align = 'flex-start' | 'center' | 'stretch';
type GapVal = 0 | 8 | 16;

const BOXES = [
  { label: 'A', color: '#6C5CE7', dark: false },
  { label: 'B', color: '#0984E3', dark: false },
  { label: 'C', color: '#00B894', dark: false },
  { label: 'D', color: '#FDCB6E', dark: true },
] as const;

const WRAP_COLORS = [
  { color: '#FF6B6B', dark: false },
  { color: '#4ECDC4', dark: true },
  { color: '#FFD93D', dark: true },
  { color: '#6C5CE7', dark: false },
  { color: '#E84393', dark: false },
  { color: '#00B894', dark: false },
  { color: '#0984E3', dark: false },
] as const;

const GROW_ITEMS = [
  { grow: 1, color: '#FF6B6B', dark: false },
  { grow: 2, color: '#4ECDC4', dark: true },
  { grow: 1, color: '#FFD93D', dark: true },
] as const;

const DIRECTION_OPTIONS: readonly { label: string; value: FlexDir }[] = [
  { label: 'Row', value: 'row' },
  { label: 'Row Rev', value: 'row-reverse' },
  { label: 'Column', value: 'column' },
  { label: 'Col Rev', value: 'column-reverse' },
];

const JUSTIFY_OPTIONS: readonly { label: string; value: Justify }[] = [
  { label: 'Start', value: 'flex-start' },
  { label: 'Center', value: 'center' },
  { label: 'Between', value: 'space-between' },
  { label: 'Evenly', value: 'space-evenly' },
];

const ALIGN_OPTIONS: readonly { label: string; value: Align }[] = [
  { label: 'Start', value: 'flex-start' },
  { label: 'Center', value: 'center' },
  { label: 'Stretch', value: 'stretch' },
];

const GAP_OPTIONS: readonly GapVal[] = [0, 8, 16];

export const FlexboxDemo = defineComponent({
  name: 'FlexboxDemo',
  props: {
    onBack: { type: Function as PropType<() => void>, required: true },
  },
  setup(props) {
    const direction = ref<FlexDir>('row');
    const justify = ref<Justify>('flex-start');
    const align = ref<Align>('center');
    const gap = ref<GapVal>(8);

    const boxWidth = computed(() =>
      direction.value.startsWith('row')
        ? 54
        : align.value === 'stretch'
          ? 'auto'
          : 110,
    );

    const boxHeight = computed(() =>
      direction.value.startsWith('row')
        ? align.value === 'stretch'
          ? 'auto'
          : 52
        : 36,
    );

    const summary = computed(
      () =>
        `flex-direction: ${direction.value}  |  justify: ${justify.value}  |  align: ${align.value}  |  gap: ${gap.value}dp`,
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
            backgroundColor: active ? THEME.purple : THEME.card,
            borderColor: active ? THEME.purple : THEME.border,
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
          title: 'Flexbox',
          icon: 'F',
          color: THEME.purple,
          iconTextColor: THEME.textPrimary,
          onBack: props.onBack,
        }),
        h('Scroll', { style: SHARED_STYLES.pageScroll }, [
          h('main', { style: SHARED_STYLES.pageBody }, [
            // Interactive Stage
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'INTERACTIVE STAGE'),
              h(
                'div',
                {
                  style: {
                    ...SHARED_STYLES.stage,
                    height: 220,
                    borderColor: THEME.purple,
                    flexDirection: direction.value,
                    justifyContent: justify.value,
                    alignItems: align.value,
                    gap: gap.value,
                  },
                },
                BOXES.map((box) =>
                  h(
                    'div',
                    {
                      key: box.label,
                      style: {
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        borderRadius: 10,
                        backgroundColor: box.color,
                        width: boxWidth.value,
                        height: boxHeight.value,
                      },
                    },
                    [
                      h(
                        'span',
                        {
                          style: {
                            ...SHARED_STYLES.cellLabel,
                            color: box.dark ? THEME.textDark : '#FFFFFF',
                          },
                        },
                        box.label,
                      ),
                    ],
                  ),
                ),
              ),
              h('span', { maxLines: 2, style: SHARED_STYLES.summary }, summary.value),
            ]),

            // Flex Direction
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'FLEX DIRECTION'),
              h(
                'div',
                { style: SHARED_STYLES.chipRow },
                DIRECTION_OPTIONS.map((opt) =>
                  renderChip(opt.label, direction.value === opt.value, () => {
                    direction.value = opt.value;
                  }),
                ),
              ),
            ]),

            // Justify Content
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'JUSTIFY CONTENT'),
              h(
                'div',
                { style: SHARED_STYLES.chipRow },
                JUSTIFY_OPTIONS.map((opt) =>
                  renderChip(opt.label, justify.value === opt.value, () => {
                    justify.value = opt.value;
                  }),
                ),
              ),
            ]),

            // Align Items
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'ALIGN ITEMS'),
              h(
                'div',
                { style: SHARED_STYLES.chipRow },
                ALIGN_OPTIONS.map((opt) =>
                  renderChip(opt.label, align.value === opt.value, () => {
                    align.value = opt.value;
                  }),
                ),
              ),
            ]),

            // Gap
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'GAP'),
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

            // Flex Wrap (7 items)
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'FLEX WRAP · 7 ITEMS'),
              h(
                'div',
                {
                  style: {
                    display: 'flex',
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    flexShrink: 0,
                    backgroundColor: THEME.stage,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: THEME.border,
                    padding: 10,
                    gap: 8,
                  },
                },
                WRAP_COLORS.map((c, idx) =>
                  h(
                    'div',
                    {
                      key: idx,
                      style: {
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        width: 68,
                        height: 44,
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
            ]),

            // Flex Grow (1 : 2 : 1)
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'FLEX GROW · 1 : 2 : 1 RATIO'),
              h(
                'div',
                {
                  style: {
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    flexShrink: 0,
                    height: 68,
                    backgroundColor: THEME.stage,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: THEME.border,
                    padding: 10,
                    gap: 8,
                  },
                },
                GROW_ITEMS.map((c, idx) =>
                  h(
                    'div',
                    {
                      key: idx,
                      style: {
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        flexBasis: 0,
                        flexGrow: c.grow,
                        height: 46,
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
                        String(c.grow),
                      ),
                    ],
                  ),
                ),
              ),
            ]),
          ]),
        ]),
      ]);
  },
});
