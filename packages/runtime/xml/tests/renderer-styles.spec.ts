import { afterEach, describe, expect, it } from 'vitest';
import {
  A11yProp,
  A11yRole,
  CommandRingReader,
  JsKernelBackend,
  Opcode,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  u32ToF32,
  type DecodedCommand,
  type HostAdapter,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  NsXmlRenderer,
  ObservableArray,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  clearGlobalStyles,
  clearXmlModules,
  fromObject,
  registerGlobalStyles,
  registerXmlModule,
} from '../src/index.js';

function createInstrumentedKernel() {
  const texts = new Map<NodeId, string>();
  const widgetProps = new Map<string, number>();
  const widgetStrings = new Map<string, string>();
  const hostBgColors = new Map<NodeId, number>();
  const a11yOps: Array<{ opcode: number; nodeId: NodeId; propId: number; arg0: number; str?: string }> = [];

  const recordWidget = (opcode: number) => (
    id: NodeId,
    propId: number,
    arg0: number,
    _arg1: number,
    slab?: Uint8Array,
  ) => {
    if (slab) {
      const val = decodeSlabUtf8(slab);
      widgetStrings.set(`${opcode}:${id}:${propId}`, val);
      if (propId === 1 && (opcode === WidgetOpcode.TEXT || opcode === WidgetOpcode.BUTTON)) {
        texts.set(id, val);
      }
    } else {
      widgetProps.set(`${opcode}:${id}:${propId}`, arg0);
    }
  };

  const host: HostAdapter = {
    createView: () => {},
    destroyView: () => {},
    attachChild: () => {},
    detachChild: () => {},
    applyFrame: () => {},
    dispatchOp(opcode, nodeId, propId, arg0, _arg1, slabBytes) {
      if (opcode === Opcode.HOST_SET_BG_COLOR) {
        hostBgColors.set(nodeId, arg0);
      } else if (opcode === Opcode.HOST_SET_A11Y_I32 || opcode === Opcode.HOST_SET_A11Y_STR) {
        a11yOps.push({
          opcode,
          nodeId,
          propId,
          arg0,
          ...(slabBytes ? { str: decodeSlabUtf8(slabBytes) } : {}),
        });
      }
    },
  };

  const kernel = createKernel({
    layout: createMasonLayoutEngine(),
    host,
    widgets: {
      [WidgetOpcode.VIEW]: recordWidget(WidgetOpcode.VIEW),
      [WidgetOpcode.TEXT]: recordWidget(WidgetOpcode.TEXT),
      [WidgetOpcode.IMAGE]: recordWidget(WidgetOpcode.IMAGE),
      [WidgetOpcode.SCROLL]: recordWidget(WidgetOpcode.SCROLL),
      [WidgetOpcode.BUTTON]: recordWidget(WidgetOpcode.BUTTON),
      [WidgetOpcode.INPUT]: recordWidget(WidgetOpcode.INPUT),
      [WidgetOpcode.SWITCH]: recordWidget(WidgetOpcode.SWITCH),
      [WidgetOpcode.SLIDER]: recordWidget(WidgetOpcode.SLIDER),
    },
  });

  return { kernel, texts, widgetProps, widgetStrings, hostBgColors, a11yOps };
}

