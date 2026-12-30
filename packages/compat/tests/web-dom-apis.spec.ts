import { afterEach, describe, expect, it } from 'vitest';
import {
  AccessibilityRole,
  MASON_V2_ELEMENTS,
  MasonA,
  MasonDOMRect,
  MasonDetails,
  MasonImage,
  MasonIntersectionObserver,
  MasonOptGroup,
  MasonOption,
  MasonP,
  MasonResizeObserver,
  MasonScroll,
  MasonSelect,
  MasonSummary,
  MasonTable,
  MasonTbody,
  MasonTd,
  MasonText,
  MasonTfoot,
  MasonTh,
  MasonThead,
  MasonTr,
  MasonView,
  applyGeneratedContent,
  buildMasonCssBlock,
  clearGeneratedContent,
  flushMasonObservers,
  getComputedStyle,
  getInnerHtml,
  getTextContent,
  notifyMasonLayoutChange,
  parseSimpleHtmlFragment,
  registerMasonElements,
  setCssVariable,
  setDefaultIntersectionViewport,
  setInnerHtml,
  setMasonPreflight,
  setTextContent,
  type MasonIntersectionObserverEntry,
  type MasonResizeObserverEntry,
} from '../src/index.js';

function createBoxView(x: number, y: number, width: number, height: number): MasonView {
  const view = new MasonView();
  let rect = new MasonDOMRect(x, y, width, height);
  (view as any)._setMockRect = (nx: number, ny: number, nw: number, nh: number) => {
    rect = new MasonDOMRect(nx, ny, nw, nh);
  };
  view.getBoundingClientRect = () => rect;
  return view;
}

afterEach(() => {
  setDefaultIntersectionViewport(null);
  setMasonPreflight(false);
});

describe('MasonResizeObserver', () => {
  it('emits contentRect, borderBoxSize, contentBoxSize on initial observe and layout changes', () => {
    const view = createBoxView(0, 0, 200, 100);
    view.paddingTop = 10;
    view.paddingRight = 20;
    view.paddingBottom = 10;
    view.paddingLeft = 20;
    view.borderTopWidth = 2;
    view.borderRightWidth = 2;
    view.borderBottomWidth = 2;
    view.borderLeftWidth = 2;

    const delivered: MasonResizeObserverEntry[][] = [];
    const ro = new MasonResizeObserver((entries) => {
      delivered.push(entries);
    });

    ro.observe(view);
    flushMasonObservers();

    expect(delivered).toHaveLength(1);
    const first = delivered[0]![0]!;
    expect(first.target).toBe(view);
    expect(first.borderBoxSize[0]).toEqual({ inlineSize: 200, blockSize: 100 });
    expect(first.contentBoxSize[0]).toEqual({ inlineSize: 156, blockSize: 76 });
    expect(first.contentRect.x).toBe(20);
    expect(first.contentRect.y).toBe(10);
    expect(first.contentRect.width).toBe(156);
    expect(first.contentRect.height).toBe(76);

    // No-op flush when size unchanged
    notifyMasonLayoutChange(view);
    flushMasonObservers();
    expect(delivered).toHaveLength(1);

    // Resize view and notify
    (view as any)._setMockRect(0, 0, 300, 150);
    notifyMasonLayoutChange(view);
    flushMasonObservers();

    expect(delivered).toHaveLength(2);
    expect(delivered[1]![0]!.borderBoxSize[0]).toEqual({ inlineSize: 300, blockSize: 150 });
    expect(delivered[1]![0]!.contentBoxSize[0]).toEqual({ inlineSize: 256, blockSize: 126 });

    ro.unobserve(view);
    (view as any)._setMockRect(0, 0, 400, 200);
    notifyMasonLayoutChange(view);
    flushMasonObservers();
    expect(delivered).toHaveLength(2);

    ro.disconnect();
  });

  it('delivers asynchronously via microtask and respects disconnect()', async () => {
    const view = createBoxView(0, 0, 120, 60);
    const seen: number[] = [];
    const ro = new MasonResizeObserver((entries) => {
      seen.push(entries[0]!.borderBoxSize[0]!.inlineSize);
    });

    ro.observe(view, { box: 'border-box' });
    await Promise.resolve();
    expect(seen).toEqual([120]);

    (view as any)._setMockRect(0, 0, 240, 60);
    view.notify({ eventName: 'layoutChanged', object: view });
    await Promise.resolve();
    expect(seen).toEqual([120, 240]);

    ro.disconnect();
    (view as any)._setMockRect(0, 0, 500, 60);
    notifyMasonLayoutChange(view);
    await Promise.resolve();
    expect(seen).toEqual([120, 240]);
  });
});

