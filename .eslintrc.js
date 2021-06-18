module.exports = {
  env: {
    browser: true,
    commonjs: true,
    es2021: true,
  },
  extends: [
    'airbnb-base',
  ],
  parserOptions: {
    ecmaVersion: 12,
  },
  rules: {
    'no-console': 0,
    'import/no-extraneous-dependencies': 0,
    'linebreak-style': 0,
    'no-restricted-syntax': 0,
    'no-await-in-loop': 0,
    'no-shadow': 0,
    'prefer-arrow-callback': 0,
    'no-use-before-define': 0,
    'no-param-reassign': 0,
    'no-continue': 0,
  },
};
