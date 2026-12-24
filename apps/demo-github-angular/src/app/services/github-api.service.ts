import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  EXPLORE_EXTRA_REPOS,
  FIXTURE_COMMENTS_BY_ISSUE_KEY,
  FIXTURE_INBOX,
  FIXTURE_ISSUES_BY_REPO,
  FIXTURE_REPOS,
} from '../data/github-fixtures';
import type {
  CreateIssuePayload,
  GitHubComment,
  GitHubIssue,
  GitHubRepo,
  InboxNotification,
  IssueFilterState,
  IssueReactions,
  IssueState,
  ReactionKind,
} from '../models/github.models';
import { githubAvatarUrl } from '../utils/format';
import { GitHubSettingsService } from './github-settings.service';
import { ImagePrefetchService } from './image-prefetch.service';

export interface IssueQueryOptions {
  readonly state?: IssueFilterState;
  readonly label?: string;
  readonly query?: string;
  readonly perPage?: number;
}

interface GitHubSearchReposResponse {
  readonly total_count: number;
  readonly items: readonly GitHubRepo[];
}

function repoKey(owner: string, repo: string): string {
  return `${owner}/${repo}`.toLowerCase();
}

function issueKey(owner: string, repo: string, number: number): string {
  return `${owner}/${repo}#${number}`.toLowerCase();
}

function normalizeUser(user: Partial<GitHubRepo['owner']> | undefined): GitHubRepo['owner'] {
  const login = user?.login || 'octocat';
  return {
    login,
    avatar_url: user?.avatar_url || githubAvatarUrl(login),
  };
}

function normalizeReactions(raw: unknown): IssueReactions {
  if (!raw || typeof raw !== 'object') {
    return { thumbs_up: 0, heart: 0, rocket: 0, eye: 0 };
  }
  const r = raw as Record<string, unknown>;
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return {
    thumbs_up: num(r['+1'] ?? r['thumbs_up']),
    heart: num(r['heart']),
    rocket: num(r['rocket']),
    eye: num(r['eyes'] ?? r['eye']),
  };
}

function normalizeIssue(raw: GitHubIssue): GitHubIssue {
  return {
    ...raw,
    body: raw.body ?? '',
    user: normalizeUser(raw.user),
    labels: Array.isArray(raw.labels)
      ? raw.labels.map((l) => ({
          name: l?.name || 'triage',
          color: l?.color || '58a6ff',
          ...(l?.description ? { description: l.description } : {}),
        }))
      : [],
    reactions: normalizeReactions(raw.reactions),
  };
}

function normalizeRepo(raw: GitHubRepo): GitHubRepo {
  return {
    ...raw,
    owner: normalizeUser(raw.owner),
    description: raw.description || 'Open-source repository on GitHub.',
    language: raw.language || 'TypeScript',
    topics: Array.isArray(raw.topics) ? raw.topics : [],
  };
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof HttpErrorResponse) {
    const apiMsg =
      typeof err.error === 'object' &&
      err.error !== null &&
      'message' in err.error &&
      typeof (err.error as { message?: unknown }).message === 'string'
        ? (err.error as { message: string }).message
        : '';
    const detail = apiMsg || err.statusText || err.message || fallback;
    return `HTTP ${err.status}: ${detail}`;
  }
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.length > 0) return msg;
  }
  return fallback;
}

@Injectable({ providedIn: 'root' })
export class GitHubApiService {
  private readonly http = inject(HttpClient);
  private readonly settings = inject(GitHubSettingsService);
  private readonly imagePrefetch = inject(ImagePrefetchService);

  private readonly localRepos = new Map<string, GitHubRepo>();
  private readonly localIssues = new Map<string, GitHubIssue[]>();
  private readonly localComments = new Map<string, GitHubComment[]>();
  private readonly liveSyncedRepos = new Set<string>();
  private readonly liveSyncedMetaRepos = new Set<string>();
  private readonly userReactedKeys = new Set<string>();
  private hasAnyLiveSuccess = false;
  private nextLocalId = 90000;

