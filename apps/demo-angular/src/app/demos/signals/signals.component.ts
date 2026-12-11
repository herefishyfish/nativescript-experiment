import { Component, NO_ERRORS_SCHEMA, computed, inject, signal, type OnDestroy } from '@angular/core';
import { NS_HOST_CONTEXT } from '@nativescript/angular';
import { DemoTopbarComponent } from '../../shared/demo-topbar.component';

@Component({
  selector: 'demo-signals',
  standalone: true,
  imports: [DemoTopbarComponent],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './signals.component.html',
  styleUrls: ['../../shared/theme.css', './signals.component.css'],
})
export class SignalsComponent implements OnDestroy {
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });

  readonly count = signal(1);
  readonly doubled = computed(() => this.count() * 2);
  readonly squared = computed(() => this.count() * this.count());
  readonly isEven = computed(() => this.count() % 2 === 0);
  readonly parityLabel = computed(() => (this.isEven() ? 'EVEN' : 'ODD'));

  readonly lastDrained = signal(this.host?.factory.lastFlushed ?? 0);
  readonly totalDrained = signal(this.host?.factory.totalFlushed ?? 0);
  readonly activeNodes = signal(this.host?.renderer.getActiveNodeCount() ?? 0);
  readonly lastFlushUs = signal(this.host?.lastFlushUs ?? 0);
  readonly isNativeNapi = signal(this.host?.isNativeNapiBackend ?? false);

  readonly flushTimingText = computed(() => {
    const us = this.lastFlushUs();
    const backend = this.isNativeNapi() ? 'C11 N-API Flush' : 'SAB JS Flush';
    const formatted = us >= 1000 ? `${(us / 1000).toFixed(2)} ms` : `${us} µs`;
    return `${backend}: ${formatted} (1 call/frame)`;
  });

  private readonly unregFlush?: () => void;
  private syncingTelemetry = false;

  constructor() {
    if (this.host) {
      this.unregFlush = this.host.registerAfterFlush((drained) => {
        if (this.syncingTelemetry) return;
        const total = this.host!.factory.totalFlushed;
        const nodes = this.host!.renderer.getActiveNodeCount();
        const us = this.host!.lastFlushUs;
        if (
          this.lastDrained() === drained &&
          this.totalDrained() === total &&
          this.activeNodes() === nodes &&
          this.lastFlushUs() === us
        ) {
          return;
        }
        this.lastDrained.set(drained);
        this.totalDrained.set(total);
        this.activeNodes.set(nodes);
        this.lastFlushUs.set(us);
        queueMicrotask(() => {
          this.syncingTelemetry = true;
          try {
            this.host?.appRef?.tick();
          } finally {
            this.syncingTelemetry = false;
          }
        });
      });
    }
  }

  ngOnDestroy(): void {
    this.unregFlush?.();
  }

  add(delta: number): void {
    this.count.update((n) => n + delta);
  }

  reset(): void {
    this.count.set(0);
  }
}
