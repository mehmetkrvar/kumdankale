module.exports = function (api) {
  api.cache(true);
  return {
    // The preset's automatic worklets plugin is disabled so the Reanimated
    // plugin is registered exactly once, explicitly, as the LAST plugin.
    presets: [['babel-preset-expo', { reanimated: false, worklets: false }]],
    plugins: ['react-native-reanimated/plugin'],
  };
};