  readonly dataSource = signal<'live' | 'offline-fixture'>('offline-fixture');
  readonly lastError = signal<string | null>(null);
  readonly pinnedRepos = signal<readonly GitHubRepo[]>([]);
  readonly inboxItems = signal<readonly InboxNotification[]>([]);
  readonly issuesVersion = signal(0);

  readonly unreadCount = computed(
    () => this.inboxItems().filter((item) => item.unread).length,
  );

  constructor() {
    this.seedFixtures();
  }

  private seedFixtures(): void {
    this.localRepos.clear();
    this.localIssues.clear();
    this.localComments.clear();
    this.liveSyncedRepos.clear();
    this.liveSyncedMetaRepos.clear();
    this.hasAnyLiveSuccess = false;
    for (const r of FIXTURE_REPOS) {
      this.localRepos.set(repoKey(r.owner.login, r.name), { ...r });
    }
    for (const r of EXPLORE_EXTRA_REPOS) {
      this.localRepos.set(repoKey(r.owner.login, r.name), { ...r });
    }
    for (const [k, issues] of Object.entries(FIXTURE_ISSUES_BY_REPO)) {
      this.localIssues.set(
        k.toLowerCase(),
        issues.map((i) => ({
          ...i,
          labels: [...i.labels],
          reactions: i.reactions
            ? { ...i.reactions }
            : { thumbs_up: 2, heart: 1, rocket: 1, eye: 1 },
        })),
      );
    }
    for (const [k, comments] of Object.entries(FIXTURE_COMMENTS_BY_ISSUE_KEY)) {
      this.localComments.set(
        k.toLowerCase(),
        comments.map((c) => ({ ...c })),
      );
    }
    this.pinnedRepos.set(this.readPinnedReposFromMap());
    this.inboxItems.set(FIXTURE_INBOX.map((n) => ({ ...n })));
    this.issuesVersion.update((v) => v + 1);
  }

  private readPinnedReposFromMap(): GitHubRepo[] {
    return FIXTURE_REPOS.map(
      (r) => this.localRepos.get(repoKey(r.owner.login, r.name)) ?? { ...r },
    );
  }

  private markLiveSuccess(): void {
    this.hasAnyLiveSuccess = true;
    this.dataSource.set('live');
    this.lastError.set(null);
  }

  private handleLiveFailure(context: string, url: string, err: unknown): void {
    const msg = extractErrorMessage(err, `${context} failed`);
    this.lastError.set(msg);
    console.warn(`[GH-API] ${context} failed (${url}): ${msg}`);
    if (this.settings.offlineMode() || !this.hasAnyLiveSuccess) {
      this.dataSource.set('offline-fixture');
    }
  }

  getFeaturedRepos(): readonly GitHubRepo[] {
    return this.pinnedRepos();
  }

  /**
   * Live-first refresh of pinned NativeScript repos from GitHub REST API with graceful fallback.
   */
  async loadPinnedRepos(): Promise<readonly GitHubRepo[]> {
    const targets = FIXTURE_REPOS.map((r) => ({ owner: r.owner.login, repo: r.name }));
    if (this.settings.offlineMode()) {
      this.hasAnyLiveSuccess = false;
      this.dataSource.set('offline-fixture');
      const repos = this.readPinnedReposFromMap();
      this.pinnedRepos.set(repos);
      this.imagePrefetch.prefetchAvatars(repos.map((r) => r.owner.avatar_url), 56);
      return repos;
    }

    const fetched = await Promise.all(
      targets.map((t) => this.fetchRepo(t.owner, t.repo)),
    );
    this.pinnedRepos.set(fetched);
    this.imagePrefetch.prefetchAvatars(fetched.map((r) => r.owner.avatar_url), 56);
    return fetched;
  }

