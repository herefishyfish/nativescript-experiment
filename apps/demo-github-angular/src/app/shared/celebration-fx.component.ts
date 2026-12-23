import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  computed,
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
import { GitHubAnimationService } from '../services/animation.service';
import type { CelebrationBurst, CelebrationKind } from '../services/ui-overlay.service';

interface BurstTheme {
  readonly icon: string;
  readonly accent: string;
  readonly colors: readonly string[];
}

const BURST_THEMES: Readonly<Record<CelebrationKind, BurstTheme>> = {
  heart: {
    icon: 'res://ic_heart',
    accent: '#F43F5E',
    colors: ['#F43F5E', '#FB7185', '#EC4899', '#F59E0B', '#38BDF8', '#A855F7', '#F43F5E', '#FBBF24'],
  },
  rocket: {
    icon: 'res://ic_rocket',
    accent: '#F59E0B',
    colors: ['#F59E0B', '#F97316', '#FACC15', '#58A6FF', '#FB7185', '#A855F7', '#F59E0B', '#34D399'],
  },
  thumbs_up: {
    icon: 'res://ic_thumbs_up',
    accent: '#58A6FF',
    colors: ['#58A6FF', '#38BDF8', '#60A5FA', '#3FB950', '#A371F7', '#FBBF24', '#58A6FF', '#93C5FD'],
  },
  eye: {
    icon: 'res://ic_eye',
    accent: '#38BDF8',
    colors: ['#38BDF8', '#0EA5E9', '#58A6FF', '#A371F7', '#34D399', '#F59E0B', '#38BDF8', '#7DD3FC'],
  },
  issue_closed: {
    icon: 'res://ic_issue_closed',
    accent: '#8957E5',
    colors: ['#8957E5', '#A371F7', '#C084FC', '#58A6FF', '#EC4899', '#818CF8', '#8957E5', '#DDD6FE'],
  },
  issue_open: {
    icon: 'res://ic_issue_open',
    accent: '#238636',
    colors: ['#238636', '#3FB950', '#34D399', '#58A6FF', '#10B981', '#6EE7B7', '#238636', '#A7F3D0'],
  },
};

/**
 * 90Hz native Choreographer `"NSA1"` radial particle burst + expanding shockwave ring +
 * central medallion pop for Issue reactions and Close/Reopen state transitions.
 */
@Component({
  selector: 'gh-celebration-fx',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'position: absolute; left: 0; top: 0; right: 0; bottom: 0; display: flex; align-items: center; justify-content: center;',
  },
  template: `
    <div style="width: 240; height: 240; position: relative;">
      <div
        #ringEl
        style="position: absolute; left: 82; top: 82; width: 76; height: 76; border-radius: 38; border-width: 3; background-color: transparent; opacity: 0;"
        [style.borderColor]="theme().accent"
      ></div>

      @for (color of theme().colors; track $index) {
        <div
          #particleEl
          style="position: absolute; opacity: 0;"
          [style.left]="$index % 2 === 0 ? 113 : 115"
          [style.top]="$index % 2 === 0 ? 113 : 115"
          [style.width]="$index % 2 === 0 ? 14 : 10"
          [style.height]="$index % 2 === 0 ? 14 : 10"
          [style.borderRadius]="$index % 2 === 0 ? 7 : 5"
          [style.backgroundColor]="color"
        ></div>
      }

      <div
        #badgeEl
        style="position: absolute; left: 82; top: 82; width: 76; height: 76; border-radius: 38; display: flex; align-items: center; justify-content: center; opacity: 0;"
        [style.backgroundColor]="theme().accent"
      >
        <Image
          [src]="theme().icon"
          stretch="aspectFit"
          tintColor="#FFFFFF"
          style="width: 36; height: 36;"
        ></Image>
      </div>
    </div>
  `,
})
export class CelebrationFxComponent implements OnDestroy {
  private readonly anim = inject(GitHubAnimationService);

  readonly burst = input.required<CelebrationBurst>();
  readonly done = output<number>();

  readonly badgeEl = viewChild<ElementRef<NsAngularNode>>('badgeEl');
  readonly ringEl = viewChild<ElementRef<NsAngularNode>>('ringEl');
  readonly particleEls = viewChildren<ElementRef<NsAngularNode>>('particleEl');

  readonly theme = computed(() => BURST_THEMES[this.burst().kind]);

  private handles: AnimationHandle<NodeId>[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const current = this.burst();
      const badge = this.badgeEl();
      const ring = this.ringEl();
      const particles = this.particleEls();
      if (!badge || !ring || particles.length === 0) return;

      this.cleanup();
      const spinStart = current.kind === 'issue_closed' || current.kind === 'rocket' ? -140 : -22;
      const entries = [
        {
          node: badge,
          spec: {
            kind: 'keyframes' as const,
            durationMs: 620,
            fill: 'forwards' as const,
            keyframes: [
              { offset: 0, scaleX: 0.25, scaleY: 0.25, rotate: spinStart, opacity: 0 },
              { offset: 0.35, scaleX: 1.28, scaleY: 1.28, rotate: 8, opacity: 1 },
              { offset: 0.62, scaleX: 1.0, scaleY: 1.0, rotate: 0, opacity: 1 },
              { offset: 1, scaleX: 0.72, scaleY: 0.72, rotate: 0, opacity: 0 },
            ],
          },
        },
        {
          node: ring,
          spec: {
            kind: 'timing' as const,
            durationMs: 460,
            curve: 'easeOut' as const,
            fill: 'forwards' as const,
            from: { scaleX: 0.4, scaleY: 0.4, opacity: 0.9 },
            to: { scaleX: 2.4, scaleY: 2.4, opacity: 0 },
          },
        },
        ...particles.map((el, i) => {
          const angle = (i * Math.PI * 2) / particles.length + 0.2;
          const radius = i % 2 === 0 ? 94 : 68;
          return {
            node: el,
            spec: {
              kind: 'timing' as const,
              delayMs: (i % 2) * 35,
              durationMs: 520,
              curve: 'easeOut' as const,
              fill: 'forwards' as const,
              from: { translateX: 0, translateY: 0, scaleX: 1.2, scaleY: 1.2, opacity: 1 },
              to: {
                translateX: Math.round(Math.cos(angle) * radius),
                translateY: Math.round(Math.sin(angle) * radius),
                scaleX: 0.15,
                scaleY: 0.15,
                opacity: 0,
              },
            },
          };
        }),
      ];

      this.handles = this.anim.animateBatch(entries);
      const id = current.id;
      this.timer = setTimeout(() => {
        this.done.emit(id);
      }, 660);
    });
  }

  private cleanup(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.handles.length > 0) {
      this.anim.cancelHandles(this.handles, false);
      this.handles = [];
    }
  }

  ngOnDestroy(): void {
    this.cleanup();
  }
}
