import { useCallback, useEffect, useState } from 'react';
import { View, useNsReactHost } from '@ns-experiment/react';
import type { AppRoute, DemoPath } from './demos.js';
import { screenStyle } from './shared/styles.js';
import { HomeScreen } from './home/HomeScreen.js';
import { FlexboxDemo } from './demos/FlexboxDemo.js';
import { GridDemo } from './demos/GridDemo.js';
import { SpacingDemo } from './demos/SpacingDemo.js';
import { DisplayDemo } from './demos/DisplayDemo.js';
import { TypographyDemo } from './demos/TypographyDemo.js';
import { HooksDemo } from './demos/HooksDemo.js';
import { ControlsDemo } from './demos/ControlsDemo.js';
import { HnDemo } from './demos/HnDemo.js';
import { BenchDemo } from './demos/BenchDemo.js';

export function App() {
  const host = useNsReactHost();
  const [route, setRoute] = useState<AppRoute>('home');

  const goHome = useCallback((): void => {
    setRoute('home');
  }, []);

  const navigate = useCallback((path: DemoPath): void => {
    setRoute(path);
  }, []);

  useEffect(() => {
    if (!host) return;
    if (route === 'home') {
      host.setBackHandler(null);
      return;
    }
    host.setBackHandler(() => {
      setRoute('home');
    });
    return () => {
      host.setBackHandler(null);
    };
  }, [host, route]);

  const renderScreen = () => {
    switch (route) {
      case 'home':
        return <HomeScreen onNavigate={navigate} />;
      case 'flexbox':
        return <FlexboxDemo onBack={goHome} />;
      case 'grid':
        return <GridDemo onBack={goHome} />;
      case 'spacing':
        return <SpacingDemo onBack={goHome} />;
      case 'display':
        return <DisplayDemo onBack={goHome} />;
      case 'typography':
        return <TypographyDemo onBack={goHome} />;
      case 'hooks':
        return <HooksDemo onBack={goHome} />;
      case 'controls':
        return <ControlsDemo onBack={goHome} />;
      case 'hn':
        return <HnDemo onBack={goHome} />;
      case 'bench':
        return <BenchDemo onBack={goHome} />;
    }
  };

  return <View style={screenStyle}>{renderScreen()}</View>;
}
