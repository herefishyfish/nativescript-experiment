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
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  NS_HOST_CONTEXT,
  type NsAngularNode,
} from '@nativescript/angular';
import { NS_FORMS_DIRECTIVES } from '@ns-experiment/angular/forms';
import type { NodeId } from '@ns-experiment/kernel';
import type { AnimationHandle } from '@ns-experiment/widget-animations';
import {
  debounceTime,
  distinctUntilChanged,
  from,
  switchMap,
  tap,
  type Subscription,
} from 'rxjs';
import type { GitHubRepo } from '../../models/github.models';
import { GitHubAnimationService } from '../../services/animation.service';
import { GitHubApiService } from '../../services/github-api.service';
import { GitHubEtagCacheService } from '../../services/github-etag-cache.service';
import { GitHubRateLimitService } from '../../services/github-rate-limit.service';
import { ThemeService } from '../../services/theme.service';
import { NsActivityIndicatorComponent } from '../../shared/ns-activity-indicator.component';
import { formatCompactCount, languageColor } from '../../utils/format';

const TRENDING_TOPICS = ['nativescript', 'angular', 'rust', 'vite', 'android'] as const;

@Component({
  selector: 'gh-explore',
  standalone: true,
  imports: [ReactiveFormsModule, NsActivityIndicatorComponent, ...NS_FORMS_DIRECTIVES],
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0; overflow: hidden;',
  },
  templateUrl: './explore.component.html',
  styleUrls: ['../../shared/theme.css', './explore.component.css'],
})
export class ExploreComponent implements OnInit, OnDestroy {
  private readonly api = inject(GitHubApiService);
  private readonly router = inject(Router);
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private readonly anim = inject(GitHubAnimationService);
  readonly theme = inject(ThemeService);
  readonly rateLimit = inject(GitHubRateLimitService);
  readonly etagCache = inject(GitHubEtagCacheService);

  readonly screenEl = viewChild<ElementRef<NsAngularNode>>('screenEl');
  readonly skeletonEls = viewChildren<ElementRef<NsAngularNode>>('skeletonEl');
  readonly resultCardEls = viewChildren<ElementRef<NsAngularNode>>('resultCardEl');

  readonly topics = TRENDING_TOPICS;
  readonly activeTopic = signal<string>('');
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly loading = signal(false);
  readonly results = signal<readonly GitHubRepo[]>([]);

  readonly statusLine = computed(() => {
    const count = this.results().length;
    const src = this.api.dataSource() === 'live' ? 'Live GitHub Search' : 'Fixture Search';
    return `${count} repositories · ${src} · ${this.etagCache.cacheHits304()} ETag 304 hits`;
  });

  readonly formatCount = formatCompactCount;
  readonly langColor = languageColor;

  private sub: Subscription | null = null;
  private pulseHandles: AnimationHandle<NodeId>[] = [];
  private cardHandles: AnimationHandle<NodeId>[] = [];

  constructor() {
    effect(() => {
      const isLoading = this.loading();
      const skeletons = this.skeletonEls();
      this.anim.cancelHandles(this.pulseHandles, false);
      this.pulseHandles = [];
      if (isLoading && skeletons.length > 0) {
        for (const el of skeletons) {
          const h = this.anim.startPulse(el, 0.38, 0.92, 740);
          if (h) this.pulseHandles.push(h);
        }
      }
    });

    effect(() => {
      const cards = this.resultCardEls();
      if (!this.loading() && cards.length > 0) {
        this.anim.cancelHandles(this.cardHandles, true);
        this.cardHandles = this.anim.staggerWaterfall(cards.slice(0, 6), 15, 36);
      }
    });
  }

  ngOnInit(): void {
    this.anim.animateScreenEnter(this.screenEl());

    this.sub = this.searchControl.valueChanges
      .pipe(
        debounceTime(240),
        distinctUntilChanged(),
        tap(() => this.loading.set(true)),
        switchMap((query) => from(this.api.searchRepositories(query))),
      )
      .subscribe((repos) => {
        this.results.set(repos);
        this.loading.set(false);
        this.host?.appRef?.tick();
      });

    void this.runSearch('');
  }

  async runSearch(query: string): Promise<void> {
    this.loading.set(true);
    try {
      const repos = await this.api.searchRepositories(query);
      this.results.set(repos);
    } finally {
      this.loading.set(false);
      this.host?.appRef?.tick();
    }
  }

  selectTopic(topic: string): void {
    const next = this.activeTopic() === topic ? '' : topic;
    this.activeTopic.set(next);
    this.searchControl.setValue(next, { emitEvent: false });
    void this.runSearch(next);
  }

  clearSearch(): void {
    this.activeTopic.set('');
    this.searchControl.setValue('', { emitEvent: false });
    void this.runSearch('');
  }

  openRepo(repo: GitHubRepo): void {
    void this.router.navigate(['/repos', repo.owner.login, repo.name, 'issues']);
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.anim.cancelHandles(this.pulseHandles, false);
    this.anim.cancelHandles(this.cardHandles, true);
  }
}
