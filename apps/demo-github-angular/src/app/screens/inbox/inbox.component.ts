import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  computed,
  inject,
  signal,
  viewChild,
  type OnInit,
} from '@angular/core';
import { Router } from '@angular/router';
import type { NsAngularNode } from '@nativescript/angular';
import type { InboxNotification } from '../../models/github.models';
import { GitHubAnimationService } from '../../services/animation.service';
import { GitHubApiService } from '../../services/github-api.service';
import { ThemeService } from '../../services/theme.service';
import { UiOverlayService } from '../../services/ui-overlay.service';
import { formatRelativeTime } from '../../utils/format';

@Component({
  selector: 'gh-inbox',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0; overflow: hidden;',
  },
  templateUrl: './inbox.component.html',
  styleUrls: ['../../shared/theme.css', './inbox.component.css'],
})
export class InboxComponent implements OnInit {
  private readonly api = inject(GitHubApiService);
  private readonly router = inject(Router);
  private readonly anim = inject(GitHubAnimationService);
  private readonly overlays = inject(UiOverlayService);
  readonly theme = inject(ThemeService);

  readonly screenEl = viewChild<ElementRef<NsAngularNode>>('screenEl');
  readonly filterMode = signal<'all' | 'unread'>('all');

  readonly items = computed<readonly InboxNotification[]>(() => {
    const all = this.api.inboxItems();
    return this.filterMode() === 'unread' ? all.filter((i) => i.unread) : all;
  });

  readonly unreadCount = this.api.unreadCount;
  readonly formatTime = formatRelativeTime;

  ngOnInit(): void {
    this.anim.animateScreenEnter(this.screenEl());
  }

  reasonLabel(reason: InboxNotification['reason']): string {
    switch (reason) {
      case 'mention':
        return 'Mentioned';
      case 'assign':
        return 'Assigned';
      case 'review_requested':
        return 'Review';
      default:
        return 'Triage';
    }
  }

  openNotification(item: InboxNotification): void {
    this.api.markInboxRead(item.id);
    void this.router.navigate(['/repos', item.owner, item.repo, 'issues', item.issueNumber]);
  }

  markAllRead(): void {
    this.api.markAllInboxRead();
    this.overlays.showToast('All inbox notifications marked read', {
      icon: 'res://ic_check',
      tint: this.theme.palette().openGreenBright,
    });
  }
}
