import {
  EventData,
  Frame,
  NavigatedData,
  Observable,
  Page,
  PropertyChangeData,
} from '@nativescript/core';

interface DetailContext {
  count?: number;
  slider?: number;
}

export class DetailViewModel extends Observable {
  private _pickerItems: string[] = [
    'Kotlin AOT',
    'Zero JS Runtime',
    'R8 Minified',
    'Native Widgets',
  ];
  private _selectedPickerIndex = 0;
  private _summaryText: string;

  year = 2026;
  month = 12;
  day = 19;
  hour = 14;
  minute = 30;

  constructor(context?: DetailContext) {
    super();
    const taps = context?.count ?? 0;
    const intensity = context?.slider ?? 42;
    this._summaryText = `From Home — Taps: ${taps} | Intensity: ${intensity}%`;
  }

  get summaryText(): string {
    return this._summaryText;
  }

  get pickerItems(): string[] {
    return this._pickerItems;
  }

  get selectedPickerIndex(): number {
    return this._selectedPickerIndex;
  }

  set selectedPickerIndex(value: number) {
    if (this._selectedPickerIndex !== value) {
      this._selectedPickerIndex = value;
      this.notifyPropertyChange('selectedPickerIndex', value);
      this.notifyPropertyChange('pickerText', this.pickerText);
    }
  }

  get pickerText(): string {
    const label = this._pickerItems[this._selectedPickerIndex] ?? this._pickerItems[0];
    return `Selected Profile: ${label}`;
  }

  onPickerChange(args: PropertyChangeData): void {
    const idx = Number(args.value);
    if (!Number.isNaN(idx) && this._selectedPickerIndex !== idx) {
      this._selectedPickerIndex = idx;
      this.notifyPropertyChange('pickerText', this.pickerText);
    }
  }

  onBack(): void {
    const frame = Frame.topmost();
    if (frame) {
      frame.goBack();
    }
  }
}

export function onNavigatingTo(args: NavigatedData): void {
  const page = args.object as Page;
  const ctx = (args.context ?? {}) as DetailContext;
  page.bindingContext = new DetailViewModel(ctx);
}

export function onLoaded(_args: EventData): void {
  console.log('NS_AOT_DEMO: READY mode=nstudio-compiler screen=detail-page');
}

export function onBackTap(): void {
  const frame = Frame.topmost();
  if (frame) {
    frame.goBack();
  }
}