  /**
   * Live GitHub repository search (`GET /search/repositories`) with deterministic offline fallback.
   */
  async searchRepositories(query: string): Promise<readonly GitHubRepo[]> {
    const trimmed = query.trim();
    const effectiveQuery = trimmed || 'org:NativeScript';

    if (!this.settings.offlineMode()) {
      const url = `${this.settings.apiBaseUrl()}/search/repositories`;
      try {
        const params = new HttpParams()
          .set('q', effectiveQuery)
          .set('sort', 'stars')
          .set('per_page', '12');
        const res = await firstValueFrom(
          this.http.get<GitHubSearchReposResponse>(url, { params }),
        );
        if (res && Array.isArray(res.items) && res.items.length > 0) {
          const normalized = res.items.map(normalizeRepo);
          for (const repo of normalized) {
            this.localRepos.set(repoKey(repo.owner.login, repo.name), repo);
          }
          this.markLiveSuccess();
          this.imagePrefetch.prefetchAvatars(
            normalized.map((r) => r.owner.avatar_url),
            48,
          );
          return normalized;
        }
      } catch (err) {
        this.handleLiveFailure('searchRepositories', url, err);
      }
    } else {
      this.hasAnyLiveSuccess = false;
      this.dataSource.set('offline-fixture');
    }

    const q = trimmed.toLowerCase();
    const all = [...this.localRepos.values()];
    const matched = q
      ? all.filter(
          (r) =>
            r.full_name.toLowerCase().includes(q) ||
            r.description.toLowerCase().includes(q) ||
            r.language.toLowerCase().includes(q) ||
            r.topics.some((t) => t.toLowerCase().includes(q)),
        )
      : all;
    this.imagePrefetch.prefetchAvatars(matched.map((r) => r.owner.avatar_url), 48);
    return matched;
  }

  async fetchRepo(owner: string, repo: string): Promise<GitHubRepo> {
    const key = repoKey(owner, repo);
    if (!this.settings.offlineMode()) {
      const url = `${this.settings.apiBaseUrl()}/repos/${owner}/${repo}`;
      try {
        const remote = await firstValueFrom(this.http.get<GitHubRepo>(url));
        if (remote && remote.full_name) {
          const normalized = normalizeRepo(remote);
          this.localRepos.set(key, normalized);
          this.liveSyncedMetaRepos.add(key);
          this.pinnedRepos.set(this.readPinnedReposFromMap());
          this.markLiveSuccess();
          this.imagePrefetch.prefetchAvatars([normalized.owner.avatar_url], 56);
          return normalized;
        }
      } catch (err) {
        this.handleLiveFailure(`fetchRepo(${owner}/${repo})`, url, err);
      }
    } else {
      this.hasAnyLiveSuccess = false;
      this.dataSource.set('offline-fixture');
    }

    const existing = this.localRepos.get(key);
    if (existing) return existing;

    const synthetic: GitHubRepo = {
      id: ++this.nextLocalId,
      owner: { login: owner, avatar_url: githubAvatarUrl(owner) },
      name: repo,
      full_name: `${owner}/${repo}`,
      description: `Repository ${owner}/${repo} (offline fixture workspace)`,
      language: 'TypeScript',
      stargazers_count: 0,
      forks_count: 0,
      open_issues_count:
        this.localIssues.get(key)?.filter((i) => i.state === 'open').length ?? 0,
      default_branch: 'main',
      updated_at: new Date().toISOString(),
      topics: ['github', 'triage'],
    };
    this.localRepos.set(key, synthetic);
    return synthetic;
  }