describe('MasonIntersectionObserver', () => {
  it('computes intersectionRect, intersectionRatio, thresholds, and rootMargin accurately', () => {
    const root = createBoxView(0, 0, 200, 200);
    const target = createBoxView(0, 250, 100, 100);
    root.addChild(target);

    const log: MasonIntersectionObserverEntry[] = [];
    const io = new MasonIntersectionObserver(
      (entries) => {
        log.push(...entries);
      },
      { root, threshold: [0, 0.5, 1] },
    );

    expect(io.root).toBe(root);
    expect(io.thresholds).toEqual([0, 0.5, 1]);

    io.observe(target);
    flushMasonObservers();
    expect(log).toHaveLength(1);
    expect(log[0]!.isIntersecting).toBe(false);
    expect(log[0]!.intersectionRatio).toBe(0);

    // Move target halfway into root (y = 150..250 vs root 0..200 => 50px visible of 100px = 0.5)
    (target as any)._setMockRect(0, 150, 100, 100);
    notifyMasonLayoutChange(target);
    flushMasonObservers();
    expect(log).toHaveLength(2);
    expect(log[1]!.isIntersecting).toBe(true);
    expect(log[1]!.intersectionRatio).toBeCloseTo(0.5, 4);
    expect(log[1]!.intersectionRect.top).toBe(150);
    expect(log[1]!.intersectionRect.bottom).toBe(200);
    expect(log[1]!.intersectionRect.height).toBe(50);

    // Move target fully inside root
    (target as any)._setMockRect(10, 20, 100, 100);
    notifyMasonLayoutChange(target);
    flushMasonObservers();
    expect(log).toHaveLength(3);
    expect(log[2]!.isIntersecting).toBe(true);
    expect(log[2]!.intersectionRatio).toBe(1);

    io.disconnect();
  });

  it('supports rootMargin expansion, ancestor clipping, and takeRecords()', () => {
    const scroll = new MasonScroll();
    scroll.getBoundingClientRect = () => new MasonDOMRect(0, 0, 200, 100);
    const child = createBoxView(0, 120, 100, 50);
    scroll.addChild(child);

    // With 30px bottom margin, root expands to y=130 so child (y=120..170) intersects 10px (20%)
    const entries: MasonIntersectionObserverEntry[] = [];
    const io = new MasonIntersectionObserver(
      (batch) => entries.push(...batch),
      { root: scroll, rootMargin: '0px 0px 30px 0px', threshold: 0 },
    );

    expect(io.rootMargin).toBe('0px 0px 30px 0px');
    io.observe(child);
    io.evaluateNow();
    const taken = io.takeRecords();
    expect(taken).toHaveLength(1);
    expect(taken[0]!.isIntersecting).toBe(true);
    expect(taken[0]!.intersectionRatio).toBeCloseTo(0.2, 4);
    expect(io.takeRecords()).toHaveLength(0);

    io.disconnect();
  });

  it('falls back to default viewport when root is null', () => {
    setDefaultIntersectionViewport({ width: 400, height: 300 });
    const target = createBoxView(50, 250, 100, 100);
    const log: MasonIntersectionObserverEntry[] = [];
    const io = new MasonIntersectionObserver((e) => log.push(...e));
    io.observe(target);
    flushMasonObservers();

    expect(log).toHaveLength(1);
    expect(log[0]!.isIntersecting).toBe(true);
    expect(log[0]!.intersectionRatio).toBeCloseTo(0.5, 4);
    io.disconnect();
  });
});

