import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';
import { lightTheme } from '@/theme';

import { BulletList } from '..';

describe('BulletList', () => {
  it('gives the bullet its own column, so the lines of a sentence stay aligned', async () => {
    await renderWithTheme(<BulletList items={['Une phrase.', 'Une autre.']} color="textMuted" />);

    const sentence = screen.getByText('Une phrase.');
    expect(StyleSheet.flatten(sentence.props.style)).toMatchObject({
      flex: 1,
      color: lightTheme.colors.textMuted,
    });
    expect(StyleSheet.flatten(sentence.parent!.props.style).flexDirection).toBe('row');
    // Drawn for the eye only: a screen reader goes straight to the sentence.
    expect(screen.queryAllByText('•')).toHaveLength(0);
    expect(screen.getAllByText('•', { includeHiddenElements: true })).toHaveLength(2);
  });
});
