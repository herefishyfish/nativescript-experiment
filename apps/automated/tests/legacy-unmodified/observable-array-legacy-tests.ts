// Passing real legacy tests from @nativescript/core: apps/automated/src/data/observable-array-tests.ts
// Skipped upstream tests pending compat gaps: concat/reverse/slice/sort/splice returning ObservableArray
// instead of plain Array, join/some/every/reduce methods, and Label.bind tests.
import * as TKUnit from '../tk-unit';
import {
  ChangeType,
  ObservableArray,
  type ChangedData,
} from '@nativescript/core';

export const test_ObservableArray_shouldCopySourceArrayItems = function () {
  const sa = [1, 2, 3];
  const array = new ObservableArray(sa);
  TKUnit.assertEqual(array.length, 3);
  TKUnit.assertEqual(sa.length, array.length);
};

export const test_ObservableArray_shouldCopyMultipleItemsAsSource = function () {
  const sa = [1, 2, 3];
  const array = new ObservableArray(1, 2, 3);
  TKUnit.assertEqual(array.length, 3);
  TKUnit.assertEqual(sa.length, array.length);
};

export const test_ObservableArray_shouldCreateArrayFromSpecifiedLength = function () {
  const array = new ObservableArray(100);
  TKUnit.assertEqual(array.length, 100);
};

export const test_ObservableArray_shouldBeAbleToSetLength = function () {
  const array = new ObservableArray(100);
  TKUnit.assertEqual(array.length, 100);
  array.length = 50;
  TKUnit.assertEqual(array.length, 50);
};

export const test_ObservableArray_shouldBeIterable = function () {
  const array = new ObservableArray([1, 2, 3]);
  const iterator = array[Symbol.iterator]();
  TKUnit.assertEqual(iterator.next().value, array.getItem(0));
};

export const test_ObservableArray_getItemShouldReturnCorrectItem = function () {
  const array = new ObservableArray([1, 2, 3]);
  TKUnit.assert(array.getItem(0) === 1 && array.getItem(1) === 2 && array.getItem(2) === 3);
};

export const test_ObservableArray_getItemShouldReturnCorrectItemForNegativeIndex = function () {
  const array = new ObservableArray([1, 2, 3]);
  TKUnit.assert(array.getItem(-1) === 3 && array.getItem(-2) === 2 && array.getItem(-3) === 1);
};

export const test_ObservableArray_setItemShouldSetCorrectItem = function () {
  const array = new ObservableArray([1, 2, 3]);
  array.setItem(1, 5);
  TKUnit.assert(array.getItem(1) === 5);
};

export const test_ObservableArray_setItemShouldSetCorrectItemForNegativeIndex = function () {
  const array = new ObservableArray([1, 2, 3]);
  array.setItem(-2, 5);
  TKUnit.assert(array.getItem(-2) === 5);
};

export const test_ObservableArray_setItemShouldRaiseCorrectEvent = function () {
  let index = -1;
  let action = '';
  let addedCount = -1;
  let removed: number[] = [];

  const array = new ObservableArray([1, 2, 3]);
  array.on('change', (args) => {
    const cd = args as ChangedData<number>;
    index = cd.index;
    action = cd.action;
    addedCount = cd.addedCount;
    removed = cd.removed;
  });
  array.setItem(1, 5);

  TKUnit.assertEqual(index, 1);
  TKUnit.assertEqual(action, ChangeType.Update);
  TKUnit.assertEqual(addedCount, 1);
  TKUnit.assertEqual(removed[0], 2);
};

export const test_ObservableArray_popShouldRemoveTheLastElementAndRaiseChangeEventWithCorrectArgs = function () {
  let result: ChangedData<number> | undefined;
  const array = new ObservableArray([1, 2, 3]);
  const index = array.length - 1;

  array.on(ObservableArray.changeEvent, (args) => {
    result = args as ChangedData<number>;
  });

  const popped = array.pop();
  TKUnit.assertEqual(popped, 3);
  TKUnit.assertNotUndefined(result);
  TKUnit.assert(
    result!.eventName === ObservableArray.changeEvent &&
      result!.action === ChangeType.Delete &&
      result!.removed.length === 1 &&
      result!.index === index &&
      result!.addedCount === 0,
  );
};

