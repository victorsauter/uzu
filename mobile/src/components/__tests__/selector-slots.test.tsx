import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Platform, StyleSheet, type ViewStyle } from 'react-native';

import { setFontScale } from '@/test/fontScale';
import { renderWithTheme } from '@/test/render';
import { lightColors, lightTheme, participantsBlock, touchTargets } from '@/theme';

import {
  DogSelector,
  dogSelectorLabel,
  MAX_SLOTS,
  SlotsSummary,
  slotsLayout,
  slotsSummaryLabel,
  type DogSelectorDog,
  type SlotsSummaryDog,
} from '..';

const { avatarMarks, avatarSizes, colors } = lightTheme;

afterEach(() => {
  Platform.OS = 'ios';
});

const dogs: DogSelectorDog[] = [
  { id: 'filou', name: 'Filou', detail: 'Moyen' },
  { id: 'biscotte', name: 'Biscotte', detail: 'Petit' },
  { id: 'rex', name: 'Rex', detail: 'Grand', unavailableReason: 'Taille non acceptée' },
];

function Controlled({ initial = [] as string[] }) {
  const [selected, setSelected] = useState(initial);
  return (
    <DogSelector
      dogs={dogs}
      selected={selected}
      onToggle={(id) =>
        setSelected((current) =>
          current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
        )
      }
    />
  );
}

describe('dogSelectorLabel', () => {
  it('reads the name and the detail, then « choisi » once chosen (charter 4.12)', () => {
    expect(dogSelectorLabel(dogs[0]!, false)).toBe('Filou, Moyen');
    expect(dogSelectorLabel(dogs[0]!, true)).toBe('Filou, Moyen, choisi');
    expect(dogSelectorLabel({ id: 'a', name: 'Oscar' }, true)).toBe('Oscar, choisi');
  });

  it('reads the reason of a dog that cannot be chosen', () => {
    expect(dogSelectorLabel(dogs[2]!, false)).toBe('Rex, Grand, Taille non acceptée');
  });
});

