import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  effect,
  inject,
  input,
  output,
  viewChild,
  viewChildren,
  type OnDestroy,
} from '@angular/core';
import type { NsAngularNode } from '@nativescript/angular';
import type { NodeId } from '@ns-experiment/kernel';
import type { AnimationHandle } from '@ns-experiment/widget-animations';
import {
  GitHubAnimationService,
  SPRING_SHEET,
  SPRING_SNAPPY,
} from '../services/animation.service';
import { ThemeService } from '../services/theme.service';
import type { ActionSheetState, SheetAction } from '../services/ui-overlay.service';

@Component({
  selector: 'gh-action-sheet',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style: 'position: absolute; left: 0; top: 0; right: 0; bottom: 0; display: flex;',
  },
  template: `
    <div
      #backdropEl
      (tap)="dismiss()"
      style="flex-grow: 1; display: flex; flex-direction: column; justify-content: flex-end; background-color: rgba(0, 0, 0, 0.62); padding-bottom: 12;"
      testId="action-sheet-backdrop"
    >
      <div
        #sheetEl
        (tap)="noop()"
        style="width: 100%; border-radius: 22; padding-top: 10; padding-bottom: 22; padding-left: 16; padding-right: 16; gap: 8; border-width: 1;"
        [style.backgroundColor]="theme.palette().surface"
        [style.borderColor]="theme.palette().border"
        testId="action-sheet-panel"
      >
        <div
          style="width: 38; height: 4; border-radius: 2; align-self: center; margin-bottom: 6;"
          [style.backgroundColor]="theme.palette().border"
        ></div>

        <span
          style="height: 24; font-size: 16; font-weight: bold;"
          [style.color]="theme.palette().textPrimary"
        >{{ sheet().title }}</span>

        @if (sheet().subtitle) {
          <span
            style="height: 18; font-size: 12; margin-bottom: 4;"
            [style.color]="theme.palette().textMuted"
          >{{ sheet().subtitle }}</span>
        }

        @for (act of sheet().actions; track act.label) {
          <div
            #rowEl
            (tap)="selectAction(act)"
            role="button"
            style="display: flex; flex-direction: row; align-items: center; gap: 12; height: 48; padding-left: 14; padding-right: 14; border-radius: 12;"
            [style.backgroundColor]="theme.palette().surfaceElevated"
          >
            <Image
              [src]="act.icon"
              stretch="aspectFit"
              [tintColor]="act.tint ?? theme.palette().textPrimary"
              style="width: 20; height: 20;"
            ></Image>
            <div style="display: flex; flex-direction: column; flex-grow: 1; gap: 1;">
              <span
                style="height: 20; font-size: 14; font-weight: bold;"
                [style.color]="act.tint ?? theme.palette().textPrimary"
              >{{ act.label }}</span>
              @if (act.subtitle) {
                <span
                  style="height: 15; font-size: 11;"
                  [style.color]="theme.palette().textMuted"
                >{{ act.subtitle }}</span>
              }
            </div>
          </div>
        }

        <div
          (tap)="dismiss()"
          role="button"
          style="display: flex; flex-direction: row; align-items: center; justify-content: center; height: 44; border-radius: 12; margin-top: 4; border-width: 1;"
          [style.borderColor]="theme.palette().border"
          testId="action-sheet-cancel"
        >
          <span
            style="height: 20; font-size: 14; font-weight: bold;"
            [style.color]="theme.palette().textSecondary"
          >Cancel</span>
        </div>
      </div>
    </div>
  `,
})
export class ActionSheetOverlayComponent implements OnDestroy {
  private readonly anim = inject(GitHubAnimationService);
  readonly theme = inject(ThemeService);

  readonly sheet = input.required<ActionSheetState>();
  readonly closed = output<void>();

  readonly backdropEl = viewChild<ElementRef<NsAngularNode>>('backdropEl');
  readonly sheetEl = viewChild<ElementRef<NsAngularNode>>('sheetEl');
  readonly rowEls = viewChildren<ElementRef<NsAngularNode>>('rowEl');

  private handles: AnimationHandle<NodeId>[] = [];
  private closing = false;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const s = this.sheet();
      const backdrop = this.backdropEl();
      const panel = this.sheetEl();
      const rows = this.rowEls();
      if (!s || !backdrop || !panel) return;

      this.closing = false;
      this.anim.cancelHandles(this.handles, true);
      this.handles = this.anim.animateBatch([
        {
          node: backdrop,
          spec: {
            kind: 'timing',
            durationMs: 180,
            curve: 'easeOut',
            fill: 'forwards',
            from: { opacity: 0 },
            to: { opacity: 1 },
          },
        },
        {
          node: panel,
          spec: {
            ...SPRING_SHEET,
            fill: 'forwards',
            from: { translateY: 260, scaleX: 0.96, scaleY: 0.96 },
            to: { translateY: 0, scaleX: 1, scaleY: 1 },
          },
        },
        ...rows.map((row, idx) => ({
          node: row,
          spec: {
            ...SPRING_SNAPPY,
            delayMs: 36 + idx * 38,
            fill: 'both' as const,
            from: { translateY: 20, opacity: 0 },
            to: { translateY: 0, opacity: 1 },
          },
        })),
      ]);
    });
  }

  noop(): void {
    // Prevent tap bubbling to backdrop
  }

  selectAction(act: SheetAction): void {
    this.dismiss(act.onPress);
  }

  dismiss(after?: () => void): void {
    if (this.closing) return;
    this.closing = true;
    this.anim.animateBatch([
      {
        node: this.backdropEl(),
        spec: {
          kind: 'timing',
          durationMs: 145,
          curve: 'easeIn',
          fill: 'forwards',
          from: { opacity: 1 },
          to: { opacity: 0 },
        },
      },
      {
        node: this.sheetEl(),
        spec: {
          kind: 'timing',
          durationMs: 145,
          curve: 'easeIn',
          fill: 'forwards',
          from: { translateY: 0 },
          to: { translateY: 260 },
        },
      },
    ]);
    this.closeTimer = setTimeout(() => {
      this.closed.emit();
      after?.();
    }, 150);
  }

  ngOnDestroy(): void {
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.anim.cancelHandles(this.handles, true);
  }
}
