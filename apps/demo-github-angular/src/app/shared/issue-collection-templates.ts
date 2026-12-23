import {
  cvBadge,
  cvCol,
  cvImage,
  cvRow,
  cvText,
  defineCollectionTemplate,
  type CollectionTemplateDefinition,
} from '@ns-experiment/widget-collection-view';
import type { GitHubIssue, IssueListItemView } from '../models/github.models';
import type { GitHubThemePalette } from '../services/theme.service';
import { formatRelativeTime } from '../utils/format';

export const ISSUE_LIST_TEMPLATES: readonly CollectionTemplateDefinition[] = [
  defineCollectionTemplate(
    'issue',
    cvCol(
      {
        width: '100%',
        padding: [13, 14, 13, 14],
        bgBind: 'cardBg',
        bgColor: '#161B22',
        cornerRadius: 14,
        borderWidth: 1,
        borderColor: '#30363D',
        gap: 8,
      },
      cvRow(
        { width: '100%', gap: 8, alignItems: 'center' },
        cvImage({
          bind: 'stateIcon',
          tintBind: 'stateTint',
          width: 18,
          height: 18,
          scaleType: 'fitCenter',
        }),
        cvImage({
          bind: 'avatarUrl',
          width: 20,
          height: 20,
          cornerRadius: 10,
          scaleType: 'centerCrop',
          placeholderColor: '#30363D',
        }),
        cvText({
          bind: 'numberMeta',
          weight: 1,
          fontSize: 12,
          colorBind: 'metaColor',
          color: '#8B949E',
          maxLines: 1,
        }),
        cvBadge({
          bind: 'priorityBadge',
          bgBind: 'priorityBg',
          color: '#0D1117',
          fontSize: 10,
          bold: true,
          padding: [2, 8, 2, 8],
          cornerRadius: 10,
          hideWhenEmpty: true,
        }),
      ),
      cvText({
        bind: 'title',
        width: '100%',
        fontSize: 15,
        bold: true,
        colorBind: 'titleColor',
        color: '#F0F6FC',
        maxLines: 2,
        ellipsize: 'end',
      }),
      cvRow(
        { width: '100%', gap: 6, alignItems: 'center' },
        cvBadge({
          bind: 'primaryLabel',
          bgBind: 'primaryLabelBg',
          color: '#0D1117',
          fontSize: 10,
          bold: true,
          padding: [3, 9, 3, 9],
          cornerRadius: 10,
          hideWhenEmpty: true,
        }),
        cvBadge({
          bind: 'secondaryLabel',
          bgBind: 'secondaryLabelBg',
          color: '#0D1117',
          fontSize: 10,
          bold: true,
          padding: [3, 9, 3, 9],
          cornerRadius: 10,
          hideWhenEmpty: true,
        }),
        cvText({
          bind: 'commentsText',
          weight: 1,
          fontSize: 11,
          colorBind: 'metaColor',
          color: '#8B949E',
          align: 'end',
          maxLines: 1,
        }),
        cvBadge({
          bind: 'toggleLabel',
          bgBind: 'actionBg',
          colorBind: 'actionColor',
          bgColor: '#21262D',
          color: '#58A6FF',
          fontSize: 11,
          bold: true,
          padding: [4, 10, 4, 10],
          cornerRadius: 8,
          borderWidth: 1,
          borderColor: '#30363D',
          tapAction: 'toggleState',
        }),
      ),
    ),
  ),
];

export function toIssueListItemView(
  issue: GitHubIssue,
  palette: GitHubThemePalette,
): IssueListItemView {
  const isOpen = issue.state === 'open';
  const firstLabel = issue.labels[0];
  const secondLabel = issue.labels[1];
  const primaryBg = firstLabel ? `#${firstLabel.color.replace(/^#/, '')}` : '#58A6FF';
  const secondaryBg = secondLabel ? `#${secondLabel.color.replace(/^#/, '')}` : '#8B949E';

  return {
    _template: 'issue',
    number: issue.number,
    numberMeta: `#${issue.number}  ${issue.user.login}  ${formatRelativeTime(issue.updated_at)}`,
    title: issue.title,
    stateIcon: isOpen ? 'res://ic_issue_open' : 'res://ic_issue_closed',
    stateTint: isOpen ? palette.openGreenBright : palette.closedPurpleBright,
    stateText: isOpen ? 'OPEN' : 'CLOSED',
    stateBg: isOpen ? palette.openGreen : palette.closedPurple,
    avatarUrl: issue.user.avatar_url,
    primaryLabel: firstLabel?.name ?? '',
    primaryLabelBg: primaryBg,
    secondaryLabel: secondLabel?.name ?? '',
    secondaryLabelBg: secondaryBg,
    commentsText: issue.comments > 0 ? `${issue.comments} replies` : '',
    priorityBadge: issue.highPriority ? `P${Math.max(0, 5 - (issue.priority ?? 5))}` : '',
    priorityBg: '#F59E0B',
    toggleLabel: isOpen ? 'Close' : 'Reopen',
    state: issue.state,
    cardBg: palette.surface,
    cardBorder: palette.border,
    titleColor: palette.textPrimary,
    metaColor: palette.textMuted,
    actionBg: palette.surfaceElevated,
    actionColor: palette.accent,
  };
}
