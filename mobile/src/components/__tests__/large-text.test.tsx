import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { t } from '@/strings';
import { setFontScale, setFontScaleLive } from '@/test/fontScale';
import { otherDog, participant, testDog, walkResult } from '@/test/fixtures';
import { renderWithTheme } from '@/test/render';
import { avatarSizes, isLargeText, LARGE_TEXT_SCALE, scaledSize, ThemeProvider } from '@/theme';

import { ActionBar } from '../ActionBar';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { CoatBlock } from '../CoatBlock';
import { DateTimeField } from '../DateTimeField';
import { Chip, ChipRow } from '../Chip';
import { DogCard } from '../DogCard';
import { EmptyState } from '../EmptyState';
import { IconButton } from '../IconButton';
import { ListItem } from '../ListItem';
import { MessageComposer } from '../MessageComposer';
import { ParticipantRow } from '../ParticipantRow';
import { SegmentedControl } from '../SegmentedControl';
import { StickerBadge } from '../StickerBadge';
import { TextField } from '../TextField';
import { TextLink } from '../TextLink';
import { WalkCard } from '../WalkCard';

/**
 * Text enlarged in the system's accessibility settings (iOS « Texte plus grand »,
 * Android « Taille de police »): layouts give way rather than cut text short.
 */
const LARGE = 2.5;

const longTitle = 'Grande balade du dimanche matin autour des étangs de Seppois avec pique-nique';

describe('line limits', () => {
  it('cuts a walk title at two lines at the normal size, and shows it whole when enlarged', async () => {
    setFontScale(1);
    await renderWithTheme(<WalkCard walk={walkResult({ title: longTitle })} onPress={() => {}} />);
    expect(screen.getByText(longTitle).props.numberOfLines).toBe(2);
    expect(screen.getByText(/Entrée du parc/).props.numberOfLines).toBe(1);

    await setFontScaleLive(LARGE);
    expect(screen.getByText(longTitle).props.numberOfLines).toBeUndefined();
    expect(screen.getByText(/Entrée du parc/).props.numberOfLines).toBeUndefined();
  });

  it('keeps the threshold in one place', async () => {
    setFontScale(LARGE_TEXT_SCALE - 0.01);
    await renderWithTheme(<WalkCard walk={walkResult({ title: longTitle })} onPress={() => {}} />);
    expect(screen.getByText(longTitle).props.numberOfLines).toBe(2);
    await setFontScaleLive(LARGE_TEXT_SCALE);
    expect(screen.getByText(longTitle).props.numberOfLines).toBeUndefined();
  });

  it('takes Android « 130 % », reported as 1.2999999523, for large text', () => {
    expect(isLargeText(1.2999999523162842)).toBe(true);
    expect(isLargeText(LARGE_TEXT_SCALE)).toBe(true);
    expect(isLargeText(1.15)).toBe(false);
    expect(isLargeText(LARGE_TEXT_SCALE - 0.01)).toBe(false);
  });

  it('shows a dog card and a list row whole when enlarged', async () => {
    setFontScale(LARGE);
    await renderWithTheme(
      <>
        <DogCard dog={{ ...testDog, name: 'Mademoiselle Biscotte de la Forêt' }} />
        <ListItem title="Une entrée de liste au titre très long" subtitle="Et son sous-titre" />
      </>,
    );
    expect(screen.getByText('Mademoiselle Biscotte de la Forêt').props.numberOfLines).toBe(
      undefined,
    );
    expect(screen.getByText('Une entrée de liste au titre très long').props.numberOfLines).toBe(
      undefined,
    );
    expect(screen.getByText('Et son sous-titre').props.numberOfLines).toBeUndefined();
  });
});

describe('participant row', () => {
  it('cuts the owner and dog lines at one line at the normal size, shows them whole when enlarged', async () => {
    setFontScale(1);
    const dogLine = 'avec Mademoiselle Biscotte de la Forêt · Petit';
    await renderWithTheme(
      <ParticipantRow
        participant={participant({ ...otherDog, name: 'Mademoiselle Biscotte de la Forêt' }, 'r1')}
        onOpenDog={() => {}}
        onOpenOwner={() => {}}
      />,
    );
    expect(screen.getByText(dogLine).props.numberOfLines).toBe(1);
    expect(screen.getByText('Hugo Bernard').props.numberOfLines).toBe(1);

    await setFontScaleLive(LARGE);
    expect(screen.getByText(dogLine).props.numberOfLines).toBeUndefined();
    expect(screen.getByText('Hugo Bernard').props.numberOfLines).toBeUndefined();
  });
});

describe('avatar', () => {
  it('keeps its initials inside its circle: they do not follow the text size', async () => {
    setFontScale(LARGE);
    await renderWithTheme(<Avatar name="Léa Martin" size="md" />);
    const letters = screen.getByText('LM');
    expect(letters.props.allowFontScaling).toBe(false);
    // And the picture is never squeezed by a row of enlarged text.
    const circle = screen.getByLabelText('Photo de Léa Martin');
    expect(StyleSheet.flatten(circle.props.style)).toMatchObject({
      width: avatarSizes.md,
      height: avatarSizes.md,
      flexShrink: 0,
    });
  });
});

