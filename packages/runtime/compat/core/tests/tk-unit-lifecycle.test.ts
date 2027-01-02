import * as TKUnit from '@ns-experiment/test-harness/tk-unit';
import { createKernel } from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  Observable,
  Property,
  View,
  clearElementRegistry,
  createElement,
  registerElement,
} from '../src/index.js';

const legacyCompatTests = {
  tearDown(): void {
    clearElementRegistry();
  },

  test_observable_legacy_property_change(): void {
    const model = new Observable();
    let fired = 0;
    model.addEventListener(Observable.propertyChangeEvent, (args) => {
      fired++;
      TKUnit.assertEqual(args.eventName, 'propertyChange');
      TKUnit.assertEqual(args.object, model);
    });

    model.set('counter', 42);
    TKUnit.assertEqual(model.get('counter'), 42);
    TKUnit.assertEqual(fired, 1);
  },

  test_view_legacy_lifecycle_and_property_set_native(): void {
    const events: string[] = [];
    const labelProp = new Property<LegacyLabel, string>({
      name: 'text',
      defaultValue: '',
    });

    class LegacyLabel extends View {
      declare text: string;

      override createNativeView(): unknown {
        events.push('create');
        return { kind: 'UILabel' };
      }

      override initNativeView(): void {
        events.push('init');
      }

      override disposeNativeView(): void {
        events.push('dispose');
        super.disposeNativeView();
      }

      [labelProp.setNative](value: string): void {
        events.push(`text:${value}`);
      }
    }
    labelProp.register(LegacyLabel);

    registerElement('LegacyLabel', () => LegacyLabel);
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const container = new View();
    container.width = 240;
    container.height = 120;

    const label = createElement<LegacyLabel>('LegacyLabel');
    label.width = 120;
    label.height = 32;
    label.text = 'Legacy TKUnit';
    container.addChild(label);

    container.mount(kernel);
    container.layout(0, 0, 240, 120);

    TKUnit.assertTrue(label.isLoaded);
    TKUnit.assertEqual(label.getMeasuredWidth(), 120);
    TKUnit.assertEqual(label.getMeasuredHeight(), 32);
    TKUnit.assertArrayMatches(events, ['create', 'init', 'text:Legacy TKUnit']);

    container.unmount();
    TKUnit.assertFalse(label.isLoaded);
    TKUnit.assertArrayMatches(events, ['create', 'init', 'text:Legacy TKUnit', 'dispose']);
    kernel.destroy();
  },
};

TKUnit.registerLegacyTestSuite('legacy compat TKUnit lifecycle', legacyCompatTests);
