import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    // security-reports/evidence holds captured production bundles (minified third-party JS), not source.
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/coverage/**",
      "backend/drizzle/**",
      "security-reports/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  // Node packages
  {
    files: ["shared/**/*.ts", "backend/**/*.ts", "mcp/**/*.ts", "*.js", "**/*.config.{js,ts}"],
    languageOptions: { globals: globals.node },
  },
  // Browser apps
  {
    files: [
      "frontend/src/**/*.{ts,tsx}",
      "admin/src/**/*.{ts,tsx}",
      "markdown/{src,test}/**/*.{ts,tsx}",
    ],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks, "react-refresh": reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },
);
