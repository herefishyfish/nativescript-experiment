import {
  EventData,
  Frame,
  ItemEventData,
  NavigatedData,
  Observable,
  Page,
  PropertyChangeData,
} from '@nativescript/core';

export interface DemoListItem {
  title: string;
  subtitle: string;
}

export class MainViewModel extends Observable {
  private _counter = 0;
  private _isEnabled = true;
  private _sliderValue = 42;
  private _noteText = '';
  private _selectedItemText = 'Tap an item below';
  private _items: DemoListItem[] = [
    { title: 'Zero V8 Engine', subtitle: 'Compiled directly to Kotlin + DEX' },
    { title: 'Native Android Views', subtitle: 'AppCompat + @nativescript/core widgets AAR' },
    { title: 'R8 Minified Release', subtitle: 'narrowKitKeeps enabled in nativescript.config.ts' },
    { title: 'Multi-Screen Navigation', subtitle: 'Frame + Page + Pickers detail screen' },
    { title: 'Reactive Bindings', subtitle: 'Observable counter, switch, slider & list' },
  ];

  get counter(): number {
    return this._counter;
  }

  get counterText(): string {
    return `Taps: ${this._counter}`;
  }

  get isEnabled(): boolean {
    return this._isEnabled;
  }

  set isEnabled(value: boolean) {
    if (this._isEnabled !== value) {
      this._isEnabled = value;
      this.notifyPropertyChange('isEnabled', value);
      this.notifyPropertyChange('switchText', this.switchText);
    }
  }

  get switchText(): string {
    return `Turbo Mode: ${this._isEnabled ? 'ON' : 'OFF'}`;
  }

  get sliderValue(): number {
    return this._sliderValue;
  }

  set sliderValue(value: number) {
    const rounded = Math.round(value);
    if (this._sliderValue !== rounded) {
      this._sliderValue = rounded;
      this.notifyPropertyChange('sliderValue', rounded);
      this.notifyPropertyChange('sliderText', this.sliderText);
    }
  }

  get sliderText(): string {
    return `Intensity: ${this._sliderValue}%`;
  }

  get noteText(): string {
    return this._noteText;
  }

  set noteText(value: string) {
    if (this._noteText !== value) {
      this._noteText = value;
      this.notifyPropertyChange('noteText', value);
    }
  }

  get selectedItemText(): string {
    return this._selectedItemText;
  }

  get items(): DemoListItem[] {
    return this._items;
  }

  onTap(): void {
    this._counter += 1;
    this.notifyPropertyChange('counter', this._counter);
    this.notifyPropertyChange('counterText', this.counterText);
    console.log(`NS_AOT_DEMO: TAP count=${this._counter}`);
  }

  onSwitchChange(args: PropertyChangeData): void {
    const next = Boolean(args.value);
    if (this._isEnabled !== next) {
      this._isEnabled = next;
      this.notifyPropertyChange('switchText', this.switchText);
    }
  }

  onSliderChange(args: PropertyChangeData): void {
    const next = Math.round(Number(args.value));
    if (!Number.isNaN(next) && this._sliderValue !== next) {
      this._sliderValue = next;
      this.notifyPropertyChange('sliderText', this.sliderText);
    }
  }

  onItemTap(args: ItemEventData): void {
    const item = this._items[args.index];
    if (item) {
      this._selectedItemText = `Selected: ${item.title}`;
      this.notifyPropertyChange('selectedItemText', this._selectedItemText);
    }
  }

  onOpenDetail(): void {
    const frame = Frame.topmost();
    if (frame) {
      frame.navigate({
        moduleName: 'detail-page',
        context: {
          count: this._counter,
          slider: this._sliderValue,
        },
      });
    }
  }
}

export function onNavigatingTo(args: NavigatedData): void {
  const page = args.object as Page;
  if (!page.bindingContext) {
    page.bindingContext = new MainViewModel();
  }
}

export function onLoaded(_args: EventData): void {
  console.log('NS_AOT_DEMO: READY mode=nstudio-compiler screen=main-page');
}
