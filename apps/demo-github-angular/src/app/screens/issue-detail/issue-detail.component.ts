import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  computed,
  inject,
  signal,
  viewChild,
  viewChildren,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  NS_HOST_CONTEXT,
  RouterExtensions,
  type NsAngularNode,
} from '@nativescript/angular';
import { NS_FORMS_DIRECTIVES } from '@ns-experiment/angular/forms';
import { combineLatest, type Subscription } from 'rxjs';
import type { GitHubComment, GitHubIssue, ReactionKind } from '../../models/github.models';
import { GitHubAnimationService } from '../../services/animation.service';
import { GitHubApiService } from '../../services/github-api.service';
import { RepoTriageSessionService } from '../../services/repo-triage-session.service';
import { ThemeService } from '../../services/theme.service';
import { UiOverlayService } from '../../services/ui-overlay.service';
import { NsActivityIndicatorComponent } from '../../shared/ns-activity-indicator.component';
import { NsRichTextComponent } from '../../shared/ns-rich-text.component';
import { formatRelativeTime } from '../../utils/format';

interface ReactionOption {
  readonly kind: ReactionKind;
  readonly icon: string;
  readonly activeColor: string;
  readonly label: string;
}

const REACTION_OPTIONS: readonly ReactionOption[] = [
  { kind: 'thumbs_up', icon: 'res://ic_thumbs_up', activeColor: '#58A6FF', label: '+1' },
  { kind: 'heart', icon: 'res://ic_heart', activeColor: '#F43F5E', label: 'Heart' },
  { kind: 'rocket', icon: 'res://ic_rocket', activeColor: '#F59E0B', label: 'Rocket' },
  { kind: 'eye', icon: 'res://ic_eye', activeColor: '#38BDF8', label: 'Eyes' },
];

