import * as TKUnit from '../tk-unit';
import { ChangeType, ObservableArray, type ChangedData } from '@ns-experiment/compat';

export function test_ObservableArray_shouldCopySourceArrayItems() {
  const sa = [1, 2, 3];
  const array = new ObservableArray(sa);
  TKUnit.assertEqual(array.length, 3);
  TKUnit.assertEqual(array.getItem(0), 1);
  TKUnit.assertEqual(array.getItem(2), 3);
}

export function test_ObservableArray_shouldCopyMultipleItemsAsSource() {
  const array = new ObservableArray(1, 2, 3);
  TKUnit.assertEqual(array.length, 3);
  TKUnit.assertEqual(array.getItem(1), 2);
}

export function test_ObservableArray_shouldBeIterable() {
  const array = new ObservableArray([10, 20, 30]);
  const collected: number[] = [];
  for (const item of array) {
    collected.push(item);
  }
  TKUnit.assertArrayMatches(collected, [10, 20, 30]);
}

export function test_ObservableArray_push_pop_splice_setItem_notifications() {
  const array = new ObservableArray<number>([1, 2, 3]);
  const events: Array<{ action: string; index: number; addedCount: number }> = [];

  array.on(ObservableArray.changeEvent, (args) => {
    const cd = args as ChangedData<number>;
    events.push({ action: cd.action, index: cd.index, addedCount: cd.addedCount });
  });

  array.push(4);
  TKUnit.assertEqual(array.length, 4);
  TKUnit.assertEqual(array.getItem(3), 4);

  const popped = array.pop();
  TKUnit.assertEqual(popped, 4);

  array.setItem(1, 99);
  TKUnit.assertEqual(array.getItem(1), 99);

  array.splice(1, 1, 7, 8);
  TKUnit.assertArrayMatches(Array.from(array), [1, 7, 8, 3]);

  TKUnit.assertEqual(events[0]?.action, ChangeType.Add);
  TKUnit.assertEqual(events[1]?.action, ChangeType.Delete);
  TKUnit.assertEqual(events[2]?.action, ChangeType.Update);
  TKUnit.assertEqual(events[3]?.action, ChangeType.Splice);
}
