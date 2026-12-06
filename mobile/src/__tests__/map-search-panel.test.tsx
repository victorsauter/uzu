import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';
import { KeyboardAvoidingView, StyleSheet, type ViewStyle } from 'react-native';

import { sessionStore } from '@/auth/sessionStore';
import { tabBarSpace } from '@/components';
import { DISCOVER_LAYOUT_STORAGE_KEY, resetDiscoverLayout } from '@/discover/layoutPreference';
import { panelSnapPoints } from '@/discover/PanelLayout';
import { t } from '@/strings';
import { authResponse, carerPlace, placeResult, walkResult } from '@/test/fixtures';
import { setFontScale } from '@/test/fontScale';
import { mockApi, ok } from '@/test/mockApi';
import { lightColors } from '@/theme/tokens';

/**
 * Where the search field and the chips live (ADR 0054, « Apple Maps » style):
 * in the panel, and at the top of the list's header, never at the top of the
 * map, which keeps only its small round buttons; and what the panel's low
 * position leaves visible.
 */

const APP_DIR = './src/app';
const lake = walkResult();
const kennel = placeResult();
const carer = carerPlace();

async function open(layout: 'panel' | 'list') {
  await SecureStore.setItemAsync(DISCOVER_LAYOUT_STORAGE_KEY, layout);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: '/' });
}

beforeEach(() => {
  resetDiscoverLayout();
});

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

/** Every control of the map that must stay where it is whichever chip is lit. */
const CONTROLS = ['search-field', 'filters-pill', 'map-chip-all', 'map-chip-walks'];
const visible = () => CONTROLS.filter((id) => screen.queryAllByTestId(id).length > 0);

