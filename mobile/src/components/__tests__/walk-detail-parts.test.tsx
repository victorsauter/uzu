import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { withAlpha } from '@/lib/color';
import { darkTheme, lightTheme, ThemeProvider } from '@/theme';

import {
  DetailScreen,
  DetailTopBar,
  FactGrid,
  isTopBarCompact,
  SectionHeader,
  type DetailTopBarVariant,
} from '..';

/** The parts of the walk page redrawn from the mock-ups « Balade » (issue #86). */

const insets = { top: 47, left: 0, right: 0, bottom: 34 };

function renderPart(ui: ReactElement, scheme: 'light' | 'dark' = 'light') {
  return render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets }}>
      <ThemeProvider scheme={scheme}>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

afterEach(() => {
  Platform.OS = 'ios';
});

const facts = [
  { label: 'Gabarits', value: 'Petit, Moyen, Grand' },
  { label: 'Laisse', value: 'Obligatoire' },
  { label: 'Accès', value: 'Ouverte' },
  { label: 'Durée', value: '1 h' },
];

describe('FactGrid tile', () => {
  it.each([
    ['light', lightTheme.colors.surface],
    ['dark', darkTheme.colors.surfaceMuted],
  ] as const)(
    'draws cells of 52, radius 16, padding 8 / 12, 1.2 and 1 shares (%s)',
    async (scheme, fill) => {
      await renderPart(<FactGrid facts={facts} variant="tile" testID="facts" />, scheme);
      const cells = screen.getAllByTestId('fact-tile');
      expect(cells).toHaveLength(4);
      expect(flat(cells[0]!)).toMatchObject({
        flex: 1.2,
        minHeight: 52,
        borderRadius: 16,
        paddingVertical: 8,
        paddingHorizontal: 12,
        backgroundColor: fill,
      });
      expect(flat(cells[1]!)).toMatchObject({ flex: 1 });
      expect(flat(cells[2]!)).toMatchObject({ flex: 1.2 });
      expect(flat(screen.getByText('Gabarits'))).toMatchObject({ fontSize: 12, lineHeight: 16 });
      // The value stays on one line.
      expect(screen.getByText('Petit, Moyen, Grand').props.numberOfLines).toBe(1);
      expect(screen.getByLabelText('Laisse : Obligatoire')).toBeTruthy();
    },
  );

  it('gives a lone last fact the whole line', async () => {
    await renderPart(<FactGrid facts={facts.slice(0, 3)} variant="tile" />);
    expect(flat(screen.getAllByTestId('fact-tile')[2]!)).toMatchObject({ flex: 1 });
  });

  it('keeps the quiet cells of the dog page by default', async () => {
    await renderPart(<FactGrid facts={facts} />);
    expect(screen.queryByTestId('fact-tile')).toBeNull();
    expect(flat(screen.getByLabelText('Laisse : Obligatoire'))).toMatchObject({
      borderRadius: 12,
      padding: 12,
      backgroundColor: lightTheme.colors.surfaceMuted,
    });
  });
});

describe('SectionHeader compact', () => {
  it('draws the title 20/26 and the figure in label, on the baseline', async () => {
    await renderPart(<SectionHeader title="Participants" figure="0 / 8" compact testID="h" />);
    expect(flat(screen.getByText('Participants'))).toMatchObject({
      fontSize: 20,
      lineHeight: 26,
      fontWeight: '700',
    });
    expect(flat(screen.getByText('0 / 8'))).toMatchObject({
      fontSize: 15,
      fontWeight: '600',
      color: lightTheme.colors.textMuted,
    });
    expect(flat(screen.getByTestId('h'))).toMatchObject({
      alignItems: 'baseline',
      marginTop: 24,
      marginBottom: 12,
    });
  });

  it('keeps the heading size without it', async () => {
    await renderPart(<SectionHeader title="Participants" figure="0 / 8" />);
    expect(flat(screen.getByText('Participants'))).toMatchObject({ fontSize: 22 });
    expect(flat(screen.getByText('0 / 8'))).toMatchObject({ fontSize: 13 });
  });

  it('draws the figure in label beside a title of 22 when asked (mock-up A2)', async () => {
    await renderPart(
      <SectionHeader title="À valider" figure="3" figureVariant="label" testID="h" />,
    );
    expect(flat(screen.getByText('À valider'))).toMatchObject({ fontSize: 22 });
    expect(flat(screen.getByText('3'))).toMatchObject({ fontSize: 15, fontWeight: '600' });
    expect(flat(screen.getByTestId('h'))).toMatchObject({ alignItems: 'baseline' });
  });
});

