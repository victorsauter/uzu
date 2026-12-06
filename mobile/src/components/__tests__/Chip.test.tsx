import { fireEvent, screen } from '@testing-library/react-native';
import { Platform, processColor, StyleSheet, Text } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { withAlpha } from '@/lib/color';
import { haptics } from '@/lib/haptics';
import { renderWithTheme } from '@/test/render';
import { controlHeights, darkColors, lightColors, lightTheme, typography, walkForm } from '@/theme';

import { Chip, ChipRow, ChoiceGroup, type ChipKind } from '..';

jest.mock('../Icon', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Icon: ({ name, size, color }: { name: string; size: number; color: string }) =>
      createElement(Text, { testID: 'icon' }, `${name}:${size}:${color}`),
  };
});

jest.mock('react-native-reanimated', () => {
  const actual =
    jest.requireActual<typeof import('react-native-reanimated')>('react-native-reanimated');
  return { __esModule: true, ...actual, useReducedMotion: jest.fn(() => false) };
});

afterEach(() => {
  Platform.OS = 'ios';
  jest.mocked(Reanimated.useReducedMotion).mockReturnValue(false);
});

const style = (el: { props: { style?: unknown } }) =>
  StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;

/** The icons on screen as « name:size:colour » (the Icon component is replaced by a text). */
const symbols = () =>
  screen.queryAllByTestId('icon', { includeHiddenElements: true }).map((node) => {
    const [text] = node.children as string[];
    return text;
  });

/** The style as given, with the transition keys that Reanimated takes out of the rendered one. */
const given = (el: { props: { jestInlineStyle?: unknown } }) =>
  StyleSheet.flatten(el.props.jestInlineStyle as never) as Record<string, unknown>;

describe('Chip interest (mock-up M-Profil)', () => {
  it('is a 28 high capsule with a 13 / 600 label on `surfaceMuted`, 10 either side, and not a button', async () => {
    await renderWithTheme(<Chip kind="interest" label="Nature" testID="chip" />);
    const face = style(screen.getByTestId('face-chip'));
    expect(face).toMatchObject({
      minHeight: 28,
      paddingLeft: 10,
      paddingRight: 10,
      backgroundColor: lightColors.surfaceMuted,
    });
    expect(style(screen.getByText('Nature'))).toMatchObject({
      fontSize: typography.captionStrong.fontSize,
      fontWeight: typography.captionStrong.fontWeight,
      color: lightColors.text,
    });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is `surfaceMuted` in dark too', async () => {
    await renderWithTheme(<Chip kind="interest" label="Nature" testID="chip" />, 'dark');
    expect(style(screen.getByTestId('face-chip')).backgroundColor).toBe(darkColors.surfaceMuted);
  });
});

describe('Chip dog (mock-up M-Fil)', () => {
  it('is a 32 high capsule on `surfaceMuted`, 4 on the thumbnail side and 12 on the other, label 14 / 600', async () => {
    await renderWithTheme(
      <Chip kind="dog" label="Biscotte" testID="chip" leading={<Text>thumb</Text>} />,
    );
    expect(style(screen.getByTestId('face-chip'))).toMatchObject({
      minHeight: 32,
      paddingLeft: 4,
      paddingRight: 12,
      gap: 6,
      backgroundColor: lightColors.surfaceMuted,
    });
    expect(style(screen.getByText('Biscotte'))).toMatchObject({
      fontSize: 14,
      lineHeight: 18,
      fontWeight: '600',
      color: lightColors.text,
    });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is `surfaceMuted` in dark too', async () => {
    await renderWithTheme(<Chip kind="dog" label="Biscotte" testID="chip" />, 'dark');
    expect(style(screen.getByTestId('face-chip')).backgroundColor).toBe(darkColors.surfaceMuted);
  });
});

