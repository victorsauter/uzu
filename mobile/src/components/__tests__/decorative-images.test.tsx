import { screen } from '@testing-library/react-native';

import { renderWithTheme } from '@/test/render';

import { Avatar } from '..';

// The project has no Node type definitions: only what this test uses is declared.
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('node:fs') as { readFileSync(path: string, encoding: 'utf8'): string };
const path = require('node:path') as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

const source = (...parts: string[]) =>
  fs.readFileSync(path.join(__dirname, '..', '..', ...parts), 'utf8');

describe('decorative images', () => {
  it('an avatar keeps its name for a screen reader by default', async () => {
    await renderWithTheme(<Avatar name="Camille Test" />);
    expect(screen.getByLabelText('Photo de Camille Test')).toBeTruthy();
  });

  it('a decorative avatar, inside a parent that carries the name, is skipped', async () => {
    await renderWithTheme(<Avatar name="Camille Test" decorative />);
    expect(screen.queryByLabelText('Photo de Camille Test')).toBeNull();
  });

  it('a decorative avatar with a photo is skipped too', async () => {
    await renderWithTheme(
      <Avatar name="Camille Test" photo={{ photoUrl: 'https://x.test/a.jpg' }} decorative />,
    );
    expect(screen.queryByLabelText('Photo de Camille Test')).toBeNull();
  });

  // Every picture sitting inside a button or a tile that already has an accessible name says so.
  it.each([
    ['src/app/(app)/souvenirs/new.tsx', 1],
    ['src/components/SouvenirCard.tsx', 1],
    ['src/components/OrganizationPhotos.tsx', 1],
    ['src/components/SouvenirSections.tsx', 1],
    ['src/components/PhotoGrid.tsx', 1],
  ])('%s marks its %i decorative image(s) as not accessible', (file, count) => {
    const text = source(file!.replace(/^src\//, '') as string);
    const marks = text.match(
      /accessibilityIgnoresInvertColors\s*\n\s*\/\/ Decorative[^\n]*\n\s*accessible=\{false\}/g,
    );
    expect(marks).toHaveLength(count as number);
  });

  it('the participant row marks the dog’s picture as decorative', () => {
    expect(source('components', 'ParticipantRow.tsx')).toMatch(
      /placeholderIcon="paw"[\s\S]{0,80}decorative/,
    );
  });
});
