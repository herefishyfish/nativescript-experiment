import { fromObject, type XmlNavigatedData } from '@ns-experiment/xml';
import { goBackFromEvent } from '../../shared/page-helpers.js';

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  let selectedState = true;
  let checkedState = false;
  let disabledState = false;
  let progressPct = 50;
  let politeSeq = 0;
  let assertiveSeq = 0;
  let decorativeHidden = true;

  const vm = fromObject({
    selectedState,
    checkedState,
    disabledState,
    progressPct,
    decorativeHidden,
    politeMessage: 'Idle status ready',
    assertiveMessage: 'No urgent alerts',
    toggleSelected(): void {
      selectedState = !selectedState;
      vm.set('selectedState', selectedState);
    },
    toggleChecked(): void {
      checkedState = !checkedState;
      vm.set('checkedState', checkedState);
    },
    toggleDisabled(): void {
      disabledState = !disabledState;
      vm.set('disabledState', disabledState);
    },
    triggerLink(): void {
      politeSeq += 1;
      vm.set('politeMessage', `Link activated (#${politeSeq})`);
    },
    advanceProgress(): void {
      progressPct = progressPct >= 100 ? 25 : progressPct + 25;
      vm.set('progressPct', progressPct);
    },
    announcePolite(): void {
      politeSeq += 1;
      vm.set('politeMessage', `Polite update #${politeSeq} announced`);
    },
    announceAssertive(): void {
      assertiveSeq += 1;
      vm.set('assertiveMessage', `Urgent alert #${assertiveSeq} dispatched`);
    },
    toggleHidden(): void {
      decorativeHidden = !decorativeHidden;
      vm.set('decorativeHidden', decorativeHidden);
    },
  });

  args.page.bindingContext = vm;
}