  async fetchIssues(
    owner: string,
    repo: string,
    options: IssueQueryOptions = {},
  ): Promise<readonly GitHubIssue[]> {
    const key = repoKey(owner, repo);
    const state = options.state ?? 'open';
    const label = options.label?.trim() ?? '';
    const query = options.query?.trim().toLowerCase() ?? '';
    const perPage = options.perPage ?? this.settings.defaultPerPage();

    if (!this.settings.offlineMode()) {
      const url = `${this.settings.apiBaseUrl()}/repos/${owner}/${repo}/issues`;
      try {
        let params = new HttpParams()
          .set('state', state)
          .set('per_page', String(perPage));
        if (label) {
          params = params.set('labels', label);
        }
        const remote = await firstValueFrom(this.http.get<GitHubIssue[]>(url, { params }));
        if (Array.isArray(remote)) {
          const pureIssues = remote
            .filter((item) => !('pull_request' in (item as unknown as Record<string, unknown>)))
            .map(normalizeIssue);
          this.syncLiveIssues(key, pureIssues, { state, label, query });
          this.markLiveSuccess();
          console.log(
            `[GH-API] LIVE ${owner}/${repo}: loaded ${pureIssues.length} ${state} issues (raw=${remote.length})`,
          );
          this.imagePrefetch.prefetchAvatars(
            pureIssues.map((i) => i.user.avatar_url),
            42,
          );
          return this.applyClientSearch(pureIssues, query, perPage);
        }
      } catch (err) {
        this.handleLiveFailure(`fetchIssues(${owner}/${repo})`, url, err);
      }
    } else {
      this.hasAnyLiveSuccess = false;
      this.dataSource.set('offline-fixture');
    }

    const all = this.localIssues.get(key) ?? [];
    const filtered = all.filter((issue) => {
      if (state !== 'all' && issue.state !== state) return false;
      if (label && !issue.labels.some((l) => l.name.toLowerCase() === label.toLowerCase())) {
        return false;
      }
      return true;
    });
    this.imagePrefetch.prefetchAvatars(
      filtered.map((i) => i.user.avatar_url),
      42,
    );
    return this.applyClientSearch(filtered, query, perPage);
  }

  async fetchIssueDetail(owner: string, repo: string, number: number): Promise<GitHubIssue | null> {
    const key = repoKey(owner, repo);
    if (!this.settings.offlineMode()) {
      const url = `${this.settings.apiBaseUrl()}/repos/${owner}/${repo}/issues/${number}`;
      try {
        const remote = await firstValueFrom(this.http.get<GitHubIssue>(url));
        if (remote && typeof remote.number === 'number') {
          const normalized = normalizeIssue(remote);
          this.upsertLocalIssue(key, normalized);
          this.markLiveSuccess();
          return normalized;
        }
      } catch (err) {
        this.handleLiveFailure(`fetchIssueDetail(${owner}/${repo}#${number})`, url, err);
      }
    } else {
      this.hasAnyLiveSuccess = false;
      this.dataSource.set('offline-fixture');
    }

    const list = this.localIssues.get(key) ?? [];
    return list.find((i) => i.number === number) ?? null;
  }

  async fetchIssueComments(
    owner: string,
    repo: string,
    number: number,
  ): Promise<readonly GitHubComment[]> {
    const key = issueKey(owner, repo, number);
    if (!this.settings.offlineMode()) {
      const url = `${this.settings.apiBaseUrl()}/repos/${owner}/${repo}/issues/${number}/comments`;
      try {
        const remote = await firstValueFrom(this.http.get<GitHubComment[]>(url));
        if (Array.isArray(remote)) {
          const normalized = remote.map((c) => ({ ...c, user: normalizeUser(c.user) }));
          this.localComments.set(key, normalized);
          this.markLiveSuccess();
          this.imagePrefetch.prefetchAvatars(
            normalized.map((c) => c.user.avatar_url),
            36,
          );
          return normalized;
        }
      } catch (err) {
        this.handleLiveFailure(`fetchIssueComments(${owner}/${repo}#${number})`, url, err);
      }
    }
    return this.localComments.get(key) ?? [];
  }