describe('getComputedStyle', () => {
  it('resolves layout, visual, shorthand, inherited, and custom CSS properties', () => {
    const parent = createBoxView(0, 0, 400, 300);
    parent.color = '#112233';
    parent.fontSize = 18;
    parent.fontWeight = 'bold';
    setCssVariable(parent, '--brand-color', '#3b82f6');

    const child = createBoxView(10, 20, 180, 90);
    child.backgroundColor = '#ff0000';
    child.opacity = 0.75;
    child.marginTop = 8;
    child.marginRight = 12;
    child.marginBottom = 8;
    child.marginLeft = 12;
    child.padding = 16;
    child.borderRadius = 6;
    child.flexDirection = 'column';
    child.gap = 10;
    child.zIndex = 42;
    (child as any).position = 'relative';
    parent.addChild(child);

    const cs = getComputedStyle(child);
    expect(cs.display).toBe('flex');
    expect(cs.position).toBe('relative');
    expect(cs.width).toBe('180px');
    expect(cs.height).toBe('90px');
    expect(cs.backgroundColor).toBe('rgb(255, 0, 0)');
    expect(cs.color).toBe('rgb(17, 34, 51)');
    expect(cs.fontSize).toBe('18px');
    expect(cs.fontWeight).toBe('700');
    expect(cs.opacity).toBe('0.75');
    expect(cs.visibility).toBe('visible');
    expect(cs.marginTop).toBe('8px');
    expect(cs.margin).toBe('8px 12px');
    expect(cs.padding).toBe('16px');
    expect(cs.borderRadius).toBe('6px');
    expect(cs.flexDirection).toBe('column');
    expect(cs.gap).toBe('10px');
    expect(cs.zIndex).toBe('42');
    expect(cs.getPropertyValue('background-color')).toBe('rgb(255, 0, 0)');
    expect(cs.getPropertyValue('--brand-color')).toBe('#3b82f6');

    // Read-only enforcement
    expect(() => {
      (cs as any).opacity = '0.5';
    }).toThrow(TypeError);
  });

  it('supports ::before and ::after pseudo-element lookup via generated-content', () => {
    const view = new MasonView();
    view.color = '#222222';
    applyGeneratedContent(view, '::before', {
      content: '"* "',
      color: '#e11d48',
      'font-weight': 'bold',
    });

    const beforeCs = getComputedStyle(view, '::before');
    expect(beforeCs.content).toBe('"* "');
    expect(beforeCs.color).toBe('rgb(225, 29, 72)');
    expect(beforeCs.fontWeight).toBe('700');

    const afterCs = getComputedStyle(view, '::after');
    expect(afterCs.content).toBe('none');
    expect(afterCs.color).toBe('rgb(34, 34, 34)');

    clearGeneratedContent(view);
    expect(getComputedStyle(view, '::before').content).toBe('none');
  });
});

describe('W3C ARIA & role support', () => {
  it('maps role, aria-*, aria-labelledby, aria-disabled, aria-live, range attrs, and tabIndex onto View properties', () => {
    const root = new MasonView();
    const heading = new MasonText();
    heading.id = 'dlg-title';
    heading.text = 'Confirm Delete';
    root.addChild(heading);

    const btn = new MasonView();
    root.addChild(btn);

    btn.role = 'button';
    btn.ariaLabelledBy = 'dlg-title';
    btn.tabIndex = 0;

    expect((btn as any).accessible).toBe(true);
    expect((btn as any).accessibilityRole).toBe(AccessibilityRole.Button);
    expect((btn as any).accessibilityLabel).toBe('Confirm Delete');
    expect(btn.tabIndex).toBe(0);

    // Explicit aria-label overrides aria-labelledby
    btn.ariaLabel = 'Delete item permanently';
    expect((btn as any).accessibilityLabel).toBe('Delete item permanently');

    // Kebab-case attribute write works identically
    (btn as any)['aria-expanded'] = 'true';
    expect(btn.ariaExpanded).toBe('true');
    expect((btn as any).accessibilityState).toBe('expanded');

    // aria-checked & aria-selected
    btn.ariaChecked = 'true';
    expect((btn as any).accessibilityState).toBe('checked');
    btn.ariaChecked = null;
    btn.ariaSelected = 'true';
    expect((btn as any).accessibilityState).toBe('selected');

    // aria-disabled disables View.isEnabled and restores when cleared
    btn.ariaDisabled = 'true';
    expect(btn.isEnabled).toBe(false);
    expect((btn as any).accessibilityState).toBe('disabled');
    btn.ariaDisabled = 'false';
    expect(btn.isEnabled).toBe(true);

    // aria-hidden hides from accessibility tree
    btn.ariaHidden = 'true';
    expect((btn as any).accessibilityHidden).toBe(true);
    expect((btn as any).accessible).toBe(false);
    btn.ariaHidden = null;

    // aria-live & range values on slider
    const slider = new MasonView();
    slider.role = 'slider';
    slider.ariaLive = 'polite';
    slider.ariaValueNow = '45';
    slider.ariaValueMin = '10';
    slider.ariaValueMax = '90';
    expect((slider as any).accessibilityRole).toBe(AccessibilityRole.Adjustable);
    expect((slider as any).accessibilityLiveRegion).toBe('polite');
    expect((slider as any).accessibilityValue).toBe('45');
    expect((slider as any).accessibilityValueNow).toBe(45);
    expect((slider as any).accessibilityValueMin).toBe(10);
    expect((slider as any).accessibilityValueMax).toBe(90);

    slider.ariaLive = 'off';
    expect((slider as any).accessibilityLiveRegion).toBe('none');
  });
});

