import js from '@eslint/js';
import globals from 'globals';
export default [
  {ignores:['node_modules/**','dist/**','data/**','prototip1/**','**/.impeccable/**']},
  {files:['public/*.js','server/*.mjs','scripts/*.mjs','eslint.config.js'],...js.configs.recommended,
   languageOptions:{ecmaVersion:'latest',sourceType:'module',globals:{...globals.node,...globals.browser}},
   rules:{...js.configs.recommended.rules,'no-unused-vars':['error',{argsIgnorePattern:'^_'}]}},
];

