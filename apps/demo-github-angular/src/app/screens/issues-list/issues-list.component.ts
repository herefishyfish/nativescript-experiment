import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  computed,
  effect,
  inject,
  signal,
  viewChild,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  NS_HOST_CONTEXT,
  RouterExtensions,
  type NsAngularNode,
} from '@nativescript/angular';
import { NS_FORMS_DIRECTIVES } from '@ns-experiment/angular/forms';
import type {
  CollectionItemActionEvent,
  CollectionItemTapEvent,
} from '@ns-experiment/widget-collection-view';
import { toNodeId } from '@ns-experiment/kernel';
import { combineLatest, type Subscription } from 'rxjs';
import type {
  GitHubIssue,
  IssueFilterState,
  IssueListItemView,
} from '../../models/github.models';
import { GitHubAnimationService, SPRING_BOUNCY } from '../../services/animation.service';
import { GitHubApiService } from '../../services/github-api.service';
import { GitHubEtagCacheService } from '../../services/github-etag-cache.service';
import { GitHubRateLimitService } from '../../services/github-rate-limit.service';
import { RepoTriageSessionService } from '../../services/repo-triage-session.service';
import { ThemeService } from '../../services/theme.service';
import { UiOverlayService } from '../../services/ui-overlay.service';
import {
  ISSUE_LIST_TEMPLATES,
  toIssueListItemView,
} from '../../shared/issue-collection-templates';
import { NsActivityIndicatorComponent } from '../../shared/ns-activity-indicator.component';
import { NsCollectionViewComponent } from '../../shared/ns-collection-view.component';
import { NsIssueGesturesDirective } from '../../shared/ns-issue-gestures.directive';

function normalizeStateParam(raw: string | null): IssueFilterState {
  if (raw === 'closed' || raw === 'all') return raw;
  return 'open';
}

/**
 * Repository issues feed with reactive filters, horizontal label chips, bounded
 * vertical `<Scroll>` issue cards (for MasonKit Android rendering reliability),
 * and a synced `<ns-collection-view>` bridge.
 */
