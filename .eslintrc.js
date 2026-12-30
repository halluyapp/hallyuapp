module.exports = {
  root: true,
  extends: ['expo'],
  // `supabase/functions/` runs on Deno, not in the Expo/Metro toolchain: it imports through jsr: and
  // uses Deno globals, so both eslint and tsc exclude it (see tsconfig.json). The migrations, seed,
  // config and the type contract under supabase/ ARE linted/typechecked.
  ignorePatterns: [
    'dist/',
    'android/',
    'ios/',
    'node_modules/',
    '.expo/',
    'babel.config.js',
    'eslint.config.js',
    'supabase/functions/',
  ],
  rules: {
    'no-unused-vars': 'off',
    // eslint-config-expo 58 ships the React Compiler checks of eslint-plugin-react-hooks 7. The app
    // does not use the React Compiler yet, so these advisory checks stay warnings, not CI failures.
    'react-hooks/set-state-in-effect': 'warn',
    'react-hooks/purity': 'warn',
    'react-hooks/refs': 'warn',
    'react-hooks/immutability': 'warn',
    'react-hooks/preserve-manual-memoization': 'warn',
    'react-hooks/static-components': 'warn',
    'react-hooks/use-memo': 'warn',
    'react-hooks/incompatible-library': 'warn',
    'react-hooks/globals': 'warn',
    'react-hooks/error-boundaries': 'warn',
    'react-hooks/unsupported-syntax': 'warn',
    'react-hooks/config': 'warn',
    'react-hooks/gating': 'warn',
  },
};