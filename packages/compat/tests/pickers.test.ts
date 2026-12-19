import { afterEach, describe, expect, it } from 'vitest';
import {
  CommandRingReader,
  Opcode,
  WidgetOpcode,
  decodeSlabUtf8,
  getActiveWireRegistry,
  resetWireRegistry,
  syncWireRegistry,
  type DecodedCommand,
  type WireRegistryHandshake,
} from '@ns-experiment/kernel';
import {
  BACKEND_STANDARD,
  Builder,
  DATE_PICKER_WIDGET,
  DatePicker,
  LIST_PICKER_WIDGET,
  ListPicker,
  ObservableArray,
  StackLayout,
  StandardSabRing,
  StandardSabSession,
  TIME_PICKER_WIDGET,
  TimePicker,
  clearElementRegistry,
  createAndroidNativeViewBridge,
  dateProperty,
  dayProperty,
  hasElement,
  hourProperty,
  installNativeViewBridge,
  installStandardSabSession,
  listPickerItemsProperty,
  listPickerSelectedIndexProperty,
  maxDateProperty,
  minDateProperty,
  minuteIntervalProperty,
  minuteProperty,
  monthProperty,
  mountAndroidStandardRoot,
  registerCoreElements,
  timeProperty,
  yearProperty,
  type AndroidHostedViewRuntime,
  type ItemsSource,
  type PropertyChangeData,
} from '../src/index.js';

interface RecordedCmd extends DecodedCommand {
  readonly text?: string;
}

const MOCK_NATIVE_HANDSHAKE: WireRegistryHandshake = {
  version: 1,
  backends: { standard: 1, dynamic: 15 },
  widgets: {
    'standard/Badge': {
      id: 1,
      backendId: 15,
      props: { text: 1, backgroundColor: 2, textColor: 3, cornerRadius: 4, count: 5, tapEnabled: 6 },
    },
    'standard/ListPicker': {
      id: 2,
      backendId: 15,
      props: { itemsJson: 1, selectedIndex: 2, color: 3, wrapSelectorWheel: 4, enabled: 5 },
    },
    'standard/DatePicker': {
      id: 3,
      backendId: 15,
      props: { year: 1, month: 2, day: 3, minDateMs: 4, maxDateMs: 5, enabled: 6 },
    },
    'standard/TimePicker': {
      id: 4,
      backendId: 15,
      props: {
        hour: 1,
        minute: 2,
        minHour: 3,
        minMinute: 4,
        maxHour: 5,
        maxMinute: 6,
        minuteInterval: 7,
        is24HourView: 8,
        enabled: 9,
      },
    },
  },
};

function createMockSabHarness() {
  const ring = StandardSabRing.create({ capacity: 1024, slabCapacity: 16 * 1024 });
  const reader = CommandRingReader.attach(ring.buffer as SharedArrayBuffer);
  const commands: RecordedCmd[] = [];
  let uiListener: {
    onNodeEvent?: (nodeId: number, eventName: string) => void;
    onNodeValueEvent?: (nodeId: number, eventName: string, value: string) => void;
  } | null = null;

  const runtime: AndroidHostedViewRuntime = {
    getHostContext() {
      return { kind: 'MockActivity' };
    },
    registerHostedView() {
      return 1;
    },
    getNativeView(nodeId: number) {
      return { nodeId, kind: `DynamicView#${nodeId}` };
    },
    setUiEventListener(listener: unknown) {
      uiListener = listener as typeof uiListener;
    },
    hasBackend(id: number) {
      return id === BACKEND_STANDARD;
    },
    getRegisteredBackendNames() {
      return ['standard', 'dynamic'];
    },
  };

  const session = new StandardSabSession({
    ring,
    provider: runtime,
    transport: {
      flush() {
        return reader.drain((cmd) => {
          const text = cmd.slabBytes ? decodeSlabUtf8(cmd.slabBytes) : undefined;
          commands.push(text !== undefined ? { ...cmd, text } : { ...cmd });
        });
      },
    },
  });

  installNativeViewBridge(createAndroidNativeViewBridge(runtime));
  installStandardSabSession(session);

  return {
    session,
    runtime,
    commands,
    emitValueEvent(nodeId: number, eventName: string, value: string) {
      uiListener?.onNodeValueEvent?.(nodeId, eventName, value);
    },
  };
}

afterEach(() => {
  installStandardSabSession(null);
  installNativeViewBridge(null);
  resetWireRegistry({ keepSchemas: true });
  clearElementRegistry();
});

