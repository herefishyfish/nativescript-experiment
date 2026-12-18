import {
  Dialogs,
  Observable,
  fromObject,
  type NsXmlEventData,
  type PropertyChangeData,
  type XmlNavigatedData,
} from '@ns-experiment/xml';
import { clamp, goBackFromEvent } from '../../shared/page-helpers.js';

const ACCENT_HEX: Readonly<Record<string, string>> = {
  Emerald: '#00B894',
  Cyan: '#38BDF8',
  Purple: '#6C5CE7',
  Pink: '#E84393',
};

const INTENSITY_PRESETS = [25, 50, 75, 100] as const;

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  const initialName = 'NativeScript';
  const initialSecure = false;
  const initialNotifications = true;
  const initialIntensity = 65;

  const formatDisplayName = (raw: string): string => {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : 'stranger';
  };

  const formatSwitchSummary = (secure: boolean, alerts: boolean): string =>
    `Password mask: ${secure ? 'ON' : 'OFF'}  •  Alerts: ${alerts ? 'ON' : 'OFF'}`;

  const formatIntensity = (val: number): { label: string; width: string } => {
    const rounded = clamp(Math.round(Number.isFinite(val) ? val : 0), 0, 100);
    return { label: `${rounded}%`, width: `${rounded}%` };
  };

  const sliderInit = formatIntensity(initialIntensity);
  const vm = fromObject({
    name: initialName,
    displayName: formatDisplayName(initialName),
    nameLength: initialName.length,
    secureMode: initialSecure,
    notifications: initialNotifications,
    switchSummary: formatSwitchSummary(initialSecure, initialNotifications),
    intensity: initialIntensity,
    intensityLabel: sliderInit.label,
    sliderBarWidth: sliderInit.width,
    accentColor: '#38BDF8',
    lastDialogResult: 'Tap any dialog button above',
    intensityPresets: INTENSITY_PRESETS,
    setNamePreset(val: string): void {
      vm.set('name', val);
    },
    setIntensity(val: number): void {
      vm.set('intensity', val);
    },
    onReturnPress(ev: NsXmlEventData): void {
      const current = ev.value !== undefined ? String(ev.value) : String(vm.get('name') ?? '');
      vm.set('lastDialogResult', `Return pressed: "${current}"`);
    },
    async openAlert(): Promise<void> {
      await Dialogs.alert({
        title: 'NS Experiment Alert',
        message: 'Native Android AlertDialog triggered directly from @ns-experiment/core.',
        okButtonText: 'Got it',
      });
      vm.set('lastDialogResult', 'Alert dismissed (OK)');
    },
    async openConfirm(): Promise<void> {
      const confirmed = await Dialogs.confirm({
        title: 'Confirm Action',
        message: 'Enable high-speed SAB batch mode for this session?',
        okButtonText: 'Enable',
        cancelButtonText: 'Cancel',
      });
      vm.set(
        'lastDialogResult',
        `Confirm result: ${confirmed ? 'Confirmed (true)' : 'Cancelled (false)'}`,
      );
    },
    async openPrompt(): Promise<void> {
      const res = await Dialogs.prompt({
        title: 'Update Display Name',
        message: 'Type a new name for the greeting:',
        defaultText: String(vm.get('name') ?? ''),
        okButtonText: 'Save',
        cancelButtonText: 'Cancel',
      });
      if (res.result) {
        vm.set('name', res.text);
        vm.set('lastDialogResult', `Prompt saved: "${res.text}"`);
      } else {
        vm.set('lastDialogResult', 'Prompt cancelled');
      }
    },
    async openAction(): Promise<void> {
      const choice = await Dialogs.action({
        title: 'Choose Slider Accent',
        cancelButtonText: 'Cancel',
        actions: ['Emerald', 'Cyan', 'Purple', 'Pink'],
      });
      const hex = ACCENT_HEX[choice];
      if (hex) {
        vm.set('accentColor', hex);
        vm.set('lastDialogResult', `Action chosen: ${choice} (${hex})`);
      } else {
        vm.set('lastDialogResult', `Action dismissed: ${choice}`);
      }
    },
  });

  vm.on(Observable.propertyChangeEvent, (data: PropertyChangeData) => {
    if (data.propertyName === 'name') {
      const raw = String(data.value ?? '');
      vm.set('displayName', formatDisplayName(raw));
      vm.set('nameLength', raw.length);
    } else if (data.propertyName === 'secureMode' || data.propertyName === 'notifications') {
      vm.set(
        'switchSummary',
        formatSwitchSummary(Boolean(vm.get('secureMode')), Boolean(vm.get('notifications'))),
      );
    } else if (data.propertyName === 'intensity') {
      const formatted = formatIntensity(Number(data.value));
      vm.set('intensityLabel', formatted.label);
      vm.set('sliderBarWidth', formatted.width);
    }
  });

  args.page.bindingContext = vm;
}
