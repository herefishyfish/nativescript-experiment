/**
 * Live Android E2E verification of the zero-opcode Dynamic Wire Registry pipeline:
 *   1-call boot handshake (`NsAndroidRuntime.getWireRegistryJson()` -> `syncWireRegistry()`)
 *   -> `standard/Badge` (`NS_DYNAMIC_WIRE_VERIFY: PASS`)
 *   -> `standard/ListPicker`, `standard/DatePicker`, `standard/TimePicker` (`NS_PICKERS_VERIFY: PASS`)
 *   -> `@ns-experiment/widget-collection-view` (`ns/CollectionView`) multi-template 2-col grid +
 *      full-width header + incremental `batchPatches` + `itemTap` + `scrollToIndex`
 *      (`NS_COLLECTION_VIEW_VERIFY: PASS`)
 */
import {
  DATE_PICKER_WIDGET,
  DatePicker,
  LIST_PICKER_WIDGET,
  ListPicker,
  TIME_PICKER_WIDGET,
  TimePicker,
} from '@ns-experiment/compat';
import {
  LayoutBackendId,
  WidgetOpcode,
  createKernel,
  defineNativeWidget,
  syncWireRegistry,
  type NativeKernelAddon,
} from '@ns-experiment/kernel';
import {
  CollectionViewController,
  CollectionViewWidget,
  cvBadge,
  cvCol,
  cvRow,
  cvText,
  defineCollectionTemplate,
  dispatchCollectionViewEvent,
  type CollectionItemTapEvent,
} from '@ns-experiment/widget-collection-view';

declare const android: any;
declare const androidx: any;
declare const java: any;
declare const org: any;

const TAG_BADGE = 'NS_DYNAMIC_WIRE_VERIFY';
const TAG_PICKERS = 'NS_PICKERS_VERIFY';
const TAG_COLLECTION = 'NS_COLLECTION_VIEW_VERIFY';
const EXPECTED_TEXT = 'Dynamic SPI (3)';

const StandardBadge = defineNativeWidget('standard/Badge', {
  props: {
    text: 'str',
    backgroundColor: 'color',
    textColor: 'color',
    cornerRadius: 'f32',
    count: 'i32',
    tapEnabled: 'i32',
  },
  events: ['tap'],
});

interface DemoCollectionItem {
  readonly _template: 'header' | 'card';
  readonly title: string;
  readonly subtitle?: string;
  readonly badge: string;
}

export interface DynamicWireVerifyRuntime {
  installNapiBindings(): boolean;
  getWireRegistryJson(): string;
  getNativeView(nodeId: number): any;
  setUiEventListener(listener: unknown): void;
  getDensity(): number;
  afterNextFrame(done: unknown): void;
}

function readDisplayedValues(picker: any): string[] {
  const arr = picker.getDisplayedValues();
  if (arr == null) return [];
  const len = Number(arr.length);
  const out: string[] = [];
  for (let i = 0; i < len; i++) {
    out.push(String(arr[i]));
  }
  return out;
}

function readTimePickerHour(picker: any): number {
  return typeof picker.getHour === 'function'
    ? Number(picker.getHour())
    : Number(picker.getCurrentHour());
}

function readTimePickerMinute(picker: any): number {
  return typeof picker.getMinute === 'function'
    ? Number(picker.getMinute())
    : Number(picker.getCurrentMinute());
}

