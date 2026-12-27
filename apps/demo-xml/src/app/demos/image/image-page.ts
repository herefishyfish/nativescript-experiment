import { fromObject, type XmlNavigatedData } from '@ns-experiment/xml';
import { goBackFromEvent } from '../../shared/page-helpers.js';

type StretchMode = 'none' | 'aspectFit' | 'aspectFill' | 'fill';

const STRETCH_OPTIONS: readonly { label: string; value: StretchMode }[] = [
  { label: 'None', value: 'none' },
  { label: 'AspectFit', value: 'aspectFit' },
  { label: 'AspectFill', value: 'aspectFill' },
  { label: 'Fill', value: 'fill' },
];

const TINT_OPTIONS = [
  { id: 'none', label: 'None', value: 'transparent', preview: '#1E293B', darkText: false },
  { id: 'cyan', label: 'Cyan', value: '#38BDF8', preview: '#38BDF8', darkText: true },
  { id: 'mint', label: 'Mint', value: '#00B894', preview: '#00B894', darkText: true },
  { id: 'pink', label: 'Pink', value: '#E84393', preview: '#E84393', darkText: false },
  { id: 'gold', label: 'Gold', value: '#FDCB6E', preview: '#FDCB6E', darkText: true },
] as const;

const RADIUS_OPTIONS = [0, 16, 48] as const;

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  let stretch: StretchMode = 'aspectFit';
  let tintColor = 'transparent';
  let tintLabel = 'None';
  let borderRadius = 16;

  const formatSummary = (): string =>
    `stretch: ${stretch}  •  tint: ${tintLabel}  •  radius: ${borderRadius}dp`;

  const vm = fromObject({
    stretch,
    tintColor,
    borderRadius,
    summary: formatSummary(),
    stretchOptions: STRETCH_OPTIONS,
    tintOptions: TINT_OPTIONS,
    radiusOptions: RADIUS_OPTIONS,
    setStretch(next: StretchMode): void {
      stretch = next;
      vm.set('stretch', next);
      vm.set('summary', formatSummary());
    },
    setTint(nextColor: string, nextLabel: string): void {
      tintColor = nextColor;
      tintLabel = nextLabel;
      vm.set('tintColor', nextColor);
      vm.set('summary', formatSummary());
    },
    setRadius(next: number): void {
      borderRadius = next;
      vm.set('borderRadius', next);
      vm.set('summary', formatSummary());
    },
  });

  args.page.bindingContext = vm;
}
