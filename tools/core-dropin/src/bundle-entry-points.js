import './globals/index.js';
import * as coreUIModules from './index.js';

if (typeof globalThis.registerModule === 'function') {
  globalThis.registerModule('@nativescript/core/ui', () => coreUIModules);
}