  async createIssue(
    owner: string,
    repo: string,
    payload: CreateIssuePayload,
  ): Promise<GitHubIssue> {
    const key = repoKey(owner, repo);
    const labelNames = [
      ...new Set([
        ...payload.labels.map((l) => l.trim()).filter(Boolean),
        ...(payload.isHighPriority ? ['priority:high'] : []),
      ]),
    ];

    if (!this.settings.offlineMode() && this.settings.hasToken()) {
      try {
        const url = `${this.settings.apiBaseUrl()}/repos/${owner}/${repo}/issues`;
        const created = await firstValueFrom(
          this.http.post<GitHubIssue>(url, {
            title: payload.title.trim(),
            body: `${payload.body.trim()}\n\nSeverity: ${payload.severity}/5`,
            labels: labelNames,
          }),
        );
        if (!created || typeof created.number !== 'number') {
          throw new Error('GitHub API returned an invalid issue payload');
        }
        const normalized = normalizeIssue({
          ...created,
          priority: payload.severity,
          highPriority: payload.isHighPriority,
        });
        this.upsertLocalIssue(key, normalized);
        this.dataSource.set('live');
        this.lastError.set(null);
        return normalized;
      } catch (err) {
        const message = extractErrorMessage(err, 'Failed to create issue via GitHub API');
        this.lastError.set(message);
        throw err instanceof Error ? err : new Error(message);
      }
    }

    const list = this.localIssues.get(key) ?? [];
    const maxNum = list.reduce((acc, item) => Math.max(acc, item.number), 100);
    const now = new Date().toISOString();
    const login = this.settings.hasToken() ? 'pat-user' : 'local-triage';
    const created: GitHubIssue = {
      id: ++this.nextLocalId,
      number: maxNum + 1,
      title: payload.title.trim(),
      body: payload.body.trim(),
      state: 'open',
      user: { login, avatar_url: githubAvatarUrl(login) },
      labels: labelNames.map((name) => ({
        name,
        color: name === 'bug' ? 'ef4444' : name === 'priority:high' ? 'f59e0b' : '38bdf8',
      })),
      comments: 0,
      created_at: now,
      updated_at: now,
      priority: payload.severity,
      highPriority: payload.isHighPriority,
      reactions: { thumbs_up: 1, heart: 0, rocket: 0, eye: 1 },
    };

    this.upsertLocalIssue(key, created);
    return created;
  }

  async toggleIssueState(
    owner: string,
    repo: string,
    number: number,
  ): Promise<GitHubIssue | null> {
    const key = repoKey(owner, repo);
    const list = this.localIssues.get(key) ?? [];
    const idx = list.findIndex((i) => i.number === number);
    if (idx === -1) return null;

    const current = list[idx]!;
    const nextState: IssueState = current.state === 'open' ? 'closed' : 'open';

    if (!this.settings.offlineMode() && this.settings.hasToken()) {
      try {
        const url = `${this.settings.apiBaseUrl()}/repos/${owner}/${repo}/issues/${number}`;
        const patched = await firstValueFrom(
          this.http.patch<GitHubIssue>(url, { state: nextState }),
        );
        const updated: GitHubIssue =
          patched && typeof patched.number === 'number'
            ? normalizeIssue({
                ...current,
                ...patched,
                state: patched.state ?? nextState,
                updated_at: patched.updated_at || new Date().toISOString(),
              })
            : {
                ...current,
                state: nextState,
                updated_at: new Date().toISOString(),
              };
        list[idx] = updated;
        this.syncOpenCount(key);
        this.dataSource.set('live');
        this.lastError.set(null);
        return updated;
      } catch (err) {
        const message = extractErrorMessage(err, `Failed to update issue #${number}`);
        this.lastError.set(message);
        throw err instanceof Error ? err : new Error(message);
      }
    }

    const updated: GitHubIssue = {
      ...current,
      state: nextState,
      updated_at: new Date().toISOString(),
    };
    list[idx] = updated;
    this.syncOpenCount(key);
    return updated;
  }

