import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  computed,
  effect,
  inject,
  signal,
  viewChild,
  viewChildren,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { Router } from '@angular/router';
import { NS_HOST_CONTEXT, NsRouterLink, type NsAngularNode } from '@nativescript/angular';
import type { NodeId } from '@ns-experiment/kernel';
import type { AnimationHandle } from '@ns-experiment/widget-animations';
import type { GitHubIssue, GitHubRepo } from '../../models/github.models';
import { GitHubAnimationService } from '../../services/animation.service';
import { GitHubApiService } from '../../services/github-api.service';
import { GitHubEtagCacheService } from '../../services/github-etag-cache.service';
import { GitHubRateLimitService } from '../../services/github-rate-limit.service';
import { ThemeService } from '../../services/theme.service';
import { UiOverlayService } from '../../services/ui-overlay.service';
import { NsActivityIndicatorComponent } from '../../shared/ns-activity-indicator.component';
import {
  formatCompactCount,
  formatRelativeTime,
  languageColor,
} from '../../utils/format';

@Component({
  selector: 'gh-home',
  standalone: true,
  imports: [NsRouterLink, NsActivityIndicatorComponent],
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0; overflow: hidden;',
  },
  templateUrl: './home.component.html',
  styleUrls: ['../../shared/theme.css', './home.component.css'],
})
export class HomeComponent implements OnInit, OnDestroy {
  private readonly api = inject(GitHubApiService);
  private readonly router = inject(Router);
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private readonly anim = inject(GitHubAnimationService);
  private readonly overlays = inject(UiOverlayService);
  readonly theme = inject(ThemeService);
  readonly rateLimit = inject(GitHubRateLimitService);
  readonly etagCache = inject(GitHubEtagCacheService);

  readonly screenEl = viewChild<ElementRef<NsAngularNode>>('screenEl');
  readonly skeletonEls = viewChildren<ElementRef<NsAngularNode>>('skeletonEl');
  readonly queueCardEls = viewChildren<ElementRef<NsAngularNode>>('queueCardEl');

  readonly loading = signal(false);
  readonly repos = computed<readonly GitHubRepo[]>(() => this.api.pinnedRepos());
  readonly triageQueue = computed<readonly (GitHubIssue & { owner: string; repo: string })[]>(() =>
    this.api.getTriageQueuePreview(10),
  );
  readonly isLive = computed(() => this.api.dataSource() === 'live');
  readonly sourceBadge = computed(() => (this.isLive() ? 'LIVE' : 'OFFLINE'));
  readonly queueHeading = computed(() =>
    this.isLive() ? 'NativeScript/NativeScript Issues' : 'My Triage Queue',
  );

  readonly formatCount = formatCompactCount;
  readonly formatTime = formatRelativeTime;
  readonly langColor = languageColor;

  private pulseHandles: AnimationHandle<NodeId>[] = [];
  private entranceHandles: AnimationHandle<NodeId>[] = [];
  private waterfallPlayed = false;

  constructor() {
    effect(() => {
      const isLoading = this.loading();
      const skeletons = this.skeletonEls();
      this.anim.cancelHandles(this.pulseHandles, false);
      this.pulseHandles = [];
      if (isLoading && skeletons.length > 0) {
        for (const el of skeletons) {
          const h = this.anim.startPulse(el, 0.38, 0.9, 720);
          if (h) this.pulseHandles.push(h);
        }
      }
    });

    effect(() => {
      const cards = this.queueCardEls();
      if (!this.loading() && cards.length > 0 && !this.waterfallPlayed) {
        this.waterfallPlayed = true;
        this.entranceHandles = this.anim.staggerWaterfall(cards, 20, 42);
      }
    });
  }

  ngOnInit(): void {
    this.anim.animateScreenEnter(this.screenEl());
    void this.refreshHome();
  }

  async refreshHome(): Promise<void> {
    this.loading.set(true);
    try {
      await Promise.all([
        this.api.loadPinnedRepos(),
        this.api.fetchIssues('NativeScript', 'NativeScript', {
          state: 'open',
          perPage: 20,
        }),
      ]);
    } finally {
      this.loading.set(false);
      this.host?.appRef?.tick();
    }
  }

  openRepo(repo: GitHubRepo): void {
    void this.router.navigate(['/repos', repo.owner.login, repo.name, 'issues']);
  }

  openIssue(owner: string, repo: string, number: number): void {
    void this.router.navigate(['/repos', owner, repo, 'issues', number]);
  }

  openQuickActions(): void {
    const primary = this.repos()[0];
    const palette = this.theme.palette();
    this.overlays.openSheet({
      title: 'Quick Triage Actions',
      subtitle: `${this.rateLimit.summary()} · ${this.etagCache.summary()}`,
      actions: [
        {
          label: 'Refresh Live GitHub Feed',
          subtitle: 'Uses If-None-Match ETag conditional caching',
          icon: 'res://ic_rocket',
          tint: palette.accent,
          onPress: () => {
            void this.refreshHome();
            this.overlays.showToast('Syncing repositories from GitHub...', {
              icon: 'res://ic_rocket',
              tint: palette.accent,
            });
          },
        },
        ...(primary
          ? [
              {
                label: `New Issue in ${primary.full_name}`,
                subtitle: 'Opens Reactive Forms composer with draft guard',
                icon: 'res://ic_plus',
                tint: palette.openGreenBright,
                onPress: () => {
                  void this.router.navigate([
                    '/repos',
                    primary.owner.login,
                    primary.name,
                    'new-issue',
                  ]);
                },
              },
            ]
          : []),
        {
          label: 'Explore Trending Repos',
          subtitle: 'Live debounced GitHub repository search',
          icon: 'res://ic_search',
          tint: palette.closedPurpleBright,
          onPress: () => {
            void this.router.navigateByUrl('/explore');
          },
        },
      ],
    });
  }

  ngOnDestroy(): void {
    this.anim.cancelHandles(this.pulseHandles, false);
    this.anim.cancelHandles(this.entranceHandles, true);
  }
}
