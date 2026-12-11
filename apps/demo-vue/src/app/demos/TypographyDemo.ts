import { defineComponent, h, ref, type PropType } from '@vue/runtime-core';
import { SHARED_STYLES, THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';

type AlignOption = 'left' | 'center' | 'right';

const FONT_SIZES = [12, 16, 20, 26] as const;
const ALIGN_OPTIONS: readonly { label: string; value: AlignOption }[] = [
  { label: 'Left', value: 'left' },
  { label: 'Center', value: 'center' },
  { label: 'Right', value: 'right' },
];
const RADII = [0, 8, 16, 28] as const;
const SWATCHES = [
  { name: 'Cyan', color: '#38BDF8', darkText: true },
  { name: 'Purple', color: '#6C5CE7', darkText: false },
  { name: 'Mint', color: '#00B894', darkText: true },
  { name: 'Pink', color: '#E84393', darkText: false },
  { name: 'Gold', color: '#FDCB6E', darkText: true },
] as const;

export const TypographyDemo = defineComponent({
  name: 'TypographyDemo',
  props: {
    onBack: { type: Function as PropType<() => void>, required: true },
  },
  setup(props) {
    const fontSize = ref(20);
    const textAlign = ref<AlignOption>('center');
    const borderRadius = ref(16);
    const borderColor = ref('#38BDF8');

    const renderCyanChip = (label: string, active: boolean, onTap: () => void) =>
      h(
        'div',
        {
          key: label,
          role: 'button',
          onTap,
          style: {
            ...SHARED_STYLES.chip,
            backgroundColor: active ? THEME.cyan : THEME.card,
            borderColor: active ? THEME.cyan : THEME.border,
          },
        },
        [
          h(
            'span',
            {
              style: {
                ...SHARED_STYLES.chipLabel,
                color: active ? THEME.textDark : THEME.textSecondary,
              },
            },
            label,
          ),
        ],
      );

    return () =>
      h('div', { style: SHARED_STYLES.screenHost }, [
        h(DemoTopbar, {
          title: 'Typography & Borders',
          icon: 'T',
          color: THEME.cyan,
          iconTextColor: THEME.textDark,
          onBack: props.onBack,
        }),
        h('Scroll', { style: SHARED_STYLES.pageScroll }, [
          h('main', { style: SHARED_STYLES.pageBody }, [
            // Preview Card
            h(
              'section',
              {
                style: {
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  flexShrink: 0,
                  height: 124,
                  padding: 14,
                  gap: 6,
                  backgroundColor: THEME.card,
                  borderWidth: 3,
                  borderRadius: borderRadius.value,
                  borderColor: borderColor.value,
                  boxShadow: '0 8px 20px rgba(0, 0, 0, 0.35)',
                },
              },
              [
                h(
                  'span',
                  {
                    maxLines: 2,
                    style: {
                      height: 62,
                      color: THEME.textPrimary,
                      fontWeight: 'bold',
                      fontSize: fontSize.value,
                      textAlign: textAlign.value,
                    },
                  },
                  'NativeScript Experiment',
                ),
                h(
                  'span',
                  {
                    style: {
                      height: 22,
                      fontSize: 12,
                      color: THEME.textMuted,
                      textAlign: textAlign.value,
                    },
                  },
                  `${fontSize.value}sp • ${textAlign.value} • radius ${borderRadius.value}dp`,
                ),
              ],
            ),

            // Font Size
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'FONT SIZE'),
              h(
                'div',
                { style: SHARED_STYLES.chipRow },
                FONT_SIZES.map((sz) =>
                  renderCyanChip(`${sz}sp`, fontSize.value === sz, () => {
                    fontSize.value = sz;
                  }),
                ),
              ),
            ]),

            // Text Align
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'TEXT ALIGN'),
              h(
                'div',
                { style: SHARED_STYLES.chipRow },
                ALIGN_OPTIONS.map((opt) =>
                  renderCyanChip(opt.label, textAlign.value === opt.value, () => {
                    textAlign.value = opt.value;
                  }),
                ),
              ),
            ]),

            // Corner Radius
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'CORNER RADIUS'),
              h(
                'div',
                { style: SHARED_STYLES.chipRow },
                RADII.map((r) =>
                  renderCyanChip(`${r} dp`, borderRadius.value === r, () => {
                    borderRadius.value = r;
                  }),
                ),
              ),
            ]),

            // Border Color Swatches
            h('section', { style: SHARED_STYLES.block }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'BORDER COLOR'),
              h(
                'div',
                {
                  style: {
                    display: 'flex',
                    flexDirection: 'row',
                    flexShrink: 0,
                    height: 42,
                    gap: 8,
                  },
                },
                SWATCHES.map((sw) =>
                  h(
                    'div',
                    {
                      key: sw.color,
                      role: 'button',
                      onTap: () => {
                        borderColor.value = sw.color;
                      },
                      style: {
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexGrow: 1,
                        height: 42,
                        borderRadius: 12,
                        backgroundColor: sw.color,
                        borderWidth: borderColor.value === sw.color ? 3 : 1,
                        borderColor:
                          borderColor.value === sw.color ? THEME.textPrimary : THEME.border,
                      },
                    },
                    [
                      h(
                        'span',
                        {
                          style: {
                            flexGrow: 1,
                            height: 20,
                            fontSize: 11,
                            textAlign: 'center',
                            fontWeight: 'bold',
                            color: sw.darkText ? THEME.textDark : THEME.textPrimary,
                          },
                        },
                        sw.name,
                      ),
                    ],
                  ),
                ),
              ),
            ]),

            // Type Specimen
            h(
              'section',
              {
                style: {
                  ...SHARED_STYLES.card,
                  height: 136,
                  gap: 6,
                },
              },
              [
                h(
                  'span',
                  {
                    style: {
                      height: 30,
                      fontSize: 24,
                      color: THEME.textPrimary,
                      fontWeight: 'bold',
                    },
                  },
                  'Display 24sp Bold',
                ),
                h(
                  'span',
                  {
                    style: {
                      height: 24,
                      fontSize: 18,
                      color: THEME.textSecondary,
                      fontWeight: 'bold',
                    },
                  },
                  'Heading 18sp SemiBold',
                ),
                h(
                  'span',
                  {
                    style: {
                      height: 20,
                      fontSize: 14,
                      color: THEME.textMuted,
                    },
                  },
                  'Body 14sp Regular — crisp native MasonKit TextView',
                ),
                h(
                  'span',
                  {
                    style: {
                      height: 18,
                      fontSize: 11,
                      color: THEME.textSubtle,
                    },
                  },
                  'Caption 11sp • Zero DOM • Direct C11 N-API SAB Props',
                ),
              ],
            ),
          ]),
        ]),
      ]);
  },
});
