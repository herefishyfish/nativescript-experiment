import { fromObject, type XmlNavigatedData } from '@ns-experiment/xml';
import { goBackFromEvent } from '../../shared/page-helpers.js';

type OpacityLevel = 1 | 0.6 | 0.25;
type BoxDisplay = 'flex' | 'none';
type BoxVisibility = 'visible' | 'hidden';

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  let boxAOpacity: OpacityLevel = 1;
  let boxBDisplay: BoxDisplay = 'flex';
  let boxCVisibility: BoxVisibility = 'visible';

  const formatSummary = (): string =>
    `A opacity: ${boxAOpacity.toFixed(2)}  •  B display: ${boxBDisplay}  •  C visibility: ${boxCVisibility}`;

  const vm = fromObject({
    boxAOpacity,
    boxBDisplay,
    boxCVisibility,
    summary: formatSummary(),
    cycleOpacity(): void {
      boxAOpacity = boxAOpacity === 1 ? 0.6 : boxAOpacity === 0.6 ? 0.25 : 1;
      vm.set('boxAOpacity', boxAOpacity);
      vm.set('summary', formatSummary());
    },
    toggleDisplay(): void {
      boxBDisplay = boxBDisplay === 'flex' ? 'none' : 'flex';
      vm.set('boxBDisplay', boxBDisplay);
      vm.set('summary', formatSummary());
    },
    toggleVisibility(): void {
      boxCVisibility = boxCVisibility === 'visible' ? 'hidden' : 'visible';
      vm.set('boxCVisibility', boxCVisibility);
      vm.set('summary', formatSummary());
    },
  });

  args.page.bindingContext = vm;
}
