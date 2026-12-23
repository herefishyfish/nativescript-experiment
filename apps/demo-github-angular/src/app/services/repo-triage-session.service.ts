import { Injectable, computed, signal } from '@angular/core';

/**
 * Route-scoped DI service provided on `RepoShellComponent` (NOT `providedIn: 'root'`).
 * Tracks per-repository triage activity across child routes (`issues`, `issues/:number`, `new-issue`)
 * and resets cleanly whenever the user navigates to a different repository.
 */
@Injectable()
export class RepoTriageSessionService {
  readonly activeRepoKey = signal('');
  readonly viewedIssueNumbers = signal<readonly number[]>([]);
  readonly toggledCount = signal(0);
  readonly createdCount = signal(0);
  readonly draftDirty = signal(false);

  readonly sessionBadge = computed(() => {
    const viewed = this.viewedIssueNumbers().length;
    const created = this.createdCount();
    const toggled = this.toggledCount();
    return `Session: ${viewed} viewed • ${created} created • ${toggled} triaged`;
  });

  bindRepo(owner: string, repo: string): void {
    const key = `${owner}/${repo}`;
    if (this.activeRepoKey() !== key) {
      this.activeRepoKey.set(key);
      this.viewedIssueNumbers.set([]);
      this.toggledCount.set(0);
      this.createdCount.set(0);
      this.draftDirty.set(false);
    }
  }

  markViewed(issueNumber: number): void {
    const current = this.viewedIssueNumbers();
    if (!current.includes(issueNumber)) {
      this.viewedIssueNumbers.set([...current, issueNumber]);
    }
  }

  recordToggled(): void {
    this.toggledCount.update((n) => n + 1);
  }

  recordCreated(): void {
    this.createdCount.update((n) => n + 1);
  }
}
