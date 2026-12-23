import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  effect,
  inject,
  input,
  output,
  viewChild,
  type OnDestroy,
} from '@angular/core';
import type { NsAngularNode } from '@nativescript/angular';
import type { NodeId } from '@ns-experiment/kernel';
import type { AnimationHandle } from '@ns-experiment/widget-animations';
import { GitHubAnimationService, SPRING_BOUNCY } from '../services/animation.service';
import { ThemeService } from '../services/theme.service';
import type { ToastState } from '../services/ui-overlay.service';

@Component({
  selector: 'gh-toast',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style: 'position: absolute; left: 14; right: 14; bottom: 82;',
  },
  template: `
    <div
      #barEl
      style="display: flex; flex-direction: row; align-items: center; gap: 10; min-height: 46; padding: 10 14; border-radius: 14; border-width: 1;"
      [style.backgroundColor]="theme.palette().surfaceElevated"
      [style.borderColor]="theme.palette().border"
      testId="toast-bar"
    >
      @if (toast().icon) {
        <Image
          [src]="toast().icon!"
          stretch="aspectFit"
          [tintColor]="toast().tint ?? theme.palette().accent"
          style="width: 18; height: 18; flex-shrink: 0;"
        ></Image>
      }
      <span
        style="flex-grow: 1; height: 20; font-size: 13; font-weight: bold;"
        [style.color]="theme.palette().textPrimary"
      >{{ toast().message }}</span>
      @if (toast().actionText && toast().onAction) {
        <div (tap)="triggerAction()" style="padding: 4 8;">
          <span
            style="height: 20; font-size: 13; font-weight: bold;"
            [style.color]="theme.palette().accent"
          >{{ toast().actionText }}</span>
        </div>
      }
    </div>
  `,
})
export class ToastOverlayComponent implements OnDestroy {
  private readonly anim = inject(GitHubAnimationService);
  readonly theme = inject(ThemeService);

  readonly toast = input.required<ToastState>();
  readonly dismissed = output<void>();

  readonly barEl = viewChild<ElementRef<NsAngularNode>>('barEl');
  private handle: AnimationHandle<NodeId> | null = null;

  constructor() {
    effect(() => {
      this.toast();
      const bar = this.barEl();
      if (!bar) return;
      this.handle?.cancel({ commit: true });
      this.handle = this.anim.animateNode(bar, {
        ...SPRING_BOUNCY,
        fill: 'forwards',
        from: { translateY: 64, scaleX: 0.9, scaleY: 0.9, opacity: 0 },
        to: { translateY: 0, scaleX: 1, scaleY: 1, opacity: 1 },
      });
    });
  }

  triggerAction(): void {
    const fn = this.toast().onAction;
    this.dismissed.emit();
    fn?.();
  }

  ngOnDestroy(): void {
    this.handle?.cancel({ commit: true });
  }
}
