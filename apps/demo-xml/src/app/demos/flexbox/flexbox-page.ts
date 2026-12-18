import { fromObject, type XmlNavigatedData } from '@ns-experiment/xml';
import { goBackFromEvent } from '../../shared/page-helpers.js';

type FlexDir = 'row' | 'row-reverse' | 'column' | 'column-reverse';
type Justify = 'flex-start' | 'center' | 'space-between' | 'space-evenly';
type Align = 'flex-start' | 'center' | 'stretch';
type GapVal = 4 | 8 | 16;

const BOXES = [
  { label: 'A', color: '#6C5CE7', dark: false },
  { label: 'B', color: '#0984E3', dark: false },
  { label: 'C', color: '#00B894', dark: false },
  { label: 'D', color: '#FDCB6E', dark: true },
] as const;

const WRAP_ITEMS = [
  { label: '1', color: '#FF6B6B', dark: false },
  { label: '2', color: '#4ECDC4', dark: true },
  { label: '3', color: '#FFD93D', dark: true },
  { label: '4', color: '#6C5CE7', dark: false },
  { label: '5', color: '#E84393', dark: false },
  { label: '6', color: '#00B894', dark: false },
  { label: '7', color: '#0984E3', dark: false },
] as const;

const GROW_ITEMS = [
  { grow: 1, color: '#FF6B6B', dark: false },
  { grow: 2, color: '#4ECDC4', dark: true },
  { grow: 1, color: '#FFD93D', dark: true },
] as const;

const DIRECTION_OPTIONS: readonly { label: string; value: FlexDir }[] = [
  { label: 'Row', value: 'row' },
  { label: 'Row Rev', value: 'row-reverse' },
  { label: 'Column', value: 'column' },
  { label: 'Col Rev', value: 'column-reverse' },
];

const JUSTIFY_OPTIONS: readonly { label: string; value: Justify }[] = [
  { label: 'Start', value: 'flex-start' },
  { label: 'Center', value: 'center' },
  { label: 'Between', value: 'space-between' },
  { label: 'Evenly', value: 'space-evenly' },
];

const ALIGN_OPTIONS: readonly { label: string; value: Align }[] = [
  { label: 'Start', value: 'flex-start' },
  { label: 'Center', value: 'center' },
  { label: 'Stretch', value: 'stretch' },
];

const GAP_OPTIONS: readonly { label: string; value: GapVal }[] = [
  { label: '4 dp', value: 4 },
  { label: '8 dp', value: 8 },
  { label: '16 dp', value: 16 },
];

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  let direction: FlexDir = 'row';
  let justify: Justify = 'flex-start';
  let align: Align = 'center';
  let gap: GapVal = 8;

  const computeDerived = () => {
    const isRow = direction.startsWith('row');
    return {
      boxWidth: isRow ? '54px' : align === 'stretch' ? 'auto' : '110px',
      boxHeight: isRow ? (align === 'stretch' ? 'auto' : '52px') : '36px',
      summary: `flex-direction: ${direction}  •  justify: ${justify}  •  align: ${align}  •  gap: ${gap}dp`,
    };
  };

  const initial = computeDerived();
  const vm = fromObject({
    direction,
    justify,
    align,
    gap,
    boxWidth: initial.boxWidth,
    boxHeight: initial.boxHeight,
    summary: initial.summary,
    boxes: BOXES,
    wrapItems: WRAP_ITEMS,
    growItems: GROW_ITEMS,
    directionOptions: DIRECTION_OPTIONS,
    justifyOptions: JUSTIFY_OPTIONS,
    alignOptions: ALIGN_OPTIONS,
    gapOptions: GAP_OPTIONS,
    setDirection(next: FlexDir): void {
      direction = next;
      const d = computeDerived();
      vm.set('direction', next);
      vm.set('boxWidth', d.boxWidth);
      vm.set('boxHeight', d.boxHeight);
      vm.set('summary', d.summary);
    },
    setJustify(next: Justify): void {
      justify = next;
      vm.set('justify', next);
      vm.set('summary', computeDerived().summary);
    },
    setAlign(next: Align): void {
      align = next;
      const d = computeDerived();
      vm.set('align', next);
      vm.set('boxWidth', d.boxWidth);
      vm.set('boxHeight', d.boxHeight);
      vm.set('summary', d.summary);
    },
    setGap(next: GapVal): void {
      gap = next;
      vm.set('gap', next);
      vm.set('summary', computeDerived().summary);
    },
  });

  args.page.bindingContext = vm;
}
