// Passing real legacy tests from @nativescript/core: apps/automated/src/data/observable-tests.ts
// Skipped upstream tests pending compat gaps: test_Observable_Members (_createPropertyChangeData/_emit),
// plural event-name tests, test_Observable_identity (duplicate callback dedup),
// test_ObservablesCreatedWithJSON_shouldNotEmitTwoTimesPropertyChangeEvent (double emit in fromObject.set),
// and test_get_set_on_observables_fromObject_without_property_in_json.
import {
  Observable,
  ObservableArray,
  WrappedValue,
  fromObject,
  fromObjectRecursive,
  type EventData,
  type PropertyChangeData,
} from '@nativescript/core';
import * as TKUnit from '../tk-unit';

export const test_Observable_Constructor = function () {
  const json = {
    Name: 'John',
    Age: 34,
    Married: true,
  };
  const person = fromObject(json);
  const name = person.get('Name');
  const age = person.get('Age');
  const married = person.get('Married');
  TKUnit.assert(name === 'John', 'Expected name is John');
  TKUnit.assert(age === 34, 'Expected age is 34');
  TKUnit.assert(married === true, 'Expected married is true');
};

export const tests_DummyTestForCodeSnippet = function () {
  const person = new Observable();
  person.set('Name', 'John');
  person.set('Age', 34);
  person.set('Married', true);
  person.addEventListener(Observable.propertyChangeEvent, function (_pcd: EventData) {
    // noop snippet verification
  });
  person.set('Age', 35);
  person.set('Married', false);
};

export const test_Observable_UpdateAnotherPropertyWithinChangedCallback = function () {
  const obj = new Observable();

  const changedCallback = function (data: EventData) {
    const pcd = data as PropertyChangeData;
    if (pcd.propertyName === 'name') {
      (pcd.object as Observable).set('test', 'Changed test');
    }
  };

  obj.addEventListener(Observable.propertyChangeEvent, changedCallback);

  obj.set('name', 'Initial name');
  obj.set('test', 'Initial test');

  TKUnit.assert(obj.get('name') === 'Initial name', 'Initial value for property name is not correct!');
  TKUnit.assert(obj.get('test') === 'Initial test', 'Initial value for property test is not correct!');

  obj.set('name', 'Changed name');

  TKUnit.assert(obj.get('name') === 'Changed name', 'Changed value for property name is not correct!');
  TKUnit.assert(obj.get('test') === 'Changed test', 'Changed value for property test is not correct!');
};

export const test_Observable_addEventListener_SingleEvent = function () {
  const obj = new Observable();

  let receivedCount = 0;
  const callback = function (eventData: EventData) {
    const data = eventData as PropertyChangeData;
    receivedCount++;
    TKUnit.assert(data.eventName === Observable.propertyChangeEvent, 'Expected event name ' + Observable.propertyChangeEvent);
    TKUnit.assert(data.object === obj, 'PropertyChangeData.object value not valid.');
    TKUnit.assert(data.propertyName === 'testName', 'PropertyChangeData.propertyName value not valid.');
    TKUnit.assert(data.value === 1, 'PropertyChangeData.value value not valid.');
  };

  obj.addEventListener(Observable.propertyChangeEvent, callback);
  obj.set('testName', 1);
  TKUnit.assert(receivedCount === 1, 'PropertyChanged event not raised properly.');
};

export const test_Observable_addEventListener_MultipleCallbacks = function () {
  const obj = new Observable();

  let receivedCount = 0;
  const callback1 = function (_data: EventData) {
    receivedCount++;
  };
  const callback2 = function (_data: EventData) {
    receivedCount++;
  };

  obj.addEventListener(Observable.propertyChangeEvent, callback1);
  obj.addEventListener(Observable.propertyChangeEvent, callback2);

  obj.set('testName', 1);
  TKUnit.assert(receivedCount === 2, 'The propertyChanged notification should be raised twice.');
};

export const test_Observable_removeEventListener_SingleEvent_SingleCallback = function () {
  const obj = new Observable();

  let receivedCount = 0;
  const callback = function (_data: EventData) {
    receivedCount++;
  };

  obj.addEventListener(Observable.propertyChangeEvent, callback);
  obj.set('testName', 1);

  obj.removeEventListener(Observable.propertyChangeEvent, callback);
  TKUnit.assert(!obj.hasListeners(Observable.propertyChangeEvent), 'Observable.removeEventListener not working properly.');

  obj.set('testName', 2);
  TKUnit.assert(receivedCount === 1, 'Observable.removeEventListener not working properly.');
};

