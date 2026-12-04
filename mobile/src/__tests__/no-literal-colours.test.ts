// The project has no Node type definitions: only what this test uses is declared.
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readdirSync, readFileSync, statSync } = require('node:fs') as {
  readdirSync(path: string): string[];
  readFileSync(path: string, encoding: 'utf8'): string;
  statSync(path: string): { isDirectory(): boolean };
};
const { join, relative, sep } = require('node:path') as {
  join(...parts: string[]): string;
  relative(from: string, to: string): string;
  sep: string;
};
/* eslint-enable @typescript-eslint/no-require-imports */

// Charter principle 7 « Tokens only »: colours live in src/theme/. This test fails on a colour literal
// anywhere else in src/, unless the line is in ALLOWED. The list must be empty at the end of the
// screen migration (phase D of docs/plan-ui-migration.md).
const SRC = join(__dirname, '..');
const ROOT = join(SRC, '..');

// Entries are matched by file and trimmed line content, not by line number.
const ALLOWED: { file: string; line: string }[] = [
  { file: 'src/components/CentreTabBar.tsx', line: "shadowColor: '#000'," },
  { file: 'src/components/PhotoViewer.tsx', line: "const VIEWER_BACKGROUND = '#000000';" },
  { file: 'src/components/PhotoViewer.tsx', line: "const VIEWER_FOREGROUND = '#FFFFFF';" },
];

// A quoted string made only of a hex colour (#rgb, #rgba, #rrggbb, #rrggbbaa), or a colour function.
const HEX_STRING = /(['"`])#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\1/;
const COLOUR_FUNCTION = /\b(?:rgba?|hsla?)\(/;

function isExcluded(path: string): boolean {
  return (
    path.startsWith('src/theme/') ||
    path.startsWith('src/test/') ||
    path === 'src/api/schema.d.ts' ||
    path.split('/').includes('__tests__')
  );
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

describe('colour literals', () => {
  const found: { file: string; line: string }[] = [];
  for (const full of sourceFiles(SRC)) {
    const file = relative(ROOT, full).split(sep).join('/');
    if (isExcluded(file)) continue;
    for (const raw of readFileSync(full, 'utf8').split('\n')) {
      const line = raw.trim();
      if (HEX_STRING.test(line) || COLOUR_FUNCTION.test(line)) found.push({ file, line });
    }
  }
  const isAllowed = (entry: { file: string; line: string }) =>
    ALLOWED.some((a) => a.file === entry.file && a.line === entry.line);

  it('has no colour literal outside src/theme/ that is not in the allow list', () => {
    const offenders = found.filter((entry) => !isAllowed(entry));
    expect(offenders.map((o) => `${o.file}: ${o.line}`)).toEqual([]);
  });

  it('has no stale entry in the allow list', () => {
    const stale = ALLOWED.filter((a) => !found.some((f) => f.file === a.file && f.line === a.line));
    expect(stale.map((s) => `${s.file}: ${s.line}`)).toEqual([]);
  });
});
