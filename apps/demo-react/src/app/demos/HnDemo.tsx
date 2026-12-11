import { useMemo, useState } from 'react';
import { Button, Scroll, Text, View } from '@ns-experiment/react';
import { THEME } from '../demos.js';
import { DemoTopbar } from '../shared/DemoTopbar.js';
import {
  cardStyle,
  chipRowStyle,
  getChipLabelStyle,
  getChipStyle,
  pageBodyStyle,
  pageScrollStyle,
  screenStyle,
} from '../shared/styles.js';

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
    title: 'React 19 Custom Reconciler Running Directly on Native Android Views',
    domain: 'react.dev',
    author: 'fiber_team',
    points: 356,
    upvoted: false,
    commentCount: 94,
    topCommentAuthor: 'react_hooks',
    topComment:
      'Real React 19 TSX components with hooks & zero DOM polyfill flushing in one C11 N-API call!',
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

export function HnDemo({ onBack }: { readonly onBack: () => void }) {
  const [sortMode, setSortMode] = useState<SortMode>('top');
  const [stories, setStories] = useState<readonly HnStory[]>(INITIAL_STORIES);
  const [expandedStoryId, setExpandedStoryId] = useState<number | null>(null);

  const sortedStories = useMemo(() => {
    const list = [...stories];
    if (sortMode === 'points') {
      list.sort((a, b) => b.points - a.points);
    } else if (sortMode === 'comments') {
      list.sort((a, b) => b.commentCount - a.commentCount);
    } else {
      list.sort((a, b) => a.rank - b.rank);
    }
    return list;
  }, [stories, sortMode]);

  const upvote = (id: number): void => {
    setStories((list) =>
      list.map((s) =>
        s.id === id
          ? {
              ...s,
              upvoted: !s.upvoted,
              points: s.upvoted ? s.points - 1 : s.points + 1,
            }
          : s,
      ),
    );
  };

  const toggleComments = (id: number): void => {
    setExpandedStoryId((cur) => (cur === id ? null : id));
  };

  return (
    <View style={screenStyle}>
      <DemoTopbar
        title="Hacker News"
        icon="Y"
        color={THEME.orange}
        iconTextColor={THEME.textPrimary}
        onBack={onBack}
      />

      <Scroll style={pageScrollStyle}>
        <View style={pageBodyStyle}>
          <View style={chipRowStyle}>
            {SORT_OPTIONS.map((opt) => {
              const active = sortMode === opt.value;
              return (
                <View
                  key={opt.value}
                  onTap={() => setSortMode(opt.value)}
                  style={getChipStyle(active, 'orange')}
                >
                  <Text style={getChipLabelStyle(active, 'orange')}>{opt.label}</Text>
                </View>
              );
            })}
          </View>

          {sortedStories.map((story) => {
            const expanded = expandedStoryId === story.id;
            return (
              <View
                key={story.id}
                style={{
                  ...cardStyle,
                  padding: 12,
                  gap: 8,
                }}
              >
                <Text
                  maxLines={2}
                  style={{
                    height: 40,
                    fontSize: 14,
                    color: THEME.textPrimary,
                    fontWeight: 'bold',
                  }}
                >
                  {story.title}
                </Text>
                <Text
                  maxLines={1}
                  style={{
                    height: 18,
                    fontSize: 11,
                    color: THEME.textMuted,
                  }}
                >
                  {story.domain}  •  by {story.author}
                </Text>

                <View
                  style={{
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    height: 34,
                    gap: 8,
                  }}
                >
                  <Button
                    onTap={() => upvote(story.id)}
                    style={{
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
                    }}
                  >
                    ▲ {story.points}
                  </Button>

                  <Button
                    onTap={() => toggleComments(story.id)}
                    style={{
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
                    }}
                  >
                    {expanded
                      ? `Hide thread (${story.commentCount})`
                      : `${story.commentCount} comments ›`}
                  </Button>
                </View>

                {expanded ? (
                  <View
                    style={{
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
                    }}
                  >
                    <Text
                      style={{
                        height: 18,
                        fontSize: 11,
                        color: THEME.orange,
                        fontWeight: 'bold',
                      }}
                    >
                      @{story.topCommentAuthor} • top comment
                    </Text>
                    <Text
                      maxLines={3}
                      style={{
                        height: 44,
                        fontSize: 12,
                        color: THEME.textSecondary,
                      }}
                    >
                      {story.topComment}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      </Scroll>
    </View>
  );
}
