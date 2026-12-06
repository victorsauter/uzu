import { fireEvent, screen } from '@testing-library/react-native';
import { Platform, StyleSheet, View } from 'react-native';

import { withAlpha } from '@/lib/color';
import { renderWithTheme } from '@/test/render';
import { darkTheme, lightTheme } from '@/theme';

import { CoatBlock, type CoatBlockCoat } from '../CoatBlock';
import { StickerBadge } from '../StickerBadge';
import { Text } from '../Text';

afterEach(() => {
  Platform.OS = 'ios';
});

const coats: CoatBlockCoat[] = ['fawn', 'warmBlack', 'sand'];
const themes = [
  ['light', lightTheme],
  ['dark', darkTheme],
] as const;

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const block = (coat: CoatBlockCoat) => flat(screen.getByTestId(`coat-block-${coat}`));
const labelColour = (text: string) => flat(screen.getByText(text)).color;
const button = (name: string) => screen.getByRole('button', { name });

describe('CoatBlock fills and text', () => {
  it.each(themes)('draws the three coats of the charter in the %s theme', async (scheme, theme) => {
    const { colors } = theme;
    const expected = {
      light: {
        fawn: [colors.primary, colors.onPrimary, colors.onPrimary],
        warmBlack: [colors.pro, colors.onPro, colors.onPro],
        sand: [colors.infoSoft, colors.text, colors.text],
      },
      // Dark: the blocks stay dark and quiet (ADR 0066 decision 15).
      dark: {
        fawn: [colors.primarySoft, colors.text, colors.textMuted],
        warmBlack: [colors.surfaceMuted, colors.text, colors.text],
        sand: [colors.surfaceMuted, colors.text, colors.textMuted],
      },
    }[scheme];
    await renderWithTheme(
      <>
        {coats.map((coat) => (
          <CoatBlock key={coat} coat={coat} title={`title ${coat}`} text={`text ${coat}`} />
        ))}
      </>,
      scheme,
    );
    for (const coat of coats) {
      const [fill, title, text] = expected[coat];
      expect(block(coat).backgroundColor).toBe(fill);
      expect(labelColour(`title ${coat}`)).toBe(title);
      expect(labelColour(`text ${coat}`)).toBe(text);
    }
  });

  it('is a fawn block by default, with radius 28, padding 16 and gap 8', async () => {
    await renderWithTheme(<CoatBlock title="Titre" />);
    expect(block('fawn')).toMatchObject({
      backgroundColor: lightTheme.colors.primary,
      borderRadius: 28,
      padding: 16,
      gap: 8,
    });
  });

  it('draws the kicker in captionStrong, and the title in the display face with the heading metrics', async () => {
    await renderWithTheme(
      <CoatBlock coat="warmBlack" kicker="Rendez-vous" title="jeudi 10 déc." />,
    );
    expect(flat(screen.getByText('Rendez-vous'))).toMatchObject({
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '600',
      color: lightTheme.colors.infoSoft,
    });
    const title = screen.getByRole('header', { name: 'jeudi 10 déc.' });
    expect(flat(title)).toMatchObject({ fontSize: 22, lineHeight: 28 });
  });

  it.each(themes)('colours the kicker of each coat from the %s theme', async (scheme, theme) => {
    const { colors } = theme;
    const expected = {
      light: { fawn: colors.onPrimary, warmBlack: colors.infoSoft, sand: colors.info },
      dark: { fawn: colors.primary, warmBlack: colors.primary, sand: colors.textMuted },
    }[scheme];
    await renderWithTheme(
      <>
        {coats.map((coat) => (
          <CoatBlock key={coat} coat={coat} kicker={`kicker ${coat}`} title="T" />
        ))}
      </>,
      scheme,
    );
    for (const coat of coats) expect(labelColour(`kicker ${coat}`)).toBe(expected[coat]);
  });
});

