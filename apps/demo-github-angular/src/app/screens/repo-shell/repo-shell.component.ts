import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  computed,
  inject,
  signal,
  viewChild,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  NS_HOST_CONTEXT,
  NsRouterLink,
  PageRouterOutlet,
  type NsAngularNode,
} from '@nativescript/angular';
import type { Subscription } from 'rxjs';
import type { GitHubRepo } from '../../models/github.models';
import { GitHubAnimationService } from '../../services/animation.service';
import { GitHubApiService } from '../../services/github-api.service';
import { GitHubRateLimitService } from '../../services/github-rate-limit.service';
import { RepoTriageSessionService } from '../../services/repo-triage-session.service';
import { ThemeService } from '../../services/theme.service';
import { formatCompactCount, githubAvatarUrl } from '../../utils/format';

@Component({
  selector: 'gh-repo-shell',
  standalone: true,
  imports: [PageRouterOutlet, NsRouterLink],
  providers: [RepoTriageSessionService],
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0; overflow: hidden;',
  },
  templateUrl: './repo-shell.component.html',
  styleUrls: ['../../shared/theme.css', './repo-shell.component.css'],
})
export class RepoShellComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(GitHubApiService);
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private readonly anim = inject(GitHubAnimationService);
  readonly theme = inject(ThemeService);
  readonly session = inject(RepoTriageSessionService);
  readonly rateLimit = inject(GitHubRateLimitService);

  readonly screenEl = viewChild<ElementRef<NsAngularNode>>('screenEl');
  readonly pageOutlet = viewChild(PageRouterOutlet);

  readonly owner = signal('');
  readonly repoName = signal('');
  readonly repo = signal<GitHubRepo | null>(null);
  private readonly paramSub: Subscription;

  readonly fullName = computed(() => `${this.owner()}/${this.repoName()}`);
  readonly avatarUrl = computed(
    () => this.repo()?.owner.avatar_url ?? githubAvatarUrl(this.owner()),
  );
  readonly repoSummary = computed(() => {
    const r = this.repo();
    if (!r) return this.session.sessionBadge();
    return `${formatCompactCount(r.stargazers_count)} stars · ${formatCompactCount(r.open_issues_count)} open · ${this.session.sessionBadge()}`;
  });

  constructor() {
    this.paramSub = this.route.paramMap.subscribe((params) => {
      const owner = params.get('owner') ?? '';
      const repo = params.get('repo') ?? '';
      const prevKey = this.session.activeRepoKey();
      const nextKey = `${owner}/${repo}`;
      this.owner.set(owner);
      this.repoName.set(repo);
      if (owner && repo) {
        this.session.bindRepo(owner, repo);
        if (prevKey && prevKey !== nextKey) {
          this.pageOutlet()?.clearHistory();
        }
        void this.loadRepo(owner, repo);
      }
    });
  }

  ngOnInit(): void {
    this.anim.animateScreenEnter(this.screenEl());
  }

  private async loadRepo(owner: string, repo: string): Promise<void> {
    const loaded = await this.api.fetchRepo(owner, repo);
    this.repo.set(loaded);
    this.host?.appRef?.tick();
  }

  isTabActive(segment: string): boolean {
    return this.router.url.includes(`/${segment}`);
  }

  ngOnDestroy(): void {
    this.paramSub.unsubscribe();
  }
}
