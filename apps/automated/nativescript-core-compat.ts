import { Application, Color, Screen } from '@ns-experiment/core';
import {
  addTaggedAdditionalCSS,
  ensureViewGestureSupport,
  setColorConstructor,
  setDefaultMediaQueryContextProvider,
  type ExternalColorConstructor,
} from '@ns-experiment/compat';

setColorConstructor(Color as unknown as ExternalColorConstructor);
ensureViewGestureSupport();
setDefaultMediaQueryContextProvider(() => ({
  width: Screen.mainScreen.widthDIPs,
  height: Screen.mainScreen.heightDIPs,
  orientation: Application.orientation() === 'landscape' ? 'landscape' : 'portrait',
  prefersColorScheme: Application.systemAppearance(),
}));
Application.on(Application.cssChangedEvent, (args) => {
  const cssText = (args as { cssText?: string }).cssText;
  if (typeof cssText === 'string' && cssText.length > 0) {
    addTaggedAdditionalCSS(cssText, '__app_css__');
  }
});

export * from '@ns-experiment/core';
export * from '@ns-experiment/compat';
