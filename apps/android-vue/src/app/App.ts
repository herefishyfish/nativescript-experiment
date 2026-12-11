import { defineComponent, h, onUnmounted, ref, watch, type Component } from '@vue/runtime-core';
import { useNsVueHost } from '@ns-experiment/vue';
import { SHARED_STYLES, type DemoPath } from './demos.js';
import { HomeScreen } from './home/HomeScreen.js';
import { FlexboxDemo } from './demos/FlexboxDemo.js';
import { GridDemo } from './demos/GridDemo.js';
import { SpacingDemo } from './demos/SpacingDemo.js';
import { DisplayDemo } from './demos/DisplayDemo.js';
import { TypographyDemo } from './demos/TypographyDemo.js';
import { ReactivityDemo } from './demos/ReactivityDemo.js';
import { ControlsDemo } from './demos/ControlsDemo.js';
import { HackerNewsDemo } from './demos/HackerNewsDemo.js';
import { BenchDemo } from './demos/BenchDemo.js';

const DEMO_COMPONENTS: Readonly<Record<Exclude<DemoPath, 'home'>, Component>> = {
  flexbox: FlexboxDemo,
  grid: GridDemo,
  spacing: SpacingDemo,
  display: DisplayDemo,
  typography: TypographyDemo,
  reactivity: ReactivityDemo,
  controls: ControlsDemo,
  hn: HackerNewsDemo,
  bench: BenchDemo,
};

export const App = defineComponent({
  name: 'NsExperimentVueApp',
  setup() {
    const host = useNsVueHost();
    const route = ref<DemoPath>('home');

    const navigate = (next: DemoPath): void => {
      route.value = next;
    };

    const goHome = (): void => {
      route.value = 'home';
    };

    watch(
      route,
      (next) => {
        host?.setBackHandler(next === 'home' ? null : goHome);
      },
      { immediate: true },
    );

    onUnmounted(() => {
      host?.setBackHandler(null);
    });

    return () => {
      const current = route.value;
      const screen =
        current === 'home'
          ? h(HomeScreen, { onNavigate: navigate })
          : h(DEMO_COMPONENTS[current], { onBack: goHome });

      return h('div', { style: SHARED_STYLES.screenHost }, [screen]);
    };
  },
});
