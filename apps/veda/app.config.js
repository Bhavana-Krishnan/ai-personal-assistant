// Adds the website's sub-path when building for GitHub Pages
// (EXPO_BASE_URL=/ai-personal-assistant). Local development is unaffected.
module.exports = ({ config }) => {
  const baseUrl = process.env.EXPO_BASE_URL;
  return baseUrl ? { ...config, experiments: { ...(config.experiments || {}), baseUrl } } : config;
};
