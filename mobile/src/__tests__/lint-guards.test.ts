// The project has no Node type definitions: only what this test uses is declared.
declare const __dirname: string;
declare const process: { execPath: string };
/* eslint-disable @typescript-eslint/no-require-imports */
const { execFileSync } = require('node:child_process') as {
  execFileSync(
    file: string,
    args: string[],
    options: { input: string; encoding: 'utf8'; cwd: string; timeout: number },
  ): string;
};
const { join } = require('node:path') as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

// The charter guards (eslint.config.js) are linted through the project's real ESLint configuration.
// ESLint cannot load a flat config inside Jest (it needs dynamic import), so one plain Node process
// lints all the samples with the ESLint API and prints the messages as JSON.
type Message = { ruleId: string | null; severity: number; message: string };
type Sample = { filePath: string; code: string };

const RUNNER = `
const { ESLint } = require('eslint');
(async () => {
  const samples = JSON.parse(require('fs').readFileSync(0, 'utf8'));
  const eslint = new ESLint();
  const out = [];
  for (const { filePath, code } of samples) {
    const [result] = await eslint.lintText(code, { filePath });
    out.push(result.messages);
  }
  process.stdout.write(JSON.stringify(out));
})();
`;

function lintAll(samples: Sample[]): Message[][] {
  const out = execFileSync(process.execPath, ['-e', RUNNER], {
    input: JSON.stringify(samples),
    encoding: 'utf8',
    cwd: join(__dirname, '..', '..'),
    timeout: 60000,
  });
  return JSON.parse(out) as Message[][];
}

const LITERALS = `
import { Icon } from '@/components/Icon';
export const a = { padding: 12, fontWeight: '700', marginTop: -4 };
export const b = <Icon size={18} />;
`;
const TOKENS = `
import { Icon } from '@/components/Icon';
export const a = { padding: spacing.md, margin: 0, paddingTop: 0 };
export const b = <Icon size={iconSizes.md} />;
`;

describe('charter lint guards', () => {
  const [literals = [], tokens = [], theme = []] = lintAll([
    { filePath: 'src/app/sample.tsx', code: LITERALS },
    { filePath: 'src/app/sample.tsx', code: TOKENS },
    { filePath: 'src/theme/sample.tsx', code: LITERALS },
  ]).map((messages) => messages.filter((m) => m.ruleId === 'no-restricted-syntax'));

  it('report as errors literal sizes, font weights and icon sizes', () => {
    expect(literals).toHaveLength(4);
    expect(literals.every((m) => m.severity === 2)).toBe(true);
    expect(literals.map((m) => m.message).join('\n')).toContain('docs/design/charter.md');
  });

  it('stay silent on tokens and on 0', () => {
    expect(tokens).toEqual([]);
  });

  it('do not apply under src/theme/', () => {
    expect(theme).toEqual([]);
  });
});