describe('<details> & <summary>', () => {
  it('hides body while closed, toggles on <summary> tap, emits toggle event, and supports accordion name groups', () => {
    const details = new MasonDetails();
    const summary = new MasonSummary();
    summary.text = 'More Info';
    const body = new MasonP();
    body.text = 'Hidden content';

    details.addChild(summary);
    details.addChild(body);

    expect(details.open).toBe(false);
    expect(details.summary).toBe(summary);
    expect((body as any).display).toBe('none');
    expect(summary.ariaExpanded).toBe('false');

    const events: Array<{ open: boolean; oldState: string; newState: string }> = [];
    details.on('toggle', (ev: any) => {
      events.push({ open: ev.open, oldState: ev.oldState, newState: ev.newState });
    });

    // Clicking/tapping summary opens details
    summary.dispatchPointerEvent('click');
    expect(details.open).toBe(true);
    expect((body as any).display).not.toBe('none');
    expect(summary.ariaExpanded).toBe('true');
    expect(events).toEqual([{ open: true, oldState: 'closed', newState: 'open' }]);

    // Tapping again closes details
    summary.dispatchPointerEvent('tap');
    expect(details.open).toBe(false);
    expect((body as any).display).toBe('none');
    expect(events).toHaveLength(2);
    expect(events[1]).toEqual({ open: false, oldState: 'open', newState: 'closed' });

    // Accordion grouping by `name`
    const d1 = new MasonDetails();
    const d2 = new MasonDetails();
    d1.name = 'faq';
    d2.name = 'faq';
    d1.open = true;
    expect(d1.open).toBe(true);
    d2.open = true;
    expect(d2.open).toBe(true);
    expect(d1.open).toBe(false);
  });
});

describe('<table> elements', () => {
  it('provides flex table layout UA defaults, colSpan flex-grow, and structural accessors', () => {
    const table = new MasonTable();
    const thead = new MasonThead();
    const tbody = new MasonTbody();
    const tfoot = new MasonTfoot();

    const headerRow = new MasonTr();
    const th1 = new MasonTh();
    th1.text = 'Name';
    const th2 = new MasonTh();
    th2.text = 'Score';
    headerRow.addChild(th1);
    headerRow.addChild(th2);
    thead.addChild(headerRow);

    const bodyRow = new MasonTr();
    const td1 = new MasonTd();
    td1.text = 'Alice';
    const td2 = new MasonTd();
    td2.text = '98';
    td2.colSpan = 2;
    bodyRow.addChild(td1);
    bodyRow.addChild(td2);
    tbody.addChild(bodyRow);

    const footRow = new MasonTr();
    const tdFoot = new MasonTd();
    tdFoot.text = 'Total';
    footRow.addChild(tdFoot);
    tfoot.addChild(footRow);

    table.addChild(thead);
    table.addChild(tbody);
    table.addChild(tfoot);

    expect(table.tHead).toBe(thead);
    expect(table.tBodies).toEqual([tbody]);
    expect(table.tFoot).toBe(tfoot);
    expect(table.rows).toEqual([headerRow, bodyRow, footRow]);
    expect(headerRow.cells).toEqual([th1, th2]);
    expect(bodyRow.cells).toEqual([td1, td2]);

    expect(buildMasonCssBlock(table)).toContain('display:flex');
    expect(buildMasonCssBlock(table)).toContain('flex-direction:column');
    expect(buildMasonCssBlock(headerRow)).toContain('flex-direction:row');
    expect(td2.flexGrow).toBe(2);
    expect(th1.fontWeight).toBe('bold');
    expect(th1.textAlignment).toBe('center');
  });
});