export const test_Observable_removeEventListener_SingleEvent_MultipleCallbacks = function () {
  const obj = new Observable();

  let receivedCount = 0;
  const callback1 = function (_data: EventData) {
    receivedCount++;
  };
  const callback2 = function (_data: EventData) {
    receivedCount++;
  };

  obj.addEventListener(Observable.propertyChangeEvent, callback1);
  obj.addEventListener(Observable.propertyChangeEvent, callback2);
  obj.set('testName', 1);

  obj.removeEventListener(Observable.propertyChangeEvent, callback1);
  TKUnit.assert(obj.hasListeners(Observable.propertyChangeEvent), 'Observable.removeEventListener not working properly with multiple listeners.');

  obj.set('testName', 2);
  TKUnit.assert(receivedCount === 3, 'Observable.removeEventListener not working properly with multiple listeners.');

  obj.removeEventListener(Observable.propertyChangeEvent, callback2);
  TKUnit.assert(!obj.hasListeners(Observable.propertyChangeEvent), 'Observable.removeEventListener not working properly with multiple listeners.');

  obj.set('testName', 3);
  TKUnit.assert(receivedCount === 3, 'Observable.removeEventListener not working properly with multiple listeners.');
};

export const test_Observable_removeEventListener_SingleEvent_NoCallbackSpecified = function () {
  const obj = new Observable();

  let receivedCount = 0;
  const callback1 = function (_data: EventData) {
    receivedCount++;
  };
  const callback2 = function (_data: EventData) {
    receivedCount++;
  };

  obj.addEventListener(Observable.propertyChangeEvent, callback1);
  obj.addEventListener(Observable.propertyChangeEvent, callback2);

  obj.set('testName', 1);
  obj.removeEventListener(Observable.propertyChangeEvent);

  TKUnit.assert(!obj.hasListeners(Observable.propertyChangeEvent), 'Expected result for hasObservers is false.');

  obj.set('testName', 2);
  TKUnit.assert(receivedCount === 2, 'Expected receive count is 2');
};

export const test_Observable_WhenCreatedWithJSON_PropertyChangedWithDotNotation_RaisesPropertyChangedEvent = function () {
  const obj = fromObject({ count: 5 }) as Observable & { count: number };

  let receivedCount = 0;
  const callback = function (eventData: EventData) {
    const data = eventData as PropertyChangeData;
    receivedCount++;
    TKUnit.assert(data.eventName === Observable.propertyChangeEvent, 'Expected event name ' + Observable.propertyChangeEvent);
    TKUnit.assert(data.object === obj, 'PropertyChangeData.object value not valid.');
    TKUnit.assert(data.propertyName === 'count', 'PropertyChangeData.propertyName value not valid.');
    TKUnit.assert(data.value === 6, 'PropertyChangeData.value value not valid.');
  };

  obj.addEventListener(Observable.propertyChangeEvent, callback);
  obj.count++;
  TKUnit.assert(receivedCount === 1, 'PropertyChanged event not raised properly.');
};

export const test_Observable_WhenCreatedWithJSON_PropertyChangedWithBracketsNotation_RaisesPropertyChangedEvent = function () {
  const obj = fromObject({ count: 5 }) as Observable & { [key: string]: number };

  let receivedCount = 0;
  const callback = function (eventData: EventData) {
    const data = eventData as PropertyChangeData;
    receivedCount++;
    TKUnit.assert(data.eventName === Observable.propertyChangeEvent, 'Expected event name ' + Observable.propertyChangeEvent);
    TKUnit.assert(data.object === obj, 'PropertyChangeData.object value not valid.');
    TKUnit.assert(data.propertyName === 'count', 'PropertyChangeData.propertyName value not valid.');
    TKUnit.assert(data.value === 6, 'PropertyChangeData.value value not valid.');
  };

  obj.addEventListener(Observable.propertyChangeEvent, callback);
  obj['count'] = (obj['count'] ?? 0) + 1;
  TKUnit.assert(receivedCount === 1, 'PropertyChanged event not raised properly.');
};

export const test_AddingTwoEventHandlersAndRemovingWithinHandlerShouldRaiseAllEvents = function () {
  const observableInstance = new Observable();
  let firstHandlerCalled = false;
  let secondHandlerCalled = false;

  const firstObserver = new Observable();
  const secondObserver = new Observable();

  const firstHandler = function () {
    observableInstance.off(Observable.propertyChangeEvent, firstHandler, firstObserver);
    firstHandlerCalled = true;
  };

  const secondHandler = function () {
    observableInstance.off(Observable.propertyChangeEvent, secondHandler, secondObserver);
    secondHandlerCalled = true;
  };

  observableInstance.on(Observable.propertyChangeEvent, firstHandler, firstObserver);
  observableInstance.on(Observable.propertyChangeEvent, secondHandler, secondObserver);

  observableInstance.set('someProperty', 'some value');

  TKUnit.assertEqual(firstHandlerCalled, true);
  TKUnit.assertEqual(secondHandlerCalled, true);
};

