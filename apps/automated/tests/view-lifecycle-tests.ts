import * as TKUnit from '../tk-unit';
import { createKernel } from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import { Property, View } from '@ns-experiment/compat';

const labelTextProperty = new Property<TestLabelView, string>({
  name: 'text',
  defaultValue: '',
});

class TestLabelView extends View {
  declare text: string;
  readonly lifecycle: string[] = [];

  override createNativeView(): unknown {
    this.lifecycle.push('createNativeView');
    return { kind: 'TestNativeLabel' };
  }

  override initNativeView(): void {
    this.lifecycle.push('initNativeView');
  }

  override onLoaded(): void {
    this.lifecycle.push('onLoaded');
    super.onLoaded();
  }

  override onUnloaded(): void {
    this.lifecycle.push('onUnloaded');
    super.onUnloaded();
  }

  override disposeNativeView(): void {
    this.lifecycle.push('disposeNativeView');
    super.disposeNativeView();
  }

  [labelTextProperty.setNative](value: string): void {
    this.lifecycle.push(`setNative:text=${value}`);
  }
}
labelTextProperty.register(TestLabelView);

export function test_View_mount_layout_and_unmount_lifecycle() {
  const kernel = createKernel({ layout: createMasonLayoutEngine() });

  const root = new View();
  root.width = 320;
  root.height = 160;
  root.flexDirection = 'column';
  root.padding = 10;
  root.gap = 8;

  const header = new TestLabelView();
  header.height = 40;
  header.text = 'Hello Legacy View';

  const body = new View();
  body.flexGrow = 1;

  root.addChild(header);
  root.addChild(body);

  TKUnit.assertEqual(header.lifecycle.length, 0);

  root.mount(kernel);
  TKUnit.assertTrue(header.isLoaded);
  TKUnit.assertArrayMatches(header.lifecycle, [
    'createNativeView',
    'initNativeView',
    'setNative:text=Hello Legacy View',
    'onLoaded',
  ]);

  root.layout(0, 0, 320, 160);
  TKUnit.assertEqual(root.getMeasuredWidth(), 320);
  TKUnit.assertEqual(root.getMeasuredHeight(), 160);
  TKUnit.assertDeepEqual(header.getLocationInWindow(), { x: 10, y: 10 });
  TKUnit.assertDeepEqual(header.getActualSize(), { width: 300, height: 40 });
  TKUnit.assertDeepEqual(body.getLocationInWindow(), { x: 10, y: 58 });
  TKUnit.assertDeepEqual(body.getActualSize(), { width: 300, height: 92 });

  root.unmount();
  kernel.flush();
  TKUnit.assertFalse(header.isLoaded);
  TKUnit.assertArrayMatches(header.lifecycle.slice(-2), ['onUnloaded', 'disposeNativeView']);

  kernel.destroy();
}
