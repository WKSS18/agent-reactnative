const { defineConfig } = require("eslint/config");
const expo = require("eslint-config-expo/flat");
module.exports = defineConfig([
  ...expo,
  { ignores: ["dist/**"] },
  { files: ["app/(tabs)/notes.tsx"], rules: { "react-hooks/exhaustive-deps": "off" } },
]);
