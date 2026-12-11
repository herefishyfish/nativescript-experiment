export default {
  id: 'org.nativescript.experiment.demo',
  appPath: 'src',
  appResourcesPath: 'App_Resources',
  android: {
    v8Flags: '--expose_gc',
    markingMode: 'none',
    codeCache: true,
  },
  cli: {
    packageManager: 'yarn',
    additionalPathsToClean: ['.ns-vite-build', 'dist'],
  },
};
