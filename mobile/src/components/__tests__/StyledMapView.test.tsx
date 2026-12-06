import { act, screen } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { Platform, StyleSheet } from 'react-native';

import { t } from '@/strings';
import { renderWithTheme } from '@/test/render';
import { darkMapColors, lightMapColors, mapStyles, userDot } from '@/theme';

import { StyledMapView } from '..';
import { MAP_LAYERS } from '../MapPin';

const hidden = { includeHiddenElements: true };
const watchPosition = Location.watchPositionAsync as jest.Mock;
const permission = Location.getForegroundPermissionsAsync as jest.Mock;

function map() {
  return screen.getByTestId('map');
}

describe('StyledMapView, the look of every map', () => {
  it('draws the warm Google style on Android, light or dark', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithTheme(<StyledMapView testID="map" />);
    expect(map().props.customMapStyle).toBe(mapStyles.light);

    await renderWithTheme(<StyledMapView testID="map" />, 'dark');
    expect(map().props.customMapStyle).toBe(mapStyles.dark);
    expect(map().props.userInterfaceStyle).toBe('dark');
  });

  it('draws the muted Apple map without points of interest on iOS', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithTheme(<StyledMapView testID="map" />, 'dark');
    expect(map().props.mapType).toBe('mutedStandard');
    expect(map().props.showsPointsOfInterests).toBe(false);
    expect(map().props.customMapStyle).toBeUndefined();
    expect(map().props.userInterfaceStyle).toBe('dark');
  });

  it('never shows the native « my location » button', async () => {
    await renderWithTheme(<StyledMapView testID="map" showsUserLocation />);
    expect(map().props.showsMyLocationButton).toBe(false);
  });
});

describe('« Ta position »', () => {
  afterEach(() => {
    watchPosition.mockImplementation(async () => ({ remove: jest.fn() }));
  });

  it('is the app’s dot, not the system’s blue one, at the last known position', async () => {
    await renderWithTheme(<StyledMapView testID="map" showsUserLocation />);
    const dot = await screen.findByTestId('user-dot');
    expect(map().props.showsUserLocation).toBe(false);
    expect(dot.props.accessibilityLabel).toBe(t.map.yourPosition);
    expect(dot.props.coordinate).toEqual({ latitude: 47.6234, longitude: 7.2376 });
    expect(dot.props.anchor).toEqual({ x: 0.5, y: 0.5 });
    expect(dot.props.zIndex).toBe(MAP_LAYERS.userDot);
  });

  it('is an 18 white dot ringed 3 in fawn, in a 36 halo, in light', async () => {
    await renderWithTheme(<StyledMapView testID="map" showsUserLocation />);
    await screen.findByTestId('user-dot');
    expect(
      StyleSheet.flatten(screen.getByTestId('user-dot-core', hidden).props.style),
    ).toMatchObject({
      width: userDot.size,
      borderWidth: userDot.ring,
      borderColor: lightMapColors.userDotRing,
      backgroundColor: lightMapColors.userDot,
    });
  });

  it('is the blue dot ringed in the background of the mock-ups in dark', async () => {
    await renderWithTheme(<StyledMapView testID="map" showsUserLocation />, 'dark');
    await screen.findByTestId('user-dot');
    expect(
      StyleSheet.flatten(screen.getByTestId('user-dot-core', hidden).props.style),
    ).toMatchObject({
      borderColor: darkMapColors.userDotRing,
      backgroundColor: darkMapColors.userDot,
    });
  });

  it('follows the device as it moves, and stops following when the map goes', async () => {
    const remove = jest.fn();
    let move: ((position: Location.LocationObject) => void) | undefined;
    watchPosition.mockImplementation(async (_options, callback) => {
      move = callback;
      return { remove };
    });
    const view = await renderWithTheme(<StyledMapView testID="map" showsUserLocation />);
    await screen.findByTestId('user-dot');

    await act(async () => {
      move?.({ coords: { latitude: 47.7, longitude: 7.3 } } as Location.LocationObject);
    });
    expect(screen.getByTestId('user-dot').props.coordinate).toEqual({
      latitude: 47.7,
      longitude: 7.3,
    });

    await view.unmount();
    expect(remove).toHaveBeenCalled();
  });

  it('is not drawn without the permission, and never asks for it', async () => {
    permission.mockResolvedValueOnce({ granted: false, status: 'denied' });
    await renderWithTheme(<StyledMapView testID="map" showsUserLocation />);
    await act(async () => {});
    expect(screen.queryByTestId('user-dot')).toBeNull();
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it('is not drawn when the map does not show the position', async () => {
    await renderWithTheme(<StyledMapView testID="map" />);
    await act(async () => {});
    expect(screen.queryByTestId('user-dot')).toBeNull();
    expect(watchPosition).not.toHaveBeenCalled();
  });
});
