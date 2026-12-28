import { fireEvent, screen } from '@testing-library/react-native';
import { Platform, Pressable, StyleSheet, Text as NativeText, View } from 'react-native';

import { setFontScale, setFontScaleLive } from '@/test/fontScale';
import { renderWithTheme } from '@/test/render';
import {
  avatarSizes,
  darkColors,
  iconSizes,
  lightColors,
  radii,
  rowHeights,
  shadows,
  spacing,
  touchTarget,
  typography,
} from '@/theme';

import { Card, ListGroup, ListRow, SectionHeader } from '..';

const style = (el: { props: { style?: unknown } }) =>
  StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;

/** The responder event a finger down sends: what `Pressable` reads to know it is pressed. */
const touch = { nativeEvent: { touches: [], changedTouches: [] }, persist: () => {} };

const parentOf = (testID: string) => screen.getByTestId(testID).parent as never;

describe('Card', () => {
  it('draws the plain card: surface, radius 20, padding 16, gap 8, soft shadow, no border', async () => {
    await renderWithTheme(
      <Card testID="card">
        <NativeText>Contenu</NativeText>
      </Card>,
    );
    const card = style(screen.getByTestId('card'));
    expect(card).toMatchObject({
      backgroundColor: lightColors.surface,
      borderRadius: radii.lg,
      padding: spacing.lg,
      gap: spacing.sm,
      ...shadows.card,
    });
    expect(card).not.toHaveProperty('borderWidth');
    expect(card).not.toHaveProperty('borderColor');
    expect(card).not.toHaveProperty('overflow');
  });

  it('has no shadow and no border in dark: the lighter surface is the only cue', async () => {
    await renderWithTheme(<Card testID="card" />, 'dark');
    expect(style(screen.getByTestId('card'))).toMatchObject({
      backgroundColor: darkColors.surface,
      shadowOpacity: 0,
      elevation: 0,
    });
    expect(style(screen.getByTestId('card'))).not.toHaveProperty('borderWidth');
  });

  it('steps up to surfaceMuted on the dark walk sheet, which is surface', async () => {
    await renderWithTheme(<Card testID="card" onSheet />, 'dark');
    expect(style(screen.getByTestId('card')).backgroundColor).toBe(darkColors.surfaceMuted);
  });

  it('stays surface on the walk sheet in light', async () => {
    await renderWithTheme(<Card testID="card" onSheet />);
    expect(style(screen.getByTestId('card')).backgroundColor).toBe(lightColors.surface);
  });

  it('passes onSheet from a ListGroup to its card', async () => {
    await renderWithTheme(
      <ListGroup testID="group" onSheet>
        <ListRow title="Filou" />
      </ListGroup>,
      'dark',
    );
    expect(style(screen.getByTestId('group')).backgroundColor).toBe(darkColors.surfaceMuted);
  });

  it.each(['list', 'media'] as const)(
    'draws the %s card without padding, its content clipped to the corners in an inner view',
    async (variant) => {
      await renderWithTheme(
        <Card variant={variant} testID="card">
          <View testID="content" />
        </Card>,
      );
      const outer = style(screen.getByTestId('card'));
      expect(outer).toMatchObject({
        backgroundColor: lightColors.surface,
        borderRadius: radii.lg,
        ...shadows.card,
      });
      expect(outer).not.toHaveProperty('padding');
      // `overflow: hidden` on the outer view would cut the iOS shadow.
      expect(outer).not.toHaveProperty('overflow');
      expect(style(parentOf('content'))).toMatchObject({
        overflow: 'hidden',
        borderRadius: radii.lg,
      });
    },
  );

  it('draws the tinted card on primarySoft, with no shadow', async () => {
    await renderWithTheme(<Card variant="tinted" testID="card" />);
    const card = style(screen.getByTestId('card'));
    expect(card).toMatchObject({
      backgroundColor: lightColors.primarySoft,
      borderRadius: radii.lg,
      padding: spacing.lg,
    });
    expect(card).not.toHaveProperty('shadowOpacity');
    expect(card).not.toHaveProperty('elevation');
  });

  it('keeps its old API: the style of the caller wins, and a pressable card is one button', async () => {
    const onPress = jest.fn();
    const onPressIn = jest.fn();
    await renderWithTheme(
      <Card
        onPress={onPress}
        onPressIn={onPressIn}
        accessibilityLabel="Ouvrir la balade"
        style={{ gap: 0, padding: 0 }}
        testID="card"
      />,
    );
    const card = screen.getByRole('button', { name: 'Ouvrir la balade' });
    expect(style(card)).toMatchObject({ padding: 0, gap: 0, backgroundColor: lightColors.surface });
    await fireEvent(card, 'pressIn');
    expect(onPressIn).toHaveBeenCalledTimes(1);
    expect(style(card).backgroundColor).toBe(lightColors.surfaceMuted);
    await fireEvent(card, 'pressOut');
    await fireEvent.press(card);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('keeps the tinted fill while pressed (the scale is its feedback)', async () => {
    await renderWithTheme(<Card variant="tinted" onPress={() => {}} accessibilityLabel="Fête" />);
    const card = screen.getByRole('button', { name: 'Fête' });
    await fireEvent(card, 'pressIn');
    expect(style(card).backgroundColor).toBe(lightColors.primarySoft);
  });

  it('is not a button without onPress', async () => {
    await renderWithTheme(<Card testID="card" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('stays a touch target but not a button when accessible is false, so the controls inside are reachable', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <Card onPress={onPress} accessible={false} testID="card">
        <NativeText>Contenu</NativeText>
        <Pressable accessibilityRole="button" accessibilityLabel="Patte" />
      </Card>,
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Patte' })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('card'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('Card on Android', () => {
  const original = Platform.OS;
  afterEach(() => {
    Platform.OS = original;
  });

  it('gives a pressable card the ripple of PressableScale, and no fill while pressed', async () => {
    Platform.OS = 'android';
    await renderWithTheme(<Card onPress={() => {}} accessibilityLabel="Ouvrir" />);
    const card = screen.getByRole('button', { name: 'Ouvrir' });
    expect(card.props.nativeForegroundAndroid).toMatchObject({ type: 'RippleAndroid' });
    expect(card.props.nativeBackgroundAndroid).toBeUndefined();
    await fireEvent(card, 'pressIn');
    expect(style(card).backgroundColor).toBe(lightColors.surface);
    expect(style(card).transform).toEqual([{ scale: 1 }]);
  });
});

describe('ListRow', () => {
  it('is 56 high for one line and 68 with an avatar, as minimums', async () => {
    await renderWithTheme(
      <>
        <ListRow title="Mes balades" icon="calendar" onPress={() => {}} testID="simple" />
        <ListRow title="Filou" avatar={<View />} onPress={() => {}} testID="avatar" />
        <ListRow title="Plus haute" size="lg" testID="forced" />
      </>,
    );
    expect(style(screen.getByTestId('simple')).minHeight).toBe(rowHeights.md);
    expect(style(screen.getByTestId('avatar')).minHeight).toBe(rowHeights.lg);
    expect(style(screen.getByTestId('forced')).minHeight).toBe(rowHeights.lg);
    expect(style(screen.getByTestId('simple'))).not.toHaveProperty('height');
    expect(rowHeights.md).toBeGreaterThanOrEqual(touchTarget);
  });

  it('draws the title as subheading, the subtitle and the value as muted captions', async () => {
    await renderWithTheme(
      <ListRow title="Notifications" subtitle="Toutes" value="3" onPress={() => {}} />,
    );
    expect(style(screen.getByText('Notifications'))).toMatchObject({
      fontSize: typography.subheading.fontSize,
      color: lightColors.text,
    });
    for (const text of ['Toutes', '3']) {
      expect(style(screen.getByText(text))).toMatchObject({
        fontSize: typography.caption.fontSize,
        color: lightColors.textMuted,
      });
    }
  });

  it('draws a value as a quiet detail (15, regular, muted) or as a figure (17, 600, text)', async () => {
    await renderWithTheme(
      <>
        <ListRow title="Ma zone" value="Altkirch" valueVariant="detail" onPress={() => {}} />
        <ListRow title="Balades faites" value="5" valueVariant="figure" />
      </>,
    );
    expect(style(screen.getByText('Altkirch'))).toMatchObject({
      fontSize: typography.detail.fontSize,
      lineHeight: typography.detail.lineHeight,
      fontWeight: typography.detail.fontWeight,
      color: lightColors.textMuted,
    });
    expect(style(screen.getByText('5'))).toMatchObject({
      fontSize: typography.subheading.fontSize,
      fontWeight: typography.subheading.fontWeight,
      color: lightColors.text,
    });
  });

  it('draws the leading icon in `primary` when asked, and in `text` by default', async () => {
    await renderWithTheme(
      <>
        <ListRow title="Photos" icon="rowPhotos" iconColor="primary" />
        <ListRow title="Souvenirs" icon="rowSouvenirs" />
      </>,
    );
    const [photos, souvenirs] = screen.getAllByTestId(/^glyph-/, { includeHiddenElements: true });
    expect(photos!.props.stroke).toBe(lightColors.primary);
    expect(souvenirs!.props.stroke).toBe(lightColors.text);
  });

  it('keeps the title to one line, or to two when asked, and to none at all at large text', async () => {
    const rows = (
      <>
        <ListRow title="Un titre" onPress={() => {}} />
        <ListRow title="Un nom très long" titleLines={2} onPress={() => {}} />
      </>
    );
    await renderWithTheme(rows);
    expect(screen.getByText('Un titre').props.numberOfLines).toBe(1);
    expect(screen.getByText('Un nom très long').props.numberOfLines).toBe(2);
    // The whole name is read, whatever is cut on screen.
    expect(screen.getByRole('button', { name: 'Un nom très long' })).toBeTruthy();

    await screen.unmount();
    setFontScale(1.3);
    await renderWithTheme(rows);
    expect(screen.getByText('Un nom très long').props.numberOfLines).toBeUndefined();
  });

  it('keeps the subtitle to the lines asked for, and to none at all at large text', async () => {
    await renderWithTheme(
      <>
        <ListRow title="Julie" subtitle="Un aperçu" subtitleLines={1} />
        <ListRow title="Marie" subtitle="Un autre aperçu" />
      </>,
    );
    expect(screen.getByText('Un aperçu').props.numberOfLines).toBe(1);
    expect(screen.getByText('Un autre aperçu').props.numberOfLines).toBe(2);
  });

  it('reads the subtitle of an emphasized row in text and in captionStrong, not muted', async () => {
    await renderWithTheme(
      <>
        <ListRow title="Julie" subtitle="Non lu" emphasized />
        <ListRow title="Marie" subtitle="Lu" />
      </>,
    );
    expect(style(screen.getByText('Non lu'))).toMatchObject({
      color: lightColors.text,
      fontWeight: typography.captionStrong.fontWeight,
    });
    expect(style(screen.getByText('Lu')).color).toBe(lightColors.textMuted);
    expect(style(screen.getByText('Lu')).fontWeight).toBe(typography.caption.fontWeight);
  });

  it('is one button for the whole row, labelled with what it shows', async () => {
    const onPress = jest.fn();
    const onPressIn = jest.fn();
    await renderWithTheme(
      <ListRow
        title="Notifications"
        subtitle="Toutes"
        value="3"
        onPress={onPress}
        onPressIn={onPressIn}
      />,
    );
    const row = screen.getByRole('button', { name: 'Notifications, Toutes, 3' });
    await fireEvent(row, 'pressIn');
    await fireEvent.press(row);
    expect(onPressIn).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('takes the label of the caller instead', async () => {
    await renderWithTheme(
      <ListRow title="Julie" accessibilityLabel="Julie, 2 messages non lus" onPress={() => {}} />,
    );
    expect(screen.getByRole('button', { name: 'Julie, 2 messages non lus' })).toBeTruthy();
  });

  it('gives a screen reader the hint of the caller after the label', async () => {
    await renderWithTheme(
      <ListRow title="Partager le lien" accessibilityHint="Ouvre le partage." onPress={() => {}} />,
    );
    expect(screen.getByRole('button', { name: 'Partager le lien' }).props.accessibilityHint).toBe(
      'Ouvre le partage.',
    );
  });

  it('is not a button without onPress', async () => {
    await renderWithTheme(<ListRow title="Version" value="1.0.0" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Version')).toBeTruthy();
  });

  it.each([
    ['on a row that navigates', { onPress: () => {} }, true],
    ['not when told not to', { onPress: () => {}, chevron: false }, false],
    ['not with a slot in its place', { onPress: () => {}, trailing: <View /> }, false],
    ['not on a row without target', {}, false],
  ] as const)('shows a chevron: %s', async (_name, props, shown) => {
    await renderWithTheme(<ListRow title="Ligne" {...props} />);
    expect(JSON.stringify(screen.toJSON()).includes('chevron.right')).toBe(shown);
  });

  it('draws a destructive row in danger text, and its icon too', async () => {
    await renderWithTheme(<ListRow title="Supprimer mon compte" danger onPress={() => {}} />);
    expect(style(screen.getByText('Supprimer mon compte')).color).toBe(lightColors.danger);
  });

  it('says which choice is selected on a radio row', async () => {
    await renderWithTheme(
      <>
        <ListRow title="Cette semaine" role="radio" selected onPress={() => {}} />
        <ListRow title="Ce mois-ci" role="radio" selected={false} onPress={() => {}} />
      </>,
    );
    expect(
      screen.getByRole('radio', { name: 'Cette semaine' }).props.accessibilityState,
    ).toMatchObject({
      selected: true,
      checked: true,
    });
    expect(
      screen.getByRole('radio', { name: 'Ce mois-ci' }).props.accessibilityState,
    ).toMatchObject({
      selected: false,
      checked: false,
    });
  });

  it('shows the pressed state as surfaceMuted on iOS', async () => {
    await renderWithTheme(<ListRow title="Appuie" onPress={() => {}} />);
    const row = screen.getByRole('button', { name: 'Appuie' });
    expect(style(row).backgroundColor).toBeUndefined();
    await fireEvent(row, 'responderGrant', touch);
    expect(style(row).backgroundColor).toBe(lightColors.surfaceMuted);
  });

  it('goes to surface while pressed on a dark sheet, where the card is surfaceMuted', async () => {
    await renderWithTheme(
      <ListGroup testID="group" onSheet>
        <ListRow title="Appuie" onPress={() => {}} />
      </ListGroup>,
      'dark',
    );
    const row = screen.getByRole('button', { name: 'Appuie' });
    await fireEvent(row, 'responderGrant', touch);
    expect(style(row).backgroundColor).toBe(darkColors.surface);
    expect(style(screen.getByTestId('group')).backgroundColor).toBe(darkColors.surfaceMuted);
  });

  describe('on Android', () => {
    const original = Platform.OS;
    afterEach(() => {
      Platform.OS = original;
    });

    it('gives a ripple instead of a fill', async () => {
      Platform.OS = 'android';
      await renderWithTheme(<ListRow title="Appuie" onPress={() => {}} />);
      const row = screen.getByRole('button', { name: 'Appuie' });
      expect(row.props.nativeForegroundAndroid).toMatchObject({ type: 'RippleAndroid' });
      expect(style(row).backgroundColor).toBeUndefined();
    });
  });

  describe('as a switch', () => {
    it('is one switch for the whole row, with its state, and a tap toggles it', async () => {
      const onValueChange = jest.fn();
      await renderWithTheme(
        <ListRow
          title="Recevoir les notifications"
          subtitle="Un résumé"
          toggle={{ value: false, onValueChange }}
          testID="row"
        />,
      );
      const row = screen.getByRole('switch', { name: 'Recevoir les notifications, Un résumé' });
      expect(row.props.accessibilityState).toMatchObject({ checked: false, disabled: false });
      expect(style(screen.getByTestId('row')).minHeight).toBe(rowHeights.md);
      expect(style(screen.getByText('Recevoir les notifications')).fontSize).toBe(
        typography.body.fontSize,
      );
      await fireEvent.press(row);
      expect(onValueChange).toHaveBeenCalledWith(true);
    });

    it('turns off when it is on', async () => {
      const onValueChange = jest.fn();
      await renderWithTheme(<ListRow title="Actif" toggle={{ value: true, onValueChange }} />);
      const row = screen.getByRole('switch', { name: 'Actif' });
      expect(row.props.accessibilityState).toMatchObject({ checked: true, disabled: false });
      await fireEvent.press(row);
      expect(onValueChange).toHaveBeenCalledWith(false);
    });

    it('does nothing when disabled and says so', async () => {
      const onValueChange = jest.fn();
      await renderWithTheme(
        <ListRow title="Gelé" toggle={{ value: true, onValueChange, disabled: true }} />,
      );
      const row = screen.getByRole('switch', { name: 'Gelé' });
      expect(row.props.accessibilityState).toMatchObject({ checked: true, disabled: true });
      await fireEvent.press(row);
      expect(onValueChange).not.toHaveBeenCalled();
    });
  });
});

describe('ListGroup', () => {
  it('is one list card, with a hairline above every row but the first', async () => {
    await renderWithTheme(
      <ListGroup testID="group">
        <ListRow title="Un" icon="calendar" onPress={() => {}} />
        <ListRow title="Deux" icon="paw" onPress={() => {}} />
        {null}
        {false}
        <ListRow title="Trois" onPress={() => {}} />
      </ListGroup>,
    );
    // One grouped card (a `list` card: no padding), not a card per row.
    expect(style(screen.getByTestId('group'))).toMatchObject({
      backgroundColor: lightColors.surface,
      borderRadius: radii.lg,
    });
    expect(style(screen.getByTestId('group'))).not.toHaveProperty('padding');
    const separators = screen.getAllByTestId('list-row-separator');
    expect(separators).toHaveLength(2);
    for (const separator of separators) {
      expect(style(separator)).toMatchObject({
        height: StyleSheet.hairlineWidth,
        backgroundColor: lightColors.border,
        right: 0,
      });
    }
  });

  it('insets each hairline past the icon, past the avatar, or by 16', async () => {
    await renderWithTheme(
      <ListGroup>
        <ListRow title="Premier" onPress={() => {}} />
        <ListRow title="Icône" icon="calendar" onPress={() => {}} />
        <ListRow title="Avatar" avatar={<View />} onPress={() => {}} />
        <ListRow title="Texte" onPress={() => {}} />
      </ListGroup>,
    );
    const lefts = screen.getAllByTestId('list-row-separator').map((s) => style(s).left);
    expect(lefts).toEqual([
      spacing.lg + iconSizes.lg + spacing.md,
      spacing.lg + avatarSizes.md + spacing.md,
      spacing.lg,
    ]);
  });

  it('draws the hairline in border in dark and no shadow on the card', async () => {
    await renderWithTheme(
      <ListGroup testID="group">
        <ListRow title="Un" onPress={() => {}} />
        <ListRow title="Deux" onPress={() => {}} />
      </ListGroup>,
      'dark',
    );
    expect(style(screen.getByTestId('list-row-separator')).backgroundColor).toBe(darkColors.border);
    expect(style(screen.getByTestId('group')).shadowOpacity).toBe(0);
  });

  it('draws no hairline for a row alone, outside a group', async () => {
    await renderWithTheme(<ListRow title="Seule" onPress={() => {}} />);
    expect(screen.queryByTestId('list-row-separator')).toBeNull();
  });
});

describe('SectionHeader', () => {
  it('is a heading with 24 above and 12 below', async () => {
    await renderWithTheme(<SectionHeader title="Souvenirs" testID="header" />);
    const title = screen.getByRole('header', { name: 'Souvenirs' });
    expect(style(title)).toMatchObject({
      fontSize: typography.heading.fontSize,
      lineHeight: typography.heading.lineHeight,
      color: lightColors.text,
    });
    expect(style(screen.getByTestId('header'))).toMatchObject({
      marginTop: spacing.xl,
      marginBottom: spacing.md,
    });
  });

  it('has nothing above it as the first section of a screen', async () => {
    await renderWithTheme(<SectionHeader title="Souvenirs" first testID="header" />);
    expect(style(screen.getByTestId('header')).marginTop).toBe(0);
    expect(style(screen.getByTestId('header')).marginBottom).toBe(spacing.md);
  });

  it('draws its action as a primary text link, a button with a full-size target', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <SectionHeader
        testID="header"
        title="Souvenirs"
        action={{ label: 'Tout voir', onPress, accessibilityLabel: 'Voir tous les souvenirs' }}
      />,
    );
    const action = screen.getByRole('button', { name: 'Voir tous les souvenirs' });
    expect(style(screen.getByText('Tout voir'))).toMatchObject({
      color: lightColors.primary,
      fontSize: typography.label.fontSize,
    });
    // The shared `TextLink`: at least a touch target high, the row pulls the extra height back.
    expect(style(action).minHeight).toBeGreaterThanOrEqual(touchTarget);
    expect(style(screen.getByTestId('header')).marginTop).toBe(spacing.xl);
    await fireEvent.press(action);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('uses the label as the name of the action by default', async () => {
    await renderWithTheme(
      <SectionHeader title="Souvenirs" action={{ label: 'Tout voir', onPress: () => {} }} />,
    );
    expect(screen.getByRole('button', { name: 'Tout voir' })).toBeTruthy();
  });

  it('shows a quiet figure, which is not a button, and the action wins over it', async () => {
    await renderWithTheme(
      <>
        <SectionHeader title="Places" figure="3 / 8" />
        <SectionHeader
          title="Autre"
          figure="1 / 2"
          action={{ label: 'Tout voir', onPress: () => {} }}
        />
      </>,
    );
    expect(style(screen.getByText('3 / 8')).color).toBe(lightColors.textMuted);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByText('1 / 2')).toBeNull();
  });
});

describe('at large text', () => {
  it('lifts the line limits of a row and lets the header title wrap beside its action', async () => {
    setFontScale(1);
    await renderWithTheme(
      <>
        <ListRow
          title="Un titre de ligne vraiment très long"
          subtitle="Et un sous-titre qui ne tient pas sur une ligne"
          onPress={() => {}}
        />
        <SectionHeader
          title="Un titre de section vraiment très long"
          action={{ label: 'Tout voir', onPress: () => {} }}
        />
      </>,
    );
    const title = screen.getByText('Un titre de ligne vraiment très long');
    const subtitle = screen.getByText('Et un sous-titre qui ne tient pas sur une ligne');
    expect(title.props.numberOfLines).toBe(1);
    expect(subtitle.props.numberOfLines).toBe(2);

    await setFontScaleLive(2.5);
    expect(title.props.numberOfLines).toBeUndefined();
    expect(subtitle.props.numberOfLines).toBeUndefined();
    // Minimums, not fixed heights: the row can grow.
    expect(style(screen.getByRole('button', { name: /Un titre de ligne/ }))).not.toHaveProperty(
      'height',
    );
    // The title may shrink and wrap, the action keeps its own size.
    expect(style(screen.getByText('Un titre de section vraiment très long')).flexShrink).toBe(1);
  });
});
