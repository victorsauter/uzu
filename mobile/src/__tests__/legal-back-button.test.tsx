import { screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { renderWithTheme } from '@/test/render';
import { t } from '@/strings';

import { BackButton } from '../app/(legal)/_layout';

describe('legal stack back button', () => {
  const original = Platform.OS;
  afterEach(() => {
    Platform.OS = original;
  });

  it('is the word « Retour » on iOS, the first screen of its own navigator', async () => {
    Platform.OS = 'ios';
    await renderWithTheme(<BackButton />);
    expect(screen.getByText(t.common.back)).toBeTruthy();
  });

  it('is the back arrow on Android, so the word does not crowd the title', async () => {
    Platform.OS = 'android';
    await renderWithTheme(<BackButton />);
    expect(screen.getByRole('button', { name: t.common.back })).toBeTruthy();
    expect(screen.queryByText(t.common.back)).toBeNull();
  });
});
