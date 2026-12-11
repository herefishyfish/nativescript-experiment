import * as TKUnit from '../tk-unit';
import {
  Observable,
  WrappedValue,
  fromObject,
  fromObjectRecursive,
  type PropertyChangeData,
} from '@ns-experiment/compat';

export function test_Observable_Constructor() {
  const person = fromObject({
    Name: 'John',
    Age: 34,
    Married: true,
  });
  TKUnit.assertEqual(person.get('Name'), 'John');
  TKUnit.assertEqual(person.get('Age'), 34);
  TKUnit.assertEqual(person.get('Married'), true);
}

export function test_Observable_Members() {
  const obj = new Observable();
  TKUnit.assertNotUndefined(obj.addEventListener);
  TKUnit.assertNotUndefined(obj.get);
  TKUnit.assertNotUndefined(obj.hasListeners);
  TKUnit.assertNotUndefined(obj.notify);
  TKUnit.assertNotUndefined(obj.off);
  TKUnit.assertNotUndefined(obj.on);
  TKUnit.assertNotUndefined(obj.once);
  TKUnit.assertNotUndefined(obj.removeEventListener);
  TKUnit.assertNotUndefined(obj.set);
}

export function test_Observable_UpdateAnotherPropertyWithinChangedCallback() {
  const obj = new Observable();
  obj.addEventListener(Observable.propertyChangeEvent, (data) => {
    const pcd = data as PropertyChangeData;
    if (pcd.propertyName === 'name') {
      obj.set('test', 'Changed test');
    }
  });

  obj.set('name', 'Initial name');
  obj.set('test', 'Initial test');
  TKUnit.assertEqual(obj.get('name'), 'Initial name');
  TKUnit.assertEqual(obj.get('test'), 'Initial test');

  obj.set('name', 'Changed name');
  TKUnit.assertEqual(obj.get('name'), 'Changed name');
  TKUnit.assertEqual(obj.get('test'), 'Changed test');
}

export function test_Observable_WrappedValue_and_fromObjectRecursive() {
  const obj = new Observable();
  let changes = 0;
  obj.on(Observable.propertyChangeEvent, () => {
    changes++;
  });
  obj.set('x', 1);
  obj.set('x', 1); // same value ignored
  obj.set('x', WrappedValue.wrap(1)); // forces notification
  TKUnit.assertEqual(changes, 2);

  const nested = fromObjectRecursive({ user: { profile: { name: 'Ada' } } });
  const user = nested.get('user') as Observable;
  const profile = user.get('profile') as Observable;
  TKUnit.assertEqual(profile.get('name'), 'Ada');
}
