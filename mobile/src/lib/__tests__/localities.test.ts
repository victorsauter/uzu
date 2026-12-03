import * as Location from 'expo-location';
import { Platform } from 'react-native';

import { findLocalities, MAX_LOCALITIES } from '../localities';

const geocodeAsync = Location.geocodeAsync as jest.Mock;
const reverseGeocodeAsync = Location.reverseGeocodeAsync as jest.Mock;
const getForegroundPermissionsAsync = Location.getForegroundPermissionsAsync as jest.Mock;
const mulhouse = { latitude: 47.75, longitude: 7.34 };
const colmar = { latitude: 48.08, longitude: 7.36 };

beforeEach(() => {
  geocodeAsync.mockReset();
  reverseGeocodeAsync.mockReset();
});

afterEach(() => {
  getForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted' });
  jest.replaceProperty(Platform, 'OS', 'ios');
});

describe('findLocalities', () => {
  it('names the points the geocoder finds, by their locality', async () => {
    geocodeAsync.mockResolvedValueOnce([mulhouse]);
    reverseGeocodeAsync.mockResolvedValueOnce([{ city: 'Mulhouse', postalCode: '68100' }]);

    expect(await findLocalities('  mulhouse ')).toEqual([{ label: 'Mulhouse', point: mulhouse }]);
    expect(geocodeAsync).toHaveBeenCalledWith('mulhouse');
    expect(reverseGeocodeAsync).toHaveBeenCalledWith(mulhouse);
  });

  it('offers at most two localities, without the same name twice', async () => {
    geocodeAsync.mockResolvedValueOnce([mulhouse, { ...mulhouse, latitude: 47.76 }, colmar]);
    reverseGeocodeAsync.mockResolvedValue([{ city: 'Mulhouse' }]);

    const found = await findLocalities('mulhouse');
    expect(found).toHaveLength(1);
    expect(reverseGeocodeAsync).toHaveBeenCalledTimes(MAX_LOCALITIES);

    geocodeAsync.mockResolvedValueOnce([mulhouse, colmar]);
    reverseGeocodeAsync.mockReset();
    reverseGeocodeAsync
      .mockResolvedValueOnce([{ city: 'Colmar' }])
      .mockResolvedValueOnce([{ city: 'Colmar-Sud' }]);
    expect((await findLocalities('colmar')).map((locality) => locality.label)).toEqual([
      'Colmar',
      'Colmar-Sud',
    ]);
  });

  it('does not offer a place that has nothing to do with the text (a street, a shop)', async () => {
    geocodeAsync.mockResolvedValueOnce([mulhouse]);
    reverseGeocodeAsync.mockResolvedValueOnce([{ city: 'Mulhouse' }]);
    expect(await findLocalities('rue des chiens')).toEqual([]);
  });

  it('accepts a postal code, and a text that goes on after the locality', async () => {
    geocodeAsync.mockResolvedValueOnce([mulhouse]);
    reverseGeocodeAsync.mockResolvedValueOnce([{ city: 'Mulhouse', postalCode: '68100' }]);
    expect(await findLocalities('68100')).toHaveLength(1);

    geocodeAsync.mockResolvedValueOnce([mulhouse]);
    reverseGeocodeAsync.mockResolvedValueOnce([{ city: 'Mulhouse' }]);
    expect(await findLocalities('Mulhouse centre')).toHaveLength(1);
  });

  it('asks nothing under 3 characters', async () => {
    expect(await findLocalities('mu')).toEqual([]);
    expect(geocodeAsync).not.toHaveBeenCalled();
  });

  it('gives nothing, silently, when the geocoder fails or finds nothing', async () => {
    geocodeAsync.mockRejectedValueOnce(new Error('unavailable'));
    expect(await findLocalities('mulhouse')).toEqual([]);

    geocodeAsync.mockResolvedValueOnce([]);
    expect(await findLocalities('mulhouse')).toEqual([]);

    geocodeAsync.mockResolvedValueOnce([mulhouse]);
    reverseGeocodeAsync.mockRejectedValueOnce(new Error('rate limited'));
    expect(await findLocalities('mulhouse')).toEqual([]);

    geocodeAsync.mockResolvedValueOnce([mulhouse]);
    reverseGeocodeAsync.mockResolvedValueOnce([]);
    expect(await findLocalities('mulhouse')).toEqual([]);
  });

  it('on Android, never asks for the permission: without it, nothing is looked up', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    getForegroundPermissionsAsync.mockResolvedValue({ granted: false, status: 'denied' });
    expect(await findLocalities('mulhouse')).toEqual([]);
    expect(geocodeAsync).not.toHaveBeenCalled();
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();

    getForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted' });
    geocodeAsync.mockResolvedValueOnce([mulhouse]);
    reverseGeocodeAsync.mockResolvedValueOnce([{ city: 'Mulhouse' }]);
    expect(await findLocalities('mulhouse')).toHaveLength(1);
  });
});
