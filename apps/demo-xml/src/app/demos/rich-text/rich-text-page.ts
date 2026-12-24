import {
  SPAN_TAP_EVENT,
  applyFormattedSpans,
  parseMarkdownToSpans,
  type FormattedSpan,
} from '@ns-experiment/core';
import { fromObject, type NsXmlHostContext, type XmlNavigatedData } from '@ns-experiment/xml';
import {
  goBackFromEvent,
  registerPageCleanup,
  runPageCleanup,
} from '../../shared/page-helpers.js';

type RichPreset = 'github' | 'podcast' | 'showcase';

const PRESET_OPTIONS: readonly { label: string; value: RichPreset }[] = [
  { label: 'GitHub Issue', value: 'github' },
  { label: 'Podcast Notes', value: 'podcast' },
  { label: 'All Spans', value: 'showcase' },
];

const GITHUB_MD =
  'Fixed **boxShadow** + `NsMasonBackend.kt` for @nstudio in #412 (replaces ~~legacy alpha~~). See [NativeScript Docs](https://nativescript.org).';

const PODCAST_MD =
  'Chapters: 00:45 Intro to **NativeScript 9.2** • 12:30 `FragmentManager` Predictive Back • 24:10 Live Q&A with @nativescript #android';

const SHOWCASE_SPANS: readonly FormattedSpan[] = [
  { text: 'Native ', color: '#F8FAFC', bold: true, fontSize: 16 },
  { text: 'Color ', color: '#38BDF8', bold: true },
  { text: 'Italic ', color: '#A78BFA', italic: true },
  { text: 'Underline ', color: '#00B894', underline: true },
  { text: 'Strike ', color: '#FF6B6B', strikethrough: true },
  { text: 'mono()', color: '#FDCB6E', backgroundColor: '#0F172A', monospace: true },
  { text: ' • ', color: '#64748B' },
  { text: 'Tap Link', color: '#58A6FF', bold: true, underline: true, link: 'showcase:docs' },
];

function spansForPreset(preset: RichPreset): readonly FormattedSpan[] {
  if (preset === 'github') {
    return parseMarkdownToSpans(GITHUB_MD, {
      baseColor: '#E2E8F0',
      detectMentions: true,
      detectHashtags: true,
    });
  }
  if (preset === 'podcast') {
    return parseMarkdownToSpans(PODCAST_MD, {
      baseColor: '#E2E8F0',
      detectMentions: true,
      detectHashtags: true,
      detectTimestamps: true,
    });
  }
  return SHOWCASE_SPANS;
}

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  const { page } = args;
  const host = page.host?.kernel ? (page.host as NsXmlHostContext) : null;

  let preset: RichPreset = 'github';
  let tapCount = 0;

  const recordSpanTap = (link: string): void => {
    tapCount += 1;
    vm.set('lastSpanTap', `spanTap #${tapCount}: "${link}"`);
  };

  const applyPreset = (next: RichPreset): void => {
    preset = next;
    vm.set('preset', next);
    const spans = spansForPreset(next);
    const plain = spans.map((s) => s.text).join('');
    vm.set('fallbackText', plain);
    const heroEl = page.getViewById('rich-hero');
    if (host && heroEl) {
      const encoded = applyFormattedSpans(host.kernel, heroEl.id, spans);
      vm.set(
        'wireSummary',
        `propId=120  •  ${spans.length} spans  •  ${encoded.length} bytes compact JSON`,
      );
      host.flush();
    } else {
      vm.set('wireSummary', `propId=120  •  ${spans.length} spans`);
    }
  };

  const vm = fromObject({
    preset,
    presetOptions: PRESET_OPTIONS,
    fallbackText: GITHUB_MD,
    wireSummary: 'propId=120 • encoding...',
    lastSpanTap: 'Tap any colored @mention, #issue, timestamp, or link above',
    selectPreset(next: RichPreset): void {
      applyPreset(next);
    },
    simulateTap(link: string): void {
      recordSpanTap(link);
    },
  });

  page.bindingContext = vm;

  const heroEl = page.getViewById('rich-hero');
  const specimenEl = page.getViewById('rich-specimen');

  if (host && heroEl) {
    const unsubHero = host.registerNodeValueListener(heroEl.id, (eventName, rawValue) => {
      if (eventName === SPAN_TAP_EVENT) {
        recordSpanTap(rawValue);
      }
    });
    registerPageCleanup(page, unsubHero);
  }

  if (host && specimenEl) {
    applyFormattedSpans(host.kernel, specimenEl.id, SHOWCASE_SPANS);
    const unsubSpec = host.registerNodeValueListener(specimenEl.id, (eventName, rawValue) => {
      if (eventName === SPAN_TAP_EVENT) {
        recordSpanTap(rawValue);
      }
    });
    registerPageCleanup(page, unsubSpec);
  }

  applyPreset('github');
}

export function onUnloaded(args: XmlNavigatedData): void {
  runPageCleanup(args.page);
}