describe('DogSelector', () => {
  it('draws each dog as a toggle with its label and state', async () => {
    await renderWithTheme(<Controlled initial={['filou']} />);
    const filou = screen.getByRole('checkbox', { name: 'Filou, Moyen, choisi' });
    expect(filou).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Biscotte, Petit' })).not.toBeChecked();
  });

  it('is controlled: a press toggles the dog through onToggle', async () => {
    await renderWithTheme(<Controlled />);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Biscotte, Petit' }));
    expect(screen.getByRole('checkbox', { name: 'Biscotte, Petit, choisi' })).toBeChecked();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Biscotte, Petit, choisi' }));
    expect(screen.getByRole('checkbox', { name: 'Biscotte, Petit' })).not.toBeChecked();
  });

  it('draws a registered dog chosen, with its check, enabled, and reads it « inscrit »', async () => {
    const onToggle = jest.fn();
    await renderWithTheme(
      <DogSelector
        dogs={[{ ...dogs[0]!, registered: true }, dogs[1]!]}
        selected={[]}
        onToggle={onToggle}
      />,
    );
    const filou = screen.getByRole('checkbox', { name: 'Filou, Moyen, inscrit' });
    expect(filou).toBeChecked();
    expect(filou).toBeEnabled();
    expect(screen.getByTestId('dog-selector-check-filou')).toBeTruthy();
    await fireEvent.press(filou);
    expect(onToggle).toHaveBeenCalledWith('filou');
  });

  it('calls onToggle with the id of the dog pressed', async () => {
    const onToggle = jest.fn();
    await renderWithTheme(<DogSelector dogs={dogs} selected={[]} onToggle={onToggle} />);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Filou, Moyen' }));
    expect(onToggle).toHaveBeenCalledWith('filou');
  });

  it('disables a dog that cannot be chosen', async () => {
    const onToggle = jest.fn();
    await renderWithTheme(<DogSelector dogs={dogs} selected={[]} onToggle={onToggle} />);
    const rex = screen.getByRole('checkbox', { name: 'Rex, Grand, Taille non acceptée' });
    expect(rex).toBeDisabled();
    await fireEvent.press(rex);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('rings a chosen dog in fawn and adds a check; avatars of 44', async () => {
    await renderWithTheme(<DogSelector dogs={dogs} selected={['filou']} onToggle={() => {}} />);
    const ring = (id: string) =>
      StyleSheet.flatten(screen.getByTestId(`dog-selector-ring-${id}`).props.style);
    expect(ring('filou').borderColor).toBe(colors.primary);
    expect(ring('filou').borderWidth).toBe(avatarMarks.ring);
    expect(ring('biscotte').borderColor).toBe('transparent');
    expect(screen.getByTestId('dog-selector-check-filou')).toBeTruthy();
    expect(screen.queryByTestId('dog-selector-check-biscotte')).toBeNull();
    expect(ring('filou').width).toBe(avatarSizes.md + avatarMarks.ring * 4);
  });

  it.each([
    ['ios', touchTargets.ios],
    ['android', touchTargets.android],
  ] as const)('keeps a touch target of at least %s size', async (os, target) => {
    Platform.OS = os;
    await renderWithTheme(<DogSelector dogs={dogs} selected={[]} onToggle={() => {}} />);
    const style = StyleSheet.flatten(
      screen.getByRole('checkbox', { name: 'Filou, Moyen' }).props.style,
    );
    expect(style.minWidth).toBeGreaterThanOrEqual(target);
  });

  it('shows the names, cut at one line at the normal text size', async () => {
    await renderWithTheme(<DogSelector dogs={dogs} selected={[]} onToggle={() => {}} />);
    expect(screen.getByText('Filou', { includeHiddenElements: true }).props.numberOfLines).toBe(1);
  });

  it('shows the names whole at 130 % text', async () => {
    setFontScale(1.3);
    await renderWithTheme(<DogSelector dogs={dogs} selected={[]} onToggle={() => {}} />);
    expect(
      screen.getByText('Filou', { includeHiddenElements: true }).props.numberOfLines,
    ).toBeUndefined();
  });

  it('hides the names on request (in the action bar)', async () => {
    await renderWithTheme(
      <DogSelector dogs={dogs} selected={[]} onToggle={() => {}} showNames={false} />,
    );
    expect(screen.queryByText('Filou', { includeHiddenElements: true })).toBeNull();
  });
});

describe('slotsLayout (charter 4.13)', () => {
  it.each([
    // registered, capacity → filled, empty, more
    [0, 8, { filled: 0, empty: 8, more: 0 }],
    [3, 8, { filled: 3, empty: 5, more: 0 }],
    [8, 8, { filled: 8, empty: 0, more: 0 }],
    [2, 4, { filled: 2, empty: 2, more: 0 }],
    // Twelve places: eight slots, then « +4 » for the places not drawn.
    [3, 12, { filled: 3, empty: 5, more: 4 }],
    [10, 12, { filled: 8, empty: 0, more: 4 }],
    // No place limit: only the registered dogs, « +N » beyond eight.
    [3, null, { filled: 3, empty: 0, more: 0 }],
    [10, null, { filled: 8, empty: 0, more: 2 }],
    // More dogs than places (accepted beyond the limit) still count.
    [6, 4, { filled: 4, empty: 0, more: 2 }],
  ] as const)('draws %s dogs for %s places as %j', (registered, capacity, expected) => {
    expect(slotsLayout(registered, capacity)).toEqual(expected);
  });

  it('never draws more than eight slots', () => {
    for (const capacity of [8, 9, 20, 100]) {
      const { filled, empty } = slotsLayout(5, capacity);
      expect(filled + empty).toBe(MAX_SLOTS);
    }
  });

  it('reads the count for the screen reader', () => {
    expect(slotsSummaryLabel(3, 8)).toBe('3 chiens sur 8');
    expect(slotsSummaryLabel(1, 8)).toBe('1 chien sur 8');
    expect(slotsSummaryLabel(3, null)).toBe('3 chiens');
  });
});

describe('SlotsSummary', () => {
  const registered = (count: number, mineIndex = -1): SlotsSummaryDog[] =>
    Array.from({ length: count }, (_, index) => ({
      id: `dog-${index}`,
      name: `Chien ${index}`,
      mine: index === mineIndex,
    }));

  it('draws one slot per place, filled then empty, read as one count', async () => {
    await renderWithTheme(<SlotsSummary testID="slots" dogs={registered(3)} capacity={8} />);
    expect(screen.getAllByTestId('slot-filled')).toHaveLength(3);
    expect(screen.getAllByTestId('slot-empty')).toHaveLength(5);
    const summary = screen.getByTestId('slots');
    expect(summary.props.accessible).toBe(true);
    expect(summary.props.accessibilityLabel).toBe('3 chiens sur 8');
    expect(screen.queryByTestId('slots-more')).toBeNull();
  });

  it('adds « +4 » for a twelve-place walk, on the same line', async () => {
    await renderWithTheme(<SlotsSummary testID="slots" dogs={registered(2)} capacity={12} />);
    expect(screen.getAllByTestId('slot-filled')).toHaveLength(2);
    expect(screen.getAllByTestId('slot-empty')).toHaveLength(6);
    expect(screen.getByTestId('slots-more')).toHaveTextContent('+4');
    expect(StyleSheet.flatten(screen.getByTestId('slots').props.style).flexDirection).toBe('row');
    expect(StyleSheet.flatten(screen.getByTestId('slots').props.style).flexWrap).toBeUndefined();
  });

  it('shows only the registered dogs without a place limit', async () => {
    await renderWithTheme(<SlotsSummary testID="slots" dogs={registered(10)} capacity={null} />);
    expect(screen.getAllByTestId('slot-filled')).toHaveLength(8);
    expect(screen.queryAllByTestId('slot-empty')).toHaveLength(0);
    expect(screen.getByTestId('slots-more')).toHaveTextContent('+2');
    expect(screen.getByTestId('slots').props.accessibilityLabel).toBe('10 chiens');
  });

  it('rings the member’s own dog in fawn', async () => {
    await renderWithTheme(<SlotsSummary dogs={registered(3, 1)} capacity={8} />);
    const ring = StyleSheet.flatten(screen.getByTestId('slot-mine').props.style);
    expect(ring.borderColor).toBe(colors.primary);
    expect(ring.borderWidth).toBe(avatarMarks.ring);
    expect(screen.getAllByTestId('slot-mine')).toHaveLength(1);
  });

  it('draws empty slots as dashed circles of 34, the mock-up slot', async () => {
    await renderWithTheme(<SlotsSummary dogs={[]} capacity={4} />);
    const circle: ViewStyle = StyleSheet.flatten(
      screen.getAllByTestId('slot-empty')[0]!.props.style,
    );
    expect(circle.borderStyle).toBe('dashed');
    expect(circle.width).toBe(participantsBlock.slot);
    expect(circle.borderColor).toBe(lightColors.slotEmpty);
  });

  it('spreads the slots over the width, and darkens the empty ones on the sand block', async () => {
    await renderWithTheme(<SlotsSummary dogs={[]} capacity={4} onSand testID="slots" />);
    expect(StyleSheet.flatten(screen.getByTestId('slots').props.style)).toMatchObject({
      justifyContent: 'space-between',
    });
    const circle: ViewStyle = StyleSheet.flatten(
      screen.getAllByTestId('slot-empty')[0]!.props.style,
    );
    expect(circle.borderColor).toBe(lightColors.slotEmptyOnSand);
  });

  it('rings my dog with a gap then the fawn ring, the others with a surface ring', async () => {
    await renderWithTheme(
      <SlotsSummary
        dogs={[
          { id: 'a', name: 'Filou', mine: true },
          { id: 'b', name: 'Pixel' },
        ]}
        capacity={4}
      />,
    );
    const ring = StyleSheet.flatten(screen.getByTestId('slot-mine').props.style);
    expect(ring).toMatchObject({ top: -4, borderWidth: 2, borderColor: lightColors.primary });
  });
});
