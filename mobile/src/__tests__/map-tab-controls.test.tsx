import * as Location from 'expo-location';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { DISCOVER_LAYOUT_STORAGE_KEY, resetDiscoverLayout } from '@/discover/layoutPreference';
import { PanelBackground } from '@/discover/PanelLayout';
import { locationUnknown } from '@/discover/shared';
import { t } from '@/strings';
import { authResponse, walkResult } from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';
import { renderWithTheme } from '@/test/render';

const APP_DIR = './src/app';
const lake = walkResult();

afterEach(async () => {
  jest
    .mocked(Location.requestForegroundPermissionsAsync)
    .mockResolvedValue({ granted: true, status: 'granted' } as never);
  await act(() => sessionStore.clear());
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.delete(
    DISCOVER_LAYOUT_STORAGE_KEY,
  );
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function open(url: '/' | '/profile' = '/') {
  resetDiscoverLayout();
  mockApi({
    'GET /api/v1/walks': () => ok([lake]),
    'GET /api/v1/places': () => ok([]),
  });
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
}

describe('locationUnknown', () => {
  it('is true for a refusal and for an unavailable position without coordinates', () => {
    expect(locationUnknown({ status: 'denied', coords: null })).toBe(true);
    expect(locationUnknown({ status: 'unavailable', coords: null })).toBe(true);
  });

  it('is false while pending and once a position is known', () => {
    expect(locationUnknown({ status: 'pending', coords: null })).toBe(false);
    expect(locationUnknown({ status: 'granted', coords: { latitude: 1, longitude: 2 } })).toBe(
      false,
    );
  });

  it('is false whatever the status says when coordinates are there', () => {
    expect(locationUnknown({ status: 'unavailable', coords: { latitude: 1, longitude: 2 } })).toBe(
      false,
    );
  });
});

describe('the « Position non disponible » notice of the map', () => {
  it('shows as a banner when the position is unavailable', async () => {
    jest.mocked(Location.requestForegroundPermissionsAsync).mockRejectedValue(new Error('off'));
    await open();

    const message = await screen.findByText(t.discover.locationDenied);
    expect(message).toBeTruthy();
    expect(screen.queryByTestId('locate-button')).toBeNull();
  });

  it('does not show when a position is available', async () => {
    await open();

    await screen.findByText(lake.title);
    expect(screen.queryByText(t.discover.locationDenied)).toBeNull();
    expect(await screen.findByTestId('locate-button')).toBeTruthy();
  });

  it('goes away when the first fix arrives after the timeout (slow GPS on Android)', async () => {
    jest.useFakeTimers({ advanceTimers: true });
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    let fix!: (position: Location.LocationObject) => void;
    jest.mocked(Location.getCurrentPositionAsync).mockReturnValue(
      new Promise((resolve) => {
        fix = resolve;
      }),
    );
    await open();

    await act(() => jest.advanceTimersByTimeAsync(8000));
    expect(await screen.findByText(t.discover.locationDenied)).toBeTruthy();

    await act(async () => {
      fix({ coords: { latitude: 47.62, longitude: 7.24 } } as Location.LocationObject);
    });

    await waitFor(() => expect(screen.queryByText(t.discover.locationDenied)).toBeNull());
    expect(await screen.findByTestId('locate-button')).toBeTruthy();
  });
});

describe('the native « my location » button', () => {
  it('is turned off on the map, the app draws its own round button', async () => {
    await open();

    const map = await screen.findByTestId('walks-map');
    expect(map.props.showsMyLocationButton).toBe(false);
  });

  it('is off on the full-screen map of the list view too, with the position still shown', async () => {
    const { __store } = jest.requireMock('expo-secure-store') as {
      __store: Map<string, string>;
    };
    __store.set(DISCOVER_LAYOUT_STORAGE_KEY, 'list');
    jest
      .mocked(Location.getLastKnownPositionAsync)
      .mockResolvedValue({ coords: { latitude: 47.6234, longitude: 7.2376 } } as never);
    await open();
    const show = await screen.findByRole('button', { name: t.discover.showMapA11y });
    await fireEvent.press(show);

    const map = await screen.findByTestId('walks-map');
    expect(map.props.showsMyLocationButton).toBe(false);
    // The app's « Ta position » dot, not the system's blue one.
    expect(map.props.showsUserLocation).toBe(false);
    expect(await within(map).findByTestId('user-dot')).toBeTruthy();
  });
});

describe('the panel', () => {
  it('has its top corners at the sheet radius of the charter (28)', async () => {
    await renderWithTheme(
      <PanelBackground
        {...({ style: { testID: 'x' }, animatedIndex: { value: 1 } } as unknown as Parameters<
          typeof PanelBackground
        >[0])}
      />,
    );

    const corners = JSON.stringify(screen.toJSON(), (key, value) =>
      key === 'Provider' ? undefined : value,
    );
    expect(corners).toContain('"borderTopLeftRadius":28');
    expect(corners).toContain('"borderTopRightRadius":28');
  });

  it('keeps the search field and the chips in the panel, with the count as a caption', async () => {
    await open();
    await screen.findByText(lake.title);

    const pinned = screen.getByTestId('panel-pinned');
    expect(within(pinned).getByTestId('search-input')).toBeTruthy();
    expect(within(pinned).getByTestId('map-filter-chips')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId('panel-count').props.accessibilityLabel).toBe(
        '1 résultat à flairer autour de toi',
      ),
    );
  });
});

describe('the « Filtres » sheet', () => {
  it('renders nothing before its first opening, then opens and closes', async () => {
    await open();
    await screen.findByText(lake.title);

    // Mounted closed, a sheet peeks under the tab bar on Android edge-to-edge.
    expect(screen.queryByTestId('filters-sheet')).toBeNull();
    expect(screen.queryByTestId('filters-reset')).toBeNull();

    await fireEvent.press(screen.getByTestId('filters-pill'));
    expect(await screen.findByTestId('filters-sheet')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('filters-done'));
    await waitFor(() => expect(screen.queryByTestId('filters-sheet')).toBeNull());

    // And again: it is mounted by now and still opens.
    await fireEvent.press(screen.getByTestId('filters-pill'));
    expect(await screen.findByTestId('filters-sheet')).toBeTruthy();
  });
});