export function runDynamicWireVerify(
  runtime: DynamicWireVerifyRuntime,
  hostViewGroup: any,
  onComplete?: () => void,
): void {
  const logBadge = (msg: string) => android.util.Log.i(TAG_BADGE, msg);
  const logPickers = (msg: string) => android.util.Log.i(TAG_PICKERS, msg);
  const logCollection = (msg: string) => android.util.Log.i(TAG_COLLECTION, msg);

  const badgeFailures: string[] = [];
  const checkBadge = (name: string, cond: boolean, detail?: string) => {
    if (!cond) {
      badgeFailures.push(detail ? `${name}: ${detail}` : name);
    }
  };

  try {
    // 1. Activate native N-API v8 SAB kernel bridge (1 N-API + 1 JNI executeBatch)
    const napiInstalled = Boolean(runtime.installNapiBindings());
    const nativeAddon = (
      globalThis as unknown as { __nsExperimentNativeKernel?: NativeKernelAddon }
    ).__nsExperimentNativeKernel;
    checkBadge('napi.installed', napiInstalled, `installNapiBindings=${napiInstalled}`);
    checkBadge(
      'napi.globalAddon',
      nativeAddon != null,
      'globalThis.__nsExperimentNativeKernel missing',
    );

    // 2. 1-call boot handshake from Kotlin NsAndroidRuntime.getWireRegistryJson()
    const rawJson = String(runtime.getWireRegistryJson() ?? '');
    checkBadge(
      'handshake.nonEmpty',
      rawJson.length > 0,
      'getWireRegistryJson() returned empty string',
    );
    const handshake = syncWireRegistry(rawJson);
    const resolved = StandardBadge.resolve();

    checkBadge('badge.widgetTypeId', resolved.widgetTypeId >= 1, `id=${resolved.widgetTypeId}`);
    checkBadge('badge.backendId', resolved.backendId >= 1, `backendId=${resolved.backendId}`);
    const propNames = [
      'text',
      'backgroundColor',
      'textColor',
      'cornerRadius',
      'count',
      'tapEnabled',
    ] as const;
    for (const propName of propNames) {
      const pid = resolved.propIds[propName];
      checkBadge(
        `badge.prop.${propName}`,
        Number.isInteger(pid) && pid >= 1,
        `pid=${String(pid)}`,
      );
    }
    const uniquePropIds = new Set(propNames.map((p) => resolved.propIds[p]));
    checkBadge(
      'badge.propIdsUnique',
      uniquePropIds.size === propNames.length,
      `unique=${uniquePropIds.size}`,
    );

    if (!nativeAddon) {
      logBadge(`FAIL ${JSON.stringify({ failures: badgeFailures })}`);
      logPickers('FAIL nativeAddon missing');
      logCollection('FAIL nativeAddon missing');
      return;
    }

    // 3. Disjoint SAB kernel for all Wave 12/13 zero-opcode Dynamic Wire Registry checks
    const kernel = createKernel({
      nativeAddon,
      useNativeUiBackend: false,
      initialNodeId: 10000,
    });
    checkBadge('kernel.backendIsNapi', kernel.backend.kind === 'napi', `kind=${kernel.backend.kind}`);

    // Install ONE unified NsUiEventListener routing both standard/Badge tap and ns/CollectionView value events
    let tapEventReceived = '';
    let tapEventNodeId = 0;
    runtime.setUiEventListener(
      new org.nativescript.experiment.NsUiEventListener({
        onNodeEvent(nodeId: number, eventName: string) {
          tapEventNodeId = Number(nodeId);
          tapEventReceived = String(eventName);
        },
        onNodeValueEvent(nodeId: number, eventName: string, value: string) {
          dispatchCollectionViewEvent(Number(nodeId), String(eventName), String(value ?? ''));
        },
      }),
    );

    /* ============================================================================
     * Part A: standard/Badge (Wave 12 baseline check)
     * ============================================================================ */
    const containerId = kernel.createNode(WidgetOpcode.VIEW, LayoutBackendId.STANDARD);
    const badgeId = kernel.allocateNodeId();
    const createdBadgeId = StandardBadge.create(kernel, badgeId);
    checkBadge(
      'badge.createReturnedId',
      createdBadgeId === badgeId,
      `got=${createdBadgeId} expected=${badgeId}`,
    );

    StandardBadge.set(kernel, badgeId, 'text', EXPECTED_TEXT);
    StandardBadge.set(kernel, badgeId, 'backgroundColor', '#10b981');
    StandardBadge.set(kernel, badgeId, 'textColor', '#ffffff');
    StandardBadge.set(kernel, badgeId, 'cornerRadius', 12);
    StandardBadge.set(kernel, badgeId, 'count', 3);
    StandardBadge.set(kernel, badgeId, 'tapEnabled', 1);
    kernel.appendChild(containerId, badgeId);

    const flushedCount = kernel.flush();
    checkBadge('kernel.flushedCount', flushedCount >= 9, `flushed=${flushedCount}`);

    const containerView = runtime.getNativeView(Number(containerId));
    const badgeView = runtime.getNativeView(Number(badgeId));
    checkBadge('views.containerExists', containerView != null, 'containerView is null');
    checkBadge('views.badgeExists', badgeView != null, 'badgeView is null');

    let badgeClassName = '';
    let actualText = '';

    if (badgeView != null) {
      badgeClassName = String(badgeView.getClass().getName());
      checkBadge(
        'badge.isTextView',
        badgeView instanceof android.widget.TextView,
        `class=${badgeClassName}`,
      );
      actualText = String(badgeView.getText());
      checkBadge('badge.text', actualText === EXPECTED_TEXT, `got=${JSON.stringify(actualText)}`);
      checkBadge(
        'badge.parentAttached',
        badgeView.getParent() === containerView,
        'badge parent != containerView',
      );
      checkBadge('badge.clickable', Boolean(badgeView.isClickable()), 'isClickable=false');
      const actualTextColor = Number(badgeView.getCurrentTextColor());
      checkBadge(
        'badge.textColor',
        actualTextColor === (0xffffffff | 0),
        `color=0x${(actualTextColor >>> 0).toString(16)}`,
      );
      checkBadge(
        'badge.pillBackground',
        badgeView.getBackground() instanceof android.graphics.drawable.GradientDrawable,
        `bg=${String(badgeView.getBackground()?.getClass?.()?.getName?.())}`,
      );

      badgeView.performClick();
      checkBadge(
        'badge.tapEvent',
        tapEventNodeId === Number(badgeId) && tapEventReceived === 'tap',
        `nodeId=${tapEventNodeId} event=${tapEventReceived}`,
      );
    }

    const d = runtime.getDensity() || 1;
    if (containerView != null && hostViewGroup != null) {
      const lp = new org.nativescript.experiment.NsLegacyLayoutParams(
        android.view.ViewGroup.LayoutParams.WRAP_CONTENT,
        android.view.ViewGroup.LayoutParams.WRAP_CONTENT,
      );
      lp.topMargin = Math.round(6 * d);
      containerView.setLayoutParams(lp);
      hostViewGroup.addView(containerView);
      containerView.requestLayout();
      hostViewGroup.requestLayout();
    }

    /* ============================================================================
     * Part B: Zero-opcode Pickers (standard/ListPicker, DatePicker, TimePicker)
     * ============================================================================ */
    const pickerFailures: string[] = [];
    const checkPicker = (name: string, cond: boolean, detail?: string) => {
      if (!cond) {
        pickerFailures.push(detail ? `${name}: ${detail}` : name);
      }
    };

    let listPickerView: any = null;
    let datePickerView: any = null;
    let timePickerView: any = null;
    let pickerIds = { list: 0, date: 0, time: 0 };

    try {
      const resolvedList = LIST_PICKER_WIDGET.resolve();
      const resolvedDate = DATE_PICKER_WIDGET.resolve();
      const resolvedTime = TIME_PICKER_WIDGET.resolve();
      pickerIds = {
        list: resolvedList.widgetTypeId,
        date: resolvedDate.widgetTypeId,
        time: resolvedTime.widgetTypeId,
      };
      checkPicker('list.widgetTypeId', resolvedList.widgetTypeId >= 1, `id=${resolvedList.widgetTypeId}`);
      checkPicker('date.widgetTypeId', resolvedDate.widgetTypeId >= 1, `id=${resolvedDate.widgetTypeId}`);
      checkPicker('time.widgetTypeId', resolvedTime.widgetTypeId >= 1, `id=${resolvedTime.widgetTypeId}`);
      checkPicker(
        'pickers.uniqueWidgetTypeIds',
        new Set([
          resolvedList.widgetTypeId,
          resolvedDate.widgetTypeId,
          resolvedTime.widgetTypeId,
        ]).size === 3,
        JSON.stringify(pickerIds),
      );

      // Verify compat TS picker classes & clamping on Android V8
      const tsList = new ListPicker();
      tsList.items = ['Alpha', 'Beta', 'Gamma', 'Delta'];
      tsList.selectedIndex = 2;
      checkPicker('ts.listPicker.selectedValue', tsList.selectedValue === 'Gamma', String(tsList.selectedValue));

      const tsDate = new DatePicker();
      tsDate.year = 2026;
      tsDate.month = 6;
      tsDate.day = 15;
      checkPicker(
        'ts.datePicker.sync',
        tsDate.date.getFullYear() === 2026 &&
          tsDate.date.getMonth() === 5 &&
          tsDate.date.getDate() === 15,
        tsDate.date.toISOString(),
      );

      const tsTime = new TimePicker();
      tsTime.minuteInterval = 15;
      tsTime.hour = 14;
      tsTime.minute = 29;
      checkPicker(
        'ts.timePicker.snap',
        tsTime.hour === 14 && tsTime.minute === 30,
        `${tsTime.hour}:${tsTime.minute}`,
      );

      // Mount all 3 pickers via Dynamic Wire Registry in ONE SAB batch
      const listId = LIST_PICKER_WIDGET.create(kernel);
      LIST_PICKER_WIDGET.set(kernel, listId, 'itemsJson', JSON.stringify(['Alpha', 'Beta', 'Gamma', 'Delta']));
      LIST_PICKER_WIDGET.set(kernel, listId, 'selectedIndex', 2);
      LIST_PICKER_WIDGET.set(kernel, listId, 'color', 0xfff8fafc | 0);
      LIST_PICKER_WIDGET.set(kernel, listId, 'wrapSelectorWheel', 0);
      LIST_PICKER_WIDGET.set(kernel, listId, 'enabled', 1);

      const dateId = DATE_PICKER_WIDGET.create(kernel);
      DATE_PICKER_WIDGET.set(kernel, dateId, 'year', 2026);
      DATE_PICKER_WIDGET.set(kernel, dateId, 'month', 6);
      DATE_PICKER_WIDGET.set(kernel, dateId, 'day', 15);
      DATE_PICKER_WIDGET.set(kernel, dateId, 'minDateMs', String(new Date(2020, 0, 1).getTime()));
      DATE_PICKER_WIDGET.set(kernel, dateId, 'maxDateMs', String(new Date(2030, 11, 31).getTime()));
      DATE_PICKER_WIDGET.set(kernel, dateId, 'enabled', 1);

      const timeId = TIME_PICKER_WIDGET.create(kernel);
      TIME_PICKER_WIDGET.set(kernel, timeId, 'is24HourView', 1);
      TIME_PICKER_WIDGET.set(kernel, timeId, 'minuteInterval', 15);
      TIME_PICKER_WIDGET.set(kernel, timeId, 'hour', 14);
      TIME_PICKER_WIDGET.set(kernel, timeId, 'minute', 30);
      TIME_PICKER_WIDGET.set(kernel, timeId, 'enabled', 1);

      const pickerFlushed1 = kernel.flush();
      checkPicker('pickers.initialFlush', pickerFlushed1 >= 15, `flushed=${pickerFlushed1}`);

      listPickerView = runtime.getNativeView(Number(listId));
      datePickerView = runtime.getNativeView(Number(dateId));
      timePickerView = runtime.getNativeView(Number(timeId));

      checkPicker(
        'list.isNumberPicker',
        listPickerView instanceof android.widget.NumberPicker,
        String(listPickerView?.getClass?.()?.getName?.()),
      );
      checkPicker(
        'date.isDatePicker',
        datePickerView instanceof android.widget.DatePicker,
        String(datePickerView?.getClass?.()?.getName?.()),
      );
      checkPicker(
        'time.isTimePicker',
        timePickerView instanceof android.widget.TimePicker,
        String(timePickerView?.getClass?.()?.getName?.()),
      );

      if (listPickerView != null) {
        const displayed = readDisplayedValues(listPickerView);
        checkPicker('list.minValue', Number(listPickerView.getMinValue()) === 0, String(listPickerView.getMinValue()));
        checkPicker('list.maxValue', Number(listPickerView.getMaxValue()) === 3, String(listPickerView.getMaxValue()));
        checkPicker('list.value', Number(listPickerView.getValue()) === 2, String(listPickerView.getValue()));
        checkPicker(
          'list.displayedValues',
          displayed.join(',') === 'Alpha,Beta,Gamma,Delta',
          JSON.stringify(displayed),
        );
        checkPicker(
          'list.wrapFalse',
          Boolean(listPickerView.getWrapSelectorWheel()) === false,
          String(listPickerView.getWrapSelectorWheel()),
        );
      }

      if (datePickerView != null) {
        checkPicker('date.year', Number(datePickerView.getYear()) === 2026, String(datePickerView.getYear()));
        checkPicker('date.month0', Number(datePickerView.getMonth()) === 5, String(datePickerView.getMonth()));
        checkPicker(
          'date.day',
          Number(datePickerView.getDayOfMonth()) === 15,
          String(datePickerView.getDayOfMonth()),
        );
      }

      if (timePickerView != null) {
        checkPicker('time.hour', readTimePickerHour(timePickerView) === 14, String(readTimePickerHour(timePickerView)));
        checkPicker(
          'time.minute',
          readTimePickerMinute(timePickerView) === 30,
          String(readTimePickerMinute(timePickerView)),
        );
        checkPicker(
          'time.is24Hour',
          Boolean(timePickerView.is24HourView()) === true,
          String(timePickerView.is24HourView()),
        );
      }

      // Live update pass: resize ListPicker items, update DatePicker, snap TimePicker minuteInterval
      LIST_PICKER_WIDGET.set(kernel, listId, 'itemsJson', JSON.stringify(['One', 'Two', 'Three']));
      LIST_PICKER_WIDGET.set(kernel, listId, 'selectedIndex', 1);
      DATE_PICKER_WIDGET.set(kernel, dateId, 'year', 2027);
      DATE_PICKER_WIDGET.set(kernel, dateId, 'month', 2);
      DATE_PICKER_WIDGET.set(kernel, dateId, 'day', 28);
      TIME_PICKER_WIDGET.set(kernel, timeId, 'hour', 9);
      TIME_PICKER_WIDGET.set(kernel, timeId, 'minute', 44); // snaps to 45 with minuteInterval=15
      kernel.flush();

      if (listPickerView != null) {
        const displayed2 = readDisplayedValues(listPickerView);
        checkPicker('list.updatedMax', Number(listPickerView.getMaxValue()) === 2, String(listPickerView.getMaxValue()));
        checkPicker('list.updatedVal', Number(listPickerView.getValue()) === 1, String(listPickerView.getValue()));
        checkPicker('list.updatedItems', displayed2.join(',') === 'One,Two,Three', JSON.stringify(displayed2));
      }
      if (datePickerView != null) {
        checkPicker('date.updatedYear', Number(datePickerView.getYear()) === 2027, String(datePickerView.getYear()));
        checkPicker('date.updatedMonth0', Number(datePickerView.getMonth()) === 1, String(datePickerView.getMonth()));
        checkPicker(
          'date.updatedDay',
          Number(datePickerView.getDayOfMonth()) === 28,
          String(datePickerView.getDayOfMonth()),
        );
      }
      if (timePickerView != null) {
        checkPicker('time.updatedHour', readTimePickerHour(timePickerView) === 9, String(readTimePickerHour(timePickerView)));
        checkPicker(
          'time.updatedMinuteSnap',
          readTimePickerMinute(timePickerView) === 45,
          String(readTimePickerMinute(timePickerView)),
        );
      }

      // Attach live native pickers into hostViewGroup so layout & measure execute on device
      if (hostViewGroup != null) {
        for (const pv of [listPickerView, datePickerView, timePickerView]) {
          if (pv != null) {
            const lp = new org.nativescript.experiment.NsLegacyLayoutParams(
              android.view.ViewGroup.LayoutParams.WRAP_CONTENT,
              android.view.ViewGroup.LayoutParams.WRAP_CONTENT,
            );
            lp.topMargin = Math.round(6 * d);
            pv.setLayoutParams(lp);
            hostViewGroup.addView(pv);
          }
        }
        hostViewGroup.requestLayout();
      }
    } catch (err) {
      const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
      pickerFailures.push(`exception: ${msg}`);
    }

    /* ============================================================================
     * Part C: Zero-opcode @ns-experiment/widget-collection-view (ns/CollectionView)
     * ============================================================================ */
    const cvFailures: string[] = [];
    const checkCv = (name: string, cond: boolean, detail?: string) => {
      if (!cond) {
        cvFailures.push(detail ? `${name}: ${detail}` : name);
      }
    };

    let cvController: CollectionViewController<DemoCollectionItem> | null = null;
    let rvView: any = null;
    let cvWidgetTypeId = 0;
    let cvSpanCount = 0;
    let cvHeaderSpan = 0;
    let cvCardSpan = 0;
    let tappedEvent: CollectionItemTapEvent<DemoCollectionItem> | null = null;

    try {
      const resolvedCv = CollectionViewWidget.resolve();
      cvWidgetTypeId = resolvedCv.widgetTypeId;
      checkCv('cv.widgetTypeId', resolvedCv.widgetTypeId >= 1, `id=${resolvedCv.widgetTypeId}`);
      checkCv('cv.backendId', resolvedCv.backendId >= 1, `backendId=${resolvedCv.backendId}`);
      checkCv(
        'cv.prop.templatesJson',
        resolvedCv.propIds.templatesJson >= 1,
        String(resolvedCv.propIds.templatesJson),
      );
      checkCv(
        'cv.prop.patchItemsJson',
        resolvedCv.propIds.patchItemsJson >= 1,
        String(resolvedCv.propIds.patchItemsJson),
      );
      checkCv(
        'cv.prop.scrollToIndex',
        resolvedCv.propIds.scrollToIndex >= 1,
        String(resolvedCv.propIds.scrollToIndex),
      );

      const headerTemplate = defineCollectionTemplate(
        'header',
        cvRow(
          {
            padding: [6, 10],
            bgColor: '#1e293b',
            cornerRadius: 6,
            alignItems: 'center',
            gap: 8,
          },
          cvText({
            bind: 'title',
            fontSize: 13,
            bold: true,
            color: '#f8fafc',
            weight: 1,
            maxLines: 1,
          }),
          cvBadge({
            bind: 'badge',
            fontSize: 10,
            bold: true,
            color: '#ffffff',
            bgColor: '#2563eb',
            cornerRadius: 8,
            padding: [2, 8],
          }),
        ),
        { spanSize: 'full', height: 36 },
      );

      const cardTemplate = defineCollectionTemplate(
        'card',
        cvCol(
          {
            padding: 8,
            bgColor: '#334155',
            cornerRadius: 8,
            gap: 4,
          },
          cvRow(
            { alignItems: 'center', gap: 6 },
            cvText({
              bind: 'title',
              fontSize: 12,
              bold: true,
              color: '#f8fafc',
              weight: 1,
              maxLines: 1,
            }),
            cvBadge({
              bind: 'badge',
              fontSize: 10,
              bold: true,
              color: '#0f172a',
              bgColor: '#38bdf8',
              cornerRadius: 6,
              padding: [2, 6],
            }),
          ),
          cvText({
            bind: 'subtitle',
            fontSize: 10,
            color: '#cbd5e1',
            maxLines: 1,
          }),
        ),
        { height: 64 },
      );

      const initialItems: DemoCollectionItem[] = [];
      for (let i = 0; i < 40; i++) {
        if (i % 10 === 0) {
          initialItems.push({
            _template: 'header',
            title: `Section ${Math.floor(i / 10) + 1}`,
            badge: 'FULL',
          });
        } else {
          initialItems.push({
            _template: 'card',
            title: `Card #${i}`,
            subtitle: `Grid item ${i}`,
            badge: `#${i}`,
          });
        }
      }

      let cvAutoFlushed = 0;
      cvController = new CollectionViewController<DemoCollectionItem>(kernel, {
        templateKeyField: '_template',
        orientation: 'vertical',
        spanCount: 2,
        itemSpacing: 6,
        backgroundColor: '#0f172a',
        templates: [headerTemplate, cardTemplate],
        items: initialItems,
        flushChunk: () => {
          cvAutoFlushed += kernel.flush();
        },
      });

      cvController.onItemTap((ev) => {
        tappedEvent = ev;
      });

      const cvFlushed1 = cvAutoFlushed + kernel.flush();
      checkCv('cv.initialFlush', cvFlushed1 >= 6, `flushed=${cvFlushed1}`);

      rvView = runtime.getNativeView(Number(cvController.nodeId));
      checkCv(
        'cv.isRecyclerView',
        rvView != null && rvView instanceof androidx.recyclerview.widget.RecyclerView,
        String(rvView?.getClass?.()?.getName?.()),
      );

      if (rvView != null) {
        const adapter = rvView.getAdapter();
        const lm = rvView.getLayoutManager();
        checkCv('cv.adapterExists', adapter != null, 'adapter is null');
        checkCv(
          'cv.initialItemCount40',
          adapter != null && Number(adapter.getItemCount()) === 40,
          `count=${String(adapter?.getItemCount?.())}`,
        );
        checkCv(
          'cv.isGridLayoutManager',
          lm instanceof androidx.recyclerview.widget.GridLayoutManager,
          String(lm?.getClass?.()?.getName?.()),
        );
        if (lm instanceof androidx.recyclerview.widget.GridLayoutManager) {
          cvSpanCount = Number(lm.getSpanCount());
          const lookup = lm.getSpanSizeLookup();
          cvHeaderSpan = Number(lookup.getSpanSize(0));
          cvCardSpan = Number(lookup.getSpanSize(1));
          checkCv('cv.spanCount2', cvSpanCount === 2, `spanCount=${cvSpanCount}`);
          checkCv('cv.headerFullSpan', cvHeaderSpan === 2, `headerSpan=${cvHeaderSpan}`);
          checkCv('cv.cardSingleSpan', cvCardSpan === 1, `cardSpan=${cvCardSpan}`);
        }
      }

      // Incremental range patch: append 5 + update 1 + remove 1 => 40 + 5 - 1 = 44
      const appended: DemoCollectionItem[] = [];
      for (let k = 0; k < 5; k++) {
        appended.push({
          _template: 'card',
          title: `Appended #${40 + k}`,
          subtitle: 'Incremental append',
          badge: 'NEW',
        });
      }
      cvController.batchPatches([
        { op: 'append', items: appended },
        {
          op: 'update',
          index: 1,
          item: {
            _template: 'card',
            title: 'Card #1 (Patched)',
            subtitle: 'Incremental update',
            badge: 'UPD',
          },
        },
        { op: 'remove', index: 2, count: 1 },
      ]);
      kernel.flush();

      checkCv('cv.controllerCount44', cvController.itemCount === 44, `count=${cvController.itemCount}`);
      if (rvView != null) {
        const nativeCount = Number(rvView.getAdapter()?.getItemCount?.() ?? -1);
        checkCv('cv.nativeCount44', nativeCount === 44, `nativeCount=${nativeCount}`);
      }

      // Attach RecyclerView with explicit finite viewport height inside ScrollView's pluginStack
      if (rvView != null && hostViewGroup != null) {
        const lp = new org.nativescript.experiment.NsLegacyLayoutParams(
          android.view.ViewGroup.LayoutParams.MATCH_PARENT,
          Math.round(240 * d),
        );
        lp.topMargin = Math.round(6 * d);
        rvView.setLayoutParams(lp);
        hostViewGroup.addView(rvView);
        rvView.requestLayout();
        hostViewGroup.requestLayout();
      }
    } catch (err) {
      const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
      cvFailures.push(`exception: ${msg}`);
    }

    /* ============================================================================
     * Post-layout measurement, itemTap & scrollToIndex verification
     * ============================================================================ */
    runtime.afterNextFrame(
      new java.lang.Runnable({
        run() {
          // 1. Report standard/Badge
          const width = badgeView != null ? Number(badgeView.getWidth()) : 0;
          const height = badgeView != null ? Number(badgeView.getHeight()) : 0;
          const measuredW = badgeView != null ? Number(badgeView.getMeasuredWidth()) : 0;
          const measuredH = badgeView != null ? Number(badgeView.getMeasuredHeight()) : 0;
          const shown = badgeView != null ? Boolean(badgeView.isShown()) : false;

          checkBadge('badge.widthPositive', width > 0, `w=${width} measuredW=${measuredW}`);
          checkBadge('badge.heightPositive', height > 0, `h=${height} measuredH=${measuredH}`);
          checkBadge('badge.shown', shown, `shown=${shown}`);

          const badgeReport = {
            widget: 'standard/Badge',
            id: resolved.widgetTypeId,
            backendId: resolved.backendId,
            backends: handshake.backends,
            props: resolved.propIds,
            flushed: flushedCount,
            className: badgeClassName,
            text: actualText,
            size: { w: width, h: height, measuredW, measuredH, shown },
            tapEvent: { nodeId: tapEventNodeId, event: tapEventReceived },
            failures: badgeFailures,
          };

          logBadge(`DETAIL ${JSON.stringify(badgeReport)}`);
          if (badgeFailures.length === 0) {
            logBadge(
              `PASS widget=standard/Badge id=${resolved.widgetTypeId} backendId=${resolved.backendId} flushed=${flushedCount} text=${JSON.stringify(actualText)} size=${width}x${height} props=${JSON.stringify(resolved.propIds)}`,
            );
          } else {
            logBadge(`FAIL widget=standard/Badge failures=${JSON.stringify(badgeFailures)}`);
          }

          // 2. Report standard/ListPicker + DatePicker + TimePicker
          const listW = listPickerView != null ? Number(listPickerView.getWidth()) : 0;
          const listH = listPickerView != null ? Number(listPickerView.getHeight()) : 0;
          const dateW = datePickerView != null ? Number(datePickerView.getWidth()) : 0;
          const dateH = datePickerView != null ? Number(datePickerView.getHeight()) : 0;
          const timeW = timePickerView != null ? Number(timePickerView.getWidth()) : 0;
          const timeH = timePickerView != null ? Number(timePickerView.getHeight()) : 0;

          checkPicker('list.laidOut', listW > 0 && listH > 0, `size=${listW}x${listH}`);
          checkPicker('date.laidOut', dateW > 0 && dateH > 0, `size=${dateW}x${dateH}`);
          checkPicker('time.laidOut', timeW > 0 && timeH > 0, `size=${timeW}x${timeH}`);

          const pickerReport = {
            ids: pickerIds,
            list: listPickerView != null
              ? {
                  className: String(listPickerView.getClass().getName()),
                  value: Number(listPickerView.getValue()),
                  items: readDisplayedValues(listPickerView),
                  size: `${listW}x${listH}`,
                }
              : null,
            date: datePickerView != null
              ? {
                  className: String(datePickerView.getClass().getName()),
                  year: Number(datePickerView.getYear()),
                  month1: Number(datePickerView.getMonth()) + 1,
                  day: Number(datePickerView.getDayOfMonth()),
                  size: `${dateW}x${dateH}`,
                }
              : null,
            time: timePickerView != null
              ? {
                  className: String(timePickerView.getClass().getName()),
                  hour: readTimePickerHour(timePickerView),
                  minute: readTimePickerMinute(timePickerView),
                  is24Hour: Boolean(timePickerView.is24HourView()),
                  size: `${timeW}x${timeH}`,
                }
              : null,
            failures: pickerFailures,
          };
          logPickers(`DETAIL ${JSON.stringify(pickerReport)}`);
          if (pickerFailures.length === 0) {
            logPickers(
              `PASS list=${listW}x${listH}@${pickerIds.list} date=${dateW}x${dateH}@${pickerIds.date} time=${timeW}x${timeH}@${pickerIds.time}`,
            );
          } else {
            logPickers(`FAIL failures=${JSON.stringify(pickerFailures)}`);
          }

          // 3. Verify CollectionView layout, child ViewHolders, itemTap, and scrollToIndex
          const rvW = rvView != null ? Number(rvView.getWidth()) : 0;
          const rvH = rvView != null ? Number(rvView.getHeight()) : 0;
          const childCount = rvView != null ? Number(rvView.getChildCount()) : 0;
          const nativeItemCount =
            rvView != null ? Number(rvView.getAdapter()?.getItemCount?.() ?? -1) : -1;

          checkCv('cv.sizePositive', rvW > 0 && rvH > 0, `size=${rvW}x${rvH}`);
          checkCv('cv.childrenPositive', childCount > 0, `children=${childCount}`);
          checkCv('cv.items44AfterLayout', nativeItemCount === 44, `items=${nativeItemCount}`);

          if (rvView != null && childCount > 0) {
            const firstChild = rvView.getChildAt(0);
            if (firstChild != null) {
              firstChild.performClick();
            }
          }
          checkCv(
            'cv.itemTapFired',
            tappedEvent != null &&
              tappedEvent.index === 0 &&
              tappedEvent.item?.title === 'Section 1',
            `tapped=${JSON.stringify(tappedEvent)}`,
          );

          // Trigger scrollToIndex(35) via SAB dynamic wire prop and verify on next frame
          if (cvController != null && rvView != null) {
            cvController.scrollToIndex(35, false);
            kernel.flush();
          }

          runtime.afterNextFrame(
            new java.lang.Runnable({
              run() {
                let firstVisible = -1;
                let lastVisible = -1;
                if (rvView != null) {
                  const lm = rvView.getLayoutManager();
                  if (lm != null && typeof lm.findLastVisibleItemPosition === 'function') {
                    firstVisible = Number(lm.findFirstVisibleItemPosition());
                    lastVisible = Number(lm.findLastVisibleItemPosition());
                  }
                }
                checkCv(
                  'cv.scrollToIndexMoved',
                  lastVisible >= 25,
                  `firstVisible=${firstVisible} lastVisible=${lastVisible}`,
                );

                const cvReport = {
                  widget: 'ns/CollectionView',
                  id: cvWidgetTypeId,
                  items: nativeItemCount,
                  children: childCount,
                  size: `${rvW}x${rvH}`,
                  spanCount: cvSpanCount,
                  headerSpan: cvHeaderSpan,
                  cardSpan: cvCardSpan,
                  tappedIndex: tappedEvent?.index ?? -1,
                  tappedTitle: tappedEvent?.item?.title ?? '',
                  scrollWindow: { firstVisible, lastVisible },
                  failures: cvFailures,
                };
                logCollection(`DETAIL ${JSON.stringify(cvReport)}`);
                if (cvFailures.length === 0) {
                  logCollection(
                    `PASS items=${nativeItemCount} children=${childCount} size=${rvW}x${rvH} spanCount=${cvSpanCount} headerSpan=${cvHeaderSpan} cardSpan=${cvCardSpan} tappedIndex=${tappedEvent?.index ?? -1} scrollLastVisible=${lastVisible}`,
                  );
                } else {
                  logCollection(`FAIL failures=${JSON.stringify(cvFailures)}`);
                }
                onComplete?.();
              },
            }),
          );
        },
      }),
    );
  } catch (err) {
    const message = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
    logBadge(`FAIL exception=${message}`);
    logPickers(`FAIL exception=${message}`);
    logCollection(`FAIL exception=${message}`);
    onComplete?.();
  }
}
