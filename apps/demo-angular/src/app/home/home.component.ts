import { Component, NO_ERRORS_SCHEMA, computed, inject, signal, type OnDestroy } from '@angular/core';
import { NS_HOST_CONTEXT, NsRouterLink } from '@nativescript/angular';
import { demoGroups } from '../demos';

@Component({
  selector: 'demo-home',
  standalone: true,
  imports: [NsRouterLink],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './home.component.html',
  styleUrls: ['../shared/theme.css', './home.component.css'],
})
export class HomeComponent implements OnDestroy {
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });

  readonly demoGroups = demoGroups;
  readonly nodeCount = signal(this.host?.renderer.getActiveNodeCount() ?? 0);
  readonly viewportWidth = signal(this.host?.viewport.width ?? 393);
  readonly viewportHeight = signal(this.host?.viewport.height ?? 800);
  readonly nativeNapiUi = signal(this.host?.isNativeNapiBackend ?? false);
  readonly lastFlushUs = signal(this.host?.lastFlushUs ?? 0);

  readonly statusPill = computed(() => {
    const mode = this.nativeNapiUi() ? 'N-API + Rust MasonKit' : 'SAB JS Fallback';
    const timing = this.lastFlushUs() > 0 ? `  •  ${this.lastFlushUs()} µs` : '';
    return `${mode}  •  ${this.nodeCount()} nodes${timing}`;
  });

  readonly viewportLabel = computed(
    () =>
      `Viewport ${this.viewportWidth()}×${this.viewportHeight()} dp  •  @triniwiz/nativescript-masonkit`,
  );

  private readonly unregFlush?: () => void;
  private readonly unregVp?: () => void;

  constructor() {
    if (this.host) {
      this.unregFlush = this.host.registerAfterFlush(() => {
        const count = this.host!.renderer.getActiveNodeCount();
        if (this.nodeCount() !== count) {
          this.nodeCount.set(count);
        }
        const us = this.host!.lastFlushUs;
        if (this.lastFlushUs() !== us) {
          this.lastFlushUs.set(us);
        }
      });
      this.unregVp = this.host.registerViewportListener((w, h) => {
        this.viewportWidth.set(w);
        this.viewportHeight.set(h);
      });
    }
  }

  ngOnDestroy(): void {
    this.unregFlush?.();
    this.unregVp?.();
  }
}