describe('Chip heights', () => {
  it.each([
    ['filter', controlHeights.sm],
    ['choice', controlHeights.sm],
    ['floating', controlHeights.md],
    ['tag', 28],
  ] as const)('draws the %s kind %i high at least, as a capsule', async (kind, height) => {
    await renderWithTheme(<Chip kind={kind as ChipKind} label="Moyen" testID="chip" />);
    const face = screen.getByTestId('face-chip');
    expect(style(face).minHeight).toBe(height);
    expect(style(face)).not.toHaveProperty('height');
    expect(style(face).borderRadius).toBeGreaterThanOrEqual(height / 2);
    // The form choice chip's label is 14 (mock-ups « Formulaire »), the others the 15 of `label`.
    expect(style(screen.getByText('Moyen'))).toMatchObject({
      fontSize: kind === 'choice' ? walkForm.choiceChip.label.fontSize : typography.label.fontSize,
      fontWeight: typography.label.fontWeight,
    });
  });
});

describe('Chip fills', () => {
  it('is muted with a text label when unselected, with no border', async () => {
    await renderWithTheme(<Chip label="Amis" selected={false} testID="chip" />);
    const face = style(screen.getByTestId('face-chip'));
    expect(face.backgroundColor).toBe(lightColors.surfaceMuted);
    expect(face).not.toHaveProperty('borderWidth');
    expect(style(screen.getByText('Amis')).color).toBe(lightColors.text);
  });

  it('is filled warm black with a background label when selected in light', async () => {
    await renderWithTheme(<Chip label="Amis" selected testID="chip" />);
    expect(style(screen.getByTestId('face-chip')).backgroundColor).toBe(lightColors.text);
    expect(style(screen.getByText('Amis')).color).toBe(lightColors.background);
  });

  it('is the inverse in dark: pro fill, onPro label; unselected stays surfaceMuted', async () => {
    await renderWithTheme(
      <>
        <Chip label="Choisi" selected testID="on" />
        <Chip label="Libre" selected={false} testID="off" />
      </>,
      'dark',
    );
    expect(style(screen.getByTestId('face-on')).backgroundColor).toBe(darkColors.pro);
    expect(style(screen.getByText('Choisi')).color).toBe(darkColors.onPro);
    expect(style(screen.getByTestId('face-off')).backgroundColor).toBe(darkColors.surfaceMuted);
    expect(style(screen.getByText('Libre')).color).toBe(darkColors.text);
  });

  it('is disabled with a muted fill and label, never a lowered opacity', async () => {
    await renderWithTheme(<Chip label="Plein" disabled selected testID="chip" />);
    const face = style(screen.getByTestId('face-chip'));
    expect(face.backgroundColor).toBe(lightColors.surfaceMuted);
    expect(face).not.toHaveProperty('opacity');
    expect(style(screen.getByTestId('chip'))).not.toHaveProperty('opacity');
    expect(style(screen.getByText('Plein')).color).toBe(lightColors.textMuted);
    expect(screen.getByRole('button', { name: 'Plein' })).toBeDisabled();
  });

  it('draws the dog tag on primarySoft with a text label', async () => {
    await renderWithTheme(<Chip kind="tag" label="Filou" testID="chip" />);
    expect(style(screen.getByTestId('face-chip')).backgroundColor).toBe(lightColors.primarySoft);
    expect(style(screen.getByText('Filou')).color).toBe(lightColors.text);
  });

  it('changes its fill in 140 ms, and at once with Reduce Motion', async () => {
    await renderWithTheme(<Chip label="Amis" selected testID="chip" />);
    expect(given(screen.getByTestId('face-chip'))).toMatchObject({
      transitionProperty: 'backgroundColor',
      transitionDuration: 140,
    });
    await screen.unmount();
    jest.mocked(Reanimated.useReducedMotion).mockReturnValue(true);
    await renderWithTheme(<Chip label="Amis" selected testID="chip" />);
    expect(given(screen.getByTestId('face-chip')).transitionDuration).toBe(0);
  });
});

