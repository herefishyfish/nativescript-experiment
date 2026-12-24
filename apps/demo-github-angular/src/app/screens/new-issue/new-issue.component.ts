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
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  NS_HOST_CONTEXT,
  RouterExtensions,
  type NsAngularNode,
} from '@nativescript/angular';
import { NS_FORMS_DIRECTIVES } from '@ns-experiment/angular/forms';
import type { Subscription } from 'rxjs';
import type { HasUnsavedDraft } from '../../guards/unsaved-draft.guard';
import { GitHubAnimationService } from '../../services/animation.service';
import { GitHubApiService } from '../../services/github-api.service';
import { RepoTriageSessionService } from '../../services/repo-triage-session.service';
import { ThemeService } from '../../services/theme.service';
import { UiOverlayService } from '../../services/ui-overlay.service';
import { NsTextViewComponent } from '../../shared/ns-text-view.component';

const LABEL_PRESETS: readonly { name: string; color: string }[] = [
  { name: 'bug', color: '#EF4444' },
  { name: 'enhancement', color: '#38BDF8' },
  { name: 'angular', color: '#DD0031' },
  { name: 'performance', color: '#10B981' },
];

@Component({
  selector: 'gh-new-issue',
  standalone: true,
  imports: [ReactiveFormsModule, NsTextViewComponent, ...NS_FORMS_DIRECTIVES],
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0;',
  },
  templateUrl: './new-issue.component.html',
  styleUrls: ['../../shared/theme.css', './new-issue.component.css'],
})
export class NewIssueComponent implements HasUnsavedDraft, OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly routerExt = inject(RouterExtensions);
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(GitHubApiService);
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private readonly anim = inject(GitHubAnimationService);
  private readonly overlays = inject(UiOverlayService);
  readonly theme = inject(ThemeService);
  readonly session = inject(RepoTriageSessionService);

  readonly screenEl = viewChild<ElementRef<NsAngularNode>>('screenEl');
  readonly labelPresets = LABEL_PRESETS;

  readonly owner = signal('');
  readonly repo = signal('');
  readonly submitted = signal(false);
  readonly submitting = signal(false);
  readonly formVersion = signal(0);

  readonly issueForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(120)]],
    body: ['', [Validators.required, Validators.minLength(10)]],
    labels: ['bug'],
    isHighPriority: [false],
    severity: [3, [Validators.min(1), Validators.max(5)]],
  });

  readonly formStatusSummary = computed(() => {
    this.formVersion();
    const valid = this.issueForm.valid ? 'VALID' : 'INVALID';
    const dirty = this.issueForm.dirty ? 'DIRTY' : 'PRISTINE';
    const touched = this.issueForm.touched ? 'TOUCHED' : 'UNTOUCHED';
    return `Form: ${valid} · ${dirty} · ${touched}`;
  });

  readonly severityLabel = computed(() => {
    this.formVersion();
    const sev = this.issueForm.controls.severity.value;
    const names = ['', 'P3 Low', 'P2 Minor', 'P2 Normal', 'P1 Major', 'P0 Critical'];
    return `${sev}/5 (${names[sev] ?? 'P2 Normal'})`;
  });

  private readonly subs: Subscription[] = [];

  constructor() {
    const parentParams$ = this.route.parent ? this.route.parent.paramMap : this.route.paramMap;
    this.subs.push(
      parentParams$.subscribe((params) => {
        this.owner.set(params.get('owner') ?? '');
        this.repo.set(params.get('repo') ?? '');
      }),
    );

    this.subs.push(
      this.issueForm.events.subscribe(() => {
        this.formVersion.update((v) => v + 1);
        this.session.draftDirty.set(this.hasUnsavedDraft());
      }),
    );
  }

  ngOnInit(): void {
    this.anim.animateScreenEnter(this.screenEl());
  }

  hasUnsavedDraft(): boolean {
    if (this.submitted()) return false;
    const { title, body } = this.issueForm.getRawValue();
    return this.issueForm.dirty && (title.trim().length > 0 || body.trim().length > 0);
  }

  getDraftSummary(): string {
    const title = this.issueForm.controls.title.value.trim();
    return title ? `"${title}"` : 'unsaved issue body';
  }

  hasLabel(label: string): boolean {
    this.formVersion();
    return this.issueForm.controls.labels.value
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .includes(label.toLowerCase());
  }

  toggleLabelPreset(label: string): void {
    const current = this.issueForm.controls.labels.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const idx = current.findIndex((item) => item.toLowerCase() === label.toLowerCase());
    if (idx !== -1) {
      current.splice(idx, 1);
    } else {
      current.push(label);
    }
    this.issueForm.controls.labels.setValue(current.join(', '));
    this.issueForm.controls.labels.markAsDirty();
  }

  resetDraft(): void {
    this.issueForm.reset({
      title: '',
      body: '',
      labels: 'bug',
      isHighPriority: false,
      severity: 3,
    });
    this.submitted.set(false);
    this.session.draftDirty.set(false);
    this.overlays.showToast('Draft cleared', {
      icon: 'res://ic_close',
      tint: this.theme.palette().textMuted,
    });
  }

  async submitIssue(): Promise<void> {
    this.issueForm.markAllAsTouched();
    this.formVersion.update((v) => v + 1);
    if (this.issueForm.invalid || this.submitting()) return;

    this.submitting.set(true);
    try {
      const raw = this.issueForm.getRawValue();
      const labels = raw.labels
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const created = await this.api.createIssue(this.owner(), this.repo(), {
        title: raw.title,
        body: raw.body,
        labels,
        severity: raw.severity,
        isHighPriority: raw.isHighPriority,
      });
      this.submitted.set(true);
      this.session.draftDirty.set(false);
      this.session.recordCreated();
      this.overlays.triggerBurst('issue_open');
      this.overlays.showToast(`Issue #${created.number} created`, {
        icon: 'res://ic_issue_open',
        tint: this.theme.palette().openGreenBright,
      });
      await this.routerExt.navigate(['/repos', this.owner(), this.repo(), 'issues', created.number], {
        transition: 'slide',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create issue';
      this.overlays.showToast(msg, {
        icon: 'res://ic_close',
        tint: this.theme.palette().danger,
      });
    } finally {
      this.submitting.set(false);
      this.host?.appRef?.tick();
    }
  }

  ngOnDestroy(): void {
    this.session.draftDirty.set(false);
    for (const s of this.subs) {
      s.unsubscribe();
    }
  }
}