describe('Headless ListPicker', () => {
  it('supports plain arrays, clamping, empty items, and selectedValue', () => {
    const picker = new ListPicker();
    expect(picker.selectedIndex).toBe(0);
    expect(picker.selectedValue).toBeUndefined();

    picker.items = ['Apple', 'Banana', 'Cherry'];
    expect(picker.selectedIndex).toBe(0);
    expect(picker.selectedValue).toBe('Apple');

    picker.selectedIndex = 2;
    expect(picker.selectedIndex).toBe(2);
    expect(picker.selectedValue).toBe('Cherry');

    // Out-of-bounds clamping
    picker.selectedIndex = 99;
    expect(picker.selectedIndex).toBe(2);
    picker.selectedIndex = -5;
    expect(picker.selectedIndex).toBe(0);

    // Shrinking items re-coerces selectedIndex
    picker.selectedIndex = 2;
    picker.items = ['OnlyOne'];
    expect(picker.selectedIndex).toBe(0);
    expect(picker.selectedValue).toBe('OnlyOne');

    // Empty items gracefully clears selectedValue
    picker.items = [];
    expect(picker.selectedIndex).toBe(0);
    expect(picker.selectedValue).toBeUndefined();
  });

  it('retains pre-set selectedIndex until items are assigned, then clamps', () => {
    const picker = new ListPicker();
    picker.selectedIndex = 2;
    picker.items = ['A', 'B', 'C', 'D'];
    expect(picker.selectedIndex).toBe(2);
    expect(picker.selectedValue).toBe('C');

    const picker2 = new ListPicker();
    picker2.selectedIndex = 10;
    picker2.items = ['X', 'Y'];
    expect(picker2.selectedIndex).toBe(1);
    expect(picker2.selectedValue).toBe('Y');
  });

  it('supports ObservableArray and custom ItemsSource', () => {
    const obs = new ObservableArray(['Red', 'Green', 'Blue']);
    const picker = new ListPicker();
    picker.items = obs;
    picker.selectedIndex = 2;
    expect(picker.selectedValue).toBe('Blue');

    // Removing tail clamps selectedIndex automatically
    obs.splice(1, 2);
    expect(picker.selectedIndex).toBe(0);
    expect(picker.selectedValue).toBe('Red');

    // Custom ItemsSource with .length + .getItem(i)
    const source: ItemsSource = {
      length: 3,
      getItem(i: number) {
        return `Item#${i}`;
      },
    };
    picker.items = source;
    picker.selectedIndex = 1;
    expect(picker.selectedValue).toBe('Item#1');
  });

  it('exports property descriptors', () => {
    expect(listPickerItemsProperty.name).toBe('items');
    expect(listPickerSelectedIndexProperty.name).toBe('selectedIndex');
    expect(ListPicker.selectedIndexChangeEvent).toBe('selectedIndexChange');
  });
});

describe('Headless DatePicker', () => {
  it('synchronizes year/month/day and date bidirectionally', () => {
    const dp = new DatePicker();

    dp.date = new Date(2026, 4, 15); // May 15, 2026
    expect(dp.year).toBe(2026);
    expect(dp.month).toBe(5);
    expect(dp.day).toBe(15);

    dp.year = 2027;
    dp.month = 11;
    dp.day = 3;
    expect(dp.date.getFullYear()).toBe(2027);
    expect(dp.date.getMonth()).toBe(10); // JS 0-indexed
    expect(dp.date.getDate()).toBe(3);
  });

  it('clamps month (1..12) and handles leap-year day clamping', () => {
    const dp = new DatePicker();
    dp.date = new Date(2025, 0, 31); // Jan 31, 2025
    dp.month = 2; // Feb 2025 -> 28 days
    expect(dp.month).toBe(2);
    expect(dp.day).toBe(28);
    expect(dp.date.getMonth()).toBe(1);
    expect(dp.date.getDate()).toBe(28);

    dp.date = new Date(2024, 0, 31); // Jan 31, 2024 (leap year)
    dp.month = 2; // Feb 2024 -> 29 days
    expect(dp.day).toBe(29);
    expect(dp.date.getDate()).toBe(29);

    dp.month = 99;
    expect(dp.month).toBe(12);
    dp.month = 0;
    expect(dp.month).toBe(1);
  });

  it('clamps date within minDate and maxDate', () => {
    const dp = new DatePicker();
    dp.date = new Date(2025, 5, 15);
    dp.minDate = new Date(2026, 0, 10);
    expect(dp.year).toBe(2026);
    expect(dp.month).toBe(1);
    expect(dp.day).toBe(10);

    dp.maxDate = new Date(2026, 2, 20);
    dp.date = new Date(2030, 6, 1);
    expect(dp.year).toBe(2026);
    expect(dp.month).toBe(3);
    expect(dp.day).toBe(20);
  });

  it('exports property descriptors', () => {
    expect(dateProperty.name).toBe('date');
    expect(yearProperty.name).toBe('year');
    expect(monthProperty.name).toBe('month');
    expect(dayProperty.name).toBe('day');
    expect(minDateProperty.name).toBe('minDate');
    expect(maxDateProperty.name).toBe('maxDate');
  });
});