describe('time and date field', () => {
  const field = (
    <DateTimeField
      label="Date et heure"
      value={new Date(2026, 10, 25, 10, 0)}
      onChange={() => {}}
      dateA11yLabel="Choisir la date"
      timeA11yLabel="Choisir l’heure"
    />
  );
  /** The container of the two fields. */
  const row = () => screen.getByTestId('date-time-row');

  it('puts the day and the time side by side at the normal size', async () => {
    setFontScale(1);
    await renderWithTheme(field);
    expect(StyleSheet.flatten(row().props.style).flexDirection).toBe('row');
  });

  it('stacks them when enlarged, so « 10:00 » is not cut to « 10:0 »', async () => {
    setFontScale(LARGE);
    await renderWithTheme(field);
    expect(StyleSheet.flatten(row().props.style).flexDirection).toBe('column');
    expect(screen.getByRole('button', { name: /Choisir l’heure : 10:00/ })).toBeTruthy();
  });
});

describe('text fields', () => {
  const minHeightOf = (label: string) =>
    StyleSheet.flatten(screen.getByLabelText(label).props.style).minHeight as number;

  it('have a minimum height that grows with the text, never a fixed height', async () => {
    setFontScale(1);
    await renderWithTheme(
      <>
        <TextField label="Nom" value="" onChangeText={() => {}} />
        <TextField label="Description" value="" onChangeText={() => {}} multiline />
      </>,
    );
    const normal = { single: minHeightOf('Nom'), multi: minHeightOf('Description') };
    // 52 (charter 4.10) and three lines of `body` (22) with the padding and the border.
    expect(normal).toEqual({ single: 52, multi: 85 });

    await setFontScaleLive(LARGE);
    expect(minHeightOf('Nom')).toBeGreaterThan(normal.single);
    expect(minHeightOf('Description')).toBeGreaterThan(normal.multi);
    for (const label of ['Nom', 'Description']) {
      expect(StyleSheet.flatten(screen.getByLabelText(label).props.style)).not.toHaveProperty(
        'height',
      );
    }
  });

  it('stop growing at a reasonable factor, where the layout could not follow', () => {
    expect(scaledSize(48, 1)).toBe(48);
    expect(scaledSize(48, 0.8)).toBe(48);
    expect(scaledSize(48, 1.5)).toBe(72);
    expect(scaledSize(48, 3.1)).toBe(96);
    expect(scaledSize(120, 3.1, 3)).toBe(360);
  });

  it('the thread composer keeps room for several lines of enlarged text', async () => {
    const heights = () => {
      const style = StyleSheet.flatten(screen.getByLabelText(t.thread.composerLabel).props.style);
      return { min: style.minHeight as number, max: style.maxHeight as number };
    };
    setFontScale(1);
    await renderWithTheme(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <MessageComposer onSend={() => {}} />
      </SafeAreaProvider>,
    );
    // The field is 52 (charter 3.5) and holds two lines before it scrolls.
    expect(heights()).toEqual({ min: 52, max: 104 });
    await setFontScaleLive(LARGE);
    expect(heights().min).toBeGreaterThan(52);
    expect(heights().max).toBeGreaterThan(104);
  });
});

describe('chips and segmented control', () => {
  const longLabel = 'Un libellé de puce assez long pour passer à la ligne';

  it('keeps chip heights as minimums and shows the whole label at 130 %', async () => {
    setFontScale(LARGE_TEXT_SCALE);
    await renderWithTheme(
      <>
        <Chip label={longLabel} selected={false} testID="filter" />
        <Chip kind="choice" label="Choix" selected testID="choice" />
        <Chip kind="tag" label="Filou" testID="tag" />
      </>,
    );
    for (const id of ['face-filter', 'face-choice', 'face-tag']) {
      const style = StyleSheet.flatten(screen.getByTestId(id).props.style);
      expect(style).not.toHaveProperty('height');
      expect(style.minHeight).toBeGreaterThan(0);
    }
    expect(screen.getByText(longLabel).props.numberOfLines).toBeUndefined();
  });

  it('wraps a row of chips instead of scrolling when asked, at any text size', async () => {
    setFontScale(LARGE_TEXT_SCALE);
    await renderWithTheme(
      <ChipRow wrap testID="row">
        <Chip label="Tout" selected />
        <Chip label="Balades" selected={false} />
      </ChipRow>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('row').props.style)).toMatchObject({
      flexWrap: 'wrap',
    });
  });

  it('lets a segment grow with its label at 130 %: heights are minimums', async () => {
    setFontScale(LARGE_TEXT_SCALE);
    await renderWithTheme(
      <SegmentedControl
        testID="seg"
        accessibilityLabel="Laisse"
        options={[
          { value: 'a', label: 'Laisse obligatoire pour toutes les balades' },
          { value: 'b', label: 'Liberté possible' },
        ]}
        value="a"
        onChange={() => {}}
      />,
    );
    for (const id of ['seg', 'seg-a', 'seg-b']) {
      const style = StyleSheet.flatten(screen.getByTestId(id).props.style);
      expect(style).not.toHaveProperty('height');
      expect(style.minHeight).toBeGreaterThan(0);
    }
    expect(
      screen.getByText('Laisse obligatoire pour toutes les balades').props.numberOfLines,
    ).toBeUndefined();
  });
});