describe('CoatBlock button', () => {
  it('is the light button on a fawn block in light: background fill, text label, 44 high', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<CoatBlock title="T" button={{ label: 'Voir la balade', onPress }} />);
    const style = flat(button('Voir la balade'));
    expect(style).toMatchObject({
      backgroundColor: lightTheme.colors.background,
      minHeight: lightTheme.controlHeights.md,
      borderRadius: lightTheme.radii.pill,
    });
    expect(labelColour('Voir la balade')).toBe(lightTheme.colors.text);
    await fireEvent.press(button('Voir la balade'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is the primary button on a fawn block in dark', async () => {
    await renderWithTheme(
      <CoatBlock title="T" button={{ label: 'Voir la balade', onPress: () => {} }} />,
      'dark',
    );
    expect(flat(button('Voir la balade')).backgroundColor).toBe(darkTheme.colors.primary);
    expect(labelColour('Voir la balade')).toBe(darkTheme.colors.onPrimary);
  });

  it('is the coatButton on a warm-black block in light, with no outline', async () => {
    await renderWithTheme(
      <CoatBlock coat="warmBlack" title="T" button={{ label: 'Itinéraire', onPress: () => {} }} />,
    );
    const style = flat(button('Itinéraire'));
    expect(style.backgroundColor).toBe(lightTheme.colors.coatButton);
    expect(style.backgroundColor).toBe('#3A291B');
    expect(style.borderWidth).toBeUndefined();
    expect(labelColour('Itinéraire')).toBe(lightTheme.colors.onCoatButton);
  });

  it('is tonal with a 1 px outline of primary at 40 % on a warm-black block in dark', async () => {
    await renderWithTheme(
      <CoatBlock coat="warmBlack" title="T" button={{ label: 'Itinéraire', onPress: () => {} }} />,
      'dark',
    );
    const style = flat(button('Itinéraire'));
    expect(style.backgroundColor).toBe(darkTheme.colors.coatButton);
    expect(style.backgroundColor).toBe(darkTheme.colors.primarySoft);
    expect(style.borderWidth).toBe(darkTheme.borderWidths.thin);
    expect(style.borderColor).toBe(withAlpha(darkTheme.colors.primary, 0.4));
    expect(labelColour('Itinéraire')).toBe(darkTheme.colors.onCoatButton);
  });

  it.each(themes)('is the tonal button on a sand block in the %s theme', async (scheme, theme) => {
    await renderWithTheme(
      <CoatBlock coat="sand" title="T" button={{ label: 'Voir', onPress: () => {} }} />,
      scheme,
    );
    expect(flat(button('Voir')).backgroundColor).toBe(theme.colors.primarySoft);
    expect(labelColour('Voir')).toBe(theme.colors.primary);
  });

  it.each(coats.flatMap((coat) => themes.map(([scheme]) => [coat, scheme] as const)))(
    'keeps a touch target of 44 on iOS and 48 on Android (%s, %s)',
    async (coat, scheme) => {
      await renderWithTheme(
        <CoatBlock coat={coat} title="T" button={{ label: 'Voir', onPress: () => {} }} />,
        scheme,
      );
      expect(flat(button('Voir')).minWidth).toBe(44);
      await screen.unmount();
      Platform.OS = 'android';
      await renderWithTheme(
        <CoatBlock coat={coat} title="T" button={{ label: 'Voir', onPress: () => {} }} />,
        scheme,
      );
      expect(flat(button('Voir')).minWidth).toBe(48);
      expect(flat(button('Voir')).minHeight).toBe(44);
      // Drawn at 44, so 48 on Android is reached by hitSlop.
      expect(button('Voir').props.hitSlop).toEqual({ top: 2, bottom: 2 });
    },
  );
});

describe('CoatBlock header action', () => {
  it('puts the link at the right of the title on a row of 44, and the block 12 from its top', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <CoatBlock coat="sand" title="Mes chiens" action={{ label: 'Ajouter un chien', onPress }} />,
    );
    expect(block('sand')).toMatchObject({
      padding: 16,
      paddingTop: 12,
    });
    const row = screen.getByText('Mes chiens').parent!;
    expect(flat(row)).toMatchObject({
      flexDirection: 'row',
      justifyContent: 'space-between',
      minHeight: 44,
    });
    await fireEvent.press(button('Ajouter un chien'));
    expect(onPress).toHaveBeenCalledTimes(1);
    // A link, not a button at the foot of the block.
    expect(screen.queryByTestId('coat-block-button-face')).toBeNull();
  });

  it('draws the link in the title colour in light, and in fawn in dark', async () => {
    await renderWithTheme(
      <CoatBlock
        coat="sand"
        title="Mes chiens"
        action={{ label: 'Ajouter un chien', onPress: () => {} }}
      />,
    );
    expect(labelColour('Ajouter un chien')).toBe(lightTheme.colors.text);
    await renderWithTheme(
      <CoatBlock
        coat="sand"
        title="Mes chiens"
        action={{ label: 'Ajouter un chien', onPress: () => {} }}
      />,
      'dark',
    );
    expect(screen.getAllByText('Ajouter un chien').map((node) => flat(node).color)).toContain(
      darkTheme.colors.primary,
    );
  });

  it('keeps the 16 padding all round without an action', async () => {
    await renderWithTheme(<CoatBlock coat="sand" title="Mes chiens" />);
    expect(block('sand')).toMatchObject({ padding: 16 });
    expect(block('sand')).not.toHaveProperty('paddingTop');
  });
});

