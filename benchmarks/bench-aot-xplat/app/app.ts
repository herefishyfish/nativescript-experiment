import { startShell } from './ns-common/shell';
import { build } from './scenarios';

startShell({ app: 'bench-aot-xplat', title: 'NS Compiled (alpha.57)', build });
