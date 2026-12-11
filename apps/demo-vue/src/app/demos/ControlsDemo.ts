import { computed, defineComponent, h, ref, type PropType } from '@vue/runtime-core';
import { Dialogs } from '@ns-experiment/vue';
import { SHARED_STYLES, THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';

const ACCENT_HEX: Readonly<Record<string, string>> = {
  Emerald: '#00B894',
  Cyan: '#38BDF8',
  Purple: '#6C5CE7',
  Pink: '#E84393',
};

const INTENSITY_PRESETS = [25, 50, 75, 100] as const;

export const ControlsDemo = defineComponent({
  name: 'ControlsDemo',
  props: {
    onBack: { type: Function as PropType<() => void>, required: true },
  },
  setup(props) {
    const name = ref('NativeScript');
    const secureMode = ref(false);
    const notifications = ref(true);
    const intensity = ref(65);
    const accentColor = ref('#38BDF8');
    const lastDialogResult = ref('Tap any dialog button above');

    const greetingLine = computed(() => {
      const raw = name.value.trim();
      const shown = raw.length > 0 ? raw : 'stranger';
      return `Hello, ${shown}! (${name.value.length} chars)`;
    });

    const switchSummary = computed(
      () =>
        `Password mask: ${secureMode.value ? 'ON' : 'OFF'}  •  Alerts: ${notifications.value ? 'ON' : 'OFF'}`,
    );

    const sliderBarWidth = computed(() => `${Math.max(0, Math.min(100, intensity.value))}%`);

    const onNameChange = (event: unknown): void => {
      const val = (event as { value?: string; text?: string })?.value ?? '';
      name.value = String(val);
    };

    const onReturnPress = (event: unknown): void => {
      const val = (event as { value?: string })?.value ?? name.value;
      lastDialogResult.value = `Return pressed: "${val}"`;
    };

    const onSecureChange = (event: unknown): void => {
      secureMode.value = Boolean((event as { value?: boolean })?.value);
    };

    const onNotificationsChange = (event: unknown): void => {
      notifications.value = Boolean((event as { value?: boolean })?.value);
    };

    const onSliderChange = (event: unknown): void => {
      const num = Number((event as { value?: number })?.value);
      if (Number.isFinite(num)) {
        intensity.value = Math.round(num);
      }
    };

    const openAlert = async (): Promise<void> => {
      await Dialogs.alert({
        title: 'NS Experiment Alert',
        message: 'Native Android AlertDialog triggered directly from @ns-experiment/core.',
        okButtonText: 'Got it',
      });
      lastDialogResult.value = 'Alert dismissed (OK)';
    };

    const openConfirm = async (): Promise<void> => {
      const confirmed = await Dialogs.confirm({
        title: 'Confirm Action',
        message: 'Enable high-speed SAB batch mode for this session?',
        okButtonText: 'Enable',
        cancelButtonText: 'Cancel',
      });
      lastDialogResult.value = `Confirm result: ${confirmed ? 'Confirmed (true)' : 'Cancelled (false)'}`;
    };

    const openPrompt = async (): Promise<void> => {
      const res = await Dialogs.prompt({
        title: 'Update Display Name',
        message: 'Type a new name for the greeting:',
        defaultText: name.value,
        okButtonText: 'Save',
        cancelButtonText: 'Cancel',
      });
      if (res.result) {
        name.value = res.text;
        lastDialogResult.value = `Prompt saved: "${res.text}"`;
      } else {
        lastDialogResult.value = 'Prompt cancelled';
      }
    };

    const openAction = async (): Promise<void> => {
      const choice = await Dialogs.action({
        title: 'Choose Slider Accent',
        cancelButtonText: 'Cancel',
        actions: ['Emerald', 'Cyan', 'Purple', 'Pink'],
      });
      const hex = ACCENT_HEX[choice];
      if (hex) {
        accentColor.value = hex;
        lastDialogResult.value = `Action chosen: ${choice} (${hex})`;
      } else {
        lastDialogResult.value = `Action dismissed: ${choice}`;
      }
    };

    const chipBtnStyle = (active = false) => ({
      flexGrow: 1,
      height: 38,
      fontSize: 13,
      fontWeight: 'bold',
      textAlign: 'center',
      color: active ? THEME.textPrimary : THEME.textSecondary,
      backgroundColor: active ? THEME.purple : THEME.card,
      borderRadius: 10,
      borderWidth: 1.5,
      borderColor: active ? THEME.purple : THEME.border,
    });

    const dlgBtnStyle = (bg: string, color: string) => ({
      height: 44,
      borderRadius: 12,
      fontSize: 14,
      fontWeight: 'bold',
      textAlign: 'center',
      borderWidth: 1,
      backgroundColor: bg,
      borderColor: bg,
      color,
    });

    return () =>
      h('div', { style: SHARED_STYLES.screenHost }, [
        h(DemoTopbar, {
          title: 'Controls & Dialogs',
          icon: 'C',
          color: THEME.cyan,
          iconTextColor: THEME.textDark,
          onBack: props.onBack,
        }),
        h('Scroll', { style: SHARED_STYLES.pageScroll }, [
          h('main', { style: SHARED_STYLES.pageBody }, [
            // Native TextField
            h('section', { style: SHARED_STYLES.card }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'NATIVE TEXT INPUT (0xA4 EditText)'),
              h('TextField', {
                hint: 'Type your name...',
                text: name.value,
                secure: secureMode.value,
                'aria-label': 'Name text input',
                onTextChange: onNameChange,
                onReturnPress,
                style: {
                  height: 46,
                  backgroundColor: THEME.stage,
                  borderRadius: 12,
                  borderWidth: 1.5,
                  borderColor: THEME.border,
                  fontSize: 15,
                  color: THEME.textPrimary,
                },
              }),
              h(
                'span',
                {
                  'aria-live': 'polite',
                  style: {
                    height: 22,
                    fontSize: 13,
                    color: THEME.cyan,
                    fontWeight: 'bold',
                  },
                },
                greetingLine.value,
              ),
              h('div', { style: SHARED_STYLES.chipRow }, [
                h(
                  'button',
                  {
                    onTap: () => {
                      name.value = 'Pixel 7';
                    },
                    style: chipBtnStyle(),
                  },
                  'Pixel 7',
                ),
                h(
                  'button',
                  {
                    onTap: () => {
                      name.value = 'NS Experiment';
                    },
                    style: chipBtnStyle(),
                  },
                  'NS Experiment',
                ),
                h(
                  'button',
                  {
                    onTap: () => {
                      name.value = '';
                    },
                    style: chipBtnStyle(),
                  },
                  'Clear',
                ),
              ]),
            ]),

            // Native Switches
            h('section', { style: SHARED_STYLES.card }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'NATIVE SWITCHES (0xAB SwitchCompat)'),
              h(
                'div',
                {
                  style: {
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    height: 48,
                    padding: '0 4',
                  },
                },
                [
                  h(
                    'div',
                    {
                      style: {
                        display: 'flex',
                        flexDirection: 'column',
                        flexGrow: 1,
                        flexShrink: 1,
                        gap: 2,
                      },
                    },
                    [
                      h(
                        'span',
                        {
                          style: {
                            height: 20,
                            fontSize: 14,
                            color: THEME.textPrimary,
                            fontWeight: 'bold',
                          },
                        },
                        'Mask Input (Password)',
                      ),
                      h(
                        'span',
                        {
                          style: {
                            height: 16,
                            fontSize: 11,
                            color: THEME.textMuted,
                          },
                        },
                        'Toggles EditText secure mode live',
                      ),
                    ],
                  ),
                  h('Switch', {
                    checked: secureMode.value,
                    color: THEME.purple,
                    'aria-label': 'Mask input switch',
                    onCheckedChange: onSecureChange,
                  }),
                ],
              ),
              h(
                'div',
                {
                  style: {
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    height: 48,
                    padding: '0 4',
                  },
                },
                [
                  h(
                    'div',
                    {
                      style: {
                        display: 'flex',
                        flexDirection: 'column',
                        flexGrow: 1,
                        flexShrink: 1,
                        gap: 2,
                      },
                    },
                    [
                      h(
                        'span',
                        {
                          style: {
                            height: 20,
                            fontSize: 14,
                            color: THEME.textPrimary,
                            fontWeight: 'bold',
                          },
                        },
                        'Notifications',
                      ),
                      h(
                        'span',
                        {
                          style: {
                            height: 16,
                            fontSize: 11,
                            color: THEME.textMuted,
                          },
                        },
                        'NativeSwitch two-way state sync',
                      ),
                    ],
                  ),
                  h('Switch', {
                    checked: notifications.value,
                    color: THEME.emerald,
                    'aria-label': 'Notifications switch',
                    onCheckedChange: onNotificationsChange,
                  }),
                ],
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
                switchSummary.value,
              ),
            ]),

            // Native Slider
            h('section', { style: SHARED_STYLES.card }, [
              h(
                'div',
                {
                  style: {
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    height: 22,
                  },
                },
                [
                  h(
                    'span',
                    {
                      style: {
                        ...SHARED_STYLES.sectionLabel,
                        flexGrow: 1,
                      },
                    },
                    'NATIVE SLIDER (0xAC SeekBar)',
                  ),
                  h(
                    'span',
                    {
                      style: {
                        width: 56,
                        height: 22,
                        fontSize: 15,
                        fontWeight: 'bold',
                        textAlign: 'right',
                        color: accentColor.value,
                      },
                    },
                    `${intensity.value}%`,
                  ),
                ],
              ),
              h('Slider', {
                minValue: 0,
                maxValue: 100,
                step: 1,
                value: intensity.value,
                color: accentColor.value,
                'aria-label': 'Intensity slider',
                onValueChange: onSliderChange,
                style: {
                  height: 38,
                },
              }),
              h(
                'div',
                {
                  style: {
                    display: 'flex',
                    flexDirection: 'row',
                    height: 10,
                    backgroundColor: THEME.stage,
                    borderRadius: 5,
                    overflow: 'hidden',
                  },
                },
                [
                  h('div', {
                    style: {
                      height: 10,
                      borderRadius: 5,
                      width: sliderBarWidth.value,
                      backgroundColor: accentColor.value,
                    },
                  }),
                ],
              ),
              h(
                'div',
                { style: SHARED_STYLES.chipRow },
                INTENSITY_PRESETS.map((val) =>
                  h(
                    'button',
                    {
                      key: val,
                      onTap: () => {
                        intensity.value = val;
                      },
                      style: chipBtnStyle(intensity.value === val),
                    },
                    `${val}%`,
                  ),
                ),
              ),
            ]),

            // Native Dialogs
            h('section', { style: SHARED_STYLES.card }, [
              h('span', { style: SHARED_STYLES.sectionLabel }, 'NATIVE DIALOGS (AlertDialog)'),
              h(
                'div',
                {
                  style: {
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, 1fr)',
                    gap: 8,
                  },
                },
                [
                  h(
                    'button',
                    {
                      onTap: () => {
                        void openAlert();
                      },
                      style: dlgBtnStyle(THEME.cyan, THEME.textDark),
                    },
                    'Alert',
                  ),
                  h(
                    'button',
                    {
                      onTap: () => {
                        void openConfirm();
                      },
                      style: dlgBtnStyle(THEME.emerald, THEME.textDark),
                    },
                    'Confirm',
                  ),
                  h(
                    'button',
                    {
                      onTap: () => {
                        void openPrompt();
                      },
                      style: dlgBtnStyle(THEME.purple, THEME.textPrimary),
                    },
                    'Prompt',
                  ),
                  h(
                    'button',
                    {
                      onTap: () => {
                        void openAction();
                      },
                      style: dlgBtnStyle(THEME.pink, THEME.textPrimary),
                    },
                    'Action Sheet',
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
                    height: 36,
                    padding: '0 12',
                    backgroundColor: THEME.stage,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: THEME.border,
                  },
                },
                [
                  h(
                    'span',
                    {
                      'aria-live': 'polite',
                      style: {
                        flexGrow: 1,
                        height: 20,
                        fontSize: 12,
                        color: '#E2E8F0',
                      },
                    },
                    lastDialogResult.value,
                  ),
                ],
              ),
            ]),
          ]),
        ]),
      ]);
  },
});
