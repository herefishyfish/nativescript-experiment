import { useMemo, useState } from 'react';
import {
  Button,
  Dialogs,
  Scroll,
  Slider,
  Switch,
  Text,
  TextField,
  View,
  useNsReactHost,
  type NsReactValueEvent,
} from '@ns-experiment/react';
import { THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';
import {
  cardStyle,
  chipRowStyle,
  pageBodyStyle,
  pageScrollStyle,
  screenStyle,
  sectionLabelStyle,
} from '../shared/styles.js';

const ACCENT_HEX: Readonly<Record<string, string>> = {
  Emerald: '#00B894',
  Cyan: '#38BDF8',
  Purple: '#6C5CE7',
  Pink: '#E84393',
};

const INTENSITY_PRESETS = [25, 50, 75, 100] as const;

export function ControlsDemo({ onBack }: { readonly onBack: () => void }) {
  const host = useNsReactHost();

  const [name, setName] = useState('NativeScript');
  const [secureMode, setSecureMode] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const [intensity, setIntensity] = useState(65);
  const [accentColor, setAccentColor] = useState('#38BDF8');
  const [lastDialogResult, setLastDialogResult] = useState('Tap any dialog button above');

  const greetingLine = useMemo(() => {
    const raw = name.trim();
    const shown = raw.length > 0 ? raw : 'stranger';
    return `Hello, ${shown}! (${name.length} chars)`;
  }, [name]);

  const switchSummary = useMemo(
    () =>
      `Password mask: ${secureMode ? 'ON' : 'OFF'}  •  Alerts: ${notifications ? 'ON' : 'OFF'}`,
    [secureMode, notifications],
  );

  const sliderBarWidth = `${Math.max(0, Math.min(100, intensity))}%`;

  const commitAsync = (fn: () => void): void => {
    if (host) {
      host.flushSync(fn);
    } else {
      fn();
    }
  };

  const onNameChange = (event: NsReactValueEvent<string>): void => {
    setName(String(event.value ?? ''));
  };

  const onReturnPress = (event: NsReactValueEvent<string>): void => {
    const val = event.value ?? name;
    setLastDialogResult(`Return pressed: "${val}"`);
  };

  const onSecureChange = (event: NsReactValueEvent<boolean>): void => {
    setSecureMode(Boolean(event.value));
  };

  const onNotificationsChange = (event: NsReactValueEvent<boolean>): void => {
    setNotifications(Boolean(event.value));
  };

  const onSliderChange = (event: NsReactValueEvent<number>): void => {
    const num = Number(event.value);
    if (Number.isFinite(num)) {
      setIntensity(Math.round(num));
    }
  };

  const openAlert = async (): Promise<void> => {
    await Dialogs.alert({
      title: 'NS Experiment Alert',
      message: 'Native Android AlertDialog triggered directly from @ns-experiment/core.',
      okButtonText: 'Got it',
    });
    commitAsync(() => {
      setLastDialogResult('Alert dismissed (OK)');
    });
  };

  const openConfirm = async (): Promise<void> => {
    const confirmed = await Dialogs.confirm({
      title: 'Confirm Action',
      message: 'Enable high-speed SAB batch mode for this session?',
      okButtonText: 'Enable',
      cancelButtonText: 'Cancel',
    });
    commitAsync(() => {
      setLastDialogResult(
        `Confirm result: ${confirmed ? 'Confirmed (true)' : 'Cancelled (false)'}`,
      );
    });
  };

  const openPrompt = async (): Promise<void> => {
    const res = await Dialogs.prompt({
      title: 'Update Display Name',
      message: 'Type a new name for the greeting:',
      defaultText: name,
      okButtonText: 'Save',
      cancelButtonText: 'Cancel',
    });
    commitAsync(() => {
      if (res.result) {
        setName(res.text);
        setLastDialogResult(`Prompt saved: "${res.text}"`);
      } else {
        setLastDialogResult('Prompt cancelled');
      }
    });
  };

  const openAction = async (): Promise<void> => {
    const choice = await Dialogs.action({
      title: 'Choose Slider Accent',
      cancelButtonText: 'Cancel',
      actions: ['Emerald', 'Cyan', 'Purple', 'Pink'],
    });
    const hex = ACCENT_HEX[choice];
    commitAsync(() => {
      if (hex) {
        setAccentColor(hex);
        setLastDialogResult(`Action chosen: ${choice} (${hex})`);
      } else {
        setLastDialogResult(`Action dismissed: ${choice}`);
      }
    });
  };

  const chipBtnBase = {
    flexGrow: 1,
    height: 38,
    backgroundColor: THEME.card,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: THEME.border,
    fontSize: 13,
    fontWeight: 'bold' as const,
    textAlign: 'center' as const,
    color: THEME.textSecondary,
  };

  const dlgBtnBase = {
    height: 44,
    borderRadius: 12,
    fontSize: 14,
    fontWeight: 'bold' as const,
    textAlign: 'center' as const,
    borderWidth: 1,
  };

  return (
    <View style={screenStyle}>
      <DemoTopbar
        title="Controls & Dialogs"
        icon="C"
        color={THEME.cyan}
        iconTextColor={THEME.textDark}
        onBack={onBack}
      />

      <Scroll style={pageScrollStyle}>
        <View style={pageBodyStyle}>
          <View style={cardStyle}>
            <Text style={sectionLabelStyle}>NATIVE TEXT INPUT (0xA4 EditText)</Text>
            <TextField
              hint="Type your name..."
              text={name}
              secure={secureMode}
              aria-label="Name text input"
              onTextChange={onNameChange}
              onReturnPress={onReturnPress}
              style={{
                height: 46,
                backgroundColor: THEME.stage,
                borderRadius: 12,
                borderWidth: 1.5,
                borderColor: THEME.border,
                fontSize: 15,
                color: THEME.textPrimary,
              }}
            />
            <Text
              aria-live="polite"
              style={{
                height: 22,
                fontSize: 13,
                color: THEME.cyan,
                fontWeight: 'bold',
              }}
            >
              {greetingLine}
            </Text>
            <View style={chipRowStyle}>
              <Button style={chipBtnBase} onTap={() => setName('Pixel 7')}>
                Pixel 7
              </Button>
              <Button style={chipBtnBase} onTap={() => setName('NS Experiment')}>
                NS Experiment
              </Button>
              <Button style={chipBtnBase} onTap={() => setName('')}>
                Clear
              </Button>
            </View>
          </View>

          <View style={cardStyle}>
            <Text style={sectionLabelStyle}>NATIVE SWITCHES (0xAB SwitchCompat)</Text>
            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                height: 48,
                padding: '0 4',
              }}
            >
              <View
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  flexGrow: 1,
                  flexShrink: 1,
                  gap: 2,
                }}
              >
                <Text
                  style={{
                    height: 20,
                    fontSize: 14,
                    color: THEME.textPrimary,
                    fontWeight: 'bold',
                  }}
                >
                  Mask Input (Password)
                </Text>
                <Text
                  style={{
                    height: 16,
                    fontSize: 11,
                    color: THEME.textMuted,
                  }}
                >
                  Toggles EditText secure mode live
                </Text>
              </View>
              <Switch
                checked={secureMode}
                color={THEME.purple}
                aria-label="Mask input switch"
                onCheckedChange={onSecureChange}
              />
            </View>

            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                height: 48,
                padding: '0 4',
              }}
            >
              <View
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  flexGrow: 1,
                  flexShrink: 1,
                  gap: 2,
                }}
              >
                <Text
                  style={{
                    height: 20,
                    fontSize: 14,
                    color: THEME.textPrimary,
                    fontWeight: 'bold',
                  }}
                >
                  Notifications
                </Text>
                <Text
                  style={{
                    height: 16,
                    fontSize: 11,
                    color: THEME.textMuted,
                  }}
                >
                  NativeSwitch two-way state sync
                </Text>
              </View>
              <Switch
                checked={notifications}
                color={THEME.emerald}
                aria-label="Notifications switch"
                onCheckedChange={onNotificationsChange}
              />
            </View>

            <Text
              style={{
                height: 20,
                fontSize: 12,
                color: THEME.textSecondary,
              }}
            >
              {switchSummary}
            </Text>
          </View>

          <View style={cardStyle}>
            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                height: 22,
              }}
            >
              <Text style={{ ...sectionLabelStyle, flexGrow: 1 }}>
                NATIVE SLIDER (0xAC SeekBar)
              </Text>
              <Text
                style={{
                  width: 56,
                  height: 22,
                  fontSize: 15,
                  fontWeight: 'bold',
                  textAlign: 'right',
                  color: accentColor,
                }}
              >
                {intensity}%
              </Text>
            </View>

            <Slider
              minValue={0}
              maxValue={100}
              step={1}
              value={intensity}
              color={accentColor}
              aria-label="Intensity slider"
              onValueChange={onSliderChange}
              style={{ height: 38 }}
            />

            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                height: 10,
                backgroundColor: THEME.stage,
                borderRadius: 5,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  height: 10,
                  borderRadius: 5,
                  width: sliderBarWidth,
                  backgroundColor: accentColor,
                }}
              />
            </View>

            <View style={chipRowStyle}>
              {INTENSITY_PRESETS.map((pct) => {
                const active = intensity === pct;
                return (
                  <Button
                    key={pct}
                    onTap={() => setIntensity(pct)}
                    style={
                      active
                        ? {
                            ...chipBtnBase,
                            backgroundColor: THEME.purple,
                            borderColor: THEME.purple,
                            color: THEME.textPrimary,
                          }
                        : chipBtnBase
                    }
                  >
                    {pct}%
                  </Button>
                );
              })}
            </View>
          </View>

          <View style={cardStyle}>
            <Text style={sectionLabelStyle}>NATIVE DIALOGS (AlertDialog)</Text>
            <View
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: 8,
              }}
            >
              <Button
                onTap={() => {
                  void openAlert();
                }}
                style={{
                  ...dlgBtnBase,
                  backgroundColor: THEME.cyan,
                  borderColor: THEME.cyan,
                  color: THEME.textDark,
                }}
              >
                Alert
              </Button>
              <Button
                onTap={() => {
                  void openConfirm();
                }}
                style={{
                  ...dlgBtnBase,
                  backgroundColor: THEME.emerald,
                  borderColor: THEME.emerald,
                  color: THEME.textDark,
                }}
              >
                Confirm
              </Button>
              <Button
                onTap={() => {
                  void openPrompt();
                }}
                style={{
                  ...dlgBtnBase,
                  backgroundColor: THEME.purple,
                  borderColor: THEME.purple,
                  color: THEME.textPrimary,
                }}
              >
                Prompt
              </Button>
              <Button
                onTap={() => {
                  void openAction();
                }}
                style={{
                  ...dlgBtnBase,
                  backgroundColor: THEME.pink,
                  borderColor: THEME.pink,
                  color: THEME.textPrimary,
                }}
              >
                Action Sheet
              </Button>
            </View>

            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                height: 36,
                padding: '0 12',
                backgroundColor: THEME.stage,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: THEME.border,
              }}
            >
              <Text
                aria-live="polite"
                style={{
                  flexGrow: 1,
                  height: 20,
                  fontSize: 12,
                  color: '#E2E8F0',
                }}
              >
                {lastDialogResult}
              </Text>
            </View>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
