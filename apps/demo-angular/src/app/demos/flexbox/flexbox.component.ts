import { Component, NO_ERRORS_SCHEMA, computed, signal } from '@angular/core';
import { DemoTopbarComponent } from '../../shared/demo-topbar.component';

type FlexDir = 'row' | 'row-reverse' | 'column' | 'column-reverse';
type Justify = 'flex-start' | 'center' | 'space-between' | 'space-evenly';
type Align = 'flex-start' | 'center' | 'stretch';
type GapVal = 0 | 8 | 16;

@Component({
  selector: 'demo-flexbox',
  standalone: true,
  imports: [DemoTopbarComponent],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './flexbox.component.html',
  styleUrls: ['../../shared/theme.css', './flexbox.component.css'],
})
export class FlexboxComponent {
  readonly direction = signal<FlexDir>('row');
  readonly justify = signal<Justify>('flex-start');
  readonly align = signal<Align>('center');
  readonly gap = signal<GapVal>(8);

  readonly boxes = [
    { label: 'A', color: '#6C5CE7', dark: false },
    { label: 'B', color: '#0984E3', dark: false },
    { label: 'C', color: '#00B894', dark: false },
    { label: 'D', color: '#FDCB6E', dark: true },
  ];

  readonly wrapColors = [
    { color: '#FF6B6B', dark: false },
    { color: '#4ECDC4', dark: true },
    { color: '#FFD93D', dark: true },
    { color: '#6C5CE7', dark: false },
    { color: '#E84393', dark: false },
    { color: '#00B894', dark: false },
    { color: '#0984E3', dark: false },
  ];

  readonly growItems = [
    { grow: 1, color: '#FF6B6B', dark: false },
    { grow: 2, color: '#4ECDC4', dark: true },
    { grow: 1, color: '#FFD93D', dark: true },
  ];

  readonly directionOptions: readonly { label: string; value: FlexDir }[] = [
    { label: 'Row', value: 'row' },
    { label: 'Row Rev', value: 'row-reverse' },
    { label: 'Column', value: 'column' },
    { label: 'Col Rev', value: 'column-reverse' },
  ];

  readonly justifyOptions: readonly { label: string; value: Justify }[] = [
    { label: 'Start', value: 'flex-start' },
    { label: 'Center', value: 'center' },
    { label: 'Between', value: 'space-between' },
    { label: 'Evenly', value: 'space-evenly' },
  ];

  readonly alignOptions: readonly { label: string; value: Align }[] = [
    { label: 'Start', value: 'flex-start' },
    { label: 'Center', value: 'center' },
    { label: 'Stretch', value: 'stretch' },
  ];

  readonly gapOptions: readonly GapVal[] = [0, 8, 16];

  readonly boxWidth = computed(() =>
    this.direction().startsWith('row')
      ? '54px'
      : this.align() === 'stretch'
        ? 'auto'
        : '110px',
  );

  readonly boxHeight = computed(() =>
    this.direction().startsWith('row')
      ? this.align() === 'stretch'
        ? 'auto'
        : '52px'
      : '36px',
  );

  readonly summary = computed(
    () =>
      `flex-direction: ${this.direction()}  |  justify: ${this.justify()}  |  align: ${this.align()}  |  gap: ${this.gap()}dp`,
  );
}
