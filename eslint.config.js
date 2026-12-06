import js from "@eslint/js";
import globals from "globals";

const noComments = {
  meta: { type: "problem", messages: { found: "Comments are not allowed in this codebase." } },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          context.report({ loc: comment.loc, messageId: "found" });
        }
      },
    };
  },
};

export default [
  { ignores: ["dist/**", "node_modules/**", "test-results/**"] },
  { linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" } },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module" },
    plugins: { local: { rules: { "no-comments": noComments } } },
    rules: {
      "local/no-comments": "error",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      eqeqeq: ["error", "smart"],
      "prefer-const": "error",
    },
  },
  { files: ["src/**/*.js"], languageOptions: { globals: { ...globals.browser, ...globals.webextensions } } },
  { files: ["scripts/**/*.js", "eslint.config.js", "vitest.config.js"], languageOptions: { globals: globals.node } },
  { files: ["scripts/e2e.js", "scripts/icons.js"], languageOptions: { globals: { ...globals.node, ...globals.browser, ...globals.webextensions } } },
  { files: ["tests/**/*.js"], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
