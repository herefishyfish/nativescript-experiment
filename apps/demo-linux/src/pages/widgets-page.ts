/**
 * Page 3: Widgets — Interactive Buttons, live TextField with echo & character count,
 * GNOME Adwaita Switch toggles, Slider controlling a live Progress bar + readout, and ActivityIndicator.
 */

import {
  ActivityIndicator,
  GridLayout,
  Label,
  Progress,
  ScrollView,
  Slider,
  StackLayout,
  Switch,
  TextField,
} from '@ns-experiment/compat';
import type { ThemeController } from '../theme.js';
import {
  makeBadge,
  makeButton,
  makeCard,
  makeLabel,
  makePageHeader,
  type ShowcasePage,
} from '../ui-helpers.js';

export interface WidgetsPageHandle extends ShowcasePage {
  readonly textField: TextField;
  readonly switchWidgets: readonly Switch[];
  readonly slider: Slider;
  readonly getState: () => {
    lastButton: string;
    buttonClicks: number;
    inputText: string;
    switches: [boolean, boolean, boolean];
    sliderValue: number;
    spinnerBusy: boolean;
  };
  readonly setInputText: (text: string) => void;
  readonly setSliderValue: (val: number) => void;
  readonly toggleSwitch: (index: 0 | 1 | 2) => void;
}

