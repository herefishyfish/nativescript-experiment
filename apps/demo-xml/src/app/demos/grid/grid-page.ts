import { fromObject, type XmlNavigatedData } from '@ns-experiment/xml';
import { goBackFromEvent } from '../../shared/page-helpers.js';

type GridTemplate = 'repeat(3, 1fr)' | '1fr 2fr' | '80px 1fr 1fr';
type GridGap = 6 | 12;

const CELLS = [
  { label: '1', color: '#00B894', dark: false },
  { label: '2', color: '#E17055', dark: false },
  { label: '3', color: '#74B9FF', dark: true },
  { label: '4', color: '#A29BFE', dark: false },
  { label: '5', color: '#FDCB6E', dark: true },
  { label: '6', color: '#FF6B6B', dark: false },
] as const;

const TEMPLATE_OPTIONS: readonly { label: string; value: GridTemplate }[] = [
  { label: 'repeat(3, 1fr)', value: 'repeat(3, 1fr)' },
  { label: '1fr 2fr', value: '1fr 2fr' },
  { label: '80px 1fr 1fr', value: '80px 1fr 1fr' },
];

const GAP_OPTIONS: readonly { label: string; value: GridGap }[] = [
  { label: '6 dp', value: 6 },
  { label: '12 dp', value: 12 },
];

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  let template: GridTemplate = 'repeat(3, 1fr)';
  let gap: GridGap = 6;

  const formatSummary = (): string =>
    `display: grid  •  grid-template-columns: ${template}  •  gap: ${gap}dp`;

  const vm = fromObject({
    template,
    gap,
    summary: formatSummary(),
    cells: CELLS,
    templateOptions: TEMPLATE_OPTIONS,
    gapOptions: GAP_OPTIONS,
    setTemplate(next: GridTemplate): void {
      template = next;
      vm.set('template', next);
      vm.set('summary', formatSummary());
    },
    setGap(next: GridGap): void {
      gap = next;
      vm.set('gap', next);
      vm.set('summary', formatSummary());
    },
  });

  args.page.bindingContext = vm;
}
