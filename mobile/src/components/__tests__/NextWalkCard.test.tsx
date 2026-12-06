import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { withAlpha } from '@/lib/color';
import { renderWithTheme } from '@/test/render';
import { darkTheme, lightTheme } from '@/theme';
import { t } from '@/strings';

import { NextWalkCard } from '../NextWalkCard';

// Jest runs in TZ=Europe/Paris (jest.global-setup.js).
const now = new Date(2026, 11, 7, 9, 0);
const startsAt = new Date(2026, 11, 10, 18, 30).toISOString();

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const hidden = { includeHiddenElements: true };

describe('NextWalkCard', () => {
  it('shows the title, the kicker, the date and the pill of the mock-up', async () => {
    await renderWithTheme(
      <NextWalkCard
        title="Petit tour du soir au village"
        startsAt={startsAt}
        onPress={jest.fn()}
        now={now}
      />,
    );
    expect(screen.getByText('Petit tour du soir au village')).toBeTruthy();
    expect(screen.getByText(t.inbox.nextWalk)).toBeTruthy();
    expect(screen.getByText('jeudi 10 déc. · 18:30')).toBeTruthy();
    expect(screen.getByText(t.inbox.nextWalkOpen, hidden)).toBeTruthy();
    // The kicker carries the filled paw.
    expect(screen.getAllByTestId('glyph-pawMark', hidden)).toHaveLength(1);
  });

  it('is one button for a screen reader that reads the walk, the date and the action', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <NextWalkCard title="Petit tour du soir" startsAt={startsAt} onPress={onPress} now={now} />,
    );
    const card = screen.getByRole('button', {
      name: `Ta prochaine balade, Petit tour du soir, jeudi 10 déc. · 18:30. ${t.inbox.nextWalkOpen}`,
    });
    await fireEvent.press(card);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is 96 high at least, radius 28, padded 14 16 10, as the mock-up', async () => {
    await renderWithTheme(
      <NextWalkCard title="Tour" startsAt={startsAt} onPress={jest.fn()} now={now} />,
    );
    expect(flat(screen.getByTestId('next-walk-card'))).toMatchObject({
      minHeight: 96,
      borderRadius: lightTheme.radii.xl,
      paddingTop: 14,
      paddingBottom: 10,
      paddingHorizontal: lightTheme.spacing.lg,
    });
  });

  it('is warm black with a sand kicker and a cream pill in light', async () => {
    const { colors } = lightTheme;
    await renderWithTheme(
      <NextWalkCard title="Tour" startsAt={startsAt} onPress={jest.fn()} now={now} />,
    );
    expect(flat(screen.getByTestId('next-walk-card')).backgroundColor).toBe(colors.pro);
    expect(flat(screen.getByText('Tour')).color).toBe(colors.onPro);
    expect(flat(screen.getByText(t.inbox.nextWalk)).color).toBe(colors.infoSoft);
    const pill = flat(screen.getByTestId('next-walk-card-pill', hidden));
    expect(pill).toMatchObject({ backgroundColor: colors.background, height: 36 });
    expect(pill.borderWidth).toBeUndefined();
    expect(flat(screen.getByText(t.inbox.nextWalkOpen, hidden)).color).toBe(colors.text);
  });

  it('is a quiet block with a fawn kicker and an outlined tonal pill in dark', async () => {
    const { colors } = darkTheme;
    await renderWithTheme(
      <NextWalkCard title="Tour" startsAt={startsAt} onPress={jest.fn()} now={now} />,
      'dark',
    );
    expect(flat(screen.getByTestId('next-walk-card')).backgroundColor).toBe(colors.surfaceMuted);
    expect(flat(screen.getByText('Tour')).color).toBe(colors.text);
    expect(flat(screen.getByText(t.inbox.nextWalk)).color).toBe(colors.primary);
    expect(flat(screen.getByTestId('next-walk-card-pill', hidden))).toMatchObject({
      backgroundColor: colors.coatButton,
      borderWidth: 1,
      borderColor: withAlpha(colors.primary, 0.4),
    });
    expect(flat(screen.getByText(t.inbox.nextWalkOpen, hidden)).color).toBe(colors.onCoatButton);
  });

  it('writes the day in words when the walk is today or tomorrow', async () => {
    await renderWithTheme(
      <NextWalkCard
        title="Tour"
        startsAt={new Date(2026, 11, 8, 18, 30).toISOString()}
        onPress={jest.fn()}
        now={now}
      />,
    );
    expect(screen.getByText('Demain · 18:30')).toBeTruthy();
  });
});