describe('Headless TimePicker', () => {
  it('synchronizes hour/minute and time bidirectionally', () => {
    const tp = new TimePicker();

    tp.time = new Date(2026, 0, 1, 14, 35);
    expect(tp.hour).toBe(14);
    expect(tp.minute).toBe(35);

    tp.hour = 9;
    tp.minute = 5;
    expect(tp.time.getHours()).toBe(9);
    expect(tp.time.getMinutes()).toBe(5);
  });

  it('enforces min/max bounds and snaps minuteInterval', () => {
    const tp = new TimePicker();
    tp.minuteInterval = 15;
    tp.hour = 10;
    tp.minute = 22;
    expect(tp.minute).toBe(15);

    tp.minute = 23;
    expect(tp.minute).toBe(30);

    tp.minHour = 9;
    tp.minMinute = 30;
    tp.maxHour = 17;
    tp.maxMinute = 0;

    tp.hour = 8;
    tp.minute = 0;
    expect(tp.hour).toBe(9);
    expect(tp.minute).toBe(30);

    tp.hour = 18;
    tp.minute = 45;
    expect(tp.hour).toBe(17);
    expect(tp.minute).toBe(0);

    // Invalid interval < 1 falls back to 1
    tp.minuteInterval = 0;
    expect(tp.minuteInterval).toBe(1);
  });

  it('exports property descriptors', () => {
    expect(hourProperty.name).toBe('hour');
    expect(minuteProperty.name).toBe('minute');
    expect(timeProperty.name).toBe('time');
    expect(minuteIntervalProperty.name).toBe('minuteInterval');
  });
});