describe('Chip content', () => {
  it('shows a check on a selected form choice only', async () => {
    await renderWithTheme(<Chip kind="choice" label="Petit" selected />);
    expect(symbols()).toEqual(['checkChip:sm:onPro']);
    await screen.unmount();
    await renderWithTheme(<Chip kind="choice" label="Grand" selected={false} />);
    expect(symbols()).toEqual([]);
    await screen.unmount();
    await renderWithTheme(<Chip kind="filter" label="Amis" selected />);
    expect(symbols()).toEqual([]);
  });

  it('takes an icon and a count, the count hidden from screen readers', async () => {
    await renderWithTheme(<Chip label="Filtres" icon="sliders" count={3} countTestID="count" />);
    expect(symbols()).toEqual(['sliders:md:text']);
    expect(screen.getByTestId('count', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId('count')).toBeNull();
    expect(screen.getByRole('button', { name: 'Filtres' })).toBeTruthy();
  });

  it('takes the gap and the padding of a screen mock-up, 8 and 14 on the Discussions chips', async () => {
    await renderWithTheme(
      <Chip label="Balades" icon="pawMark" gap={8} paddingHorizontal={14} testID="chip" />,
    );
    expect(StyleSheet.flatten(screen.getByTestId('face-chip').props.style)).toMatchObject({
      gap: 8,
      paddingLeft: 14,
      paddingRight: 14,
    });
  });

  it('keeps the charter gap and padding without them', async () => {
    await renderWithTheme(<Chip label="Balades" icon="pawMark" testID="chip" />);
    expect(StyleSheet.flatten(screen.getByTestId('face-chip').props.style)).toMatchObject({
      gap: lightTheme.spacing.xs,
      paddingLeft: lightTheme.spacing.md,
      paddingRight: lightTheme.spacing.lg,
    });
  });

  it('shows no count at 0', async () => {
    await renderWithTheme(<Chip label="Filtres" count={0} countTestID="count" />);
    expect(screen.queryByTestId('count', { includeHiddenElements: true })).toBeNull();
  });
});

describe('Chip accessibility and touch', () => {
  it.each(['button', 'radio', 'checkbox'] as const)(
    'is a %s with its label and selected state',
    async (role) => {
      await renderWithTheme(<Chip label="Petit" role={role} selected />);
      const chip = screen.getByRole(role, { name: 'Petit' });
      expect(chip.props.accessibilityState).toMatchObject({
        selected: true,
        checked: role === 'button' ? undefined : true,
      });
    },
  );

  it('reads the label of the caller and the expanded state', async () => {
    await renderWithTheme(
      <Chip label="Filtres" accessibilityLabel="Filtres, 2 actifs" expanded testID="chip" />,
    );
    const chip = screen.getByLabelText('Filtres, 2 actifs');
    expect(chip.props.accessibilityState).toMatchObject({ expanded: true });
  });

  it.each([
    ['ios', 44],
    ['android', 48],
  ] as const)('keeps a touch target of at least %s minimum on every kind', async (os, minimum) => {
    Platform.OS = os;
    await renderWithTheme(
      <>
        <Chip kind="filter" label="A" testID="filter" />
        <Chip kind="choice" label="B" testID="choice" />
        <Chip kind="floating" label="C" testID="floating" />
      </>,
    );
    for (const [id, height] of [
      ['filter', controlHeights.sm],
      ['choice', controlHeights.sm],
      ['floating', controlHeights.md],
    ] as const) {
      const slop = screen.getByTestId(id).props.hitSlop as
        { top: number; bottom: number } | undefined;
      expect(height + (slop?.top ?? 0) + (slop?.bottom ?? 0)).toBeGreaterThanOrEqual(minimum);
    }
  });

  it('is a label, not a button, as a dog tag', async () => {
    await renderWithTheme(<Chip kind="tag" label="Filou" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByLabelText('Filou')).toBeTruthy();
  });

  it('gives a selection tick, but not for a chip with no selected state or one that opts out', async () => {
    const tick = jest.spyOn(haptics, 'selection').mockImplementation(() => undefined);
    const onPress = jest.fn();
    await renderWithTheme(
      <>
        <Chip label="Amis" selected={false} onPress={onPress} />
        <Chip label="Dog" onPress={onPress} />
        <Chip label="Sheet" selected={false} haptic={false} onPress={onPress} />
      </>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Amis' }));
    expect(tick).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Dog' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sheet' }));
    expect(tick).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(3);
  });

  it('does not call onPress when disabled', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Chip label="Plein" disabled onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Plein' }));
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('floating Chip', () => {
  it('sits on the material, tinted when selected, with its label in onPrimary', async () => {
    await renderWithTheme(
      <>
        <Chip kind="floating" label="Taille" selected={false} testID="off" />
        <Chip kind="floating" label="Autour" selected testID="on" />
      </>,
    );
    // Material draws its fill in a layer under the content: the tint is the primary colour.
    const layer = (id: string) =>
      style(
        screen.getByTestId(`face-${id}`).children[0] as unknown as { props: { style?: unknown } },
      );
    expect(layer('on').backgroundColor).toBe(lightColors.primary);
    expect(layer('off').backgroundColor).not.toBe(lightColors.primary);
    expect(style(screen.getByText('Autour')).color).toBe(lightColors.onPrimary);
    expect(style(screen.getByText('Taille')).color).toBe(lightColors.text);
  });
});

describe('ChoiceGroup chips', () => {
  it('is a radio group of form choice chips', async () => {
    await renderWithTheme(
      <ChoiceGroup
        accessibilityLabel="Gabarit"
        options={[{ value: 'Small', label: 'Petit' }]}
        value="Small"
        onChange={() => {}}
      />,
    );
    expect(screen.getByLabelText('Gabarit').props.accessibilityRole).toBe('radiogroup');
    expect(screen.getByRole('radio', { name: 'Petit' })).toBeChecked();
  });
});

describe('ChipRow', () => {
  const chips = (
    <>
      <Chip label="Tout" selected />
      <Chip label="Balades" selected={false} />
    </>
  );
  const scrolled = (x: number) => ({
    nativeEvent: {
      contentOffset: { x },
      layoutMeasurement: { width: 300 },
      contentSize: { width: 600 },
    },
  });
  const fade = (side: 'start' | 'end') =>
    screen.queryByTestId(`chip-row-fade-${side}`, { includeHiddenElements: true });

  it('scrolls sideways to the screen edge: no fade until it overflows', async () => {
    await renderWithTheme(<ChipRow testID="row">{chips}</ChipRow>);
    expect(screen.getByTestId('row').props.horizontal).toBe(true);
    expect(fade('end')).toBeNull();
    expect(fade('start')).toBeNull();
  });

  it('fades at the end where chips continue, and at the start once moved', async () => {
    await renderWithTheme(<ChipRow testID="row">{chips}</ChipRow>);
    const row = screen.getByTestId('row');
    await fireEvent(row, 'layout', { nativeEvent: { layout: { width: 300 } } });
    await fireEvent(row, 'contentSizeChange', 600, 40);
    expect(fade('end')).toBeTruthy();
    expect(fade('start')).toBeNull();

    await fireEvent.scroll(row, scrolled(120));
    expect(fade('start')).toBeTruthy();
    expect(fade('end')).toBeTruthy();

    await fireEvent.scroll(row, scrolled(300));
    expect(fade('end')).toBeNull();
  });

  it('has a long fade of 48, opaque from 85 %, when asked', async () => {
    await renderWithTheme(
      <ChipRow testID="row" longFade>
        {chips}
      </ChipRow>,
    );
    const row = screen.getByTestId('row');
    await fireEvent(row, 'layout', { nativeEvent: { layout: { width: 300 } } });
    await fireEvent(row, 'contentSizeChange', 600, 40);
    const style = StyleSheet.flatten(fade('end')!.props.style);
    expect(style.width).toBe(48);
    expect(style.backgroundImage).toContain(`${lightColors.background} 85%`);
  });

  it('keeps the 24 fade by default', async () => {
    await renderWithTheme(<ChipRow testID="row">{chips}</ChipRow>);
    const row = screen.getByTestId('row');
    await fireEvent(row, 'layout', { nativeEvent: { layout: { width: 300 } } });
    await fireEvent(row, 'contentSizeChange', 600, 40);
    expect(StyleSheet.flatten(fade('end')!.props.style).width).toBe(lightTheme.spacing.xl);
  });

  it('hides its fade from screen readers and lets touches through', async () => {
    await renderWithTheme(<ChipRow testID="row">{chips}</ChipRow>);
    const row = screen.getByTestId('row');
    await fireEvent(row, 'layout', { nativeEvent: { layout: { width: 300 } } });
    await fireEvent(row, 'contentSizeChange', 600, 40);
    expect(fade('end')!.props.pointerEvents).toBe('none');
    expect(fade('end')!.props.accessibilityElementsHidden).toBe(true);
  });

  it('goes to the next line instead of scrolling when wrap is set', async () => {
    await renderWithTheme(
      <ChipRow wrap testID="row">
        {chips}
      </ChipRow>,
    );
    expect(style(screen.getByTestId('row'))).toMatchObject({
      flexDirection: 'row',
      flexWrap: 'wrap',
    });
  });
});

describe('Chip press feedback', () => {
  const ripple = (id: string) => screen.getByTestId(id).props.nativeForegroundAndroid;

  it('has no ripple on iOS', async () => {
    await renderWithTheme(<Chip label="Amis" selected={false} testID="chip" />);
    expect(ripple('chip')).toBeUndefined();
  });

  it('has a ripple on Android in the label colour, clipped to the capsule', async () => {
    Platform.OS = 'android';
    await renderWithTheme(
      <>
        <Chip label="Amis" selected={false} testID="off" />
        <Chip label="Amis" selected testID="on" />
        <Chip kind="choice" label="Choix" testID="choice" />
      </>,
    );
    expect(ripple('off').borderless).toBe(false);
    expect(ripple('off').color).toBe(
      processColor(withAlpha(lightTheme.colors.text, lightTheme.opacity.ripple)),
    );
    expect(ripple('on').color).toBe(
      processColor(withAlpha(lightTheme.colors.onPro, lightTheme.opacity.ripple)),
    );
    for (const id of ['off', 'on', 'choice']) {
      expect(style(screen.getByTestId(id))).toMatchObject({
        overflow: 'hidden',
        borderRadius: 999,
      });
    }
  });

  it('does not clip a floating chip, which would cut the shadow of its material', async () => {
    Platform.OS = 'android';
    await renderWithTheme(<Chip kind="floating" label="Taille" testID="chip" />);
    expect(ripple('chip')).toBeTruthy();
    expect(style(screen.getByTestId('chip'))).toMatchObject({
      overflow: 'visible',
      borderRadius: controlHeights.md / 2,
    });
  });

  it('has no ripple on a dog tag, which is not pressable', async () => {
    Platform.OS = 'android';
    await renderWithTheme(<Chip kind="tag" label="Filou" testID="chip" />);
    expect(ripple('chip')).toBeUndefined();
  });
});

describe('Chip with a glyph, in the map panel', () => {
  it('takes the gap and the side padding it is given, instead of the default ones', async () => {
    await renderWithTheme(
      <Chip
        kind="floating"
        label="Balades"
        icon="pawMark"
        gap={6}
        paddingHorizontal={14}
        testID="c"
      />,
    );
    expect(style(screen.getByTestId('face-c'))).toMatchObject({
      gap: 6,
      paddingLeft: 14,
      paddingRight: 14,
    });
  });

  it('widens the fade at the end of its row when asked to', async () => {
    await renderWithTheme(
      <ChipRow testID="row" fadeWidth={64}>
        <Chip kind="floating" label="Balades" />
      </ChipRow>,
    );
    const row = screen.getByTestId('row');
    await fireEvent(row, 'layout', { nativeEvent: { layout: { width: 300 } } });
    await fireEvent(row, 'contentSizeChange', 600, 40);
    const fade = screen.getByTestId('chip-row-fade-end', { includeHiddenElements: true });
    expect(style(fade).width).toBe(64);
  });
});