describe('« panel » view', () => {
  beforeEach(() => {
    mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([kennel, carer]),
    });
  });

  it('holds the search field, then the « Filtres » pill and the chips, inside the panel', async () => {
    await open('panel');
    await screen.findByText(lake.title);

    const panel = within(screen.getByTestId('bottom-sheet'));
    const block = panel.getByTestId('search-and-filters');
    expect(within(block).getByTestId('search-field')).toBeTruthy();
    expect(within(block).getByTestId('map-filter-chips')).toBeTruthy();
    expect(within(block).getByTestId('filters-pill')).toBeTruthy();
    // The field comes first, the chips row under it.
    const order = within(block)
      .getAllByTestId(/^(search-field|map-filter-chips)$/)
      .map((node) => node.props.testID);
    expect(order).toEqual(['search-field', 'map-filter-chips']);
    // The count is a discreet caption under the chips; no count row, no refresh button.
    expect(panel.getByTestId('panel-count')).toBeTruthy();
    expect(panel.queryByTestId('panel-handle')).toBeNull();
    expect(panel.queryByTestId('panel-refresh')).toBeNull();
  });

  it('keeps only the Agenda and « Ma position » buttons over the top of the map', async () => {
    await open('panel');
    await screen.findByText(lake.title);

    const top = within(screen.getByTestId('map-top-controls'));
    expect(top.queryByTestId('search-field')).toBeNull();
    expect(top.queryByTestId('filters-pill')).toBeNull();
    expect(top.queryByTestId('map-filter-chips')).toBeNull();
    expect(top.queryAllByTestId(/^map-chip-/)).toHaveLength(0);
    expect(top.getByRole('button', { name: new RegExp(`^${t.agenda.buttonA11y}`) })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.discover.locate })).toBeTruthy();
    // The one search field and the one chips row of the screen are the panel's.
    expect(screen.getAllByTestId('search-field')).toHaveLength(1);
    expect(screen.getAllByTestId('map-filter-chips')).toHaveLength(1);
  });

  it('shows « Rechercher sur Uzu » as a search field with a hint, searched in place', async () => {
    await open('panel');
    await screen.findByText(lake.title);

    const input = within(screen.getByTestId('search-field')).getByTestId('search-input');
    expect(input).toHaveAccessibleName(t.search.inputLabel);
    expect(input.props.accessibilityRole).toBe('search');
    expect(input.props.accessibilityHint).toBe(t.search.fieldHint);
    expect(input.props.placeholder).toBe('Rechercher sur Uzu');

    await fireEvent(input, 'focus');
    expect(screen).toHavePathname('/');
    expect(screen.getByRole('button', { name: t.search.cancel })).toBeTruthy();
  });

  it('shows the same controls whatever chip is lit', async () => {
    await open('panel');
    await screen.findByText(lake.title);
    const before = visible();
    expect(before).toEqual(CONTROLS);

    await fireEvent.press(screen.getByTestId('map-chip-business'));
    await waitFor(() => expect(screen.queryByText(lake.title)).toBeNull());
    expect(visible()).toEqual(before);
    expect(screen.getByTestId('panel-count')).toBeTruthy();
    expect(screen.getByTestId('panel-grabber')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('map-chip-all'));
    await screen.findByText(lake.title);
    expect(visible()).toEqual(before);
  });

  it('counts walks and places together in the caption', async () => {
    await open('panel');
    await screen.findByText(lake.title);
    expect(screen.getByText(kennel.title)).toBeTruthy();
    const count = within(screen.getByTestId('panel-count'));
    // The number is drawn apart, big, before the words.
    expect(count.getByText('3')).toBeTruthy();
    expect(count.getByText('résultats à flairer autour de toi')).toBeTruthy();
    expect(screen.getByTestId('panel-count').props.accessibilityLabel).toBe(
      '3 résultats à flairer autour de toi',
    );
    expect(screen.getByTestId('walks-panel-list')).toBeTruthy();
  });

  it('draws the first result as the coat block and the others as compact rows, every kind alike', async () => {
    await open('panel');
    const list = () => within(screen.getByTestId('walks-panel-list'));
    await waitFor(() => expect(list().getAllByRole('button')).toHaveLength(3));

    const cards = list().getAllByRole('button');
    const fill = (card: { props: { style?: unknown } }) =>
      StyleSheet.flatten(card.props.style as ViewStyle)?.backgroundColor;
    // The nearest result is the fawn coat block, whatever its kind; the rest are raised rows.
    expect(fill(cards[0]!)).toBe(lightColors.primary);
    expect(fill(cards[1]!)).toBe(lightColors.panelCard);
    expect(fill(cards[2]!)).toBe(lightColors.panelCard);
    // Walks, kennels and carers all reach the panel, each once.
    for (const title of [lake.title, kennel.title, carer.title]) {
      expect(list().getAllByText(title)).toHaveLength(1);
    }
  });

  it('opens a place from its row', async () => {
    await open('panel');
    await screen.findByText(lake.title);

    const list = within(screen.getByTestId('walks-panel-list'));
    await fireEvent.press(list.getByTestId(`place-card-${kennel.id}`));
    await waitFor(() => expect(screen.queryByTestId('walks-panel-list')).toBeNull());
  });

  it('draws the chips with a plain glyph, a paw for walks and a house for carers, no disc', async () => {
    await open('panel');
    await screen.findByText(lake.title);

    const hidden = { includeHiddenElements: true };
    const walks = within(screen.getByTestId('map-chip-walks'));
    expect(walks.getByTestId('glyph-pawMark', hidden)).toBeTruthy();
    const carers = within(screen.getByTestId('map-chip-carers'));
    expect(carers.getByTestId('glyph-houseMark', hidden)).toBeTruthy();
    // The glyph itself, not a coloured disc around it.
    expect(walks.queryByTestId('kind-mark')).toBeNull();
  });

  it('pins the field and the chips only: the count sits under them, below the low position', async () => {
    await open('panel');
    await screen.findByText(lake.title);

    const pinned = within(screen.getByTestId('panel-pinned'));
    expect(pinned.getByTestId('search-field')).toBeTruthy();
    expect(pinned.getByTestId('map-filter-chips')).toBeTruthy();
    expect(pinned.queryByTestId('panel-count')).toBeNull();
    // A gap under the chips, so they do not touch the top of the tab bar.
    const style = StyleSheet.flatten(screen.getByTestId('panel-pinned').props.style);
    expect(style.paddingBottom).toBeGreaterThan(0);
    expect(
      within(screen.getByTestId('panel-count')).getByText('résultats à flairer autour de toi').props
        .numberOfLines,
    ).toBe(1);
  });

  it('lets the last card scroll clear of the floating tab bar', async () => {
    await open('panel');
    await screen.findByText(lake.title);

    const list = screen.getByTestId('walks-panel-list');
    const content = StyleSheet.flatten(list.props.contentContainerStyle) as ViewStyle;
    // The test renderer has no safe-area inset at the bottom.
    expect(content.paddingBottom).toBeGreaterThanOrEqual(tabBarSpace(0));
    expect(list.props.scrollIndicatorInsets).toEqual({ bottom: tabBarSpace(0) });
  });

  it('lets the caption wrap on two lines with large text', async () => {
    setFontScale(2.5);
    await open('panel');
    await screen.findByText(lake.title);

    expect(
      within(screen.getByTestId('panel-count')).getByText('résultats à flairer autour de toi').props
        .numberOfLines,
    ).toBe(2);
  });
});