describe('CoatBlock slots', () => {
  it('draws the sticker badge beside the button', async () => {
    await renderWithTheme(
      <CoatBlock
        title="T"
        button={{ label: 'Voir la balade', onPress: () => {} }}
        sticker={<StickerBadge label="8 places restantes" />}
      />,
    );
    expect(button('Voir la balade')).toBeTruthy();
    expect(screen.getByLabelText('8 places restantes')).toBeTruthy();
  });

  it('draws the map strip at 96 high with the radius of a photo in a block', async () => {
    await renderWithTheme(<CoatBlock title="T" strip={<View testID="strip-content" />} />);
    const strip = flat(screen.getByTestId('coat-block-strip'));
    expect(strip).toMatchObject({
      height: lightTheme.coatBlock.stripHeight,
      borderRadius: lightTheme.radii.md,
      overflow: 'hidden',
    });
    expect(lightTheme.coatBlock.stripHeight).toBe(96);
    expect(screen.getByTestId('strip-content')).toBeTruthy();
  });

  it('draws no strip and no button line when it has none', async () => {
    await renderWithTheme(<CoatBlock title="T" text="Texte" />);
    expect(screen.queryByTestId('coat-block-strip')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('lets the button and the sticker stack when the text is large', async () => {
    await renderWithTheme(
      <CoatBlock
        title="T"
        button={{ label: 'Voir la balade', onPress: () => {} }}
        sticker={<StickerBadge label="8 places restantes" />}
      />,
    );
    const row = button('Voir la balade').parent!;
    expect(flat(row)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
  });
});

describe('CoatBlock as one target', () => {
  it('is one button for a screen reader, labelled by its kicker, title and text', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <CoatBlock
        kicker="Nouvelle balade"
        title="Petit tour"
        text="jeudi à 18:30"
        button={{ label: 'Voir la balade', onPress: () => {} }}
        onPress={onPress}
      />,
    );
    const target = screen.getByRole('button', {
      name: 'Nouvelle balade. Petit tour. jeudi à 18:30',
    });
    await fireEvent.press(target);
    expect(onPress).toHaveBeenCalledTimes(1);
    // The inner button repeats the action: it is read as part of the block, not as a second button.
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Voir la balade' })).toBeNull();
    expect(screen.getByText('Voir la balade', { includeHiddenElements: true })).toBeTruthy();
  });

  it('does not call the inner button action when the block is the target', async () => {
    const inner = jest.fn();
    const outer = jest.fn();
    await renderWithTheme(
      <CoatBlock title="Petit tour" button={{ label: 'Voir', onPress: inner }} onPress={outer} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Petit tour' }));
    expect(outer).toHaveBeenCalled();
    expect(inner).not.toHaveBeenCalled();
    expect(
      screen.getByTestId('coat-block-button-face', { includeHiddenElements: true }).props
        .pointerEvents,
    ).toBe('none');
  });

  it('takes the label it is given', async () => {
    await renderWithTheme(
      <CoatBlock title="Petit tour" accessibilityLabel="Ouvrir la balade" onPress={() => {}} />,
    );
    expect(screen.getByRole('button', { name: 'Ouvrir la balade' })).toBeTruthy();
  });

  it('is not a button when nothing opens', async () => {
    await renderWithTheme(<CoatBlock title="Petit tour" text="Texte" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Texte')).toBeTruthy();
  });

  it('draws a caption under the strip, in the text colour of the coat', async () => {
    await renderWithTheme(
      <CoatBlock title="Petit tour" text="jeudi" strip={<View />} caption="Parking de la mairie" />,
    );
    expect(labelColour('Parking de la mairie')).toBe(lightTheme.colors.onPrimary);
  });

  it('tells when the finger goes down on a block that is a target', async () => {
    const onPressIn = jest.fn();
    await renderWithTheme(
      <CoatBlock title="Petit tour" onPress={() => {}} onPressIn={onPressIn} />,
    );
    await fireEvent(screen.getByRole('button', { name: 'Petit tour' }), 'pressIn');
    expect(onPressIn).toHaveBeenCalledTimes(1);
  });

  it('holds the content it is given between its text and its button', async () => {
    await renderWithTheme(
      <CoatBlock
        coat="sand"
        title="Mes chiens"
        text="Deux chiens"
        button={{ label: 'Ajouter un chien', onPress: () => {} }}
      >
        <Text>Filou</Text>
      </CoatBlock>,
    );
    expect(screen.getByText('Filou')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ajouter un chien' })).toBeTruthy();
  });
});

describe('CoatBlock split layout (the « Rendez-vous » block of the mock-ups « Balade »)', () => {
  const meeting = (scheme: 'light' | 'dark' = 'light', onPress = () => {}) =>
    renderWithTheme(
      <CoatBlock
        coat="warmBlack"
        layout="split"
        kicker="Rendez-vous"
        title="jeudi 10 déc."
        titleEnd="18:30"
        text="Parking de la mairie, Seppois-le-Haut"
        button={{ label: 'Itinéraire', icon: 'navigate', onPress }}
      />,
      scheme,
    );

  it('puts the kicker over the day at the left and the time at the right, both 26/30, bottom-aligned', async () => {
    await meeting();
    const row = screen.getByTestId('coat-split-title-row');
    expect(flat(row)).toMatchObject({
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
    });
    const left = row.children[0] as unknown as { props: { style?: unknown } };
    expect(flat(left)).toMatchObject({ gap: 2 });
    for (const text of ['jeudi 10 déc.', '18:30']) {
      expect(flat(screen.getByText(text))).toMatchObject({
        fontSize: 26,
        lineHeight: 30,
        color: lightTheme.colors.onPro,
      });
    }
    expect(labelColour('Rendez-vous')).toBe(lightTheme.colors.infoSoft);
  });

  it('puts the address and the button with its icon on one row, 12 under the first', async () => {
    const onPress = jest.fn();
    await meeting('light', onPress);
    expect(block('warmBlack')).toMatchObject({ gap: 12, padding: 16, borderRadius: 28 });
    const row = screen.getByTestId('coat-split-text-row');
    expect(flat(row)).toMatchObject({ flexDirection: 'row', alignItems: 'center', gap: 12 });
    expect(flat(screen.getByText('Parking de la mairie, Seppois-le-Haut'))).toMatchObject({
      flex: 1,
      fontSize: 15,
      lineHeight: 20,
    });
    const itinerary = button('Itinéraire');
    expect(row).toContainElement(itinerary);
    expect(flat(itinerary)).toMatchObject({
      backgroundColor: '#3A291B',
      minHeight: 44,
      paddingLeft: 14,
      paddingRight: 16,
      gap: 6,
    });
    expect(screen.getByTestId('glyph-navigate', { includeHiddenElements: true }).props.stroke).toBe(
      lightTheme.colors.onCoatButton,
    );
    await fireEvent.press(itinerary);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('keeps the dark tonal button with its outline, and the fawn kicker', async () => {
    await meeting('dark');
    expect(block('warmBlack').backgroundColor).toBe(darkTheme.colors.surfaceMuted);
    expect(flat(button('Itinéraire'))).toMatchObject({
      backgroundColor: darkTheme.colors.coatButton,
      borderColor: withAlpha(darkTheme.colors.primary, 0.4),
    });
    expect(labelColour('Rendez-vous')).toBe(darkTheme.colors.primary);
  });

  it('leaves the stacked layout as it was (no split rows)', async () => {
    await renderWithTheme(
      <CoatBlock coat="warmBlack" title="T" button={{ label: 'Itinéraire', onPress: () => {} }} />,
    );
    expect(screen.queryByTestId('coat-split-title-row')).toBeNull();
    expect(block('warmBlack')).toMatchObject({ gap: 8 });
    expect(flat(button('Itinéraire'))).toMatchObject({ paddingHorizontal: 18 });
    expect(flat(button('Itinéraire')).paddingLeft).toBeUndefined();
  });
});

describe('CoatBlock feed layout (mock-up M-Fil)', () => {
  const feedBlock = (scheme: 'light' | 'dark' = 'light', onPress?: () => void) =>
    renderWithTheme(
      <CoatBlock
        layout="feed"
        kicker="Nouvelle balade près de toi"
        title="Petit tour du soir au village"
        text="jeudi 10 décembre à 18:30 · 1 h"
        strip={<View testID="strip-content" />}
        caption="Parking de la mairie, Seppois-le-Haut · à 10 km"
        sticker={<StickerBadge label="8 places restantes" />}
        button={{ label: 'Voir la balade', onPress: onPress ?? (() => {}) }}
      />,
      scheme,
    );

  it('has the padding 20 and the groups 14 apart, in the radius 28', async () => {
    await feedBlock();
    expect(block('fawn')).toMatchObject({ padding: 20, gap: 14, borderRadius: 28 });
  });

  it('draws the kicker with the paw, the title in 24 / 28 and the date in 15 / 20', async () => {
    await feedBlock();
    expect(
      screen.getByTestId('glyph-pawMark', { includeHiddenElements: true }).props,
    ).toMatchObject({
      width: 16,
      height: 16,
    });
    expect(flat(screen.getByText('Nouvelle balade près de toi'))).toMatchObject({
      fontSize: 13,
      fontWeight: '600',
    });
    expect(flat(screen.getByText('Petit tour du soir au village'))).toMatchObject({
      fontSize: 24,
      lineHeight: 28,
    });
    expect(flat(screen.getByText('jeudi 10 décembre à 18:30 · 1 h'))).toMatchObject({
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '400',
    });
  });

  it('draws the strip at 96 with a radius of 16, and the sticker over its top right corner', async () => {
    await feedBlock();
    const strip = screen.getByTestId('coat-block-strip');
    expect(flat(strip)).toMatchObject({ height: 96 });
    const inner = strip.children[0] as unknown as { props: { style: object } };
    expect(StyleSheet.flatten(inner.props.style)).toMatchObject({
      borderRadius: 16,
      overflow: 'hidden',
    });
    const overlay = screen.getByTestId('coat-block-strip-sticker');
    expect(overlay.parent).toBe(strip);
    expect(flat(overlay)).toMatchObject({ position: 'absolute', top: 10, right: 8 });
    expect(screen.getByLabelText('8 places restantes')).toBeTruthy();
  });

  it('draws the place line under the strip in 13 / 500, in the colour of the text', async () => {
    await feedBlock();
    expect(flat(screen.getByText('Parking de la mairie, Seppois-le-Haut · à 10 km'))).toMatchObject(
      {
        fontSize: 13,
        lineHeight: 18,
        fontWeight: '500',
        color: lightTheme.colors.onPrimary,
      },
    );
  });

  it('draws the button as the cream capsule of the block, 44 high, 16 / 600, with nothing beside it', async () => {
    await feedBlock();
    expect(flat(button('Voir la balade'))).toMatchObject({
      backgroundColor: lightTheme.colors.background,
      minHeight: 44,
    });
    expect(flat(screen.getByText('Voir la balade'))).toMatchObject({
      fontSize: 16,
      lineHeight: 20,
      fontWeight: '600',
      color: lightTheme.colors.text,
    });
    // Not in a row with the sticker: the sticker is on the strip, the button is a child of the block.
    expect(flat(button('Voir la balade').parent!).flexDirection).not.toBe('row');
  });

  it('draws the button in fawn with the dark label in dark, and the block in primarySoft', async () => {
    await feedBlock('dark');
    expect(block('fawn').backgroundColor).toBe(darkTheme.colors.primarySoft);
    expect(flat(button('Voir la balade'))).toMatchObject({
      backgroundColor: darkTheme.colors.primary,
    });
    expect(labelColour('Voir la balade')).toBe(darkTheme.colors.onPrimary);
    expect(labelColour('Nouvelle balade près de toi')).toBe(darkTheme.colors.primary);
    expect(labelColour('jeudi 10 décembre à 18:30 · 1 h')).toBe(darkTheme.colors.textMuted);
  });

  it('leaves the standard layout as it was: padding 16, gap 8, the sticker beside the button', async () => {
    await renderWithTheme(
      <CoatBlock
        title="T"
        button={{ label: 'Voir la balade', onPress: () => {} }}
        sticker={<StickerBadge label="8 places restantes" />}
      />,
    );
    expect(block('fawn')).toMatchObject({ padding: 16, gap: 8 });
    expect(screen.queryByTestId('coat-block-strip-sticker')).toBeNull();
  });
});
