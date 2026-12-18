declare module 'virtual:ns-experiment/xml-modules' {
  import type { XmlModuleEntry } from '@ns-experiment/xml';

  export const xmlGlobalStyles: readonly string[];
  export const xmlModules: Readonly<Record<string, XmlModuleEntry>>;
  export function registerAllXmlModules(): void;
}

declare module '*.xml' {
  const xmlSource: string;
  export default xmlSource;
}