describe('DetailScreen sheet', () => {
  const page = (scheme: 'light' | 'dark' = 'light', onScrollOffset?: (y: number) => void) =>
    renderPart(
      <DetailScreen
        testID="detail"
        media={<Text>carte</Text>}
        sheet
        sheetEdge={<Text>Chaque semaine</Text>}
        header={<Text>Petit tour du soir</Text>}
        onScrollOffset={onScrollOffset}
      >
        <Text>Participants</Text>
      </DetailScreen>,
      scheme,
    );

  it.each([
    ['light', lightTheme.colors.background],
    ['dark', darkTheme.colors.surface],
  ] as const)(
    'rises 28 over the media, top radius 28, in the colour of the sheet (%s)',
    async (scheme, fill) => {
      await page(scheme);
      const sheet = screen.getByTestId('detail-sheet');
      expect(flat(sheet)).toMatchObject({
        marginTop: -28,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        backgroundColor: fill,
        paddingHorizontal: 16,
        paddingTop: 20,
      });
      expect(sheet).toContainElement(screen.getByText('Petit tour du soir'));
      expect(sheet).not.toContainElement(screen.getByText('carte'));
      // The sticker sits astride the top edge, 20 from the left on iOS.
      expect(flat(screen.getByTestId('detail-sheet-edge'))).toMatchObject({
        position: 'absolute',
        top: -14,
        left: 20,
      });
      // No drag handle on iOS.
      expect(screen.queryByTestId('detail-sheet-handle')).toBeNull();
    },
  );

  it('says how far the page is scrolled', async () => {
    const onScrollOffset = jest.fn();
    await page('light', onScrollOffset);
    await fireEvent.scroll(screen.getByTestId('detail'), {
      nativeEvent: { contentOffset: { x: 0, y: 120 } },
    });
    expect(onScrollOffset).toHaveBeenCalledWith(120);
  });

  it('draws the drag handle on Android, textMuted at 40 %', async () => {
    Platform.OS = 'android';
    await page();
    expect(flat(screen.getByTestId('detail-sheet-handle'))).toMatchObject({
      width: 32,
      height: 4,
      backgroundColor: withAlpha(lightTheme.colors.textMuted, 0.4),
    });
  });

  it('keeps the plain body without `sheet`', async () => {
    await renderPart(<DetailScreen media={<Text>photo</Text>} header={<Text>Filou</Text>} />);
    expect(screen.queryByTestId('detail-sheet')).toBeNull();
    expect(screen.getByTestId('detail-body')).toContainElement(screen.getByText('Filou'));
  });
});

describe('DetailTopBar', () => {
  const menu = (variant: DetailTopBarVariant) => <Text testID="menu">{variant}</Text>;

  it('floats the round « Retour » and the menu over the media until the bar is compact', async () => {
    const onBack = jest.fn();
    await renderPart(
      <DetailTopBar
        compact={false}
        title="Petit tour"
        backLabel="Retour"
        onBack={onBack}
        menu={menu}
      />,
    );
    const floating = screen.getByTestId('detail-floating-bar');
    expect(flat(floating)).toMatchObject({
      position: 'absolute',
      top: 47 + 8,
      left: 16,
      right: 16,
    });
    expect(screen.getByTestId('menu')).toHaveTextContent('overMedia');
    expect(screen.queryByText('Petit tour')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Retour' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('on iOS: the glass bar under the status bar, 48 high, the title centred 16/22/600', async () => {
    await renderPart(
      <DetailTopBar compact title="Petit tour" backLabel="Retour" onBack={() => {}} menu={menu} />,
    );
    expect(flat(screen.getByTestId('detail-compact-bar'))).toMatchObject({
      position: 'absolute',
      top: 0,
      paddingTop: 47,
      height: 47 + 48 + 1,
      borderBottomWidth: 1,
      borderColor: lightTheme.colors.compactBarEdge,
      boxShadow: lightTheme.boxShadows.compactBar,
    });
    expect(flat(screen.getByText('Petit tour'))).toMatchObject({
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '600',
      textAlign: 'center',
    });
    expect(screen.getByText('Petit tour').props.numberOfLines).toBe(1);
    expect(screen.getByRole('header', { name: 'Petit tour' })).toBeTruthy();
    expect(screen.getByTestId('menu')).toHaveTextContent('bar');
    expect(screen.queryByTestId('detail-floating-bar')).toBeNull();
  });

  it.each([
    ['light', lightTheme.colors.background, lightTheme.colors.border],
    ['dark', darkTheme.colors.surface, darkTheme.colors.border],
  ] as const)(
    'on Android: the opaque small top app bar, the title 20/28/500 at the left (%s)',
    async (scheme, fill, hairline) => {
      Platform.OS = 'android';
      await renderPart(
        <DetailTopBar compact title="Petit tour" backLabel="Retour" onBack={() => {}} />,
        scheme,
      );
      // The bar height token is read when the theme loads (iOS in Jest): the 64 of Android
      // is covered by the per-platform token test.
      expect(flat(screen.getByTestId('detail-compact-bar'))).toMatchObject({
        height: 47 + lightTheme.detailTopBar.height + 1,
        backgroundColor: fill,
        borderColor: hairline,
        borderBottomWidth: 1,
      });
      expect(flat(screen.getByText('Petit tour'))).toMatchObject({
        fontSize: 20,
        lineHeight: 28,
        fontWeight: '500',
        textAlign: 'left',
      });
    },
  );
});

describe('isTopBarCompact', () => {
  it('turns compact once the sheet reaches the bottom of the bar', () => {
    // Map 244, bar 48, status bar 47: the sheet's edge meets the bar at 149.
    expect(isTopBarCompact(148, 244, 48, 47)).toBe(false);
    expect(isTopBarCompact(149, 244, 48, 47)).toBe(true);
    expect(isTopBarCompact(0, 244, 48, 47)).toBe(false);
  });
});