describe('<select> & <option>', () => {
  it('manages options, selectedIndex, value, disabled options, optgroups, and emits change events', () => {
    const select = new MasonSelect();
    const optA = new MasonOption();
    optA.value = 'a';
    optA.label = 'Alpha';
    optA.text = 'Alpha';

    const optB = new MasonOption();
    optB.value = 'b';
    optB.label = 'Beta';
    optB.text = 'Beta';
    optB.disabled = true;

    const group = new MasonOptGroup();
    group.label = 'More';
    const optC = new MasonOption();
    optC.value = 'c';
    optC.label = 'Gamma';
    optC.text = 'Gamma';
    group.addChild(optC);

    select.addChild(optA);
    select.addChild(optB);
    select.addChild(group);

    expect(select.options).toEqual([optA, optB, optC]);
    expect(select.length).toBe(3);
    expect(select.selectedIndex).toBe(0);
    expect(select.value).toBe('a');
    expect(optA.selected).toBe(true);
    expect(optC.index).toBe(2);

    const changes: Array<{ value: string; selectedIndex: number }> = [];
    select.on('change', (ev: any) => {
      changes.push({ value: ev.value, selectedIndex: ev.selectedIndex });
    });

    // Disabled option cannot be selected
    select.selectedIndex = 1;
    expect(select.selectedIndex).toBe(0);
    expect(changes).toHaveLength(0);

    // Select option C by value
    select.value = 'c';
    expect(select.selectedIndex).toBe(2);
    expect(select.value).toBe('c');
    expect(optC.selected).toBe(true);
    expect(optA.selected).toBe(false);
    expect(changes).toEqual([{ value: 'c', selectedIndex: 2 }]);

    // Select option A via selectOption
    expect(select.selectOption(0)).toBe(true);
    expect(select.value).toBe('a');
    expect(changes).toHaveLength(2);
    expect(changes[1]).toEqual({ value: 'a', selectedIndex: 0 });
  });

  it('resolves value assigned before options are appended', () => {
    const select = new MasonSelect();
    select.value = 'dark';
    const light = new MasonOption();
    light.value = 'light';
    light.text = 'Light';
    const dark = new MasonOption();
    dark.value = 'dark';
    dark.text = 'Dark';
    select.addChild(light);
    select.addChild(dark);

    expect(select.selectedIndex).toBe(1);
    expect(select.value).toBe('dark');
  });
});

describe('textContent & safe innerHTML', () => {
  it('reads and replaces textContent cleanly across nested Mason trees', () => {
    const container = new MasonView();
    const p1 = new MasonP();
    p1.text = 'Hello ';
    const p2 = new MasonText();
    p2.text = 'World!';
    container.addChild(p1);
    container.addChild(p2);

    expect(container.textContent).toBe('Hello World!');
    expect(getTextContent(container)).toBe('Hello World!');

    setTextContent(container, 'Replaced');
    expect(container.textContent).toBe('Replaced');
    expect(container._children.length).toBe(1);
  });

  it('parses HTML fragments safely and builds Mason v2 trees with attributes while stripping scripts & unsafe handlers', () => {
    const ast = parseSimpleHtmlFragment(
      '<!-- comment --><div id="card" class="box primary" onclick="alert(1)" style="padding: 12; color: #123456">' +
        '<a href="https://nativescript.org">NativeScript &amp; Mason</a>' +
        '<a href="javascript:alert(2)">Bad Link</a>' +
        '<img src="https://example.com/logo.png" alt="Logo" />' +
        '<script>globalThis.__xss = true;</script>' +
        '<iframe src="https://evil.test"></iframe>' +
        '</div>',
    );

    expect(ast).toHaveLength(1);
    const rootEl = ast[0] as any;
    expect(rootEl.tag).toBe('div');
    expect(rootEl.attrs.id).toBe('card');
    expect(rootEl.attrs.class).toBe('box primary');
    expect(rootEl.attrs.onclick).toBeUndefined();

    const host = new MasonView();
    host.innerHTML =
      '<div id="card" class="box primary" onclick="alert(1)" style="padding: 12">' +
      '<a href="https://nativescript.org">NativeScript &amp; Mason</a>' +
      '<a href="javascript:alert(2)">Bad Link</a>' +
      '<img src="https://example.com/logo.png" alt="Logo" />' +
      '<details open><summary>Toggle</summary><p>Detail text</p></details>' +
      '<select><option value="x">Ex</option><option value="y" selected>Why</option></select>' +
      '<script>throw new Error("should never run")</script>' +
      '</div>';

    expect((globalThis as any).__xss).toBeUndefined();
    expect(host._children).toHaveLength(1);
    const card = host._children[0] as MasonView;
    expect(card.id).toBe('card');
    expect(card.className).toBe('box primary');
    expect(card.paddingTop).toBe(12);

    const [goodLink, badLink, img, details, select] = card._children;
    expect(goodLink).toBeInstanceOf(MasonA);
    expect((goodLink as MasonA).href).toBe('https://nativescript.org');
    expect((goodLink as MasonA).text).toBe('NativeScript & Mason');

    expect(badLink).toBeInstanceOf(MasonA);
    expect((badLink as MasonA).href).toBe('');

    expect(img).toBeInstanceOf(MasonImage);
    expect((img as MasonImage).src).toBe('https://example.com/logo.png');

    expect(details).toBeInstanceOf(MasonDetails);
    expect((details as MasonDetails).open).toBe(true);

    expect(select).toBeInstanceOf(MasonSelect);
    expect((select as MasonSelect).value).toBe('y');

    const serialized = getInnerHtml(host);
    expect(serialized).toContain('id="card"');
    expect(serialized).toContain('href="https://nativescript.org"');
    expect(serialized).not.toContain('<script');

    // Also test direct setInnerHtml replacement
    setInnerHtml(host, '<p>Fresh</p>');
    expect(host._children).toHaveLength(1);
    expect(host._children[0]).toBeInstanceOf(MasonP);
    expect(host.textContent).toBe('Fresh');
  });
});

