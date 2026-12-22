import js from "@eslint/js";
import globals from "globals";

/** Files allowed to touch the page. Everything else in src/ is plain logic that also runs in Node. */
const DOM_FILES = ["src/main.js", "src/builder.js", "src/dashboard.js", "src/popout.js"];

export default [
  { ignores: ["node_modules/"] },
  js.configs.recommended,
  {
    rules: {
      eqeqeq: "error",
      "no-var": "error",
      "prefer-const": "error",
      "no-unused-vars": ["error", { args: "after-used", caughtErrors: "none" }],
    },
  },
  // No globals here on purpose: using `document` or `window` in the engine is a lint error.
  { files: ["src/**/*.js"], ignores: DOM_FILES, languageOptions: { globals: {} } },
  { files: DOM_FILES, languageOptions: { globals: globals.browser } },
  { files: ["scripts/**/*.js", "test/**/*.js", "eslint.config.js"], languageOptions: { globals: globals.node } },
];
