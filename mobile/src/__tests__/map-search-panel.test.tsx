import * as Location from 'expo-location';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';
import { StyleSheet, type ViewStyle } from 'react-native';

import { sessionStore } from '@/auth/sessionStore';
import { CREATE_BUTTON_RAISE, CREATE_GAP } from '@/components';
import { DISCOVER_LAYOUT_STORAGE_KEY, resetDiscoverLayout } from '@/discover/layoutPreference';
import { panelSnapPoints } from '@/discover/PanelLayout';
import { resetMapIntent } from '@/lib/mapIntent';
import { t } from '@/strings';
import { authResponse, carerPlace, placeResult, walkResult } from '@/test/fixtures';
import { setFontScale } from '@/test/fontScale';
import { mockApi, ok, type MockRequest } from '@/test/mockApi';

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

const animateToRegion = () =>
  (jest.requireMock('react-native-maps') as { __animateToRegion: jest.Mock }).__animateToRegion;
const placesCalls = (calls: MockRequest[]) =>
  calls.filter((c) => c.path.startsWith('/api/v1/places'));

beforeEach(() => {
  resetDiscoverLayout();
  resetMapIntent();
  (Location.geocodeAsync as jest.Mock).mockReset().mockResolvedValue([]);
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
    // The count is a discreet caption in the band under the chips; no count row, no refresh button.
    expect(within(screen.getByTestId('panel-pinned')).getByTestId('panel-count')).toBeTruthy();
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

  it('shows « Rechercher sur Uzu » as one button with a hint, and opens the search screen', async () => {
    await open('panel');
    await screen.findByText(lake.title);

    const field = screen.getByTestId('search-field');
    expect(field).toHaveAccessibleName(t.search.placeholder);
    expect(field.props.accessibilityHint).toBe(t.search.fieldHint);
    expect(screen.getByRole('button', { name: t.search.placeholder })).toBe(field);
    expect(within(field).getByText('Rechercher sur Uzu')).toBeTruthy();

    await fireEvent.press(field);
    await waitFor(() => expect(screen).toHavePathname('/search'));
    expect(screen.getByTestId('search-input')).toBeTruthy();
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
    expect(screen.getByTestId('panel-count')).toHaveTextContent('3 résultats');
    expect(screen.getByTestId('walks-panel-list')).toBeTruthy();
  });

  it('leaves room under the field and the chips for the raised « + » of the tab bar', async () => {
    await open('panel');
    await screen.findByText(lake.title);

    // The band under the chips holds the caption in the same 24 pt as the empty padding it
    // replaces (its negative margin takes back the gap above it): the block does not grow.
    const pinned = StyleSheet.flatten(screen.getByTestId('panel-pinned').props.style);
    const band = StyleSheet.flatten(screen.getByTestId('panel-count-band').props.style);
    const below =
      (pinned.paddingBottom ?? 0) +
      (pinned.gap as number) +
      (band.minHeight as number) +
      (band.marginTop as number);
    expect(below).toBe(CREATE_BUTTON_RAISE + (pinned.gap as number));
    expect(band.minHeight).toBeGreaterThanOrEqual(CREATE_BUTTON_RAISE);
  });

  it('keeps the caption left of the raised « + », on one line at the normal text size', async () => {
    await open('panel');
    await screen.findByText(lake.title);

    const band = within(screen.getByTestId('panel-count-band'));
    const [left, centre, right] = screen
      .getByTestId('panel-count-band')
      .children.map(
        (child) =>
          StyleSheet.flatten(
            (child as unknown as { props: { style: object } }).props.style,
          ) as ViewStyle,
      );
    // Two equal halves around the gap the tab bar leaves for the button.
    expect(left!.flex).toBe(1);
    expect(centre!.width).toBe(CREATE_GAP);
    expect(right!.flex).toBe(1);
    expect(band.getByTestId('panel-count').props.numberOfLines).toBe(1);
  });

  it('lets the caption wrap on two lines with large text', async () => {
    setFontScale(2.5);
    await open('panel');
    await screen.findByText(lake.title);

    expect(screen.getByTestId('panel-count').props.numberOfLines).toBe(2);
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

  it('opens the search screen from the field', async () => {
    await open('list');
    await screen.findByText(lake.title);

    await fireEvent.press(screen.getByTestId('search-field'));
    await waitFor(() => expect(screen).toHavePathname('/search'));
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
    const fields = screen.getAllByTestId('search-field');
    await fireEvent.press(fields.at(-1)!);
    await waitFor(() => expect(screen).toHavePathname('/search'));
  });
});

describe('what the search asks of the map', () => {
  const mulhouse = { latitude: 47.75, longitude: 7.34 };

  async function chooseMulhouse() {
    (Location.geocodeAsync as jest.Mock).mockResolvedValue([mulhouse]);
    (Location.reverseGeocodeAsync as jest.Mock).mockResolvedValue([{ city: 'Mulhouse' }]);
    await fireEvent.press(await screen.findByTestId('search-field'));
    await waitFor(() => expect(screen).toHavePathname('/search'));
    await fireEvent.changeText(screen.getByTestId('search-input'), 'mulhouse');
    await fireEvent.press(
      await screen.findByRole('button', { name: /^Mulhouse/ }, { timeout: 4000 }),
    );
    await waitFor(() => expect(screen).toHavePathname('/'));
  }

  it('moves the panel view to the locality, and searches the places around it', async () => {
    const { calls } = mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([kennel]),
      'GET /api/v1/search': () => ok({ organizations: [], members: [] }),
    });
    await open('panel');
    await screen.findByText(lake.title);
    animateToRegion().mockClear();

    await chooseMulhouse();
    await waitFor(() =>
      expect(animateToRegion()).toHaveBeenCalledWith(
        expect.objectContaining(mulhouse),
        expect.anything(),
      ),
    );
    await waitFor(() => {
      const last = new URL(`http://x${placesCalls(calls).at(-1)!.path}`).searchParams;
      expect(last.get('lat')).toBe('47.75');
      expect(last.get('lng')).toBe('7.34');
    });
  });

  it("opens the list view's map on the locality", async () => {
    const { calls } = mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([kennel]),
      'GET /api/v1/search': () => ok({ organizations: [], members: [] }),
    });
    await open('list');
    await screen.findByText(lake.title);

    await chooseMulhouse();
    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    // The map's own search is around the locality, not around the user.
    await waitFor(() => {
      const last = new URL(`http://x${placesCalls(calls).at(-1)!.path}`).searchParams;
      expect(last.get('lat')).toBe('47.75');
      expect(last.get('lng')).toBe('7.34');
    });
  });
});