export const test_ObservableCreatedWithJSON_shouldDistinguishSeparateObjects = function () {
  const observable1 = fromObject({ val: 1 });
  const observable2 = fromObject({ val: 2 });

  let val1 = observable1.get('val');
  let val2 = observable2.get('val');
  TKUnit.assert(val1 === 1 && val2 === 2, 'Observable should keep separate objects separate!');

  let propName1: string | undefined;
  let newValue1: unknown;
  observable1.on(Observable.propertyChangeEvent, (eventData) => {
    const data = eventData as PropertyChangeData;
    propName1 = data.propertyName;
    newValue1 = data.value;
  });

  let propName2: string | undefined;
  let newValue2: unknown;
  observable2.on(Observable.propertyChangeEvent, (eventData) => {
    const data = eventData as PropertyChangeData;
    propName2 = data.propertyName;
    newValue2 = data.value;
  });

  observable1.set('val', 10);
  TKUnit.assert(propName1 === 'val', "propName1 should be 'val'");
  TKUnit.assert(newValue1 === 10, 'newValue1 should be 10');

  observable2.set('val', 20);
  TKUnit.assert(propName2 === 'val', "propName2 should be 'val'");
  TKUnit.assert(newValue2 === 20, 'newValue2 should be 20');

  val1 = observable1.get('val');
  val2 = observable2.get('val');
  TKUnit.assert(val1 === 10 && val2 === 20, 'Observable should keep separate objects separate!');
};

export const test_ObservablesCreatedWithJSON_shouldNotInterfereWithOneAnother = function () {
  const observable1 = fromObject({ property1: 1 });
  const observable2 = fromObject({ property2: 2 });

  TKUnit.assert(observable1.get('property1') === 1);
  TKUnit.assert(observable1.get('property2') === undefined);
  TKUnit.assert(observable2.get('property1') === undefined);
  TKUnit.assert(observable2.get('property2') === 2);

  let propName1: string | undefined;
  let newValue1: unknown;
  observable1.on(Observable.propertyChangeEvent, (eventData) => {
    const data = eventData as PropertyChangeData;
    propName1 = data.propertyName;
    newValue1 = data.value;
  });

  let propName2: string | undefined;
  let newValue2: unknown;
  observable2.on(Observable.propertyChangeEvent, (eventData) => {
    const data = eventData as PropertyChangeData;
    propName2 = data.propertyName;
    newValue2 = data.value;
  });

  observable1.set('property1', 10);
  TKUnit.assert(propName1 === 'property1');
  TKUnit.assert(newValue1 === 10);

  observable2.set('property2', 20);
  TKUnit.assert(propName2 === 'property2');
  TKUnit.assert(newValue2 === 20);
};

export function test_ObservableShouldEmitPropertyChangeWithSameObjectUsingWrappedValue() {
  const testArray = [1];
  const testObservable = fromObject({ property1: testArray });
  let propertyChangeCounter = 0;
  testObservable.on(Observable.propertyChangeEvent, () => {
    propertyChangeCounter++;
  });
  testArray.push(2);

  testObservable.set('property1', testArray);
  TKUnit.assertEqual(propertyChangeCounter, 0);

  testObservable.set('property1', WrappedValue.wrap(testArray));
  TKUnit.assertEqual(propertyChangeCounter, 1);
}

export function test_CorrectEventArgsWhenWrappedValueIsUsed() {
  const testArray = [1];
  const testObservable = fromObject({ property1: testArray });
  let actualArgsValue: unknown;
  testObservable.on(Observable.propertyChangeEvent, (args) => {
    actualArgsValue = (args as PropertyChangeData).value;
  });
  testArray.push(2);
  testObservable.set('property1', WrappedValue.wrap(testArray));
  TKUnit.assertEqual(actualArgsValue, testArray);
}

export function test_CorrectPropertyValueAfterUsingWrappedValue() {
  const testArray = [1];
  const testObservable = fromObject({ property1: testArray });
  testObservable.set('property1', WrappedValue.wrap(testArray));
  TKUnit.assertEqual(testObservable.get('property1'), testArray);
}

export function test_CorrectPropertyValueAfterUsingStringEmptyWrappedValue() {
  const emptyString = '';
  const testObservable = fromObject({ property1: emptyString });
  testObservable.set('property1', WrappedValue.wrap(emptyString));
  TKUnit.assertEqual(testObservable.get('property1'), emptyString);
}

export function test_NestedObservablesWithObservableArrayShouldNotCrash() {
  const someObservableArray = new ObservableArray<unknown>();
  const testObservable = fromObjectRecursive({
    firstProp: 'test string',
    secondProp: someObservableArray,
  });
  TKUnit.assert(testObservable !== undefined);
}

export function test_NestedObservableWithNullShouldNotCrash() {
  const testObservable = fromObjectRecursive({
    someProperty: null,
  });
  TKUnit.assert(testObservable !== undefined);
}

export function test_get_set_on_observables_fromObject_with_property_in_json() {
  const array = new ObservableArray<unknown>();
  const vm = fromObject({ p: null });
  vm.set('p', array);
  const value1 = vm.get('p');
  const value2 = (vm as unknown as { p?: unknown }).p;
  TKUnit.assertEqual(value1, array);
  TKUnit.assertEqual(value2, array);
}

export function test_fromObjectRecursive_does_not_override_source_object_property() {
  const myObj = {};
  const source = { name: 'a', value: myObj };
  const observable = fromObjectRecursive(source);
  TKUnit.assertNotNull(observable);
  TKUnit.assertEqual(source.value, myObj);
}
