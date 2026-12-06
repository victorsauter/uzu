import { screen, within } from '@testing-library/react-native';
import { StyleSheet, Text as NativeText } from 'react-native';

import { formatDate } from '@/lib/dates';
import { plural, t } from '@/strings';
import { setFontScale } from '@/test/fontScale';
import { careReviewFixture, testDog } from '@/test/fixtures';
import { renderWithTheme } from '@/test/render';
import { avatarSizes, darkTheme, LARGE_TEXT_SCALE, lightTheme } from '@/theme';

import { DogCard } from '../DogCard';
import { ListGroup } from '../ListGroup';
import { ProfileHeader } from '../ProfileHeader';
import { ProfileStats } from '../ProfileStats';
import { ReviewRow } from '../ReviewRow';

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe('ProfileHeader', () => {
  it('is the avatar (96) and the name on one row, with no cover photo', async () => {
    await renderWithTheme(
      <ProfileHeader
        name="Marie Schmitt"
        areaLabel="Altkirch"
        memberSince="2025-10-02"
        activeRecently
      />,
    );
    const avatar = screen.getByLabelText('Photo de Marie Schmitt');
    expect(flat(avatar)).toMatchObject({ width: avatarSizes.xl, height: avatarSizes.xl });
    expect(screen.getByText('Marie Schmitt')).toBeTruthy();
    expect(screen.getByText('Altkirch')).toBeTruthy();
    expect(screen.getByText('Membre depuis octobre 2025')).toBeTruthy();
    expect(screen.getByText(t.profile.activeRecently)).toBeTruthy();
    expect(screen.queryByLabelText(/couverture/i)).toBeNull();
    // No action given: nothing at the top right.
    expect(screen.queryByTestId('profile-header-action')).toBeNull();
  });

  it('is a row 108 high: the name on one line, the pin, the green « Actif récemment » in the text column', async () => {
    await renderWithTheme(
      <ProfileHeader
        name="Marie Schmitt"
        areaLabel="Altkirch"
        memberSince="2025-10-02"
        activeRecently
      />,
    );
    const avatar = screen.getByLabelText('Photo de Marie Schmitt');
    expect(flat(avatar.parent!)).toMatchObject({ flexDirection: 'row', minHeight: 108 });
    const name = screen.getByText('Marie Schmitt');
    expect(name.props.numberOfLines).toBe(1);
    // The title is the name alone: no « Bonjour … ! ».
    expect(screen.queryByText(/Bonjour/)).toBeNull();
    // The commune is 15 in the text colour, after a pin of 16.
    expect(flat(screen.getByText('Altkirch'))).toMatchObject({
      fontSize: 15,
      color: lightTheme.colors.text,
    });
    expect(screen.getByTestId('glyph-mapPin', { includeHiddenElements: true }).props).toMatchObject(
      { width: 16, height: 16 },
    );
    // The badge is the success one, in the column of text with the commune and the date.
    const badge = screen.getByLabelText(t.profile.activeRecently);
    expect(flat(badge)).toMatchObject({ backgroundColor: lightTheme.colors.successSoft });
    expect(screen.getByTestId('glyph-checkStrong', { includeHiddenElements: true })).toBeTruthy();
    expect(badge.parent).toBe(screen.getByText('Altkirch').parent!.parent);
  });

  it('draws the badge in the dark success colours', async () => {
    await renderWithTheme(<ProfileHeader name="Marie Schmitt" activeRecently />, 'dark');
    expect(flat(screen.getByLabelText(t.profile.activeRecently)).backgroundColor).toBe(
      darkTheme.colors.successSoft,
    );
  });

  it('puts the round control it is given at the top right', async () => {
    await renderWithTheme(
      <ProfileHeader name="Marie Schmitt" action={<NativeText>Agenda</NativeText>} />,
    );
    const action = screen.getByTestId('profile-header-action');
    expect(flat(action).alignItems).toBe('flex-end');
    expect(screen.getByText('Agenda')).toBeTruthy();
  });

  it('puts that control on the line of the name, not on a row of its own above the avatar', async () => {
    await renderWithTheme(
      <ProfileHeader name="Marie Schmitt" action={<NativeText>Agenda</NativeText>} />,
    );
    const row = screen.getByTestId('profile-header-action').parent!;
    expect(flat(row).flexDirection).toBe('row');
    expect(within(row).getByText('Marie Schmitt')).toBeTruthy();
  });
});

describe('ProfileStats', () => {
  const stats = { walksDone: 12, walkBuddies: 3 };

  it('draws the three figures side by side, as cards of the same height, at the normal size', async () => {
    setFontScale(1);
    await renderWithTheme(<ProfileStats stats={stats} friendCount={4} />);
    expect(flat(screen.getByTestId('profile-stats-figures')).flexDirection).toBe('row');
    for (const label of [
      plural(t.profile.walksDone, 12),
      plural(t.profile.walkBuddies, 3),
      plural(t.friends.figure, 4),
    ]) {
      const cell = screen.getByLabelText(new RegExp(label));
      // The cell stretches to the tallest one (row default) and shares the width.
      expect(flat(cell).flex).toBe(1);
    }
    // The figures start at the top of their card, so they line up when a label takes two lines.
    for (const figure of [stats.walksDone, stats.walkBuddies, 4]) {
      const card = screen.getByText(String(figure)).parent!;
      expect(flat(card).justifyContent).toBe('flex-start');
    }
  });

  it('stacks the figures at 130 % text, so that no word is cut in the middle (« compag / nons »)', async () => {
    setFontScale(LARGE_TEXT_SCALE);
    await renderWithTheme(<ProfileStats stats={stats} friendCount={4} />);
    expect(flat(screen.getByTestId('profile-stats-figures')).flexDirection).toBe('column');
    // The label is whole, in its own element, and may wrap between words.
    const label = screen.getByText(plural(t.profile.walkBuddies, 3));
    expect(label.props.numberOfLines).toBeUndefined();
    expect(flat(label).flex).toBe(1);
    expect(screen.getByLabelText(`3 ${plural(t.profile.walkBuddies, 3)}`)).toBeTruthy();
  });

  it('keeps the average of the reviews as a card across the row, whatever the text size', async () => {
    setFontScale(LARGE_TEXT_SCALE);
    await renderWithTheme(<ProfileStats stats={stats} reviews={{ count: 4, average: 4.5 }} />);
    expect(screen.getByText('4,5')).toBeTruthy();
  });
});

describe('ReviewRow in a group', () => {
  const review = careReviewFixture({ text: 'Une garde parfaite.' });

  it('is a row, not a card: the author, the date, the text and « Signaler » as a text link', async () => {
    const onReport = jest.fn();
    await renderWithTheme(
      <ListGroup>
        <ReviewRow review={review} onReport={onReport} />
        <ReviewRow review={{ ...review, id: 'r2', text: 'Très bien.' }} onReport={onReport} />
      </ListGroup>,
    );
    expect(screen.getByText('Une garde parfaite.')).toBeTruthy();
    expect(screen.getAllByText(formatDate(review.publishedAt ?? review.createdAt))).toHaveLength(2);
    // The hairline is drawn above the second row only.
    expect(screen.getAllByTestId('review-separator')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /^Signaler l’avis/ })).toHaveLength(2);
  });
});

describe('DogCard', () => {
  it('shows the name, then the breed, then the size and the sociability', async () => {
    await renderWithTheme(<DogCard dog={testDog} />);
    const order = [testDog.name, testDog.breed!, 'Moyen · À l’aise'].map((text) =>
      JSON.stringify(screen.toJSON()).indexOf(text),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