describe('buttons and links', () => {
  const longLabel = 'Proposer une autre date à toute la bande du dimanche matin';

  it.each([1, LARGE_TEXT_SCALE, LARGE])(
    'give a button a minimum height only, and let its label wrap, at %p',
    async (scale) => {
      setFontScale(scale);
      await renderWithTheme(
        <>
          {(['sm', 'md', 'lg'] as const).map((size) => (
            <Button key={size} size={size} label={`${longLabel} ${size}`} onPress={() => {}} />
          ))}
        </>,
      );
      for (const [size, height] of [
        ['sm', 36],
        ['md', 44],
        ['lg', 52],
      ] as const) {
        const style = StyleSheet.flatten(
          screen.getByRole('button', { name: `${longLabel} ${size}` }).props.style,
        );
        expect(style.minHeight).toBe(height);
        expect(style).not.toHaveProperty('height');
        expect(screen.getByText(`${longLabel} ${size}`).props.numberOfLines).toBeUndefined();
      }
    },
  );

  it('keeps the spinner of a loading button over a label that still takes its room', async () => {
    setFontScale(LARGE_TEXT_SCALE);
    await renderWithTheme(<Button label={longLabel} loading onPress={() => {}} />);
    expect(screen.getByText(longLabel, { includeHiddenElements: true })).toBeTruthy();
  });

  it('give a text link a minimum height that grows with its text', async () => {
    setFontScale(LARGE_TEXT_SCALE);
    await renderWithTheme(<TextLink label={longLabel} onPress={() => {}} />);
    const style = StyleSheet.flatten(screen.getByRole('link').props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style).not.toHaveProperty('height');
    expect(screen.getByText(longLabel).props.numberOfLines).toBeUndefined();
  });

  it('keep an icon button at the size of its target: an icon does not follow the text size', async () => {
    setFontScale(LARGE);
    await renderWithTheme(
      <IconButton icon="locate" variant="compact" accessibilityLabel="Ma position" />,
    );
    const style = StyleSheet.flatten(screen.getByRole('button').props.style);
    expect(style).toMatchObject({ width: 44, height: 44 });
  });
});

describe('docked action bar', () => {
  const bar = (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <ActionBar
          primary={{ label: 'Publier le souvenir', onPress: () => {} }}
          secondary={{ label: 'Garder en brouillon', onPress: () => {} }}
        />
      </ThemeProvider>
    </SafeAreaProvider>
  );
  const direction = () =>
    StyleSheet.flatten(screen.getByTestId('action-bar-buttons').props.style).flexDirection;

  it('keeps its two buttons side by side at the normal size', async () => {
    setFontScale(1);
    await render(bar);
    expect(direction()).toBe('row');
  });

  it('stacks them from 130 % (Android 1.2999999523 included), labels whole', async () => {
    setFontScale(1.2999999523162842);
    await render(bar);
    expect(direction()).not.toBe('row');
    expect(screen.getByText('Publier le souvenir').props.numberOfLines).toBeUndefined();
    expect(screen.getByText('Garder en brouillon').props.numberOfLines).toBeUndefined();
  });
});

describe('coat block and empty state', () => {
  const longTitle = 'Grande balade du dimanche matin autour des étangs de Seppois';

  it.each([1, LARGE_TEXT_SCALE, LARGE])(
    'grow with their text, give the button a minimum height only and let it wrap beside the sticker, at %p',
    async (scale) => {
      setFontScale(scale);
      await renderWithTheme(
        <CoatBlock
          coat="warmBlack"
          kicker="Rendez-vous"
          title={longTitle}
          text="Parking de la mairie, Seppois-le-Haut"
          button={{ label: 'Voir la balade', onPress: () => {} }}
          sticker={<StickerBadge label="8 places restantes" />}
        />,
      );
      expect(screen.getByText(longTitle).props.numberOfLines).toBeUndefined();
      const style = StyleSheet.flatten(
        screen.getByRole('button', { name: 'Voir la balade' }).props.style,
      );
      expect(style.minHeight).toBe(44);
      expect(style).not.toHaveProperty('height');
      const block = StyleSheet.flatten(screen.getByTestId('coat-block-warmBlack').props.style);
      expect(block).not.toHaveProperty('height');
      expect(block).not.toHaveProperty('minHeight');
    },
  );

  it('keeps the mascot of an empty state at 96 whatever the text size', async () => {
    setFontScale(LARGE);
    await renderWithTheme(<EmptyState title={longTitle} message="Les photos apparaîtront ici." />);
    const mascot = screen.getByTestId('mascot-curious', { includeHiddenElements: true });
    expect(StyleSheet.flatten(mascot.props.style)).toMatchObject({ width: 96, height: 96 });
    expect(screen.getByText(longTitle).props.numberOfLines).toBeUndefined();
  });
});
