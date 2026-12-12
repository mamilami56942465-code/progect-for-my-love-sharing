import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules'

export default [
  {
    ignores: [
      'dist/**',
      'server-dist/**',
      'node_modules/**',
      'coverage/**',
      '.playwright-cli/**',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
]
