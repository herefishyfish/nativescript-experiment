import { Component, NO_ERRORS_SCHEMA, computed, signal } from '@angular/core';
import { DemoTopbarComponent } from '../../shared/demo-topbar.component';

@Component({
  selector: 'demo-display',
  standalone: true,
  imports: [DemoTopbarComponent],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './display.component.html',
  styleUrls: ['../../shared/theme.css', './display.component.css'],
})
export class DisplayComponent {
  readonly boxAOpacity = signal<1 | 0.6 | 0.25>(1);
  readonly boxBDisplay = signal<'flex' | 'none'>('flex');
  readonly boxCVisibility = signal<'visible' | 'hidden'>('visible');

  readonly summary = computed(
    () =>
      `A opacity: ${this.boxAOpacity().toFixed(2)}  •  B display: ${this.boxBDisplay()}  •  C visibility: ${this.boxCVisibility()}`,
  );

  cycleOpacity(): void {
    const cur = this.boxAOpacity();
    this.boxAOpacity.set(cur === 1 ? 0.6 : cur === 0.6 ? 0.25 : 1);
  }

  toggleDisplay(): void {
    this.boxBDisplay.update((d) => (d === 'flex' ? 'none' : 'flex'));
  }

  toggleVisibility(): void {
    this.boxCVisibility.update((v) => (v === 'visible' ? 'hidden' : 'visible'));
  }
}
