import {
  cvBadge,
  cvCol,
  cvImage,
  cvRow,
  cvText,
  defineCollectionTemplate,
  type CollectionTemplateDefinition,
} from '@ns-experiment/widget-collection-view';

export interface EpisodeListRow extends Record<string, unknown> {
  readonly _template: 'episode';
  readonly id: string;
  readonly showId: string;
  readonly title: string;
  readonly subtitle: string;
  readonly meta: string;
  readonly artworkUrl: string;
  readonly accentColor: string;
  readonly actionLabel: string;
}

export interface QueueListRow extends Record<string, unknown> {
  readonly _template: 'queue';
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly durationLabel: string;
  readonly artworkUrl: string;
  readonly accentColor: string;
}

/**
 * Compiled zero-JNI native `RecyclerView` templates for episodes and queue rows.
 */
export const EPISODE_COLLECTION_TEMPLATES: readonly CollectionTemplateDefinition[] = [
  defineCollectionTemplate(
    'episode',
    cvRow(
      {
        width: 'match',
        padding: [10, 12, 10, 12],
        gap: 12,
        alignItems: 'center',
        backgroundColor: '#1E293B',
        cornerRadius: 12,
        margin: [0, 0, 8, 0],
      },
      cvImage({
        bind: 'artworkUrl',
        width: 52,
        height: 52,
        cornerRadius: 10,
        scaleType: 'centerCrop',
        placeholderColor: '#334155',
      }),
      cvCol(
        { weight: 1, gap: 3 },
        cvText({
          bind: 'title',
          fontSize: 14,
          bold: true,
          color: '#F8FAFC',
          maxLines: 2,
          ellipsize: 'end',
        }),
        cvText({
          bind: 'subtitle',
          fontSize: 12,
          color: '#94A3B8',
          maxLines: 1,
          ellipsize: 'end',
        }),
        cvText({
          bind: 'meta',
          fontSize: 11,
          color: '#64748B',
          maxLines: 1,
        }),
      ),
      cvBadge({
        bind: 'actionLabel',
        fontSize: 11,
        bold: true,
        color: '#0B1120',
        bgBind: 'accentColor',
        cornerRadius: 8,
        padding: [6, 10, 6, 10],
        tapAction: 'queue',
      }),
    ),
  ),
  defineCollectionTemplate(
    'queue',
    cvRow(
      {
        width: 'match',
        padding: [10, 12, 10, 12],
        gap: 10,
        alignItems: 'center',
        backgroundColor: '#1E293B',
        cornerRadius: 12,
        margin: [0, 0, 8, 0],
      },
      cvImage({
        bind: 'artworkUrl',
        width: 44,
        height: 44,
        cornerRadius: 8,
        scaleType: 'centerCrop',
        placeholderColor: '#334155',
      }),
      cvCol(
        { weight: 1, gap: 2 },
        cvText({
          bind: 'title',
          fontSize: 13,
          bold: true,
          color: '#F8FAFC',
          maxLines: 1,
          ellipsize: 'end',
        }),
        cvText({
          bind: 'subtitle',
          fontSize: 11,
          color: '#94A3B8',
          maxLines: 1,
          ellipsize: 'end',
        }),
      ),
      cvBadge({
        bind: 'durationLabel',
        fontSize: 11,
        bold: true,
        color: '#F8FAFC',
        backgroundColor: '#334155',
        cornerRadius: 8,
        padding: [4, 8, 4, 8],
        tapAction: 'remove',
      }),
    ),
  ),
];
