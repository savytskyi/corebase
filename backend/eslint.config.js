'use strict';

const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
    {linterOptions: {reportUnusedDisableDirectives: 'error'}},
    js.configs.recommended,
    {
        languageOptions: {sourceType: 'commonjs', globals: globals.node},
        rules: {
            'dot-notation': 'error',
            eqeqeq: 'error',
            'no-var': 'error',
            'object-shorthand': 'error',
            'prefer-const': ['error', {destructuring: 'all'}],
            // `const {secret, ...rest} = row` is how a field is left out.
            'no-unused-vars': ['error', {ignoreRestSiblings: true}],
        },
    },
];
