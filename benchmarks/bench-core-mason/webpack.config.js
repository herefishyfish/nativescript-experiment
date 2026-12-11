const webpack = require('@nativescript/webpack');

module.exports = (env) => {
  webpack.init(env);

  webpack.chainWebpack((config) => {
    config.plugin('DefinePlugin').tap((args) => {
      Object.assign(args[0], {
        __LINUX__: false,
        __WINDOWS__: false,
        __APPLE__: false,
      });
      return args;
    });
  });

  return webpack.resolveConfig();
};
