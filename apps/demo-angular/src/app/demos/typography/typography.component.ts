import { Component, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { DemoTopbarComponent } from '../../shared/demo-topbar.component';

type AlignOption = 'left' | 'center' | 'right';

@Component({
  selector: 'demo-typography',
  standalone: true,
  imports: [DemoTopbarComponent],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './typography.component.html',
  styleUrls: ['../../shared/theme.css', './typography.component.css'],
})
export class TypographyComponent {
  readonly fontSize = signal(20);
  readonly textAlign = signal<AlignOption>('center');
  readonly borderRadius = signal(16);
  readonly borderColor = signal('#38BDF8');

  readonly fontSizes = [12, 16, 20, 26];
  readonly alignOptions: readonly { label: string; value: AlignOption }[] = [
    { label: 'Left', value: 'left' },
    { label: 'Center', value: 'center' },
    { label: 'Right', value: 'right' },
  ];
  readonly radii = [0, 8, 16, 28];
  readonly swatches = [
    { name: 'Cyan', color: '#38BDF8' },
    { name: 'Purple', color: '#6C5CE7' },
    { name: 'Mint', color: '#00B894' },
    { name: 'Pink', color: '#E84393' },
    { name: 'Gold', color: '#FDCB6E' },
  ];
}
