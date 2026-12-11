import * as TKUnit from '../tk-unit';
import { createKernel } from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  CompatWidgetOpcode,
  View,
  clearElementRegistry,
  createElement,
  getElementRegistration,
  hasElement,
  registerElement,
} from '@ns-experiment/compat';

export function setUp() {
  clearElementRegistry();
}

export function tearDown() {
  clearElementRegistry();
}

export function test_registerElement_and_createElement_inside_Mason_tree() {
  class MapPluginView extends View {
    zoom = 12;
  }

  const reg = registerElement('MapView', () => MapPluginView);
  TKUnit.assertEqual(reg.widgetOpcode, CompatWidgetOpcode.PLUGIN_MIN);
  TKUnit.assertTrue(hasElement('mapview'));
  TKUnit.assertEqual(getElementRegistration('MAPVIEW')?.widgetOpcode, 0xa3);

  const kernel = createKernel({ layout: createMasonLayoutEngine() });
  const root = new View();
  root.width = 400;
  root.height = 300;
  root.flexDirection = 'row';

  const map = createElement<MapPluginView>('MapView');
  map.flexGrow = 1;
  map.height = 300;
  root.addChild(map);

  root.mount(kernel);
  root.layout(0, 0, 400, 300);

  TKUnit.assertTrue(map instanceof MapPluginView);
  TKUnit.assertEqual(map.zoom, 12);
  TKUnit.assertDeepEqual(map.getActualSize(), { width: 400, height: 300 });

  root.unmount();
  kernel.destroy();
}

export function test_registerElement_duplicate_and_override() {
  class FirstWidget extends View {}
  class SecondWidget extends View {}

  const r1 = registerElement('CustomCard', () => FirstWidget);
  TKUnit.assertThrows(() => {
    registerElement('customcard', () => SecondWidget);
  });

  const r2 = registerElement('customcard', () => SecondWidget, { overrides: true });
  TKUnit.assertEqual(r2.widgetOpcode, r1.widgetOpcode);
  TKUnit.assertTrue(createElement('CustomCard') instanceof SecondWidget);
}
