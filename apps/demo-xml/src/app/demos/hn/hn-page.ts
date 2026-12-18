import { Observable, fromObject, type XmlNavigatedData } from '@ns-experiment/xml';
import { goBackFromEvent } from '../../shared/page-helpers.js';

type SortMode = 'top' | 'points' | 'comments';

interface HnStoryData {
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

type HnStoryModel = Observable & HnStoryData;

const INITIAL_STORIES: readonly HnStoryData[] = [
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
    title: 'NativeScript XML + Observable Running Directly on Native Android Views',
    domain: 'nativescript.org',
    author: 'xml_team',
    points: 356,
    upvoted: false,
    commentCount: 94,
    topCommentAuthor: 'xml_bindings',
    topComment:
      'Zero-eval {{ bindings }}, CSS variables, and Repeater templates flushing through a single N-API SAB ring!',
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

function sortStoryModels(
  list: readonly HnStoryModel[],
  mode: SortMode,
): HnStoryModel[] {
  const copy = [...list];
  if (mode === 'points') {
    copy.sort((a, b) => Number(b.get('points')) - Number(a.get('points')));
  } else if (mode === 'comments') {
    copy.sort((a, b) => Number(b.get('commentCount')) - Number(a.get('commentCount')));
  } else {
    copy.sort((a, b) => Number(a.get('rank')) - Number(b.get('rank')));
  }
  return copy;
}

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  const storyModels: HnStoryModel[] = INITIAL_STORIES.map((story) => fromObject({ ...story }));
  let sortMode: SortMode = 'top';
  let expandedStoryId: number | null = null;

  const vm = fromObject({
    sortMode,
    expandedStoryId,
    sortOptions: SORT_OPTIONS,
    sortedStories: sortStoryModels(storyModels, sortMode),
    setSort(next: SortMode): void {
      sortMode = next;
      vm.set('sortMode', next);
      vm.set('sortedStories', sortStoryModels(storyModels, next));
    },
    upvote(id: number): void {
      const target = storyModels.find((s) => s.get('id') === id);
      if (!target) return;
      const wasUpvoted = Boolean(target.get('upvoted'));
      const currentPoints = Number(target.get('points'));
      target.set('upvoted', !wasUpvoted);
      target.set('points', wasUpvoted ? currentPoints - 1 : currentPoints + 1);
      if (sortMode === 'points') {
        vm.set('sortedStories', sortStoryModels(storyModels, sortMode));
      }
    },
    toggleComments(id: number): void {
      expandedStoryId = expandedStoryId === id ? null : id;
      vm.set('expandedStoryId', expandedStoryId);
    },
  });

  args.page.bindingContext = vm;
}
