import {
  registerAllXmlModules,
  xmlGlobalStyles,
  xmlModules,
} from 'virtual:ns-experiment/xml-modules';
import {
  VERIFY_TAG,
  runNativeScriptXmlApp,
  type AndroidRuntimeBridge,
} from '@ns-experiment/xml';

export {
  VERIFY_TAG,
  registerAllXmlModules,
  xmlGlobalStyles,
  xmlModules,
  type AndroidRuntimeBridge,
};

runNativeScriptXmlApp({ moduleName: 'app-root' });