describe('@ns-experiment/xml renderer, styles, reactivity & directives', () => {
  afterEach(() => {
    clearGlobalStyles();
    clearXmlModules();
  });

  it('mounts legacy containers, GridLayout, ScrollView defaults, form controls, and lazy a11y onto SAB kernel', () => {
    const { kernel, texts, widgetProps, widgetStrings, a11yOps } = createInstrumentedKernel();
    const renderer = new NsXmlRenderer(kernel);

    const tree = renderer.mountXml(`
      <Page>
        <Page.actionBar>
          <ActionBar title="Controls" height="48" />
        </Page.actionBar>
        <ScrollView id="main-scroll" flexGrow="1">
          <StackLayout padding="12" gap="8">
            <GridLayout id="grid" columns="100, *, 2*" rows="auto, 40" gap="6">
              <Label id="g1" row="0" col="0" height="40" text="Cell 1" />
              <Label id="g2" row="0" col="1" colSpan="2" height="40">Inline Cell 2</Label>
            </GridLayout>
            <TextField id="tf" text="Ada" hint="Name" keyboardType="email" secure="true" maxLength="20" />
            <Switch id="sw" checked="true" color="#00b894" offColor="#334155" />
            <Slider id="sl" value="50" minValue="0" maxValue="100" step="5" />
            <Button id="btn" role="button" aria-label="Save" testId="save-btn">Save</Button>
          </StackLayout>
        </ScrollView>
      </Page>
    `);

    renderer.mount(tree.root, { width: 360, height: 640 });

    const scroll = tree.root.getViewById('main-scroll')!;
    expect(scroll.opcode).toBe(WidgetOpcode.SCROLL);
    expect(widgetStrings.get(`${WidgetOpcode.VIEW}:${scroll.id}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_X}`)).toBe('hidden');
    expect(widgetStrings.get(`${WidgetOpcode.VIEW}:${scroll.id}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_Y}`)).toBe('scroll');

    const grid = tree.root.getViewById('grid')!;
    const g1 = tree.root.getViewById('g1')!;
    const g2 = tree.root.getViewById('g2')!;
    expect(widgetStrings.get(`${WidgetOpcode.VIEW}:${grid.id}:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS}`)).toBe('100px 1fr 2fr');
    expect(widgetStrings.get(`${WidgetOpcode.VIEW}:${g2.id}:${MASON_VIEW_STYLE_PROPS.GRID_COLUMN}`)).toBe('2 / span 2');
    expect(texts.get(g2.id)).toBe('Inline Cell 2');
    expect(kernel.getBoundingClientRect(g1.id).width).toBe(100);

    const tf = tree.root.getViewById('tf')!;
    expect(widgetStrings.get(`${WidgetOpcode.INPUT}:${tf.id}:${INPUT_WIDGET_PROPS.TEXT}`)).toBe('Ada');
    expect(widgetStrings.get(`${WidgetOpcode.INPUT}:${tf.id}:${INPUT_WIDGET_PROPS.HINT}`)).toBe('Name');
    expect(widgetProps.get(`${WidgetOpcode.INPUT}:${tf.id}:${INPUT_WIDGET_PROPS.KEYBOARD_TYPE}`)).toBe(1);
    expect(widgetProps.get(`${WidgetOpcode.INPUT}:${tf.id}:${INPUT_WIDGET_PROPS.SECURE}`)).toBe(1);
    expect(widgetProps.get(`${WidgetOpcode.INPUT}:${tf.id}:${INPUT_WIDGET_PROPS.MAX_LENGTH}`)).toBe(20);

    const sw = tree.root.getViewById('sw')!;
    expect(widgetProps.get(`${WidgetOpcode.SWITCH}:${sw.id}:${SWITCH_WIDGET_PROPS.CHECKED}`)).toBe(1);
    expect(widgetProps.get(`${WidgetOpcode.SWITCH}:${sw.id}:${SWITCH_WIDGET_PROPS.COLOR}`)).toBe(0x00b894ff);
    expect(widgetProps.get(`${WidgetOpcode.SWITCH}:${sw.id}:${SWITCH_WIDGET_PROPS.OFF_COLOR}`)).toBe(0x334155ff);

    const sl = tree.root.getViewById('sl')!;
    expect(u32ToF32(widgetProps.get(`${WidgetOpcode.SLIDER}:${sl.id}:${SLIDER_WIDGET_PROPS.VALUE}`)!)).toBeCloseTo(50);
    expect(u32ToF32(widgetProps.get(`${WidgetOpcode.SLIDER}:${sl.id}:${SLIDER_WIDGET_PROPS.STEP}`)!)).toBeCloseTo(5);

    const btn = tree.root.getViewById('btn')!;
    expect(texts.get(btn.id)).toBe('Save');
    // Lazy a11y emitted ONLY on nodes with a11y attrs
    expect(a11yOps.every((op) => op.nodeId === btn.id)).toBe(true);
    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_I32,
      nodeId: btn.id,
      propId: A11yProp.ROLE,
      arg0: A11yRole.BUTTON,
    });
    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_STR,
      nodeId: btn.id,
      propId: A11yProp.LABEL,
      arg0: expect.any(Number),
      str: 'Save',
    });
    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_STR,
      nodeId: btn.id,
      propId: A11yProp.IDENTIFIER,
      arg0: expect.any(Number),
      str: 'save-btn',
    });

    // Standard tags emit zero extra layout commands
    const plainEl = renderer.createElement('ns-view');
    const reader = CommandRingReader.attach(kernel.ring.buffer);
    const cmds: DecodedCommand[] = [];
    reader.drain((c) => cmds.push(c));
    expect(cmds).toEqual([
      expect.objectContaining({ opcode: Opcode.CREATE_NODE, nodeId: plainEl.id }),
    ]);

    tree.destroy();
    kernel.destroy();
  });

  it('applies CSS cascade (#id > .class > tag), CSS vars, descendant/child selectors, and resets removed class styles', () => {
    const { kernel, hostBgColors } = createInstrumentedKernel();
    const renderer = new NsXmlRenderer(kernel);

    registerGlobalStyles(`
      :root {
        --bg-card: #1e293b;
        --bg-active: #6c5ce7;
      }
      .card > .title { color: #f8fafc; }
    `);

    const css = `
      StackLayout { background-color: #0f172a; }
      .chip { background-color: var(--bg-card); height: 32; }
      .chip.active { background-color: var(--bg-active); border-radius: 10; }
      #hero { background-color: #00b894; }
    `;

    const vm = fromObject({ isActive: true });
    const tree = renderer.mountXml(
      `
        <StackLayout id="root" class="card">
          <Label class="title" text="Header" />
          <Button id="chip" class="chip {{ isActive ? 'active' : '' }}" text="Filter" />
          <StackLayout id="hero" class="chip active" />
          <StackLayout id="inline" class="chip active" style="background-color: #ff0000" />
        </StackLayout>
      `,
      { bindingContext: vm, css },
    );

    renderer.mount(tree.root, { width: 320, height: 480 });

    const chip = tree.root.getViewById('chip')!;
    const hero = tree.root.getViewById('hero')!;
    const inline = tree.root.getViewById('inline')!;

    expect(hostBgColors.get(tree.root.id)).toBe(0x0f172aff);
    expect(hostBgColors.get(chip.id)).toBe(0x6c5ce7ff);
    expect(hostBgColors.get(hero.id)).toBe(0x00b894ff); // #id beats .chip.active
    expect(hostBgColors.get(inline.id)).toBe(0xff0000ff); // inline beats class

    // Toggle active class off -> resets back to .chip backgroundColor
    vm.set('isActive', false);
    renderer.flush();
    expect(hostBgColors.get(chip.id)).toBe(0x1e293bff);

    tree.destroy();
    kernel.destroy();
  });

  it('updates reactive bindings, two-way controls, inline event expressions, if-conditionals, Repeater, and custom components', () => {
    const { kernel, texts, widgetProps, widgetStrings } = createInstrumentedKernel();
    const renderer = new NsXmlRenderer(kernel);

    registerXmlModule('shared/demo-topbar', {
      xml: `
        <GridLayout columns="auto, *" height="56" class="topbar">
          <Button id="back-btn" col="0" text="Back" tap="{{ backTap }}" />
          <Label id="bar-title" col="1" text="{{ title }}" />
        </GridLayout>
      `,
      css: `
        :host { background-color: #1e293b; }
        .topbar { padding: 8; }
      `,
    });

    const selectedItems: string[] = [];
    const items = new ObservableArray([
      fromObject({ label: 'First' }),
      fromObject({ label: 'Second' }),
    ]);

    const vm = fromObject({
      pageTitle: 'Flexbox',
      name: 'World',
      enabled: false,
      volume: 25,
      showBanner: false,
      items,
      goBack: () => {
        selectedItems.push('BACK');
      },
      selectItem: (label: string, idx: number) => {
        selectedItems.push(`${idx}:${label}`);
      },
    });

    const tree = renderer.mountXml(
      `
        <Page xmlns:shared="../shared">
          <GridLayout rows="auto, *">
            <shared:demo-topbar id="topbar" row="0" title="{{ pageTitle }}" backTap="goBack" />
            <StackLayout id="body" row="1">
              <Label id="greeting">Hi {{ name }}</Label>
              <Label id="first-lbl" text="First" />
              <Label id="banner" if="{{ showBanner }}" text="Visible Banner" />
              <Label id="last-lbl" text="Last" />
              <TextField id="name-input" text="{{ name }}" />
              <Switch id="toggle" checked="{{ enabled }}" />
              <Slider id="vol" value="{{ volume }}" />
              <Repeater id="rep" items="{{ items }}">
                <Repeater.itemsLayout>
                  <StackLayout orientation="horizontal" />
                </Repeater.itemsLayout>
                <Repeater.itemTemplate>
                  <Button text="{{ $index + ':' + label }}" tap="selectItem(label, $index)" />
                </Repeater.itemTemplate>
              </Repeater>
            </StackLayout>
          </GridLayout>
        </Page>
      `,
      {
        bindingContext: vm,
        moduleName: 'demos/flexbox-page',
      },
    );

    renderer.mount(tree.root, { width: 360, height: 640 });

    const topbar = tree.root.getViewById('topbar')!;
    const barTitle = topbar.getViewById('bar-title')!;
    const backBtn = topbar.getViewById('back-btn')!;
    const body = tree.root.getViewById('body')!;
    const greeting = tree.root.getViewById('greeting')!;
    const nameInput = tree.root.getViewById('name-input')!;
    const toggle = tree.root.getViewById('toggle')!;
    const vol = tree.root.getViewById('vol')!;
    const rep = tree.root.getViewById('rep')!;

    expect(texts.get(barTitle.id)).toBe('Flexbox');
    expect(widgetStrings.get(`${WidgetOpcode.VIEW}:${topbar.id}:${MASON_VIEW_STYLE_PROPS.GRID_ROW}`)).toBe('1');

    // Custom component callback prop
    expect(renderer.dispatchNodeEvent(backBtn.id, 'tap')).toBe(true);
    expect(selectedItems).toEqual(['BACK']);

    // Two-way write-back updates other reactive bindings
    renderer.dispatchNodeEvent(nameInput.id, 'textChange', { value: 'NativeScript', text: 'NativeScript' });
    renderer.dispatchNodeEvent(toggle.id, 'checkedChange', { value: true });
    renderer.dispatchNodeEvent(vol.id, 'valueChange', { value: 88 });
    renderer.flush();

    expect(vm.get('name')).toBe('NativeScript');
    expect(vm.get('enabled')).toBe(true);
    expect(vm.get('volume')).toBe(88);
    expect(texts.get(greeting.id)).toBe('Hi NativeScript');
    expect(widgetProps.get(`${WidgetOpcode.SWITCH}:${toggle.id}:${SWITCH_WIDGET_PROPS.CHECKED}`)).toBe(1);
    expect(u32ToF32(widgetProps.get(`${WidgetOpcode.SLIDER}:${vol.id}:${SLIDER_WIDGET_PROPS.VALUE}`)!)).toBeCloseTo(88);

    // Conditional `if` preserves sibling order and cleanly destroys NodeId when hidden
    const backend = kernel.backend as JsKernelBackend;
    expect(tree.root.getViewById('banner')).toBeUndefined();
    expect(body.children.map((c) => c.elementId)).toEqual([
      'greeting',
      'first-lbl',
      'last-lbl',
      'name-input',
      'toggle',
      'vol',
      'rep',
    ]);

    vm.set('showBanner', true);
    renderer.flush();
    const banner = tree.root.getViewById('banner')!;
    expect(banner).toBeDefined();
    expect(body.children.map((c) => c.elementId)).toEqual([
      'greeting',
      'first-lbl',
      'banner',
      'last-lbl',
      'name-input',
      'toggle',
      'vol',
      'rep',
    ]);
    const bannerId = banner.id;
    expect(backend.hasNode(bannerId)).toBe(true);

    vm.set('showBanner', false);
    renderer.flush();
    expect(tree.root.getViewById('banner')).toBeUndefined();
    expect(backend.hasNode(bannerId)).toBe(false);

    // Repeater items + ObservableArray push/splice + inline event call
    expect(rep.children).toHaveLength(2);
    expect(texts.get(rep.children[0]!.id)).toBe('0:First');
    expect(texts.get(rep.children[1]!.id)).toBe('1:Second');

    renderer.dispatchNodeEvent(rep.children[1]!.id, 'tap');
    expect(selectedItems).toEqual(['BACK', '1:Second']);

    // Mutate item observable directly
    items.getItem(0)!.set('label', 'UpdatedFirst');
    renderer.flush();
    expect(texts.get(rep.children[0]!.id)).toBe('0:UpdatedFirst');

    // Push & splice ObservableArray and confirm old NodeId destroyed
    const oldSecondId = rep.children[1]!.id;
    items.push(fromObject({ label: 'Third' }));
    renderer.flush();
    expect(rep.children).toHaveLength(3);
    expect(texts.get(rep.children[2]!.id)).toBe('2:Third');

    items.splice(1, 1);
    renderer.flush();
    expect(rep.children).toHaveLength(2);
    expect(backend.hasNode(oldSecondId)).toBe(false);
    expect(texts.get(rep.children[1]!.id)).toBe('1:Third');

    // Updating parent prop updates custom component
    vm.set('pageTitle', 'Grid');
    renderer.flush();
    expect(texts.get(barTitle.id)).toBe('Grid');

    // Destroy cleans up all nodes
    const allIds = [tree.root.id, topbar.id, barTitle.id, greeting.id, rep.children[0]!.id];
    tree.destroy();
    renderer.flush();
    for (const id of allIds) {
      expect(backend.hasNode(id)).toBe(false);
    }
    kernel.destroy();
  });

  it('applies :host CSS without class, updates custom components when bindingContext is assigned post-mount, and supports TabView & direct-child Repeater', () => {
    const { kernel, texts, hostBgColors } = createInstrumentedKernel();
    const renderer = new NsXmlRenderer(kernel);

    registerXmlModule('shared/badge', {
      xml: `<StackLayout><Label id="badge-text" text="{{ label }}" /></StackLayout>`,
      css: `:host { background-color: #6c5ce7; }`,
    });

    const tree = renderer.mountXml(
      `
        <Page xmlns:shared="../shared">
          <StackLayout flexGrow="1">
            <shared:badge id="badge" label="{{ title }}" />
            <Repeater id="direct-rep" items="{{ tags }}">
              <Label text="{{ $value }}" />
            </Repeater>
            <TabView id="tabs" selectedIndex="{{ tab }}">
              <TabView.items>
                <TabViewItem title="One"><Label id="tab1" height="40" text="Panel 1" /></TabViewItem>
                <TabViewItem title="Two"><Label id="tab2" height="40" text="Panel 2" /></TabViewItem>
              </TabView.items>
            </TabView>
          </StackLayout>
        </Page>
      `,
      { moduleName: 'home/home-page' },
    );

    renderer.mount(tree.root, { width: 320, height: 640 });

    const badge = tree.root.getViewById('badge')!;
    const badgeText = badge.getViewById('badge-text')!;
    expect(hostBgColors.get(badge.id)).toBe(0x6c5ce7ff);

    // Post-mount bindingContext assignment propagates to custom components, Repeater, and TabView
    const vm = fromObject({
      title: 'Post-mount Title',
      tags: ['alpha', 'beta'],
      tab: 1,
    });
    tree.root.bindingContext = vm;
    kernel.computeLayout(tree.root.id, 320, 640);
    renderer.flush();

    expect(texts.get(badgeText.id)).toBe('Post-mount Title');
    const directRep = tree.root.getViewById('direct-rep')!;
    expect(directRep.children).toHaveLength(2);
    expect(texts.get(directRep.children[0]!.id)).toBe('alpha');
    expect(texts.get(directRep.children[1]!.id)).toBe('beta');

    const tabs = tree.root.getViewById('tabs')!;
    const headerBar = tabs.children[0]!;
    const contentHost = tabs.children[1]!;
    // Tab 1 selected initially -> panel 0 hidden (height 0), panel 1 visible
    expect(kernel.getBoundingClientRect(contentHost.children[0]!.id).height).toBe(0);
    expect(kernel.getBoundingClientRect(contentHost.children[1]!.id).height).toBeGreaterThan(0);

    // Tap first tab header -> switches to tab 0 and updates two-way binding
    renderer.dispatchNodeEvent(headerBar.children[0]!.id, 'tap');
    kernel.computeLayout(tree.root.id, 320, 640);
    renderer.flush();
    expect(vm.get('tab')).toBe(0);
    expect(kernel.getBoundingClientRect(contentHost.children[0]!.id).height).toBeGreaterThan(0);
    expect(kernel.getBoundingClientRect(contentHost.children[1]!.id).height).toBe(0);

    tree.destroy();
    kernel.destroy();
  });

  it('tracks Observable properties per-property so unrelated vm.set() calls do not rebuild Repeater items', () => {
    const { kernel, texts } = createInstrumentedKernel();
    const renderer = new NsXmlRenderer(kernel);

    const vm = fromObject({
      selected: 'a',
      options: [
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Beta' },
      ],
    });

    const tree = renderer.mountXml(
      `
        <Page>
          <Repeater id="chips" items="{{ options }}">
            <Repeater.itemTemplate>
              <Button class="chip {{ id === $parent.selected ? 'active' : '' }}" text="{{ label }}" />
            </Repeater.itemTemplate>
          </Repeater>
        </Page>
      `,
      { bindingContext: vm },
    );

    renderer.mount(tree.root, { width: 320, height: 480 });
    const chips = tree.root.getViewById('chips')!;
    const initialChildIds = chips.children.map((c) => c.id);
    expect(initialChildIds).toHaveLength(2);
    expect(texts.get(initialChildIds[0]!)).toBe('Alpha');

    // Changing `selected` must update classes in-place without destroying/rebuilding Repeater children
    vm.set('selected', 'b');
    renderer.flush();
    expect(chips.children.map((c) => c.id)).toEqual(initialChildIds);
    expect(chips.children[0]!.classes.has('active')).toBe(false);
    expect(chips.children[1]!.classes.has('active')).toBe(true);

    tree.destroy();
    kernel.destroy();
  });
});