describe('Android SAB Dynamic Wire mode (zero static opcodes)', () => {
  it('auto-syncs wire registry and emits CREATE_DYNAMIC + WIDGET_DYNAMIC for all 3 pickers', () => {
    const harness = createMockSabHarness();
    expect(getActiveWireRegistry()).toBeNull();

    const stack = new StackLayout();

    const listPicker = new ListPicker();
    listPicker.items = ['Alpha', 'Beta', 'Gamma'];
    listPicker.selectedIndex = 1;
    listPicker.color = '#112233';
    listPicker.wrapSelectorWheel = false;
    listPicker.isEnabled = false;

    const datePicker = new DatePicker();
    datePicker.date = new Date(2040, 6, 4); // > 2038 to prove 64-bit epoch ms string safety
    datePicker.minDate = new Date(2040, 0, 1);
    datePicker.maxDate = new Date(2045, 11, 31);

    const timePicker = new TimePicker();
    timePicker.hour = 14;
    timePicker.minute = 30;
    timePicker.minHour = 8;
    timePicker.minMinute = 0;
    timePicker.maxHour = 20;
    timePicker.maxMinute = 0;
    timePicker.minuteInterval = 15;
    timePicker.is24HourView = true;

    stack.addChild(listPicker);
    stack.addChild(datePicker);
    stack.addChild(timePicker);

    mountAndroidStandardRoot(stack, harness.runtime);
    harness.session.flush();

    // Auto-synced deterministically without any explicit handshake call
    expect(getActiveWireRegistry()).not.toBeNull();

    const listResolved = LIST_PICKER_WIDGET.resolve();
    const dateResolved = DATE_PICKER_WIDGET.resolve();
    const timeResolved = TIME_PICKER_WIDGET.resolve();

    const createDynamics = harness.commands.filter((c) => c.opcode === Opcode.CREATE_DYNAMIC);
    expect(createDynamics.length).toBe(3);
    expect(createDynamics.map((c) => c.propId)).toEqual([
      listResolved.widgetTypeId,
      dateResolved.widgetTypeId,
      timeResolved.widgetTypeId,
    ]);

    const dynamicProps = harness.commands.filter((c) => c.opcode === WidgetOpcode.DYNAMIC);
    const listItemsCmd = dynamicProps.find(
      (c) => c.nodeId === listPicker._sabNodeId && c.propId === listResolved.propIds.itemsJson,
    );
    expect(listItemsCmd?.text).toBe('["Alpha","Beta","Gamma"]');

    const listIdxCmd = dynamicProps.find(
      (c) => c.nodeId === listPicker._sabNodeId && c.propId === listResolved.propIds.selectedIndex,
    );
    expect(listIdxCmd?.arg0).toBe(1);

    const listColorCmd = dynamicProps.find(
      (c) => c.nodeId === listPicker._sabNodeId && c.propId === listResolved.propIds.color,
    );
    expect(listColorCmd?.arg0).toBe(0xff112233);

    const listWrapCmd = dynamicProps.find(
      (c) =>
        c.nodeId === listPicker._sabNodeId && c.propId === listResolved.propIds.wrapSelectorWheel,
    );
    expect(listWrapCmd?.arg0).toBe(0);

    const listEnabledCmd = dynamicProps.find(
      (c) => c.nodeId === listPicker._sabNodeId && c.propId === listResolved.propIds.enabled,
    );
    expect(listEnabledCmd?.arg0).toBe(0);

    const dateYearCmd = dynamicProps.find(
      (c) => c.nodeId === datePicker._sabNodeId && c.propId === dateResolved.propIds.year,
    );
    const dateMonthCmd = dynamicProps.find(
      (c) => c.nodeId === datePicker._sabNodeId && c.propId === dateResolved.propIds.month,
    );
    const dateDayCmd = dynamicProps.find(
      (c) => c.nodeId === datePicker._sabNodeId && c.propId === dateResolved.propIds.day,
    );
    const dateMinCmd = dynamicProps.find(
      (c) => c.nodeId === datePicker._sabNodeId && c.propId === dateResolved.propIds.minDateMs,
    );
    const dateMaxCmd = dynamicProps.find(
      (c) => c.nodeId === datePicker._sabNodeId && c.propId === dateResolved.propIds.maxDateMs,
    );
    expect(dateYearCmd?.arg0).toBe(2040);
    expect(dateMonthCmd?.arg0).toBe(7); // 1..12 NativeScript month
    expect(dateDayCmd?.arg0).toBe(4);
    expect(dateMinCmd?.text).toBe(String(new Date(2040, 0, 1).getTime()));
    expect(dateMaxCmd?.text).toBe(String(new Date(2045, 11, 31).getTime()));

    const timeHourCmd = dynamicProps.find(
      (c) => c.nodeId === timePicker._sabNodeId && c.propId === timeResolved.propIds.hour,
    );
    const timeMinCmd = dynamicProps.find(
      (c) => c.nodeId === timePicker._sabNodeId && c.propId === timeResolved.propIds.minute,
    );
    const timeIntervalCmd = dynamicProps.find(
      (c) => c.nodeId === timePicker._sabNodeId && c.propId === timeResolved.propIds.minuteInterval,
    );
    const time24Cmd = dynamicProps.find(
      (c) => c.nodeId === timePicker._sabNodeId && c.propId === timeResolved.propIds.is24HourView,
    );
    expect(timeHourCmd?.arg0).toBe(14);
    expect(timeMinCmd?.arg0).toBe(30);
    expect(timeIntervalCmd?.arg0).toBe(15);
    expect(time24Cmd?.arg0).toBe(1);

    // Teardown emits DESTROY_NODE cleanly
    stack._tearDownUI(true);
    harness.session.flush();
    const destroys = harness.commands.filter((c) => c.opcode === Opcode.DESTROY_NODE);
    expect(destroys.length).toBeGreaterThanOrEqual(4);
  });

  it('binds against explicit Kotlin handshake JSON and handles NsUiEventListener callbacks without echo', () => {
    syncWireRegistry(JSON.stringify(MOCK_NATIVE_HANDSHAKE));
    const harness = createMockSabHarness();

    const stack = new StackLayout();
    const lp = new ListPicker();
    const obs = new ObservableArray(['One', 'Two', 'Three']);
    lp.items = obs;
    const dp = new DatePicker();
    dp.date = new Date(2026, 0, 1);
    const tp = new TimePicker();
    tp.hour = 10;
    tp.minute = 0;

    stack.addChild(lp);
    stack.addChild(dp);
    stack.addChild(tp);
    mountAndroidStandardRoot(stack, harness.runtime);
    harness.session.flush();

    // Verify handshake IDs (2, 3, 4) and backendId (15) from native JSON were used
    const creates = harness.commands.filter((c) => c.opcode === Opcode.CREATE_DYNAMIC);
    expect(creates.map((c) => [c.propId, c.arg0])).toEqual([
      [2, 15],
      [3, 15],
      [4, 15],
    ]);

    // ObservableArray live push emits fresh itemsJson dynamically
    harness.commands.length = 0;
    obs.push('Four');
    harness.session.flush();
    expect(harness.commands.some((c) => c.opcode === WidgetOpcode.DYNAMIC && c.text === '["One","Two","Three","Four"]')).toBe(true);

    // Clear ring log, then simulate native NsUiEventListener callbacks -> ZERO SAB echo back!
    harness.commands.length = 0;

    const listEvents: PropertyChangeData[] = [];
    lp.on(ListPicker.selectedIndexChangeEvent, (args) => listEvents.push(args as PropertyChangeData));
    harness.emitValueEvent(lp._sabNodeId, 'selectedIndexChange', '3');
    expect(lp.selectedIndex).toBe(3);
    expect(lp.selectedValue).toBe('Four');
    expect(listEvents.length).toBe(1);
    expect(listEvents[0]?.value).toBe(3);

    const dateEvents: PropertyChangeData[] = [];
    dp.on(DatePicker.dateChangeEvent, (args) => dateEvents.push(args as PropertyChangeData));
    harness.emitValueEvent(dp._sabNodeId, 'dateChange', '2028-9-21');
    expect(dp.year).toBe(2028);
    expect(dp.month).toBe(9);
    expect(dp.day).toBe(21);
    expect(dp.date.getFullYear()).toBe(2028);
    expect(dp.date.getMonth()).toBe(8);
    expect(dp.date.getDate()).toBe(21);
    expect(dateEvents.length).toBe(1);

    const timeEvents: PropertyChangeData[] = [];
    tp.on(TimePicker.timeChangeEvent, (args) => timeEvents.push(args as PropertyChangeData));
    harness.emitValueEvent(tp._sabNodeId, 'timeChange', '16:45');
    expect(tp.hour).toBe(16);
    expect(tp.minute).toBe(45);
    expect(tp.time.getHours()).toBe(16);
    expect(tp.time.getMinutes()).toBe(45);
    expect(timeEvents.length).toBe(1);

    // Native -> JS events must NOT loop back any SAB commands
    harness.session.flush();
    expect(harness.commands.length).toBe(0);
  });
});

