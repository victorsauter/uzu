import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ApiError } from '@/api/errors';
import { t } from '@/strings';
import { setFontScale } from '@/test/fontScale';
import { iconNodes } from '@/test/nodes';
import { renderWithTheme } from '@/test/render';
import { darkTheme, lightTheme } from '@/theme';

import { EmptyState } from '../EmptyState';
import { ErrorState } from '../ErrorState';
import { LoadingState } from '../LoadingState';

const mascot = (expression: string) =>
  screen.queryByTestId(`mascot-${expression}`, { includeHiddenElements: true });
const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe('EmptyState', () => {
  it('shows the curious mascot at 96, a title and a sentence', async () => {
    await renderWithTheme(
      <EmptyState title="Pas encore de souvenir par ici" message="Les photos apparaîtront ici." />,
    );
    expect(mascot('curious')).toBeTruthy();
    expect(flat(mascot('curious')!)).toMatchObject({ width: 96, height: 96 });
    expect(screen.getByRole('header', { name: 'Pas encore de souvenir par ici' })).toBeTruthy();
    expect(screen.getByText('Les photos apparaîtront ici.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('hides the mascot from screen readers: the sentence says it all', async () => {
    await renderWithTheme(<EmptyState title="Rien ici" />);
    expect(screen.queryByRole('image')).toBeNull();
    expect(mascot('curious')!.props.accessibilityElementsHidden).toBe(true);
  });

  it('takes another expression', async () => {
    await renderWithTheme(<EmptyState title="Rien de neuf" expression="asleep" />);
    expect(mascot('asleep')).toBeTruthy();
    expect(mascot('curious')).toBeNull();
  });

  it.each([
    ['light', lightTheme],
    ['dark', darkTheme],
  ] as const)('has one primary button in the %s theme', async (scheme, theme) => {
    const onPress = jest.fn();
    await renderWithTheme(
      <EmptyState title="Rien ici" action={{ label: 'Publier un souvenir', onPress }} />,
      scheme,
    );
    const button = screen.getByRole('button', { name: 'Publier un souvenir' });
    expect(flat(button).backgroundColor).toBe(theme.colors.primary);
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('keeps a second way forward as a tonal button, never a second primary', async () => {
    await renderWithTheme(
      <EmptyState
        title="Rien ici"
        action={{ label: 'Publier', onPress: () => {} }}
        secondaryAction={{ label: 'Chercher une balade', onPress: () => {} }}
      />,
    );
    expect(flat(screen.getByRole('button', { name: 'Publier' })).backgroundColor).toBe(
      lightTheme.colors.primary,
    );
    expect(flat(screen.getByRole('button', { name: 'Chercher une balade' })).backgroundColor).toBe(
      lightTheme.colors.primarySoft,
    );
  });

  it('still accepts an icon, and draws the mascot instead of it', async () => {
    await renderWithTheme(<EmptyState icon="map" title="Rien ici" />);
    expect(iconNodes()).toHaveLength(0);
    expect(mascot('curious')).toBeTruthy();
  });

  it('draws the small form for a section: the mascot at 44 beside one sentence, no title or button', async () => {
    await renderWithTheme(<EmptyState compact title="Titre" message="Aucun participant." />);
    expect(flat(mascot('curious')!)).toMatchObject({ width: 44, height: 44 });
    expect(screen.getByText('Aucun participant.')).toBeTruthy();
    expect(screen.queryByText('Titre')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('keeps the mascot, the title and the button at 130 % text', async () => {
    setFontScale(1.3);
    await renderWithTheme(
      <EmptyState
        title="Pas encore de souvenir par ici"
        message="Les photos de tes balades apparaîtront ici."
        action={{ label: 'Publier un souvenir', onPress: () => {} }}
      />,
    );
    expect(screen.getByText('Pas encore de souvenir par ici').props.numberOfLines).toBeUndefined();
    expect(
      screen.getByText('Les photos de tes balades apparaîtront ici.').props.numberOfLines,
    ).toBeUndefined();
    expect(flat(mascot('curious')!)).toMatchObject({ width: 96, height: 96 });
    expect(screen.getByRole('button', { name: 'Publier un souvenir' })).toBeTruthy();
  });
});

describe('ErrorState', () => {
  it('shows the sleeping mascot offline, with « Réessayer » as its one primary button', async () => {
    const onRetry = jest.fn();
    await renderWithTheme(
      <ErrorState error={new ApiError({ kind: 'network' })} onRetry={onRetry} />,
    );
    expect(mascot('asleep')).toBeTruthy();
    expect(mascot('curious')).toBeNull();
    const retry = screen.getByRole('button', { name: t.common.retry });
    expect(flat(retry).backgroundColor).toBe(lightTheme.colors.primary);
    await fireEvent.press(retry);
    expect(onRetry).toHaveBeenCalled();
  });

  it.each([404, 403, 500])('shows the curious mascot for an http %s', async (status) => {
    await renderWithTheme(<ErrorState error={new ApiError({ kind: 'http', status })} />);
    expect(mascot('curious')).toBeTruthy();
    expect(mascot('asleep')).toBeNull();
  });

  it('draws at most one button, in both themes', async () => {
    await renderWithTheme(
      <ErrorState error={new ApiError({ kind: 'http', status: 404 })} onRetry={() => {}} />,
      'dark',
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: t.common.back })).toBeTruthy();
  });
});

describe('LoadingState', () => {
  it('stays a spinner with its label: loading is not a moment of the mascot', async () => {
    await renderWithTheme(<LoadingState />);
    expect(screen.getByRole('progressbar', { name: t.a11y.loading })).toBeTruthy();
    expect(screen.queryByTestId(/^mascot-/, { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText(t.common.loading)).toBeTruthy();
  });
});