  toggleReaction(
    owner: string,
    repo: string,
    number: number,
    kind: ReactionKind,
  ): { issue: GitHubIssue; active: boolean } | null {
    const key = repoKey(owner, repo);
    const list = this.localIssues.get(key);
    if (!list) return null;
    const idx = list.findIndex((i) => i.number === number);
    if (idx === -1) return null;

    const current = list[idx]!;
    const reactKey = `${key}#${number}:${kind}`;
    const wasActive = this.userReactedKeys.has(reactKey);
    const active = !wasActive;
    if (active) {
      this.userReactedKeys.add(reactKey);
    } else {
      this.userReactedKeys.delete(reactKey);
    }

    const base: IssueReactions = current.reactions ?? {
      thumbs_up: 0,
      heart: 0,
      rocket: 0,
      eye: 0,
    };
    const nextReactions: IssueReactions = {
      ...base,
      [kind]: Math.max(0, base[kind] + (active ? 1 : -1)),
    };
    const updated: GitHubIssue = { ...current, reactions: nextReactions };
    list[idx] = updated;
    return { issue: updated, active };
  }

  hasReacted(owner: string, repo: string, number: number, kind: ReactionKind): boolean {
    return this.userReactedKeys.has(`${repoKey(owner, repo)}#${number}:${kind}`);
  }

  async addComment(
    owner: string,
    repo: string,
    number: number,
    body: string,
  ): Promise<GitHubComment> {
    const cKey = issueKey(owner, repo, number);
    const rKey = repoKey(owner, repo);
    const trimmed = body.trim();

    if (!this.settings.offlineMode() && this.settings.hasToken()) {
      try {
        const url = `${this.settings.apiBaseUrl()}/repos/${owner}/${repo}/issues/${number}/comments`;
        const remote = await firstValueFrom(this.http.post<GitHubComment>(url, { body: trimmed }));
        if (!remote || typeof remote.id !== 'number') {
          throw new Error('GitHub API returned an invalid comment payload');
        }
        const normalized = { ...remote, user: normalizeUser(remote.user) };
        const existing = this.localComments.get(cKey) ?? [];
        this.localComments.set(cKey, [...existing, normalized]);
        const list = this.localIssues.get(rKey);
        if (list) {
          const idx = list.findIndex((i) => i.number === number);
          if (idx !== -1) {
            const item = list[idx]!;
            list[idx] = { ...item, comments: item.comments + 1 };
          }
        }
        this.dataSource.set('live');
        this.lastError.set(null);
        return normalized;
      } catch (err) {
        const message = extractErrorMessage(err, `Failed to post comment on issue #${number}`);
        this.lastError.set(message);
        throw err instanceof Error ? err : new Error(message);
      }
    }

    const login = this.settings.hasToken() ? 'pat-user' : 'local-triage';
    const comment: GitHubComment = {
      id: ++this.nextLocalId,
      body: trimmed,
      user: { login, avatar_url: githubAvatarUrl(login) },
      created_at: new Date().toISOString(),
    };
    const existing = this.localComments.get(cKey) ?? [];
    this.localComments.set(cKey, [...existing, comment]);

    const list = this.localIssues.get(rKey);
    if (list) {
      const idx = list.findIndex((i) => i.number === number);
      if (idx !== -1) {
        const item = list[idx]!;
        list[idx] = { ...item, comments: item.comments + 1 };
      }
    }
    return comment;
  }

  markInboxRead(id: string): void {
    this.inboxItems.update((items) =>
      items.map((item) => (item.id === id ? { ...item, unread: false } : item)),
    );
  }

  markAllInboxRead(): void {
    this.inboxItems.update((items) => items.map((item) => ({ ...item, unread: false })));
  }