describe('the collapsed panel (low position)', () => {
  beforeEach(() => {
    mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([kennel, carer]),
    });
  });

  it('shows the field and the chips and hides the count and the results above the tab bar', async () => {
    await open('panel');
    await screen.findByText(lake.title);
    const body = () => screen.getByTestId('panel-body', { includeHiddenElements: true });
    const sheetPosition = () =>
      screen.getByTestId('bottom-sheet').props.accessibilityValue.now as number;

    expect(sheetPosition()).toBe(1);
    expect(StyleSheet.flatten(body().props.style).opacity).toBe(1);
    expect(body().props.accessibilityElementsHidden).toBe(false);

    await fireEvent.press(screen.getByTestId('panel-grabber'));
    await fireEvent.press(screen.getByTestId('panel-grabber'));
    expect(sheetPosition()).toBe(0);
    expect(StyleSheet.flatten(body().props.style).opacity).toBe(0);
    expect(body().props.pointerEvents).toBe('none');
    expect(body().props.accessibilityElementsHidden).toBe(true);
    // The field and the chips stay where they are, outside of the hidden body.
    expect(screen.getByTestId('search-field')).toBeTruthy();
    expect(screen.getByTestId('map-filter-chips')).toBeTruthy();
    expect(within(body()).queryByTestId('search-field')).toBeNull();
  });
});

describe('the panel positions', () => {
  it('has a low position exactly as tall as the pinned top: the field and the chips only', () => {
    const { snapPoints, lowHeight } = panelSnapPoints({
      pinnedHeight: 150,
      containerHeight: 800,
      controlsHeight: 100,
    });
    expect(snapPoints[0]).toBe(150);
    expect(lowHeight).toBe(150);
    expect(snapPoints[2]).toBe('100%');
  });

  it('follows the pinned top when large text makes it taller', () => {
    const normal = panelSnapPoints({
      pinnedHeight: 150,
      containerHeight: 800,
      controlsHeight: 100,
    });
    const large = panelSnapPoints({ pinnedHeight: 260, containerHeight: 800, controlsHeight: 100 });
    expect(large.lowHeight).toBeGreaterThan(normal.lowHeight);
    expect(large.snapPoints[0]).toBe(260);
  });

  it('shows a card more than the low position in the middle one, and leaves map above', () => {
    const { lowHeight, middleHeight } = panelSnapPoints({
      pinnedHeight: 150,
      containerHeight: 500,
      controlsHeight: 100,
    });
    expect(middleHeight).toBeGreaterThanOrEqual(lowHeight + 140);
    expect(middleHeight).toBeLessThanOrEqual(500 - 100 - 80);
  });

  it('puts the low position exactly above the tab bar, which covers the bottom of the panel', () => {
    const { snapPoints, lowHeight, middleHeight } = panelSnapPoints({
      pinnedHeight: 150,
      containerHeight: 800,
      controlsHeight: 100,
      bottomInset: 110,
    });
    expect(snapPoints[0]).toBe(260);
    expect(lowHeight).toBe(260);
    expect(middleHeight).toBeGreaterThanOrEqual(260 + 140);
  });

  it('puts the middle position of iOS where the mock-up draws it: the panel 408 of 844 high', () => {
    // iPhone 17 (874 high, 62 under the status bar, buttons to 126): the panel top is 51.7 % down.
    const args = { pinnedHeight: 128, containerHeight: 874, controlsHeight: 126, bottomInset: 98 };
    const ios = panelSnapPoints({ ...args, os: 'ios' });
    expect(ios.middleHeight).toBe(Math.round((874 * 408) / 844));
    expect((874 - ios.middleHeight) / 874).toBeCloseTo(436 / 844, 2);
    // The mock-up's own screen gives its own numbers back.
    expect(
      panelSnapPoints({ ...args, containerHeight: 844, controlsHeight: 111, os: 'ios' })
        .middleHeight,
    ).toBe(408);
  });

  it('keeps half of the visible map as the middle position of Android', () => {
    const args = { pinnedHeight: 128, containerHeight: 914, controlsHeight: 92, bottomInset: 98 };
    expect(panelSnapPoints({ ...args, os: 'android' }).middleHeight).toBe((914 - 92) / 2);
  });

  it('still keeps the middle position of iOS one card above the low one, and map above it', () => {
    // Large text: a tall pinned top on a smaller screen, where the mock-up's share would be too low.
    const { lowHeight, middleHeight } = panelSnapPoints({
      pinnedHeight: 200,
      containerHeight: 700,
      controlsHeight: 100,
      bottomInset: 98,
      os: 'ios',
    });
    expect(middleHeight).toBe(lowHeight + 140);
    expect(middleHeight).toBeLessThanOrEqual(700 - 100 - 80);
  });

  it('falls back to percentages before the view is measured', () => {
    const { snapPoints } = panelSnapPoints({
      pinnedHeight: 150,
      containerHeight: 0,
      controlsHeight: 0,
    });
    expect(snapPoints).toEqual([150, '50%', '100%']);
  });
});

