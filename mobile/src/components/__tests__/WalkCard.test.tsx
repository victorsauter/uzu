import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { plural, t } from '@/strings';
import { walkResult } from '@/test/fixtures';
import { renderWithTheme } from '@/test/render';
import { opacity } from '@/theme';

import { WalkCard } from '../WalkCard';

const cardLabel = () => screen.getByRole('button').props.accessibilityLabel as string;

describe('WalkCard', () => {
  it('says when it is the walk selected on the map', async () => {
    await renderWithTheme(<WalkCard walk={walkResult()} selected onPress={() => {}} />);
    expect(screen.getByText(t.walk.selected)).toBeTruthy();
    expect(cardLabel().startsWith(t.walk.selected)).toBe(true);
  });

  it('draws the selected walk as the fawn coat block, with its places left as a sticker', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <WalkCard
        walk={walkResult({ acceptedDogsCount: 2, maxDogs: 6 })}
        selected
        onPress={onPress}
      />,
    );
    expect(screen.getByTestId('coat-block-fawn')).toBeTruthy();
    expect(screen.getByText(plural(t.walk.placesLeft, 4))).toBeTruthy();
    expect(screen.getByText('Tour du lac')).toBeTruthy();
    // One target for the whole block, named with what it opens.
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(cardLabel().endsWith(t.map.openWalk)).toBe(true);
    await fireEvent.press(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('says « Complet » on the sticker of a full selected walk', async () => {
    await renderWithTheme(
      <WalkCard
        walk={walkResult({ acceptedDogsCount: 6, maxDogs: 6 })}
        selected
        onPress={() => {}}
      />,
    );
    expect(screen.getByText(t.walk.full)).toBeTruthy();
  });

  it('draws the walks that are not selected as plain cards, never as a coat block', async () => {
    await renderWithTheme(<WalkCard walk={walkResult()} onPress={() => {}} />);
    expect(screen.queryByTestId('coat-block-fawn')).toBeNull();
  });

  it('keeps title, time, distance and places in its compact form, the rest in its label', async () => {
    await renderWithTheme(
      <WalkCard walk={walkResult({ repeatsWeekly: true })} compact onPress={() => {}} />,
    );
    expect(screen.getByText('Tour du lac')).toBeTruthy();
    expect(screen.getByText('2/6 chiens')).toBeTruthy();
    expect(screen.queryByText('Petit, Moyen')).toBeNull();
    expect(screen.queryByText(t.walk.weekly)).toBeNull();
    expect(cardLabel()).toContain('Petit, Moyen');
    expect(cardLabel()).toContain(t.walk.weekly);
  });

  it('shows a walk whose organiser deleted their account, without crashing', async () => {
    await renderWithTheme(<WalkCard walk={walkResult({ organizer: null })} onPress={() => {}} />);
    expect(screen.getByText('Tour du lac')).toBeTruthy();
    expect(cardLabel()).toContain('Tour du lac');
  });

  it('shows title, day and time, distance, places, sizes and leash rule', async () => {
    await renderWithTheme(<WalkCard walk={walkResult()} onPress={() => {}} />);
    expect(screen.getByText('Tour du lac')).toBeTruthy();
    expect(screen.getByText(/ à 10:00 · 1 h 30$/)).toBeTruthy();
    expect(screen.getByText('à 1,3 km · Entrée du parc')).toBeTruthy();
    expect(screen.getByText('2/6 chiens')).toBeTruthy();
    expect(screen.getByText('Petit, Moyen')).toBeTruthy();
    expect(screen.getByText('Laisse obligatoire')).toBeTruthy();
    expect(screen.queryByText(t.walk.approval)).toBeNull();
    expect(screen.queryByText(t.walk.full)).toBeNull();
  });

  it('shows « Chaque semaine » only when the walk repeats', async () => {
    await renderWithTheme(
      <WalkCard walk={walkResult({ repeatsWeekly: true })} onPress={() => {}} />,
    );
    expect(screen.getByText(t.walk.weekly)).toBeTruthy();
    expect(cardLabel()).toContain(t.walk.weekly);
  });

  it('has no weekly badge for a single walk', async () => {
    await renderWithTheme(<WalkCard walk={walkResult()} onPress={() => {}} />);
    expect(screen.queryByText(t.walk.weekly)).toBeNull();
  });

  it('says « Complet » when every place is taken', async () => {
    await renderWithTheme(<WalkCard walk={walkResult({ acceptedDogsCount: 6 })} />);
    expect(screen.getByText(t.walk.full)).toBeTruthy();
    expect(screen.queryByText('6/6 chiens')).toBeNull();
  });

  it('shows the « Sur approbation » badge', async () => {
    await renderWithTheme(
      <WalkCard walk={walkResult({ access: 'Approval' })} onPress={() => {}} />,
    );
    expect(screen.getByText(t.walk.approval)).toBeTruthy();
    expect(cardLabel()).toContain(t.walk.approval);
  });

  it('marks professional walks with a badge and the organisation name', async () => {
    await renderWithTheme(
      <WalkCard
        walk={walkResult({
          isProfessional: true,
          organization: { id: 'org-1', name: 'Club canin du lac' },
        })}
        onPress={() => {}}
      />,
    );
    expect(screen.getByText('Pro · Club canin du lac')).toBeTruthy();
    expect(cardLabel()).toContain('Club canin du lac');
    // The « Pro » badge says it; the card has no coloured edge (charter 4.6: no border).
    const style = StyleSheet.flatten(screen.getByRole('button').props.style);
    expect(style.borderColor).toBeUndefined();
    expect(style.borderLeftWidth).toBeUndefined();
  });

  it('shows a discreet warning when a blocked person takes part', async () => {
    await renderWithTheme(
      <WalkCard walk={walkResult({ hasBlockedParticipant: true })} onPress={() => {}} />,
    );
    expect(screen.getByLabelText(t.walk.blockedParticipantA11y)).toBeTruthy();
  });

  it('shows cancelled walks and my pending or accepted registration', async () => {
    await renderWithTheme(
      <WalkCard
        walk={{
          ...walkResult({ status: 'Cancelled' }),
          myRegistrations: [{ id: 'r1', dogId: 'd1', status: 'Pending' }],
        }}
      />,
    );
    expect(screen.getByText(t.walk.cancelled)).toBeTruthy();
    expect(screen.getByText(t.walk.pending)).toBeTruthy();
  });

  it('sets the card of a cancelled walk back, and only that one', async () => {
    const cardOpacity = () =>
      StyleSheet.flatten(screen.getByRole('button').props.style).opacity as number | undefined;
    const { unmount } = await renderWithTheme(
      <WalkCard walk={walkResult({ status: 'Cancelled' })} onPress={() => {}} />,
    );
    expect(cardOpacity()).toBe(opacity.cancelled);
    await unmount();
    await renderWithTheme(<WalkCard walk={walkResult()} onPress={() => {}} />);
    expect(cardOpacity()).toBeUndefined();
  });

  it('measures the distance from the user when the position is known', async () => {
    await renderWithTheme(
      <WalkCard walk={walkResult()} origin={{ latitude: 47.5324, longitude: 7.1858 }} />,
    );
    expect(screen.getByText('à 10 m · Entrée du parc')).toBeTruthy();
  });

  describe('hero (the first result of the map panel)', () => {
    it('is the coat block with the kicker, the places left as a sticker, the date and the place', async () => {
      const onPress = jest.fn();
      await renderWithTheme(
        <WalkCard
          walk={walkResult({ acceptedDogsCount: 2, maxDogs: 10 })}
          variant="hero"
          onPress={onPress}
        />,
      );
      expect(screen.getByTestId('result-hero')).toBeTruthy();
      expect(screen.getByText(t.map.kindWalk)).toBeTruthy();
      expect(screen.getByText(plural(t.walk.placesLeft, 8))).toBeTruthy();
      expect(screen.getByText('Tour du lac')).toBeTruthy();
      expect(screen.getByText(/ · 1 h 30$/)).toBeTruthy();
      expect(screen.getByText(/Entrée du parc$/)).toBeTruthy();
      expect(screen.queryByText(t.walk.selected)).toBeNull();
      // One target for the whole block, named with what it opens.
      expect(screen.getAllByRole('button')).toHaveLength(1);
      expect(cardLabel().endsWith(t.map.openWalk)).toBe(true);
      await fireEvent.press(screen.getByRole('button'));
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('says « Complet » on the sticker, and its states in the kicker', async () => {
      await renderWithTheme(
        <WalkCard
          walk={walkResult({ acceptedDogsCount: 6, maxDogs: 6, isProfessional: true })}
          variant="hero"
          onPress={() => {}}
        />,
      );
      expect(screen.getByText(t.walk.full)).toBeTruthy();
      expect(screen.getByText(`${t.map.kindWalk} · ${t.walk.professional}`)).toBeTruthy();
    });
  });

  describe('row (the other results of the map panel)', () => {
    it('is one compact row with the title and the date, the distance and the places left in the subline', async () => {
      const onPress = jest.fn();
      await renderWithTheme(
        <WalkCard
          walk={walkResult({ acceptedDogsCount: 2, maxDogs: 5, distanceMeters: 280 })}
          variant="row"
          onPress={onPress}
        />,
      );
      expect(screen.queryByTestId('result-hero')).toBeNull();
      expect(screen.getByText('Tour du lac')).toBeTruthy();
      expect(screen.getByText(/à 280 m/)).toBeTruthy();
      expect(screen.getByText(plural(t.walk.placesCount, 3))).toBeTruthy();
      expect(screen.getAllByRole('button')).toHaveLength(1);
      await fireEvent.press(screen.getByRole('button'));
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('writes the places left with the plural rule, and « Complet » when there are none', async () => {
      await renderWithTheme(
        <WalkCard
          walk={walkResult({ acceptedDogsCount: 5, maxDogs: 6 })}
          variant="row"
          onPress={() => {}}
        />,
      );
      expect(screen.getByText('1 place')).toBeTruthy();
      await renderWithTheme(
        <WalkCard
          walk={walkResult({ acceptedDogsCount: 6, maxDogs: 6 })}
          variant="row"
          onPress={() => {}}
        />,
      );
      expect(screen.getByText(/Complet$/)).toBeTruthy();
    });

    it('strikes a cancelled walk through and says so', async () => {
      await renderWithTheme(
        <WalkCard walk={walkResult({ status: 'Cancelled' })} variant="row" onPress={() => {}} />,
      );
      const title = screen.getByText('Tour du lac');
      expect(StyleSheet.flatten(title.props.style).textDecorationLine).toBe('line-through');
      expect(cardLabel()).toContain(t.walk.cancelled);
    });
  });

  it('keeps the plain card as the default, for the lists and the organisation page', async () => {
    await renderWithTheme(<WalkCard walk={walkResult()} onPress={() => {}} />);
    expect(screen.queryByTestId('result-hero')).toBeNull();
    expect(screen.getByText('2/6 chiens')).toBeTruthy();
  });
});