@Component({
  selector: 'gh-issues-list',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    NsCollectionViewComponent,
    NsActivityIndicatorComponent,
    NsIssueGesturesDirective,
    ...NS_FORMS_DIRECTIVES,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0; position: relative;',
  },
  templateUrl: './issues-list.component.html',
  styleUrls: ['../../shared/theme.css', './issues-list.component.css'],
})
export class IssuesListComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly routerExt = inject(RouterExtensions);
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(GitHubApiService);
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private readonly anim = inject(GitHubAnimationService);
  private readonly overlays = inject(UiOverlayService);
  readonly theme = inject(ThemeService);
  readonly session = inject(RepoTriageSessionService);
  readonly rateLimit = inject(GitHubRateLimitService);
  readonly etagCache = inject(GitHubEtagCacheService);

  readonly collectionView = viewChild<NsCollectionViewComponent<IssueListItemView>>('issueList');
  readonly fabEl = viewChild<ElementRef<NsAngularNode>>('fabEl');
  readonly templates = ISSUE_LIST_TEMPLATES;

  readonly owner = signal('');
  readonly repo = signal('');
  readonly stateFilter = signal<IssueFilterState>('open');
  readonly labelFilter = signal('');
  readonly loading = signal(false);
  readonly showAdvancedFilters = signal(false);
  readonly issues = signal<readonly GitHubIssue[]>([]);
  readonly availableLabels = signal<readonly string[]>([]);

  readonly filterForm = this.fb.nonNullable.group({
    query: [''],
    includeClosed: [false],
    maxResults: [25],
  });

  readonly listItems = computed<readonly IssueListItemView[]>(() => {
    const pal = this.theme.palette();
    return this.issues().map((item) => toIssueListItemView(item, pal));
  });

  readonly headerStatus = computed(() => {
    const count = this.issues().length;
    const state = this.stateFilter().toUpperCase();
    const lbl = this.labelFilter() ? ` · label:${this.labelFilter()}` : '';
    const src = this.api.dataSource() === 'live' ? 'LIVE' : 'FIXTURE';
    return `${count} issues (${state}${lbl}) · ${src} · ${this.rateLimit.remaining()}/${this.rateLimit.limit()}`;
  });

  private syncingFromRoute = false;
  private refreshRequestSeq = 0;
  private readonly subs: Subscription[] = [];

  constructor() {
    const parentParams$ = this.route.parent ? this.route.parent.paramMap : this.route.paramMap;

    this.subs.push(
      combineLatest([parentParams$, this.route.queryParamMap]).subscribe(([params, qp]) => {
        const owner = params.get('owner') ?? '';
        const repo = params.get('repo') ?? '';
        const state = normalizeStateParam(qp.get('state'));
        const label = qp.get('label') ?? '';
        const query = qp.get('q') ?? '';
        const rawLimit = Number.parseInt(qp.get('limit') ?? '25', 10);
        const maxResults = Number.isFinite(rawLimit)
          ? Math.max(5, Math.min(50, rawLimit))
          : 25;

        this.owner.set(owner);
        this.repo.set(repo);
        this.stateFilter.set(state);
        this.labelFilter.set(label);

        this.syncingFromRoute = true;
        this.filterForm.patchValue(
          {
            query,
            includeClosed: state === 'all' || state === 'closed',
            maxResults,
          },
          { emitEvent: false },
        );
        this.syncingFromRoute = false;

        if (owner && repo) {
          this.availableLabels.set(this.api.getAvailableLabels(owner, repo));
          void this.refreshIssues();
        } else {
          this.refreshRequestSeq++;
        }
      }),
    );

    this.subs.push(
      this.filterForm.valueChanges.subscribe((val) => {
        if (this.syncingFromRoute) return;
        const nextState: IssueFilterState = val.includeClosed
          ? this.stateFilter() === 'closed'
            ? 'closed'
            : 'all'
          : 'open';
        void this.updateQueryParams({
          state: nextState,
          q: val.query?.trim() || null,
          limit: val.maxResults ?? 25,
        });
      }),
    );

    effect(() => {
      const fab = this.fabEl();
      if (!fab) return;
      this.anim.animateNode(fab, {
        ...SPRING_BOUNCY,
        delayMs: 90,
        fill: 'forwards',
        from: { scaleX: 0.4, scaleY: 0.4, opacity: 0 },
        to: { scaleX: 1, scaleY: 1, opacity: 1 },
      });
    });
  }

  ngOnInit(): void {
    // FAB pop runs in constructor effect when viewChild resolves
  }

  async refreshIssues(): Promise<void> {
    const owner = this.owner();
    const repo = this.repo();
    if (!owner || !repo) return;

    const requestId = ++this.refreshRequestSeq;
    this.loading.set(true);
    try {
      const result = await this.api.fetchIssues(owner, repo, {
        state: this.stateFilter(),
        label: this.labelFilter(),
        query: this.filterForm.controls.query.value,
        perPage: this.filterForm.controls.maxResults.value,
      });
      if (requestId !== this.refreshRequestSeq) return;
      this.issues.set(result);
      this.availableLabels.set(this.api.getAvailableLabels(owner, repo));
    } finally {
      if (requestId === this.refreshRequestSeq) {
        this.loading.set(false);
        this.host?.appRef?.tick();
      }
    }
  }

  setStateFilter(state: IssueFilterState): void {
    void this.updateQueryParams({ state });
  }

  toggleLabelFilter(label: string): void {
    const next = this.labelFilter() === label ? null : label;
    void this.updateQueryParams({ label: next });
  }

  toggleAdvanced(): void {
    this.showAdvancedFilters.update((v) => !v);
  }

  openFilterSheet(): void {
    const pal = this.theme.palette();
    this.overlays.openSheet({
      title: 'Filter & Triage Issues',
      subtitle: `${this.owner()}/${this.repo()} · ${this.headerStatus()}`,
      actions: [
        {
          label: 'Show Open Issues',
          subtitle: 'Active backlog awaiting triage',
          icon: 'res://ic_issue_open',
          tint: pal.openGreenBright,
          onPress: () => this.setStateFilter('open'),
        },
        {
          label: 'Show Closed Issues',
          subtitle: 'Completed and resolved threads',
          icon: 'res://ic_issue_closed',
          tint: pal.closedPurpleBright,
          onPress: () => this.setStateFilter('closed'),
        },
        {
          label: 'Filter Bugs Only',
          subtitle: 'Applies ?label=bug query param',
          icon: 'res://ic_label',
          tint: pal.danger,
          onPress: () => this.toggleLabelFilter('bug'),
        },
        {
          label: 'Refresh with ETag Revalidation',
          subtitle: `${this.etagCache.cacheHits304()} conditional 304 cache hits`,
          icon: 'res://ic_rocket',
          tint: pal.accent,
          onPress: () => {
            void this.refreshIssues();
            this.overlays.showToast('Refreshed issue feed', {
              icon: 'res://ic_check',
              tint: pal.accent,
            });
          },
        },
      ],
    });
  }

  onFabTap(): void {
    this.anim.bounceTap(this.fabEl());
    void this.routerExt.navigate(['/repos', this.owner(), this.repo(), 'new-issue'], {
      transition: 'modal',
    });
  }

  private updateQueryParams(params: Record<string, string | number | null>): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      queryParamsHandling: 'merge',
    });
  }

  onIssueTap(ev: CollectionItemTapEvent<IssueListItemView>): void {
    const item = ev.item;
    if (!item) return;
    void this.routerExt.navigate([item.number], {
      relativeTo: this.route,
      transition: 'shared-axis-x',
    });
  }

  onIssueDoubleTap(item: IssueListItemView, index: number): void {
    void this.onIssueAction({
      nodeId: this.collectionView()?.controller?.nodeId ?? toNodeId(0),
      index,
      action: 'toggleState',
      item,
    });
  }

  onIssueLongPress(item: IssueListItemView, index: number): void {
    const owner = this.owner();
    const repo = this.repo();
    const nextActionTitle = item.state === 'open' ? 'Close Issue' : 'Reopen Issue';
    this.overlays.openNativeBottomSheet({
      title: `#${item.number} · Quick Triage`,
      subtitle: item.title,
      cancelText: 'Cancel',
      actions: [
        {
          id: 'open-detail',
          title: 'Open Issue Detail',
          subtitle: 'View formatted Markdown, reactions & replies',
          onPress: () => {
            void this.routerExt.navigate([item.number], {
              relativeTo: this.route,
              transition: 'shared-axis-x',
            });
          },
        },
        {
          id: 'open-github',
          title: 'Open on GitHub (WebView)',
          subtitle: `https://github.com/${owner}/${repo}/issues/${item.number}`,
          onPress: () => {
            void this.routerExt.navigate(
              ['/repos', owner, repo, 'issues', item.number, 'web'],
              { transition: 'shared-axis-x' },
            );
          },
        },
        {
          id: 'toggle-state',
          title: nextActionTitle,
          subtitle: 'Updates state with 90Hz celebration feedback',
          destructive: item.state === 'open',
          onPress: () => {
            void this.onIssueAction({
              nodeId: this.collectionView()?.controller?.nodeId ?? toNodeId(0),
              index,
              action: 'toggleState',
              item,
            });
          },
        },
        ...(item.primaryLabel
          ? [
              {
                id: 'filter-label',
                title: `Filter by label:${item.primaryLabel}`,
                subtitle: 'Applies query param filter immediately',
                onPress: () => this.toggleLabelFilter(item.primaryLabel),
              },
            ]
          : []),
      ],
    });
  }

  async onIssueAction(ev: CollectionItemActionEvent<IssueListItemView>): Promise<void> {
    if (ev.action !== 'toggleState' || !ev.item) return;
    try {
      const updated = await this.api.toggleIssueState(
        this.owner(),
        this.repo(),
        ev.item.number,
      );
      if (updated) {
        this.session.recordToggled();
        const closed = updated.state === 'closed';
        this.overlays.triggerBurst(closed ? 'issue_closed' : 'issue_open');
        this.overlays.showToast(
          closed ? `Issue #${updated.number} closed` : `Issue #${updated.number} reopened`,
          {
            icon: closed ? 'res://ic_issue_closed' : 'res://ic_issue_open',
            tint: closed
              ? this.theme.palette().closedPurpleBright
              : this.theme.palette().openGreenBright,
          },
        );
        await this.refreshIssues();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update issue state';
      this.overlays.showToast(msg, {
        icon: 'res://ic_close',
        tint: this.theme.palette().danger,
      });
      this.host?.appRef?.tick();
    }
  }

  ngOnDestroy(): void {
    this.refreshRequestSeq++;
    for (const s of this.subs) {
      s.unsubscribe();
    }
  }
}
