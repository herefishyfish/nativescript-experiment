import { Component, NO_ERRORS_SCHEMA, computed, inject, signal } from '@angular/core';
import { Dialogs, NS_HOST_CONTEXT } from '@nativescript/angular';
import { DemoTopbarComponent } from '../../shared/demo-topbar.component';

const ACCENT_HEX: Readonly<Record<string, string>> = {
  Emerald: '#00B894',
  Cyan: '#38BDF8',
  Purple: '#6C5CE7',
  Pink: '#E84393',
};

@Component({
  selector: 'demo-controls',
  standalone: true,
  imports: [DemoTopbarComponent],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './controls.component.html',
  styleUrls: ['../../shared/theme.css', './controls.component.css'],
})
export class ControlsComponent {
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });

  readonly name = signal('NativeScript');
  readonly secureMode = signal(false);
  readonly notifications = signal(true);
  readonly intensity = signal(65);
  readonly accentColor = signal('#38BDF8');
  readonly lastDialogResult = signal('Tap any dialog button above');

  readonly greetingLine = computed(() => {
    const raw = this.name().trim();
    const shown = raw.length > 0 ? raw : 'stranger';
    return `Hello, ${shown}! (${this.name().length} chars)`;
  });

  readonly switchSummary = computed(
    () =>
      `Password mask: ${this.secureMode() ? 'ON' : 'OFF'}  •  Alerts: ${this.notifications() ? 'ON' : 'OFF'}`,
  );

  readonly sliderBarWidth = computed(() => `${Math.max(0, Math.min(100, this.intensity()))}%`);

  onNameChange(event: unknown): void {
    const val = (event as { value?: string; text?: string })?.value ?? '';
    this.name.set(String(val));
  }

  onReturnPress(event: unknown): void {
    const val = (event as { value?: string })?.value ?? this.name();
    this.lastDialogResult.set(`Return pressed: "${val}"`);
  }

  setNamePreset(val: string): void {
    this.name.set(val);
  }

  onSecureChange(event: unknown): void {
    const checked = Boolean((event as { value?: boolean })?.value);
    this.secureMode.set(checked);
  }

  onNotificationsChange(event: unknown): void {
    const checked = Boolean((event as { value?: boolean })?.value);
    this.notifications.set(checked);
  }

  onSliderChange(event: unknown): void {
    const num = Number((event as { value?: number })?.value);
    if (Number.isFinite(num)) {
      this.intensity.set(Math.round(num));
    }
  }

  setIntensity(val: number): void {
    this.intensity.set(val);
  }

  private commitAsyncState(): void {
    this.host?.appRef?.tick();
  }

  async openAlert(): Promise<void> {
    await Dialogs.alert({
      title: 'NS Experiment Alert',
      message: 'Native Android AlertDialog triggered directly from @ns-experiment/core.',
      okButtonText: 'Got it',
    });
    this.lastDialogResult.set('Alert dismissed (OK)');
    this.commitAsyncState();
  }

  async openConfirm(): Promise<void> {
    const confirmed = await Dialogs.confirm({
      title: 'Confirm Action',
      message: 'Enable high-speed SAB batch mode for this session?',
      okButtonText: 'Enable',
      cancelButtonText: 'Cancel',
    });
    this.lastDialogResult.set(`Confirm result: ${confirmed ? 'Confirmed (true)' : 'Cancelled (false)'}`);
    this.commitAsyncState();
  }

  async openPrompt(): Promise<void> {
    const res = await Dialogs.prompt({
      title: 'Update Display Name',
      message: 'Type a new name for the greeting:',
      defaultText: this.name(),
      okButtonText: 'Save',
      cancelButtonText: 'Cancel',
    });
    if (res.result) {
      this.name.set(res.text);
      this.lastDialogResult.set(`Prompt saved: "${res.text}"`);
    } else {
      this.lastDialogResult.set('Prompt cancelled');
    }
    this.commitAsyncState();
  }

  async openAction(): Promise<void> {
    const choice = await Dialogs.action({
      title: 'Choose Slider Accent',
      cancelButtonText: 'Cancel',
      actions: ['Emerald', 'Cyan', 'Purple', 'Pink'],
    });
    const hex = ACCENT_HEX[choice];
    if (hex) {
      this.accentColor.set(hex);
      this.lastDialogResult.set(`Action chosen: ${choice} (${hex})`);
    } else {
      this.lastDialogResult.set(`Action dismissed: ${choice}`);
    }
    this.commitAsyncState();
  }
}
