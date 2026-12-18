import { fromObject, type XmlNavigatedData } from '@ns-experiment/xml';
import { goBackFromEvent } from '../../shared/page-helpers.js';

type AlignOption = 'left' | 'center' | 'right';

const FONT_SIZES = [14, 18, 22, 26] as const;
const ALIGN_OPTIONS: readonly { label: string; value: AlignOption }[] = [
  { label: 'Left', value: 'left' },
  { label: 'Center', value: 'center' },
  { label: 'Right', value: 'right' },
];
const RADII = [8, 16, 28] as const;
const SWATCHES = [
  { name: 'Cyan', color: '#38BDF8', darkText: true },
  { name: 'Purple', color: '#6C5CE7', darkText: false },
  { name: 'Mint', color: '#00B894', darkText: true },
  { name: 'Pink', color: '#E84393', darkText: false },
  { name: 'Gold', color: '#FDCB6E', darkText: true },
] as const;

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  let fontSize = 18;
  let textAlign: AlignOption = 'center';
  let borderRadius = 16;
  let borderColor = '#38BDF8';

  const formatSummary = (): string => `${fontSize}sp • ${textAlign} • radius ${borderRadius}dp`;

  const vm = fromObject({
    fontSize,
    textAlign,
    borderRadius,
    borderColor,
    summary: formatSummary(),
    fontSizes: FONT_SIZES,
    alignOptions: ALIGN_OPTIONS,
    radii: RADII,
    swatches: SWATCHES,
    setFontSize(size: number): void {
      fontSize = size;
      vm.set('fontSize', size);
      vm.set('summary', formatSummary());
    },
    setTextAlign(align: AlignOption): void {
      textAlign = align;
      vm.set('textAlign', align);
      vm.set('summary', formatSummary());
    },
    setBorderRadius(radius: number): void {
      borderRadius = radius;
      vm.set('borderRadius', radius);
      vm.set('summary', formatSummary());
    },
    setBorderColor(color: string): void {
      borderColor = color;
      vm.set('borderColor', color);
    },
  });

  args.page.bindingContext = vm;
}
