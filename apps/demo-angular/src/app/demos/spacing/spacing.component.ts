import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  inject,
  signal,
  viewChild,
  type OnDestroy,
} from '@angular/core';
import { NS_HOST_CONTEXT, type NsAngularNode } from '@nativescript/angular';
import { DemoTopbarComponent } from '../../shared/demo-topbar.component';

function formatRect(label: string, r: { x: number; y: number; width: number; height: number }): string {
  return `${label}: (${Math.round(r.x)}, ${Math.round(r.y)}, ${Math.round(r.width)}×${Math.round(r.height)})`;
}

@Component({
  selector: 'demo-spacing',
  standalone: true,
  imports: [DemoTopbarComponent],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './spacing.component.html',
  styleUrls: ['../../shared/theme.css', './spacing.component.css'],
})
export class SpacingComponent implements OnDestroy {
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });

  readonly paddingBoxRef = viewChild<ElementRef<NsAngularNode>>('paddingBox');
  readonly childARef = viewChild<ElementRef<NsAngularNode>>('childA');
  readonly childBRef = viewChild<ElementRef<NsAngularNode>>('childB');

  readonly padding = signal(12);
  readonly margin = signal(12);
  readonly gap = signal(8);

  readonly boxRectLine = signal('Padded Box: measuring...');
  readonly childrenRectLine = signal('Children: measuring...');

  private readonly unregFlush?: () => void;
  private syncingRects = false;

  constructor() {
    if (this.host) {
      this.unregFlush = this.host.registerAfterFlush(() => {
        if (!this.syncingRects) {
          this.syncRects();
        }
      });
    }
  }

  ngOnDestroy(): void {
    this.unregFlush?.();
  }

  decPadding(): void {
    this.padding.update((v) => Math.max(0, v - 4));
  }
  incPadding(): void {
    this.padding.update((v) => Math.min(32, v + 4));
  }
  decMargin(): void {
    this.margin.update((v) => Math.max(0, v - 4));
  }
  incMargin(): void {
    this.margin.update((v) => Math.min(32, v + 4));
  }
  decGap(): void {
    this.gap.update((v) => Math.max(0, v - 4));
  }
  incGap(): void {
    this.gap.update((v) => Math.min(32, v + 4));
  }

  private syncRects(): void {
    if (!this.host) return;
    const box = this.paddingBoxRef()?.nativeElement;
    const a = this.childARef()?.nativeElement;
    const b = this.childBRef()?.nativeElement;
    if (!box || !a || !b) return;

    const nextBox = formatRect('Padded Box', this.host.getRect(box.id));
    const nextChildren = `${formatRect('Item A', this.host.getRect(a.id))}  •  ${formatRect('Item B', this.host.getRect(b.id))}`;

    let changed = false;
    if (this.boxRectLine() !== nextBox) {
      this.boxRectLine.set(nextBox);
      changed = true;
    }
    if (this.childrenRectLine() !== nextChildren) {
      this.childrenRectLine.set(nextChildren);
      changed = true;
    }
    if (changed) {
      queueMicrotask(() => {
        this.syncingRects = true;
        try {
          this.host?.appRef?.tick();
        } finally {
          this.syncingRects = false;
        }
      });
    }
  }
}
