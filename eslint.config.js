// ESLint flat config. Style is Prettier's job, so eslint-config-prettier goes last.
import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'

export default defineConfig(
  // Son's files, owner paths, run records and tool output. See .prettierignore.
  { ignores: ['dist/', 'coverage/', 'planning/', '.github/', '.hydraloop/'] },
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        // tsconfig.test.json covers src/, test/ and vitest.config.ts (D-006).
        project: './tsconfig.test.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // No tsconfig covers the JavaScript files, so they get the rules without type info.
    files: ['**/*.js', '**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  prettier,
)
