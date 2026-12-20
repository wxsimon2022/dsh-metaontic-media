import ts from 'typescript-eslint'
export default [
  { ignores: ['**/dist/**'] },
  ...ts.configs.recommended,
  {
    files: ['packages/core/src/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', 'process', 'fetch', 'require'],
    },
  },
]
