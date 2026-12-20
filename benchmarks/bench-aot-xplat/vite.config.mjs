import { defineConfig } from 'vite';

export default defineConfig({
  define: {
    __BENCH_VERSIONS__: JSON.stringify({
      '@nativescript/core': '9.2.0-next.20',
      '@nstudio/nativescript-compiler': '9.2.0-alpha.57',
    }),
  },
});