describe('XML Builder & core element registry integration', () => {
  it('resolves <ListPicker>, <DatePicker>, and <TimePicker> via Builder.parse', () => {
    const root = Builder.parse(`
      <StackLayout>
        <ListPicker selectedIndex="1" wrapSelectorWheel="false" isEnabled="true" />
        <DatePicker year="2026" month="7" day="4" minDate="2020-01-01" maxDate="2030-12-31" />
        <TimePicker hour="14" minute="30" minHour="8" maxHour="18" minuteInterval="15" is24HourView="true" />
      </StackLayout>
    `) as StackLayout;

    expect(root.getChildrenCount()).toBe(3);

    const lp = root.getChildAt(0);
    expect(lp).toBeInstanceOf(ListPicker);
    expect((lp as ListPicker).selectedIndex).toBe(1);
    expect((lp as ListPicker).wrapSelectorWheel).toBe(false);

    const dp = root.getChildAt(1);
    expect(dp).toBeInstanceOf(DatePicker);
    expect((dp as DatePicker).year).toBe(2026);
    expect((dp as DatePicker).month).toBe(7);
    expect((dp as DatePicker).day).toBe(4);
    expect((dp as DatePicker).minDate?.getFullYear()).toBe(2020);
    expect((dp as DatePicker).maxDate?.getFullYear()).toBe(2030);

    const tp = root.getChildAt(2);
    expect(tp).toBeInstanceOf(TimePicker);
    expect((tp as TimePicker).hour).toBe(14);
    expect((tp as TimePicker).minute).toBe(30);
    expect((tp as TimePicker).minHour).toBe(8);
    expect((tp as TimePicker).maxHour).toBe(18);
    expect((tp as TimePicker).minuteInterval).toBe(15);
    expect((tp as TimePicker).is24HourView).toBe(true);
  });

  it('registers ListPicker, DatePicker, and TimePicker in registerCoreElements()', () => {
    registerCoreElements();
    expect(hasElement('ListPicker')).toBe(true);
    expect(hasElement('DatePicker')).toBe(true);
    expect(hasElement('TimePicker')).toBe(true);
  });
});
