export type IssueState = 'open' | 'closed';
export type IssueFilterState = 'open' | 'closed' | 'all';
export type ReactionKind = 'thumbs_up' | 'heart' | 'rocket' | 'eye';

export interface GitHubLabel {
  readonly name: string;
  readonly color: string;
  readonly description?: string;
}

export interface GitHubUser {
  readonly login: string;
  readonly avatar_url: string;
}

export interface GitHubComment {
  readonly id: number;
  readonly body: string;
  readonly user: GitHubUser;
  readonly created_at: string;
}

export interface GitHubRepo {
  readonly id: number;
  readonly owner: GitHubUser;
  readonly name: string;
  readonly full_name: string;
  readonly description: string;
  readonly language: string;
  readonly stargazers_count: number;
  readonly forks_count: number;
  readonly open_issues_count: number;
  readonly default_branch: string;
  readonly updated_at: string;
  readonly topics: readonly string[];
}

export interface IssueReactions {
  readonly thumbs_up: number;
  readonly heart: number;
  readonly rocket: number;
  readonly eye: number;
}

export interface GitHubIssue {
  readonly id: number;
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly state: IssueState;
  readonly user: GitHubUser;
  readonly labels: readonly GitHubLabel[];
  readonly comments: number;
  readonly created_at: string;
  readonly updated_at: string;
  readonly priority?: number;
  readonly highPriority?: boolean;
  readonly isPullRequest?: boolean;
  readonly reactions?: IssueReactions;
}

export interface InboxNotification {
  readonly id: string;
  readonly owner: string;
  readonly repo: string;
  readonly issueNumber: number;
  readonly title: string;
  readonly reason: 'mention' | 'assign' | 'review_requested' | 'triage';
  readonly actor: GitHubUser;
  readonly state: IssueState;
  readonly updated_at: string;
  readonly unread: boolean;
}

export interface CreateIssuePayload {
  readonly title: string;
  readonly body: string;
  readonly labels: readonly string[];
  readonly severity: number;
  readonly isHighPriority: boolean;
}

export interface IssueListItemView {
  readonly _template: 'issue';
  readonly number: number;
  readonly numberMeta: string;
  readonly title: string;
  readonly stateIcon: string;
  readonly stateTint: string;
  readonly stateText: string;
  readonly stateBg: string;
  readonly avatarUrl: string;
  readonly primaryLabel: string;
  readonly primaryLabelBg: string;
  readonly secondaryLabel: string;
  readonly secondaryLabelBg: string;
  readonly commentsText: string;
  readonly priorityBadge: string;
  readonly priorityBg: string;
  readonly toggleLabel: string;
  readonly state: IssueState;
  readonly cardBg: string;
  readonly cardBorder: string;
  readonly titleColor: string;
  readonly metaColor: string;
  readonly actionBg: string;
  readonly actionColor: string;
}
