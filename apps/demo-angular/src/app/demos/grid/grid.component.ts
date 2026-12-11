import { Component, NO_ERRORS_SCHEMA, computed, signal } from '@angular/core';
import { DemoTopbarComponent } from '../../shared/demo-topbar.component';

type GridTemplate = 'repeat(3, 1fr)' | '1fr 2fr' | 'repeat(2, 1fr)';
type GridGap = 4 | 8 | 12;

@Component({
  selector: 'demo-grid',
  standalone: true,
  imports: [DemoTopbarComponent],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './grid.component.html',
  styleUrls: ['../../shared/theme.css', './grid.component.css'],
})
export class GridComponent {
  readonly template = signal<GridTemplate>('repeat(3, 1fr)');
  readonly gap = signal<GridGap>(8);

  readonly cells = [
    { color: '#00B894', dark: false },
    { color: '#E17055', dark: false },
    { color: '#74B9FF', dark: true },
    { color: '#A29BFE', dark: false },
    { color: '#FDCB6E', dark: true },
    { color: '#FF6B6B', dark: false },
  ];

  readonly templateOptions: readonly { label: string; value: GridTemplate }[] = [
    { label: 'repeat(3, 1fr)', value: 'repeat(3, 1fr)' },
    { label: '1fr 2fr', value: '1fr 2fr' },
    { label: 'repeat(2, 1fr)', value: 'repeat(2, 1fr)' },
  ];

  readonly gapOptions: readonly GridGap[] = [4, 8, 12];

  readonly summary = computed(
    () => `display: grid  |  grid-template-columns: ${this.template()}  |  gap: ${this.gap()}dp`,
  );
}
