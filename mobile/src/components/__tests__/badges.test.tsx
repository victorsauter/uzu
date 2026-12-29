import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { contrast } from '@/test/contrast';
import { setFontScale } from '@/test/fontScale';
import { renderWithTheme } from '@/test/render';
import { darkColors, lightColors, spacing, ThemeProvider, typography } from '@/theme';

import { Badge, Banner, CountBadge, StickerBadge, type BadgeTone } from '..';

const style = (el: { props: { style?: unknown } }) =>
  StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;

describe('Badge', () => {
  it.each([
    ['neutral', 'surfaceMuted', 'textMuted'],
    ['info', 'infoSoft', 'info'],
    ['primary', 'primarySoft', 'primary'],
    ['pro', 'pro', 'onPro'],
    ['success', 'successSoft', 'success'],
    ['warning', 'warningSoft', 'warning'],
    ['danger', 'dangerSoft', 'danger'],
  ] as const)(
    'draws the %s tone on %s with a %s label, 24 high, as a capsule',
    async (tone, bg, fg) => {
      await renderWithTheme(<Badge tone={tone as BadgeTone} label="Étiquette" />);
      const badge = screen.getByLabelText('Étiquette');
      expect(style(badge)).toMatchObject({
        minHeight: 24,
        backgroundColor: lightColors[bg],
        borderRadius: 999,
      });
      expect(style(badge)).not.toHaveProperty('height');
      expect(style(screen.getByText('Étiquette'))).toMatchObject({
        color: lightColors[fg],
        fontSize: typography.captionStrong.fontSize,
        fontWeight: typography.captionStrong.fontWeight,
      });
    },
  );

  it('is neutral by default and takes a fuller accessibility label', async () => {
    await renderWithTheme(<Badge label="Complet" accessibilityLabel="Balade complète" />);
    expect(style(screen.getByLabelText('Balade complète')).backgroundColor).toBe(
      lightColors.surfaceMuted,
    );
  });

  it('uses the soft warning fill in dark too', async () => {
    await renderWithTheme(<Badge tone="warning" label="Bientôt" />, 'dark');
    expect(style(screen.getByLabelText('Bientôt')).backgroundColor).toBe(darkColors.warningSoft);
  });
});

describe('CountBadge', () => {
  it('is a circle of at least 20, danger by default, with the label of the caller', async () => {
    await renderWithTheme(<CountBadge count={3} accessibilityLabel="3 messages non lus" />);
    const badge = screen.getByLabelText('3 messages non lus');
    expect(badge.props.accessibilityRole).toBe('text');
    expect(style(badge)).toMatchObject({
      minWidth: 20,
      minHeight: 20,
      borderRadius: 999,
      backgroundColor: lightColors.danger,
    });
    expect(style(screen.getByText('3')).color).toBe(lightColors.onDanger);
  });

  it('takes the fawn fill for an unread row', async () => {
    await renderWithTheme(<CountBadge count={5} tone="primary" accessibilityLabel="5 non lus" />);
    expect(style(screen.getByLabelText('5 non lus')).backgroundColor).toBe(lightColors.primary);
    expect(style(screen.getByText('5')).color).toBe(lightColors.onPrimary);
  });

  it('is the count of a conversation row: padded 6, the number in 12/700 (Discussions mock-up)', async () => {
    await renderWithTheme(
      <CountBadge count={2} tone="primary" variant="row" accessibilityLabel="2 non lus" />,
    );
    expect(style(screen.getByLabelText('2 non lus'))).toMatchObject({
      minWidth: 20,
      minHeight: 20,
      paddingHorizontal: 6,
    });
    expect(style(screen.getByText('2'))).toMatchObject({
      fontSize: 12,
      lineHeight: 20,
      fontWeight: '700',
    });
  });

  it('shows two digits and caps at 99+', async () => {
    await renderWithTheme(
      <>
        <CountBadge count={42} accessibilityLabel="a" />
        <CountBadge count={99} accessibilityLabel="b" />
        <CountBadge count={100} accessibilityLabel="c" />
      </>,
    );
    expect(screen.getByText('42')).toBeTruthy();
    expect(screen.getByText('99')).toBeTruthy();
    expect(screen.getByText('99+')).toBeTruthy();
  });

  it('is hidden at 0', async () => {
    await renderWithTheme(<CountBadge count={0} accessibilityLabel="aucun" />);
    expect(screen.queryByLabelText('aucun')).toBeNull();
    expect(screen.queryByText('0')).toBeNull();
  });
});

