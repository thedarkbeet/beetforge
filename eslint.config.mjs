import antfu from "@antfu/eslint-config";

export default antfu(
  {
    type: "app",
    nextjs: true,
    typescript: true,
    formatters: true,
    stylistic: {
      indent: 2,
      semi: true,
      quotes: "double",
    },
    ignores: [".pnpm-store/*", "prisma/migrations/*", "tests/*"],
  },
  {
    rules: {
      "ts/no-redeclare": "off",
      "ts/consistent-type-definitions": ["error", "type"],
      "no-console": ["warn"],
      "antfu/no-top-level-await": ["off"],
      "node/prefer-global/process": ["off"],
      "node/no-process-env": ["error"],
      "perfectionist/sort-imports": [
        "error",
        {},
      ],
      "unicorn/filename-case": [
        "error",
        {
          case: "kebabCase",
          ignore: ["README.md", "node_modules", "LICENSE", ".pnpm-store", "prisma/migrations", "tests"],
        },
      ],
    },
  },
  {
    files: ["prisma.config.ts", "prisma.ts"],
    rules: {
      "node/no-process-env": ["off"],
    },
  },
  {
    files: ["**/migrations/migration_lock.toml"],
    rules: {
      "unicorn/filename-case": "off",
    },
  },
  {
    files: ["**/*.md", "**/*.md/**"],
    rules: {
      "unicorn/filename-case": "off",
    },
  },
);
