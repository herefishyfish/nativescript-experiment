import { Component, NO_ERRORS_SCHEMA, computed, signal } from '@angular/core';
import { DemoTopbarComponent } from '../../shared/demo-topbar.component';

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
    topComment: 'Zero-copy 16-byte SAB slots flushing directly into C11 + MasonKit is ridiculously snappy on Android.',
  },
  {
    id: 2,
    rank: 2,
    title: 'Angular 22 Zoneless Signals Running Directly on Native Android Views',
    domain: 'angular.dev',
    author: 'ivy_team',
    points: 356,
    upvoted: false,
    commentCount: 94,
    topCommentAuthor: 'ng_signals',
    topComment: 'Real HTML templates compiled AOT with @for/@if and RouterOutlet with zero DOM polyfill!',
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
    topComment: 'Deterministic sub-millisecond flexbox passes on 500-node trees make 120Hz mobile feeds effortless.',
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
    topComment: 'Sharing the exact same C11 N-API module between desktop Node tests and Android arm64-v8a is huge.',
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
    topComment: 'Fixed-width binary opcodes avoid GC pressure and cut frame layout latency by an order of magnitude.',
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
    topComment: 'Single-pass AOT + tree-shaking produces tiny CJS bundles that cold-boot in under 50ms.',
  },
];

@Component({
  selector: 'demo-hn',
  standalone: true,
  imports: [DemoTopbarComponent],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './hn.component.html',
  styleUrls: ['../../shared/theme.css', './hn.component.css'],
})
export class HnComponent {
  readonly sortMode = signal<SortMode>('top');
  readonly stories = signal<readonly HnStory[]>(INITIAL_STORIES);
  readonly expandedStoryId = signal<number | null>(null);

  readonly sortOptions: readonly { label: string; value: SortMode }[] = [
    { label: 'Top', value: 'top' },
    { label: 'Points', value: 'points' },
    { label: 'Comments', value: 'comments' },
  ];

  readonly sortedStories = computed(() => {
    const list = [...this.stories()];
    const mode = this.sortMode();
    if (mode === 'points') {
      list.sort((a, b) => b.points - a.points);
    } else if (mode === 'comments') {
      list.sort((a, b) => b.commentCount - a.commentCount);
    } else {
      list.sort((a, b) => a.rank - b.rank);
    }
    return list;
  });

  upvote(id: number): void {
    this.stories.update((list) =>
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
  }

  toggleComments(id: number): void {
    this.expandedStoryId.update((cur) => (cur === id ? null : id));
  }
}