describe('StickerBadge', () => {
  const parts = () => ({
    root: screen.getByLabelText('Chaque semaine'),
    face: screen.getByTestId('sticker-badge-face'),
    // Hidden from screen readers on purpose, so the query has to include hidden elements.
    shadow: screen.getByTestId('sticker-badge-shadow', { includeHiddenElements: true }),
  });

  it('draws the light sticker: sand fill, 1.5 outline in text, hard shadow 2 x 2, slanted -2 degrees', async () => {
    await renderWithTheme(<StickerBadge label="Chaque semaine" />);
    const { root, face, shadow } = parts();
    expect(style(root).transform).toEqual([{ rotate: '-2deg' }]);
    expect(style(face)).toMatchObject({
      minHeight: 28,
      paddingHorizontal: 12,
      borderWidth: 1.5,
      borderColor: lightColors.text,
      backgroundColor: lightColors.infoSoft,
      borderRadius: 999,
    });
    expect(style(shadow)).toMatchObject({
      position: 'absolute',
      top: 2,
      left: 2,
      right: -2,
      bottom: -2,
      backgroundColor: lightColors.text,
      opacity: 1,
      borderRadius: 999,
    });
    expect(style(shadow)).not.toHaveProperty('shadowRadius');
    expect(style(screen.getByText('Chaque semaine'))).toMatchObject({
      fontSize: typography.captionStrong.fontSize,
    });
  });

  it('can be off-white in light', async () => {
    await renderWithTheme(<StickerBadge label="Chaque semaine" tone="offWhite" />);
    expect(style(parts().face).backgroundColor).toBe(lightColors.background);
  });

  it('draws the dark sticker: sand fill, outline and shadow in info, shadow at 55 %', async () => {
    await renderWithTheme(<StickerBadge label="Chaque semaine" tone="offWhite" />, 'dark');
    const { root, face, shadow } = parts();
    expect(style(root).transform).toEqual([{ rotate: '-2deg' }]);
    expect(style(face)).toMatchObject({
      backgroundColor: darkColors.infoSoft,
      borderColor: darkColors.info,
    });
    expect(style(shadow)).toMatchObject({ backgroundColor: darkColors.info, opacity: 0.55 });
    expect(style(screen.getByText('Chaque semaine')).color).toBe(darkColors.text);
  });

  it('is not a button and reads its label, or the one given', async () => {
    await renderWithTheme(
      <StickerBadge label="8 places" accessibilityLabel="8 places restantes" />,
    );
    const el = screen.getByLabelText('8 places restantes');
    expect(el.props.accessibilityRole).toBeUndefined();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Banner', () => {
  it.each([
    ['info', 'infoSoft', 'info'],
    ['warning', 'warningSoft', 'warning'],
    ['danger', 'dangerSoft', 'danger'],
  ] as const)('draws the %s tone', async (tone, bg, fg) => {
    await renderWithTheme(<Banner tone={tone} message="Une phrase" />);
    const text = screen.getByText('Une phrase');
    expect(style(text).color).toBe(lightColors[fg]);
    // text, then its column, then the banner itself
    const banner = text.parent!.parent!;
    expect(style(banner).backgroundColor).toBe(lightColors[bg]);
    expect(banner.props.accessibilityRole).toBe(tone === 'info' ? undefined : 'alert');
  });

  it('keeps its API: title, message and action', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <Banner tone="warning" title="Titre" message="Message" action={{ label: 'Agir', onPress }} />,
    );
    expect(screen.getByText('Titre')).toBeTruthy();
    expect(screen.getByText('Message')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Agir' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  describe.each([
    ['light', lightColors],
    ['dark', darkColors],
  ] as const)('button (%s)', (scheme, colors) => {
    it.each([
      ['info', 'infoSoft', 'info'],
      ['warning', 'warningSoft', 'warning'],
      ['danger', 'dangerSoft', 'danger'],
    ] as const)(
      'is surface, with a primary label and an outline in the text colour of the %s banner',
      async (tone, fill, text) => {
        await renderWithTheme(
          <Banner tone={tone} message="Message" action={{ label: 'Agir', onPress: () => {} }} />,
          scheme,
        );
        const button = style(screen.getByRole('button', { name: 'Agir' }));
        expect(button).toMatchObject({
          backgroundColor: colors.surface,
          borderWidth: 1.5,
          borderColor: colors[text],
          borderRadius: 999,
          minHeight: 44,
        });
        const label = style(screen.getByText('Agir')).color as string;
        expect(label).toBe(colors.primary);

        // Seen on the banner by its outline (3:1 for a control), read on its own fill (4.5:1).
        expect(contrast(button.borderColor as string, colors[fill])).toBeGreaterThanOrEqual(3);
        expect(contrast(button.borderColor as string, colors.surface)).toBeGreaterThanOrEqual(3);
        expect(contrast(label, button.backgroundColor as string)).toBeGreaterThanOrEqual(4.5);
      },
    );
  });

  it.each([
    ['message', undefined, typography.label.lineHeight],
    ['title', 'Titre', typography.subheading.lineHeight],
  ])('centres its icon on the first line, the %s', async (_first, title, lineHeight) => {
    await renderWithTheme(<Banner title={title} message="Message" />);
    // text, then its column, then the banner, whose first child holds the icon
    const banner = screen.getByText('Message').parent!.parent!;
    const slot = banner.children[0] as Exclude<(typeof banner.children)[number], string>;
    expect(style(slot)).toMatchObject({ minHeight: lineHeight, justifyContent: 'center' });
  });

  it('shows that what its button does is under way, and takes no other press', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <Banner message="Message" action={{ label: 'Agir', onPress, loading: true }} />,
    );
    const button = screen.getByRole('button', { name: 'Agir' });
    expect(button).toBeBusy();
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('puts its button 12 under the text: the gap of the column and 8 more', async () => {
    await renderWithTheme(
      <Banner message="Message" action={{ label: 'Agir', onPress: () => {} }} />,
    );
    const slot = screen.getByRole('button', { name: 'Agir' }).parent!;
    expect(style(slot).marginTop).toBe(spacing.sm);
    expect(style(slot.parent!).gap).toBe(spacing.xs);
  });

  it('draws several paragraphs 8 apart, each its own text, in the colour of the tone', async () => {
    await renderWithTheme(
      <Banner tone="danger" title="Titre" message={['Un motif.', 'Une suite.', 'Une fin.']} />,
    );
    const paragraphs = ['Un motif.', 'Une suite.', 'Une fin.'].map((text) =>
      screen.getByText(text),
    );
    for (const paragraph of paragraphs) {
      expect(style(paragraph)).toMatchObject({
        color: lightColors.danger,
        fontSize: typography.body.fontSize,
        lineHeight: typography.body.lineHeight,
      });
    }
    const group = paragraphs[0]!.parent!;
    expect(style(group).gap).toBe(spacing.sm);
    expect(group.children).toEqual(paragraphs);
    // The title stays 4 above the first paragraph.
    expect(style(group.parent!).gap).toBe(spacing.xs);
  });

  it('draws one paragraph exactly like a single text', async () => {
    const { toJSON, rerender } = await renderWithTheme(<Banner message="Une phrase" />);
    const single = toJSON();
    await rerender(
      <ThemeProvider scheme="light">
        <Banner message={['Une phrase']} />
      </ThemeProvider>,
    );
    expect(toJSON()).toEqual(single);
  });
});

describe('large text', () => {
  it('keeps heights as minimums, never fixed, at 130 %', async () => {
    setFontScale(1.3);
    await renderWithTheme(
      <>
        <Badge label="Badge" />
        <CountBadge count={7} accessibilityLabel="count" />
        <StickerBadge label="Sticker" />
      </>,
    );
    for (const el of [
      screen.getByLabelText('Badge'),
      screen.getByLabelText('count'),
      screen.getByTestId('sticker-badge-face'),
    ]) {
      expect(style(el)).not.toHaveProperty('height');
      expect(style(el).minHeight).toBeGreaterThan(0);
    }
  });
});

describe('StickerBadge compact (the first result of the map panel)', () => {
  it('is 26 high with 10 on each side, still slanted', async () => {
    await renderWithTheme(<StickerBadge label="8 places restantes" compact />);
    expect(style(screen.getByTestId('sticker-badge-face'))).toMatchObject({
      minHeight: 26,
      paddingHorizontal: 10,
    });
    expect(style(screen.getByLabelText('8 places restantes')).transform).toEqual([
      { rotate: '-2deg' },
    ]);
  });
});