describe('MASON_V2_ELEMENTS & buildMasonCssBlock wiring', () => {
  it('registers all new HTML elements and PascalCase aliases in MASON_V2_ELEMENTS', () => {
    const tags = new Set(MASON_V2_ELEMENTS.map((d) => d.tag));
    for (const expected of [
      'details',
      'summary',
      'table',
      'thead',
      'tbody',
      'tfoot',
      'tr',
      'th',
      'td',
      'select',
      'option',
      'Details',
      'Summary',
      'Table',
      'Thead',
      'Tbody',
      'Tfoot',
      'Tr',
      'Th',
      'Td',
      'Select',
      'Option',
    ]) {
      expect(tags.has(expected)).toBe(true);
    }

    const registered = new Map<string, new () => any>();
    registerMasonElements((tag, resolver) => {
      registered.set(tag, resolver());
    });
    expect(registered.get('details')).toBe(MasonDetails);
    expect(registered.get('summary')).toBe(MasonSummary);
    expect(registered.get('table')).toBe(MasonTable);
    expect(registered.get('select')).toBe(MasonSelect);
    expect(registered.get('option')).toBe(MasonOption);
  });

  it('serializes container-type, container-name, outline, outline-offset, user-select, box-sizing, animation, and animation-* in buildMasonCssBlock()', () => {
    const view = new MasonView();
    (view as any).boxSizing = 'content-box';
    (view as any).userSelect = 'none';
    (view as any).outline = '2px solid #2563eb';
    (view as any).outlineOffset = 4;
    (view as any).containerType = 'inline-size';
    (view as any).containerName = 'card-shell';
    (view as any).animation = 'fadeIn 300ms ease-out forwards';
    (view as any).animationName = 'fadeIn';
    (view as any).animationDuration = '300ms';
    (view as any).animationTimingFunction = 'ease-out';
    (view as any).animationDelay = '50ms';
    (view as any).animationIterationCount = 'infinite';
    (view as any).animationDirection = 'alternate';
    (view as any).animationFillMode = 'both';
    (view as any).animationPlayState = 'running';

    const css = buildMasonCssBlock(view);
    expect(css).toContain('box-sizing:content-box');
    expect(css).toContain('user-select:none');
    expect(css).toContain('outline:2px solid #2563eb');
    expect(css).toContain('outline-offset:4px');
    expect(css).toContain('container-type:inline-size');
    expect(css).toContain('container-name:card-shell');
    expect(css).toContain('animation:fadeIn 300ms ease-out forwards');
    expect(css).toContain('animation-name:fadeIn');
    expect(css).toContain('animation-duration:300ms');
    expect(css).toContain('animation-timing-function:ease-out');
    expect(css).toContain('animation-delay:50ms');
    expect(css).toContain('animation-iteration-count:infinite');
    expect(css).toContain('animation-direction:alternate');
    expect(css).toContain('animation-fill-mode:both');
    expect(css).toContain('animation-play-state:running');
  });
});
