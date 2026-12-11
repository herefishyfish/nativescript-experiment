import { computed, defineComponent, h, ref, type PropType } from '@vue/runtime-core';
import { SHARED_STYLES, THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';

type SortMode = 'top' | 'points' | 'comments';

interface HnStory {
  readonly id: number;
  readonly rank: number;
  readonly title: string;
  readonly domain: string;
  readonly author: string;
  readonly points: number;
  readonly upvoted: boolean;
  readonly commentCount: number;
  readonly topCommentAuthor: string;
  readonly topComment: string;
}

const INITIAL_STORIES: readonly HnStory[] = [
  {
    id: 1,
    rank: 1,
    title: 'NativeScript Experiment: C11 Micro-Kernel & Lock-Free SAB Command Ring',
    domain: 'nativescript.org',
    author: 'nstudio',
    points: 412,
    upvoted: false,
    commentCount: 128,
    topCommentAuthor: 'v8_hacker',
    topComment:
      'Zero-copy 16-byte SAB slots flushing directly into C11 + MasonKit is ridiculously snappy on Android.',
  },
  {
    id: 2,
    rank: 2,
    title: 'Vue 3 Custom Renderer Running Directly on Native Android Views',
    domain: 'vuejs.org',
    author: 'vue_team',
    points: 356,
    upvoted: false,
    commentCount: 94,
    topCommentAuthor: 'vue_reactivity',
    topComment:
      'Fine-grained ref() & computed() updates batching into a single N-API flush with zero DOM polyfill!',
  },
  {
    id: 3,
    rank: 3,
    title: 'MasonKit: Swappable Flexbox & Grid Layout Engine in Rust/C',
    domain: 'github.com/triniwiz',
    author: 'triniwiz',
    points: 289,
    upvoted: false,
    commentCount: 73,
    topCommentAuthor: 'layout_nerd',
    topComment:
      'Deterministic sub-millisecond flexbox passes on 500-node trees make 120Hz mobile feeds effortless.',
  },
  {
    id: 4,
    rank: 4,
    title: 'Show HN: Node-API (N-API) Bridges in Mobile V8 Runtimes',
    domain: 'nodejs.org',
    author: 'napi_dev',
    points: 245,
    upvoted: false,
    commentCount: 152,
    topCommentAuthor: 'cpp_native',
    topComment:
      'Sharing the exact same C11 N-API module between desktop Node tests and Android arm64-v8a is huge.',
  },
  {
    id: 5,
    rank: 5,
    title: 'Why Mobile Frameworks Are Ditching JSON Serialization Bridges',
    domain: 'systems.dev',
    author: 'perf_eng',
    points: 518,
    upvoted: false,
    commentCount: 211,
    topCommentAuthor: 'ringbuf',
    topComment:
      'Fixed-width binary opcodes avoid GC pressure and cut frame layout latency by an order of magnitude.',
  },
  {
    id: 6,
    rank: 6,
    title: 'Vite 8 Rolldown Bundling for Native Mobile Targets',
    domain: 'vite.dev',
    author: 'rolldown',
    points: 194,
    upvoted: false,
    commentCount: 61,
    topCommentAuthor: 'esm_fan',
    topComment:
      'Single-pass bundling + tree-shaking produces tiny CJS bundles that cold-boot in under 50ms.',
  },
];

const SORT_OPTIONS: readonly { label: string; value: SortMode }[] = [
  { label: 'Top', value: 'top' },
  { label: 'Points', value: 'points' },
  { label: 'Comments', value: 'comments' },
];

export const HackerNewsDemo = defineComponent({
  name: 'HackerNewsDemo',
  props: {
    onBack: { type: Function as PropType<() => void>, required: true },
  },
  setup(props) {
    const sortMode = ref<SortMode>('top');
    const stories = ref<readonly HnStory[]>(INITIAL_STORIES);
    const expandedStoryId = ref<number | null>(null);

    const sortedStories = computed(() => {
      const list = [...stories.value];
      if (sortMode.value === 'points') {
        list.sort((a, b) => b.points - a.points);
      } else if (sortMode.value === 'comments') {
        list.sort((a, b) => b.commentCount - a.commentCount);
      } else {
        list.sort((a, b) => a.rank - b.rank);
      }
      return list;
    });

    const upvote = (id: number): void => {
      stories.value = stories.value.map((s) =>
        s.id === id
          ? {
              ...s,
              upvoted: !s.upvoted,
              points: s.upvoted ? s.points - 1 : s.points + 1,
            }
          : s,
      );
    };

    const toggleComments = (id: number): void => {
      expandedStoryId.value = expandedStoryId.value === id ? null : id;
    };

    return () =>
      h('div', { style: SHARED_STYLES.screenHost }, [
        h(DemoTopbar, {
          title: 'Hacker News',
          icon: 'Y',
          color: THEME.orange,
          iconTextColor: THEME.textPrimary,
          onBack: props.onBack,
        }),
        h('Scroll', { style: SHARED_STYLES.pageScroll }, [
          h('main', { style: SHARED_STYLES.pageBody }, [
            // Sort Chips
            h(
              'section',
              { style: SHARED_STYLES.chipRow },
              SORT_OPTIONS.map((opt) => {
                const active = sortMode.value === opt.value;
                return h(
                  'div',
                  {
                    key: opt.value,
                    role: 'button',
                    onTap: () => {
                      sortMode.value = opt.value;
                    },
                    style: {
                      ...SHARED_STYLES.chip,
                      backgroundColor: active ? THEME.orange : THEME.card,
                      borderColor: active ? THEME.orange : THEME.border,
                    },
                  },
                  [
                    h(
                      'span',
                      {
                        style: {
                          ...SHARED_STYLES.chipLabel,
                          color: active ? THEME.textPrimary : THEME.textSecondary,
                        },
                      },
                      opt.label,
                    ),
                  ],
                );
              }),
            ),

            // Story Cards
            ...sortedStories.value.map((story) => {
              const expanded = expandedStoryId.value === story.id;
              return h(
                'article',
                {
                  key: story.id,
                  style: {
                    ...SHARED_STYLES.card,
                    padding: 12,
                    gap: 8,
                  },
                },
                [
                  h(
                    'span',
                    {
                      maxLines: 2,
                      style: {
                        height: 40,
                        fontSize: 14,
                        color: THEME.textPrimary,
                        fontWeight: 'bold',
                      },
                    },
                    story.title,
                  ),
                  h(
                    'span',
                    {
                      maxLines: 1,
                      style: {
                        height: 18,
                        fontSize: 11,
                        color: THEME.textMuted,
                      },
                    },
                    `${story.domain}  •  by ${story.author}`,
                  ),
                  h(
                    'div',
                    {
                      style: {
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        height: 34,
                        gap: 8,
                      },
                    },
                    [
                      h(
                        'button',
                        {
                          onTap: () => upvote(story.id),
                          style: {
                            width: 96,
                            height: 34,
                            flexShrink: 0,
                            fontSize: 13,
                            fontWeight: 'bold',
                            textAlign: 'center',
                            color: story.upvoted ? THEME.textPrimary : THEME.orange,
                            backgroundColor: story.upvoted ? THEME.orange : THEME.canvas,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: story.upvoted ? THEME.orange : THEME.border,
                          },
                        },
                        `▲ ${story.points}`,
                      ),
                      h(
                        'button',
                        {
                          onTap: () => toggleComments(story.id),
                          style: {
                            flexGrow: 1,
                            height: 34,
                            fontSize: 12,
                            fontWeight: 'bold',
                            textAlign: 'center',
                            color: THEME.textSecondary,
                            backgroundColor: expanded ? THEME.border : THEME.canvas,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: THEME.border,
                          },
                        },
                        expanded
                          ? `Hide thread (${story.commentCount})`
                          : `${story.commentCount} comments ›`,
                      ),
                    ],
                  ),
                  expanded
                    ? h(
                        'div',
                        {
                          style: {
                            display: 'flex',
                            flexDirection: 'column',
                            flexShrink: 0,
                            height: 84,
                            padding: 10,
                            gap: 4,
                            backgroundColor: THEME.canvas,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: THEME.orange,
                          },
                        },
                        [
                          h(
                            'span',
                            {
                              style: {
                                height: 18,
                                fontSize: 11,
                                color: THEME.orange,
                                fontWeight: 'bold',
                              },
                            },
                            `@${story.topCommentAuthor} • top comment`,
                          ),
                          h(
                            'span',
                            {
                              maxLines: 3,
                              style: {
                                height: 44,
                                fontSize: 12,
                                color: THEME.textSecondary,
                              },
                            },
                            story.topComment,
                          ),
                        ],
                      )
                    : null,
                ],
              );
            }),
          ]),
        ]),
      ]);
  },
});