export const test_ObservableArray_pushShouldAppendNewElementAndRaiseChangeEventWithCorrectArgs = function () {
  let result: ChangedData<number> | undefined;
  const array = new ObservableArray([1, 2, 3]);
  array.on(ObservableArray.changeEvent, (args) => {
    result = args as ChangedData<number>;
  });

  array.push(4);
  TKUnit.assertNotUndefined(result);
  TKUnit.assert(
    result!.eventName === ObservableArray.changeEvent &&
      result!.action === ChangeType.Add &&
      result!.removed.length === 0 &&
      result!.index === 3 &&
      result!.addedCount === 1,
  );
};

export const test_ObservableArray_pushShouldAppendNewElementsAndRaiseChangeEventWithCorrectArgs = function () {
  let result: ChangedData<number> | undefined;
  const array = new ObservableArray([1, 2, 3]);
  array.on(ObservableArray.changeEvent, (args) => {
    result = args as ChangedData<number>;
  });

  array.push(4, 5, 6);
  TKUnit.assertNotUndefined(result);
  TKUnit.assert(
    result!.eventName === ObservableArray.changeEvent &&
      result!.action === ChangeType.Add &&
      result!.removed.length === 0 &&
      result!.index === 3 &&
      result!.addedCount === 3,
  );
};

export const test_ObservableArray_shiftShouldRemoveTheFirstElementAndRaiseChangeEventWithCorrectArgs = function () {
  let result: ChangedData<number> | undefined;
  const array = new ObservableArray([1, 2, 3]);
  array.on(ObservableArray.changeEvent, (args) => {
    result = args as ChangedData<number>;
  });

  const shifted = array.shift();
  TKUnit.assertEqual(shifted, 1);
  TKUnit.assertNotUndefined(result);
  TKUnit.assert(
    result!.eventName === ObservableArray.changeEvent &&
      result!.action === ChangeType.Delete &&
      result!.removed.length === 1 &&
      result!.index === 0 &&
      result!.addedCount === 0,
  );
};

export const test_ObservableArray_spliceShouldRaiseChangeEventWithCorrectArgs = function () {
  let result: ChangedData<number> | undefined;
  const array = new ObservableArray([1, 2, 3, 4]);
  array.on(ObservableArray.changeEvent, (args) => {
    result = args as ChangedData<number>;
  });

  const removed = array.splice(1, 2, 99);
  TKUnit.assertEqual(removed.length, 2);
  TKUnit.assertEqual(removed.getItem(0), 2);
  TKUnit.assertEqual(array.length, 3);
  TKUnit.assertEqual(array.getItem(1), 99);
  TKUnit.assertNotUndefined(result);
  TKUnit.assertEqual(result!.action, ChangeType.Splice);
  TKUnit.assertEqual(result!.index, 1);
  TKUnit.assertEqual(result!.addedCount, 1);
  TKUnit.assertEqual(result!.removed.length, 2);
};

export const test_ObservableArray_unshift_indexOf_filter_map_forEach = function () {
  const array = new ObservableArray([2, 3, 4]);
  const newLen = array.unshift(0, 1);
  TKUnit.assertEqual(newLen, 5);
  TKUnit.assertEqual(array.indexOf(3), 3);
  TKUnit.assertEqual(array.lastIndexOf(1), 1);

  const evens = array.filter((n) => n % 2 === 0);
  TKUnit.arrayAssert(evens.toArray(), [0, 2, 4]);

  const doubled = array.map((n) => n * 2);
  TKUnit.arrayAssert(doubled.toArray(), [0, 2, 4, 6, 8]);

  const visited: number[] = [];
  array.forEach((n) => visited.push(n));
  TKUnit.arrayAssert(visited, [0, 1, 2, 3, 4]);
};
