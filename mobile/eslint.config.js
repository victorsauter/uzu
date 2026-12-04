// https://docs.expo.dev/guides/using-eslint/
const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier/flat');

// Charter guards (docs/design/charter.md, section 2 principle 7 "Tokens only"). Each guard is a
// `no-restricted-syntax` selector built from a list of key names. Shape of a selector:
//   Property[key.name=/^(padding|margin|...)$/][value.type='Literal'][value.value=type(number)][value.value!=0]
// that is: an object property with one of these keys whose value is directly a numeric literal other
// than 0. A negative number is a UnaryExpression around a Literal and has its own selector.
// Known limit: a literal inside a conditional or a computed expression (`cond ? 8 : 12`,
// `spacing.sm + 2`) is not caught.
const SPACING_KEYS = ['padding', 'margin'].flatMap((base) =>
  ['', 'Top', 'Bottom', 'Left', 'Right', 'Horizontal', 'Vertical', 'Start', 'End'].map(
    (side) => `${base}${side}`,
  ),
);
const SPACING_GAP_KEYS = [...SPACING_KEYS, 'gap', 'rowGap', 'columnGap'];
const TYPOGRAPHY_KEYS = ['fontSize', 'lineHeight', 'letterSpacing'];
const RADIUS_KEYS = [
  'borderRadius',
  ...['Top', 'Bottom'].flatMap((v) =>
    ['Left', 'Right', 'Start', 'End'].map((h) => `border${v}${h}Radius`),
  ),
];
const BORDER_WIDTH_KEYS = [
  'borderWidth',
  ...['Top', 'Bottom', 'Left', 'Right', 'Start', 'End'].map((side) => `border${side}Width`),
];
const SIZE_KEYS = ['minHeight', 'maxHeight', 'height', 'minWidth', 'maxWidth', 'width'];
const OFFSET_KEYS = ['top', 'bottom', 'left', 'right'];

const CHARTER_REFERENCE = 'See docs/design/charter.md (section 2 principle 7, and section 13).';
const keyPattern = (keys) => `[key.name=/^(${keys.join('|')})$/]`;
const guard = (keys, message) =>
  [
    `Property${keyPattern(keys)}[value.type='Literal'][value.value=type(number)][value.value!=0]`,
    `Property${keyPattern(keys)}[value.type='UnaryExpression'][value.argument.type='Literal'][value.argument.value!=0]`,
  ].map((selector) => ({ selector, message: `${message} ${CHARTER_REFERENCE}` }));

const CHARTER_GUARDS = [
  ...guard(SPACING_GAP_KEYS, 'Use a `spacing` token from useTheme() instead of a literal number.'),
  ...guard(
    TYPOGRAPHY_KEYS,
    'Use a `typography` role (the Text component) instead of a literal size, line height or letter spacing.',
  ),
  ...guard(RADIUS_KEYS, 'Use a `radii` token instead of a literal radius.'),
  ...guard(BORDER_WIDTH_KEYS, 'Use a `borderWidths` token instead of a literal border width.'),
  ...guard(
    SIZE_KEYS,
    'Use `controlHeights`, `rowHeights`, `avatarSizes` or `iconSizes` instead of a literal size.',
  ),
  ...guard(OFFSET_KEYS, 'Use a `spacing` token instead of a literal offset.'),
  {
    selector: `Property${keyPattern(['fontWeight'])}[value.type='Literal']`,
    message: `Use a \`typography\` role (the Text component) instead of a literal fontWeight. ${CHARTER_REFERENCE}`,
  },
  {
    selector:
      "JSXAttribute[name.name='size'][value.type='JSXExpressionContainer'][value.expression.type='Literal'][value.expression.value=type(number)]",
    message: `Use \`iconSizes\` or \`avatarSizes\` instead of a literal size. ${CHARTER_REFERENCE}`,
  },
];

// Files of src/components/ that are, or will be, the charter's primitives. They may hold the numbers
// of the charter until phase B moves them to tokens.
const CHARTER_PRIMITIVES = [
  'Text',
  'Button',
  'Chip',
  'Card',
  'Badge',
  'Banner',
  'TextField',
  'DateField',
  'DateTimeField',
  'Stepper',
  'SwitchRow',
  'ListItem',
  'Screen',
  'FormScroll',
  'Icon',
  'Avatar',
  'AvatarStack',
  'PressableScale',
  'Material',
  'EmptyState',
  'ErrorState',
  'LoadingState',
  'Skeleton',
  'ActionMenu',
  'AnchoredMenu',
  'MenuPill',
  'CentreTabBar',
].map((name) => `src/components/${name}.tsx`);

module.exports = defineConfig([
  globalIgnores(['dist/*', '.expo/*', 'coverage/*', 'src/api/schema.d.ts']),
  expoConfig,
  prettierConfig,
  {
    // Navigations triggered by a press go through one guard against repeated taps (src/lib/navigation.ts).
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/lib/navigation.ts', 'src/**/__tests__/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'expo-router',
              importNames: ['useRouter'],
              message:
                "Use useGuardedRouter from '@/lib/navigation': it ignores a repeated tap on the same destination.",
            },
          ],
        },
      ],
    },
  },
  {
    // Charter guards: warnings for now, errors at the end of the screen migration (docs/plan-ui-migration.md).
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/theme/**',
      'src/**/__tests__/**',
      'src/test/**',
      'src/devtools/**',
      'src/api/schema.d.ts',
      ...CHARTER_PRIMITIVES,
    ],
    rules: {
      'no-restricted-syntax': ['warn', ...CHARTER_GUARDS],
    },
  },
  {
    files: ['scripts/**/*.mjs', 'jest.config.js', 'jest.global-setup.js', 'eslint.config.js'],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        __dirname: 'readonly',
        module: 'writable',
        require: 'readonly',
      },
    },
  },
]);
