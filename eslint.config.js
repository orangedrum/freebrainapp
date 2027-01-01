import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
      // Demoted to warnings 2026-12-30 (owner decision): the surfaces carrying
      // the `any`/empty-catch debt are slated for redesign, so CI must not
      // block on style debt. Warnings stay visible; correctness rules
      // (react-hooks/rules-of-hooks etc.) remain errors.
      "@typescript-eslint/no-explicit-any": "warn",
      "no-empty": "warn",
      "prefer-const": "warn",
      "max-lines": ["warn", { "max": 350, "skipBlankLines": true, "skipComments": true }],
    },
  },
  {
    files: ["src/components/ui/**/*.{ts,tsx}"],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },
  {
    files: ["tailwind.config.ts"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
);