export function createWidgetsPage(theme: ThemeController): WidgetsPageHandle {
  let lastButton = 'None';
  let buttonClicks = 0;
  const switchStates: [boolean, boolean, boolean] = [true, false, true];
  let currentSliderVal = 64;
  let spinnerBusy = true;

  const scroll = new ScrollView();
  scroll.orientation = 'vertical';

  const body = new StackLayout();
  body.orientation = 'vertical';
  body.padding = 20;
  body.gap = 12;

  body.addChild(
    makePageHeader(
      theme,
      'Interactive Core Widgets',
      'Native GTK4 + Cairo controls wired through @ns-experiment/compat events and properties.',
    ),
  );

  // --- 1. Buttons (Primary / Secondary / Danger) ---
  const btnCard = makeCard(theme, { padding: 16, gap: 10 });
  const btnHeader = new GridLayout();
  btnHeader.columns = '*, auto';
  btnHeader.rows = 'auto';

  const btnTitle = makeLabel(theme, 'Buttons (Suggested / Default / Destructive)', {
    fontSize: 15,
    bold: true,
    height: 22,
  });
  GridLayout.setColumn(btnTitle, 0);

  const btnStatusBadge = makeBadge(
    theme,
    'Clicks: 0',
    (p) => ({ bg: p.accentSoft, fg: p.accent }),
    112,
  );
  GridLayout.setColumn(btnStatusBadge, 1);

  btnHeader.addChild(btnTitle);
  btnHeader.addChild(btnStatusBadge);
  btnCard.addChild(btnHeader);

  const btnFeedback = makeLabel(theme, 'Press any button to dispatch a native GTK4 tap event.', {
    fontSize: 12,
    height: 18,
    color: (p) => p.textMuted,
  });

  const recordButton = (label: string): void => {
    lastButton = label;
    buttonClicks++;
    btnStatusBadge.text = `Clicks: ${buttonClicks}`;
    btnFeedback.text = `Last pressed: ${label}  •  Total taps: ${buttonClicks}`;
  };

  const btnRow = new StackLayout();
  btnRow.orientation = 'horizontal';
  btnRow.gap = 10;
  btnRow.height = 38;

  btnRow.addChild(
    makeButton(theme, 'Suggested Action', {
      variant: 'primary',
      width: 156,
      height: 36,
      onTap: () => recordButton('Suggested Action'),
    }),
  );
  btnRow.addChild(
    makeButton(theme, 'Secondary', {
      variant: 'secondary',
      width: 126,
      height: 36,
      onTap: () => recordButton('Secondary'),
    }),
  );
  btnRow.addChild(
    makeButton(theme, 'Destructive', {
      variant: 'danger',
      width: 124,
      height: 36,
      onTap: () => recordButton('Destructive'),
    }),
  );

  btnCard.addChild(btnRow);
  btnCard.addChild(btnFeedback);
  body.addChild(btnCard);

  // --- 2. Live TextField ---
  const textCard = makeCard(theme, { padding: 16, gap: 10 });
  const textHeader = new GridLayout();
  textHeader.columns = '*, auto';
  textHeader.rows = 'auto';

  const textTitle = makeLabel(theme, 'TextField — Live Keyboard Input & Echo', {
    fontSize: 15,
    bold: true,
    height: 22,
  });
  GridLayout.setColumn(textTitle, 0);

  const charCountBadge = makeBadge(
    theme,
    '0 chars',
    (p) => ({ bg: p.secondaryBtnBg, fg: p.textSecondary }),
    96,
  );
  GridLayout.setColumn(charCountBadge, 1);

  textHeader.addChild(textTitle);
  textHeader.addChild(charCountBadge);
  textCard.addChild(textHeader);

  const inputRow = new GridLayout();
  inputRow.columns = '*, auto';
  inputRow.rows = 'auto';
  inputRow.columnGap = 10;

  const textField = new TextField();
  textField.hint = 'Click here and type with your keyboard...';
  textField.text = 'Hello Linux GTK4 + Cairo!';
  textField.height = 38;
  textField.fontSize = 14;
  textField.paddingLeft = 12;
  textField.paddingRight = 12;
  textField.borderRadius = 8;
  textField.borderWidth = 1;
  GridLayout.setColumn(textField, 0);

  theme.bind((p) => {
    textField.backgroundColor = p.inputBg;
    textField.color = p.textPrimary;
    textField.placeholderColor = p.textMuted;
    textField.borderColor = p.borderStrong;
  });

  const echoLabel = makeLabel(theme, '', {
    fontSize: 13,
    height: 24,
    color: (p) => p.accent,
  });

  const syncTextEcho = (value: string): void => {
    const trimmed = value.trim();
    const words = trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
    charCountBadge.text = `${value.length} chars`;
    echoLabel.text =
      value.length > 0
        ? `Echo: "${value}" (${words} word${words === 1 ? '' : 's'})`
        : 'Echo: (empty — start typing above)';
  };

  textField.on('textChange', () => {
    syncTextEcho(textField.text ?? '');
  });

  const clearBtn = makeButton(theme, 'Clear', {
    variant: 'secondary',
    width: 82,
    height: 38,
    onTap: () => {
      textField.text = '';
      syncTextEcho('');
    },
  });
  GridLayout.setColumn(clearBtn, 1);

  inputRow.addChild(textField);
  inputRow.addChild(clearBtn);
  textCard.addChild(inputRow);
  textCard.addChild(echoLabel);
  body.addChild(textCard);
  syncTextEcho(textField.text ?? '');

  // --- 3. Switch Toggles ---
  const switchCard = makeCard(theme, { padding: 16, gap: 10 });
  const switchHeader = new GridLayout();
  switchHeader.columns = '*, auto';
  switchHeader.rows = 'auto';

  const switchTitle = makeLabel(theme, 'Switch Toggles (GNOME Adwaita Pills)', {
    fontSize: 15,
    bold: true,
    height: 22,
  });
  GridLayout.setColumn(switchTitle, 0);

  const switchCountBadge = makeBadge(
    theme,
    '2 / 3 ON',
    (p) => ({ bg: p.successSoft, fg: p.success }),
    96,
  );
  GridLayout.setColumn(switchCountBadge, 1);

  switchHeader.addChild(switchTitle);
  switchHeader.addChild(switchCountBadge);
  switchCard.addChild(switchHeader);

  const switchDefs: Array<{ title: string; desc: string; idx: 0 | 1 | 2 }> = [
    { title: 'Cairo Anti-Aliased Vector Surface', desc: 'Sub-pixel Cairo + PangoCairo drawing area', idx: 0 },
    { title: 'Verbose SAB Ring Tracing', desc: 'Log flushed command batches', idx: 1 },
    { title: 'Smooth Wayland Wheel Physics', desc: 'Sub-pixel GTK4 scroll controller inertia', idx: 2 },
  ];

  const switchWidgets: Switch[] = [];
  const switchBadges: Label[] = [];

  const refreshSwitchSummary = (): void => {
    const enabledCount = switchStates.filter(Boolean).length;
    switchCountBadge.text = `${enabledCount} / ${switchStates.length} ON`;
  };

  for (const def of switchDefs) {
    const row = new GridLayout();
    row.columns = '*, auto, auto';
    row.rows = 'auto';
    row.columnGap = 12;
    row.padding = 8;
    row.borderRadius = 8;
    theme.bind((p) => {
      row.backgroundColor = p.surfaceSubtle;
    });

    const meta = new StackLayout();
    meta.orientation = 'vertical';
    meta.gap = 2;
    GridLayout.setColumn(meta, 0);
    meta.addChild(makeLabel(theme, def.title, { fontSize: 13, bold: true, height: 18 }));
    meta.addChild(
      makeLabel(theme, def.desc, { fontSize: 11, height: 16, color: (p) => p.textMuted }),
    );

    const pill = makeBadge(
      theme,
      switchStates[def.idx] ? 'ON' : 'OFF',
      (p) =>
        switchStates[def.idx]
          ? { bg: p.successSoft, fg: p.success }
          : { bg: p.surfaceElevated, fg: p.textMuted },
      54,
    );
    pill.verticalAlignment = 'center';
    GridLayout.setColumn(pill, 1);
    switchBadges.push(pill);

    const sw = new Switch();
    sw.checked = switchStates[def.idx];
    sw.width = 48;
    sw.height = 26;
    sw.verticalAlignment = 'center';
    GridLayout.setColumn(sw, 2);
    theme.bind((p) => {
      sw.color = p.accent;
      sw.offBackgroundColor = p.borderStrong;
    });

    sw.on('checkedChange', () => {
      const checked = Boolean(sw.checked);
      switchStates[def.idx] = checked;
      pill.text = checked ? 'ON' : 'OFF';
      const p = theme.palette;
      pill.backgroundColor = checked ? p.successSoft : p.surfaceElevated;
      pill.color = checked ? p.success : p.textMuted;
      refreshSwitchSummary();
    });

    switchWidgets.push(sw);
    row.addChild(meta);
    row.addChild(pill);
    row.addChild(sw);
    switchCard.addChild(row);
  }
  body.addChild(switchCard);

  // --- 4. Slider + Progress Bar ---
  const sliderCard = makeCard(theme, { padding: 16, gap: 10 });
  const sliderHeader = new GridLayout();
  sliderHeader.columns = '*, auto';
  sliderHeader.rows = 'auto';

  const sliderTitle = makeLabel(theme, 'Slider -> Live Progress Bar', {
    fontSize: 15,
    bold: true,
    height: 22,
  });
  GridLayout.setColumn(sliderTitle, 0);

  const sliderReadout = makeBadge(
    theme,
    `${currentSliderVal}%`,
    (p) => ({ bg: p.accentSoft, fg: p.accent }),
    76,
  );
  GridLayout.setColumn(sliderReadout, 1);

  sliderHeader.addChild(sliderTitle);
  sliderHeader.addChild(sliderReadout);
  sliderCard.addChild(sliderHeader);

  const slider = new Slider();
  slider.minValue = 0;
  slider.maxValue = 100;
  slider.value = currentSliderVal;
  slider.height = 28;
  theme.bind((p) => {
    slider.color = p.accent;
  });

  const progress = new Progress();
  progress.maxValue = 100;
  progress.value = currentSliderVal;
  progress.height = 10;
  progress.borderRadius = 5;
  theme.bind((p) => {
    progress.color = p.accent;
    progress.backgroundColor = p.stageBg;
  });

  const syncSlider = (val: number): void => {
    const clamped = Math.max(0, Math.min(100, Math.round(val)));
    currentSliderVal = clamped;
    if (Math.round(slider.value) !== clamped) {
      slider.value = clamped;
    }
    progress.value = clamped;
    sliderReadout.text = `${clamped}%`;
  };

  slider.on('valueChange', () => {
    syncSlider(Number(slider.value) || 0);
  });

  const presetRow = new StackLayout();
  presetRow.orientation = 'horizontal';
  presetRow.gap = 8;
  presetRow.height = 32;
  for (const pct of [15, 45, 75, 100]) {
    presetRow.addChild(
      makeButton(theme, `${pct}%`, {
        variant: 'secondary',
        width: 68,
        height: 30,
        fontSize: 12,
        onTap: () => syncSlider(pct),
      }),
    );
  }

  sliderCard.addChild(slider);
  sliderCard.addChild(progress);
  sliderCard.addChild(presetRow);
  body.addChild(sliderCard);

  // --- 5. ActivityIndicator ---
  const spinnerCard = makeCard(theme, { padding: 16, gap: 10 });
  const spinnerRow = new GridLayout();
  spinnerRow.columns = 'auto, *, auto';
  spinnerRow.rows = 'auto';
  spinnerRow.columnGap = 14;

  const indicator = new ActivityIndicator();
  indicator.busy = spinnerBusy;
  indicator.width = 36;
  indicator.height = 36;
  indicator.verticalAlignment = 'center';
  GridLayout.setColumn(indicator, 0);
  theme.bind((p) => {
    indicator.color = p.accent;
  });

  const spinnerMeta = new StackLayout();
  spinnerMeta.orientation = 'vertical';
  spinnerMeta.gap = 2;
  spinnerMeta.verticalAlignment = 'center';
  GridLayout.setColumn(spinnerMeta, 1);
  spinnerMeta.addChild(
    makeLabel(theme, 'ActivityIndicator (Animated Spinner)', {
      fontSize: 15,
      bold: true,
      height: 22,
    }),
  );
  const spinnerStatus = makeLabel(theme, 'Status: Running (60fps Cairo arc)', {
    fontSize: 12,
    height: 18,
    color: (p) => p.textMuted,
  });
  spinnerMeta.addChild(spinnerStatus);

  const spinnerToggleBtn = makeButton(theme, 'Pause Spinner', {
    variant: 'secondary',
    width: 132,
    height: 34,
    verticalAlignment: 'center',
    onTap: () => {
      spinnerBusy = !spinnerBusy;
      indicator.busy = spinnerBusy;
      spinnerToggleBtn.text = spinnerBusy ? 'Pause Spinner' : 'Resume Spinner';
      spinnerStatus.text = spinnerBusy
        ? 'Status: Running (60fps Cairo arc)'
        : 'Status: Paused (busy = false)';
    },
  });
  GridLayout.setColumn(spinnerToggleBtn, 2);

  spinnerRow.addChild(indicator);
  spinnerRow.addChild(spinnerMeta);
  spinnerRow.addChild(spinnerToggleBtn);
  spinnerCard.addChild(spinnerRow);
  body.addChild(spinnerCard);

  scroll.content = body;

  return {
    id: 'widgets',
    title: 'Widgets',
    navLabel: 'Widgets',
    view: scroll,
    textField,
    switchWidgets,
    slider,
    getState: () => ({
      lastButton,
      buttonClicks,
      inputText: textField.text ?? '',
      switches: [switchStates[0], switchStates[1], switchStates[2]],
      sliderValue: currentSliderVal,
      spinnerBusy,
    }),
    setInputText(text: string): void {
      textField.text = text;
      syncTextEcho(text);
    },
    setSliderValue(val: number): void {
      syncSlider(val);
    },
    toggleSwitch(index: 0 | 1 | 2): void {
      const sw = switchWidgets[index];
      if (!sw) return;
      const next = !switchStates[index];
      sw.checked = next;
      switchStates[index] = next;
      const pill = switchBadges[index];
      if (pill) {
        pill.text = next ? 'ON' : 'OFF';
        const p = theme.palette;
        pill.backgroundColor = next ? p.successSoft : p.surfaceElevated;
        pill.color = next ? p.success : p.textMuted;
      }
      refreshSwitchSummary();
    },
  };
}
