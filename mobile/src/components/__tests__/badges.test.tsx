import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { setFontScale } from '@/test/fontScale';
import { renderWithTheme } from '@/test/render';
import { darkColors, lightColors, typography } from '@/theme';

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
    expect(screen.getByRole('button', { name: 'Agir' })).toBeTruthy();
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
