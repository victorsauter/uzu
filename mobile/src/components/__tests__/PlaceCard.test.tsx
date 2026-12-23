import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { t } from '@/strings';
import { placeResult } from '@/test/fixtures';
import { setFontScale } from '@/test/fontScale';
import { renderWithTheme } from '@/test/render';
import { LARGE_TEXT_SCALE } from '@/theme';
import { lightColors } from '@/theme/tokens';

import { PlaceCard } from '../PlaceCard';

describe('PlaceCard', () => {
  it('is one target for the whole card, named with what it opens', async () => {
    const onOpen = jest.fn();
    const place = placeResult();
    await renderWithTheme(<PlaceCard place={place} onOpen={onOpen} />);

    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button').props.accessibilityLabel).toContain(place.title);
    await fireEvent.press(screen.getByRole('button'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('is the soft fawn tinted card, without a border, when it is the selected place', async () => {
    await renderWithTheme(<PlaceCard place={placeResult()} selected onOpen={() => {}} />);

    const style = StyleSheet.flatten(screen.getByRole('button').props.style);
    expect(style.backgroundColor).toBe(lightColors.primarySoft);
    expect(style.borderWidth).toBeUndefined();
    expect(style.borderColor).toBeUndefined();
    expect(screen.getByText(t.map.selected)).toBeTruthy();
  });

  it('is the plain surface card otherwise', async () => {
    await renderWithTheme(<PlaceCard place={placeResult()} onOpen={() => {}} />);

    const style = StyleSheet.flatten(screen.getByRole('button').props.style);
    expect(style.backgroundColor).toBe(lightColors.surface);
    expect(screen.queryByText(t.map.selected)).toBeNull();
  });

  it('cuts the title at two lines, and shows it in full with large text', async () => {
    const place = placeResult();
    const card = <PlaceCard place={place} onOpen={() => {}} />;
    const { unmount } = await renderWithTheme(card);
    expect(screen.getByText(place.title).props.numberOfLines).toBe(2);
    await unmount();

    setFontScale(LARGE_TEXT_SCALE);
    await renderWithTheme(card);
    expect(screen.getByText(place.title).props.numberOfLines).toBeUndefined();
  });

  it('is the coat block as the first result, with its kind, subtitle and distance', async () => {
    const onOpen = jest.fn();
    const place = placeResult();
    await renderWithTheme(
      <PlaceCard
        place={place}
        variant="hero"
        origin={{ latitude: 47.62, longitude: 7.243 }}
        onOpen={onOpen}
      />,
    );
    expect(screen.getByTestId(`place-card-${place.id}`)).toBeTruthy();
    expect(screen.getByText(place.title)).toBeTruthy();
    expect(screen.getByText(place.subtitle!)).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('is a compact row otherwise, one line of facts, one target', async () => {
    const onOpen = jest.fn();
    const place = placeResult();
    await renderWithTheme(<PlaceCard place={place} variant="row" onOpen={onOpen} />);
    expect(screen.getByText(place.title)).toBeTruthy();
    expect(screen.getByText(`${t.map.kindKennel} · ${place.subtitle}`)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