@Component({
  selector: 'gh-issue-detail',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    NsRichTextComponent,
    NsActivityIndicatorComponent,
    ...NS_FORMS_DIRECTIVES,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0;',
  },
  templateUrl: './issue-detail.component.html',
  styleUrls: ['../../shared/theme.css', './issue-detail.component.css'],
})
export class IssueDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly routerExt = inject(RouterExtensions);
  private readonly api = inject(GitHubApiService);
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private readonly anim = inject(GitHubAnimationService);
  private readonly overlays = inject(UiOverlayService);
  readonly theme = inject(ThemeService);
  readonly session = inject(RepoTriageSessionService);

  readonly screenEl = viewChild<ElementRef<NsAngularNode>>('screenEl');
  readonly reactionPillEls = viewChildren<ElementRef<NsAngularNode>>('reactionPillEl');

  readonly reactionOptions = REACTION_OPTIONS;
  readonly owner = signal('');
  readonly repo = signal('');
  readonly issueNumber = signal(0);
  readonly loading = signal(false);
  readonly issue = signal<GitHubIssue | null>(null);
  readonly comments = signal<readonly GitHubComment[]>([]);
  readonly commentControl = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.minLength(3)],
  });

  readonly isOpen = computed(() => this.issue()?.state === 'open');
  readonly toggleButtonLabel = computed(() =>
    this.isOpen() ? 'Close Issue' : 'Reopen Issue',
  );
  readonly stateLabel = computed(() => (this.isOpen() ? 'Open' : 'Closed'));
  readonly formatTime = formatRelativeTime;

  private loadRequestSeq = 0;
  private readonly sub: Subscription;

  constructor() {
    const parentParams$ = this.route.parent ? this.route.parent.paramMap : this.route.paramMap;
    this.sub = combineLatest([parentParams$, this.route.paramMap]).subscribe(
      ([parentParams, childParams]) => {
        const owner = parentParams.get('owner') ?? '';
        const repo = parentParams.get('repo') ?? '';
        const num = Number.parseInt(childParams.get('number') ?? '0', 10);
        if (!owner || !repo || !Number.isFinite(num) || num <= 0) return;
        const expectedSegment = `/repos/${owner}/${repo}/issues/${num}`.toLowerCase();
        const nav = this.router.getCurrentNavigation();
        const targetUrl = (
          nav?.finalUrl?.toString() ??
          nav?.extractedUrl?.toString() ??
          this.router.url
        ).toLowerCase();
        if (!targetUrl.startsWith(expectedSegment)) return;
        this.owner.set(owner);
        this.repo.set(repo);
        this.issueNumber.set(num);
        this.session.markViewed(num);
        void this.loadIssue(owner, repo, num);
      },
    );
  }

  ngOnInit(): void {
    this.anim.animateScreenEnter(this.screenEl());
  }

  private async loadIssue(owner: string, repo: string, num: number): Promise<void> {
    const requestId = ++this.loadRequestSeq;
    this.loading.set(true);
    try {
      const [detail, comments] = await Promise.all([
        this.api.fetchIssueDetail(owner, repo, num),
        this.api.fetchIssueComments(owner, repo, num),
      ]);
      if (requestId !== this.loadRequestSeq) return;
      this.issue.set(detail);
      this.comments.set(comments);
    } finally {
      if (requestId === this.loadRequestSeq) {
        this.loading.set(false);
        this.host?.appRef?.tick();
      }
    }
  }

  openOnGitHub(customUrl?: string): void {
    const owner = this.owner();
    const repo = this.repo();
    const num = this.issueNumber();
    if (!owner || !repo || num <= 0) return;
    void this.routerExt.navigate(['/repos', owner, repo, 'issues', num, 'web'], {
      ...(customUrl ? { queryParams: { url: customUrl } } : {}),
      transition: 'shared-axis-x',
    });
  }

  onRichSpanTap(link: string): void {
    if (link.startsWith('issue:')) {
      const targetNum = Number.parseInt(link.slice('issue:'.length), 10);
      if (Number.isFinite(targetNum) && targetNum > 0 && targetNum !== this.issueNumber()) {
        void this.routerExt.navigate(
          ['/repos', this.owner(), this.repo(), 'issues', targetNum],
          { transition: 'shared-axis-x' },
        );
      }
      return;
    }
    if (link.startsWith('mention:')) {
      const handle = link.slice('mention:'.length).trim();
      if (handle) {
        this.openOnGitHub(`https://github.com/${encodeURIComponent(handle)}`);
      }
      return;
    }
    if (link.startsWith('https://') || link.startsWith('http://')) {
      this.openOnGitHub(link);
    }
  }

  reactionCount(kind: ReactionKind): number {
    return this.issue()?.reactions?.[kind] ?? 0;
  }

  isReacted(kind: ReactionKind): boolean {
    return this.api.hasReacted(this.owner(), this.repo(), this.issueNumber(), kind);
  }

  onReactionTap(kind: ReactionKind, idx: number): void {
    const result = this.api.toggleReaction(this.owner(), this.repo(), this.issueNumber(), kind);
    if (!result) return;
    this.issue.set(result.issue);
    const pillEl = this.reactionPillEls()[idx];
    if (pillEl) {
      this.anim.bounceTap(pillEl);
    }
    if (result.active) {
      this.overlays.triggerBurst(kind);
    }
  }

  async toggleState(): Promise<void> {
    try {
      const updated = await this.api.toggleIssueState(
        this.owner(),
        this.repo(),
        this.issueNumber(),
      );
      if (updated) {
        this.issue.set(updated);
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
        this.host?.appRef?.tick();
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

  async submitComment(): Promise<void> {
    this.commentControl.markAsTouched();
    if (this.commentControl.invalid) return;
    try {
      const created = await this.api.addComment(
        this.owner(),
        this.repo(),
        this.issueNumber(),
        this.commentControl.value,
      );
      this.comments.update((list) => [...list, created]);
      this.issue.update((cur) => (cur ? { ...cur, comments: cur.comments + 1 } : cur));
      this.commentControl.reset('');
      this.overlays.showToast('Comment posted', {
        icon: 'res://ic_comment',
        tint: this.theme.palette().accent,
      });
      this.host?.appRef?.tick();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to post comment';
      this.overlays.showToast(msg, {
        icon: 'res://ic_close',
        tint: this.theme.palette().danger,
      });
      this.host?.appRef?.tick();
    }
  }

  goBackToIssues(): void {
    if (this.routerExt.canGoBack()) {
      this.routerExt.backToPreviousPage();
    } else {
      void this.routerExt.navigate(['/repos', this.owner(), this.repo(), 'issues']);
    }
  }

  ngOnDestroy(): void {
    this.loadRequestSeq++;
    this.sub.unsubscribe();
  }
}