  getTriageQueuePreview(limit = 4): readonly (GitHubIssue & { owner: string; repo: string })[] {
    // Establish reactive signal dependency on local issue mutations/syncs
    this.issuesVersion();
    const pinned = this.pinnedRepos();
    const isLive = this.dataSource() === 'live';

    if (isLive && this.liveSyncedRepos.size > 0) {
      const liveOut: Array<GitHubIssue & { owner: string; repo: string }> = [];
      for (const r of pinned) {
        const key = repoKey(r.owner.login, r.name);
        if (!this.liveSyncedRepos.has(key)) continue;
        const list = this.localIssues.get(key) ?? [];
        for (const issue of list) {
          if (issue.state === 'open') {
            liveOut.push({ ...issue, owner: r.owner.login, repo: r.name });
          }
        }
      }
      if (liveOut.length > 0) {
        liveOut.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
        return liveOut.slice(0, limit);
      }
    }

    const out: Array<GitHubIssue & { owner: string; repo: string }> = [];
    for (const r of pinned) {
      const list = this.localIssues.get(repoKey(r.owner.login, r.name)) ?? [];
      for (const issue of list) {
        if (issue.state === 'open') {
          out.push({ ...issue, owner: r.owner.login, repo: r.name });
        }
      }
    }
    out.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    return out.slice(0, limit);
  }

  getAvailableLabels(owner: string, repo: string): readonly string[] {
    this.issuesVersion();
    const list = this.localIssues.get(repoKey(owner, repo)) ?? [];
    const set = new Set<string>();
    for (const issue of list) {
      for (const lbl of issue.labels) {
        set.add(lbl.name);
      }
    }
    return [...set];
  }

  private syncLiveIssues(
    key: string,
    pureIssues: readonly GitHubIssue[],
    filter: { readonly state: IssueFilterState; readonly label: string; readonly query: string },
  ): void {
    const isUnfiltered = !filter.label && !filter.query;
    if (!this.liveSyncedRepos.has(key)) {
      this.liveSyncedRepos.add(key);
      this.localIssues.set(key, [...pureIssues]);
      this.syncOpenCount(key);
      this.issuesVersion.update((v) => v + 1);
      return;
    }

    if (isUnfiltered && filter.state === 'all') {
      this.localIssues.set(key, [...pureIssues]);
      this.syncOpenCount(key);
      this.issuesVersion.update((v) => v + 1);
      return;
    }

    if (isUnfiltered && (filter.state === 'open' || filter.state === 'closed')) {
      const incomingNumbers = new Set(pureIssues.map((i) => i.number));
      const existing = this.localIssues.get(key) ?? [];
      const preserved = existing.filter(
        (i) => i.state !== filter.state && !incomingNumbers.has(i.number),
      );
      this.localIssues.set(key, [...pureIssues, ...preserved]);
      this.syncOpenCount(key);
      this.issuesVersion.update((v) => v + 1);
      return;
    }

    for (const issue of pureIssues) {
      this.upsertLocalIssue(key, issue);
    }
  }

  private upsertLocalIssue(key: string, issue: GitHubIssue): void {
    const list = this.localIssues.get(key) ?? [];
    const idx = list.findIndex((i) => i.number === issue.number);
    if (idx !== -1) {
      list[idx] = issue;
    } else {
      list.unshift(issue);
    }
    this.localIssues.set(key, list);
    this.syncOpenCount(key);
    this.issuesVersion.update((v) => v + 1);
  }

  private syncOpenCount(key: string): void {
    const repo = this.localRepos.get(key);
    const list = this.localIssues.get(key);
    if (!repo || !list) return;
    // Preserve GitHub's authoritative open_issues_count for live-fetched repos
    if (this.liveSyncedMetaRepos.has(key)) {
      this.pinnedRepos.set(this.readPinnedReposFromMap());
      return;
    }
    const openCount = list.filter((i) => i.state === 'open').length;
    const updated = { ...repo, open_issues_count: openCount };
    this.localRepos.set(key, updated);
    this.pinnedRepos.set(this.readPinnedReposFromMap());
  }

  private applyClientSearch(
    issues: readonly GitHubIssue[],
    query: string,
    perPage: number,
  ): readonly GitHubIssue[] {
    const filtered = query
      ? issues.filter(
          (i) =>
            i.title.toLowerCase().includes(query) ||
            i.body.toLowerCase().includes(query) ||
            `#${i.number}`.includes(query) ||
            i.labels.some((l) => l.name.toLowerCase().includes(query)),
        )
      : issues;
    return filtered.slice(0, Math.max(1, perPage));
  }
}