describe('« list » view', () => {
  beforeEach(() => {
    mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([kennel]),
    });
  });

  it('has the search field and the chips row at the top of the list header', async () => {
    await open('list');
    await screen.findByText(lake.title);

    const list = within(screen.getByTestId('walks-list'));
    const block = list.getByTestId('search-and-filters');
    const order = within(block)
      .getAllByTestId(/^(search-field|map-filter-chips)$/)
      .map((node) => node.props.testID);
    expect(order).toEqual(['search-field', 'map-filter-chips']);
    expect(within(block).getByTestId('filters-pill')).toBeTruthy();
    // The distance pill and the count stay under the chips.
    expect(list.getByTestId('filter-radius')).toBeTruthy();
    expect(screen.queryByTestId('map-top-controls')).toBeNull();
  });

  it('searches in place from the field', async () => {
    await open('list');
    await screen.findByText(lake.title);

    await fireEvent(screen.getByTestId('search-input'), 'focus');
    expect(screen).toHavePathname('/');
    expect(screen.getByTestId('search-surface')).toBeTruthy();
  });

  it('shows the same controls whatever chip is lit', async () => {
    await open('list');
    await screen.findByText(lake.title);
    const before = visible();

    await fireEvent.press(screen.getByTestId('map-chip-business'));
    await waitFor(() => expect(screen.queryByText(lake.title)).toBeNull());
    expect(visible()).toEqual(before);
    expect(screen.getByTestId('filter-radius')).toBeTruthy();
  });

  it('carries them to the full-screen map too, at its bottom, with nothing at its top', async () => {
    await open('list');
    await screen.findByText(lake.title);
    await fireEvent.press(screen.getByRole('button', { name: t.discover.showMapA11y }));
    await screen.findByLabelText(t.discover.mapLabel);

    expect(screen.queryByTestId('map-top-controls')).toBeNull();
    const inputs = screen.getAllByTestId('search-input');
    await fireEvent(inputs.at(-1)!, 'focus');
    expect(screen).toHavePathname('/');
    expect(screen.getByTestId('search-surface')).toBeTruthy();
  });
});

describe('the keyboard', () => {
  it.each(['panel', 'list'] as const)(
    'does not shrink the %s view of the tab, so the map stays where it is',
    async (layout) => {
      mockApi({
        'GET /api/v1/walks': () => ok([lake]),
        'GET /api/v1/places': () => ok([kennel, carer]),
      });
      const enabled: unknown[] = [];
      const render = KeyboardAvoidingView.prototype.render;
      jest.spyOn(KeyboardAvoidingView.prototype, 'render').mockImplementation(function (this: {
        props: { enabled?: boolean };
      }) {
        enabled.push(this.props.enabled);
        return render.call(this);
      });

      await open(layout);
      await screen.findByText(lake.title);

      // The tab's `Screen` is the only one on screen, and it opts out of the avoidance.
      expect(enabled.length).toBeGreaterThan(0);
      expect(enabled.every((value) => value === false)).toBe(true);
    },
  );
});
