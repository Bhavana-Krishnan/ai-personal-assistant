// Expo's default config already supports npm workspaces (packages/core).
const { getDefaultConfig } = require("expo/metro-config");
module.exports = getDefaultConfig(__dirname);
