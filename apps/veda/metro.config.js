// Expo's default config already supports npm workspaces (packages/core).
const { getDefaultConfig } = require("expo/metro-config");
const config = getDefaultConfig(__dirname);
// expo-sqlite ships a WebAssembly file; let Metro treat it as an asset.
config.resolver.assetExts.push("wasm");
module.exports = config;
