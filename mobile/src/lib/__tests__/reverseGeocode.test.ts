import * as Location from 'expo-location';

import { labelFromPlace, reverseGeocode } from '../reverseGeocode';

const reverseGeocodeAsync = Location.reverseGeocodeAsync as jest.Mock;
const point = { latitude: 47.5339, longitude: 7.1844 };

describe('labelFromPlace', () => {
  it('prefers the commune, then the next largest name', () => {
    expect(labelFromPlace({ city: 'Altkirch', subregion: 'Haut-Rhin' })).toBe('Altkirch');
    expect(labelFromPlace({ city: null, subregion: 'Haut-Rhin', region: 'Grand Est' })).toBe(
      'Haut-Rhin',
    );
    expect(labelFromPlace({ city: ' ', district: 'Centre', region: 'Grand Est' })).toBe('Centre');
    expect(labelFromPlace({ region: 'Grand Est' })).toBe('Grand Est');
  });

  it('tidies spaces and respects the label limits (2 to 80 characters)', () => {
    expect(labelFromPlace({ city: '  Saint   Louis ' })).toBe('Saint Louis');
    expect(labelFromPlace({ city: 'x'.repeat(100) })).toHaveLength(80);
    expect(labelFromPlace({ city: 'A', region: 'Alsace' })).toBe('Alsace');
  });

  it('gives nothing when no name fits', () => {
    expect(labelFromPlace(null)).toBeNull();
    expect(labelFromPlace(undefined)).toBeNull();
    expect(labelFromPlace({})).toBeNull();
    expect(labelFromPlace({ city: 'A' })).toBeNull();
  });
});

describe('reverseGeocode', () => {
  it('asks the phone geocoder and proposes the commune', async () => {
    reverseGeocodeAsync.mockResolvedValueOnce([{ city: 'Seppois-le-Haut' }]);
    expect(await reverseGeocode(point)).toBe('Seppois-le-Haut');
    expect(reverseGeocodeAsync).toHaveBeenCalledWith(point);
  });

  it('gives null when the geocoder fails or answers nothing', async () => {
    reverseGeocodeAsync.mockRejectedValueOnce(new Error('unavailable'));
    expect(await reverseGeocode(point)).toBeNull();
    reverseGeocodeAsync.mockResolvedValueOnce([]);
    expect(await reverseGeocode(point)).toBeNull();
  });

  it('gives null, without waiting for ever, when the geocoder never answers', async () => {
    jest.useFakeTimers();
    try {
      reverseGeocodeAsync.mockReturnValueOnce(new Promise(() => {}));
      const answer = reverseGeocode(point);
      await jest.advanceTimersByTimeAsync(7000);
      expect(await answer).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('never logs the point', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      jest.spyOn(console, method).mockImplementation(() => {}),
    );
    reverseGeocodeAsync.mockRejectedValueOnce(new Error('boom'));
    await reverseGeocode(point);
    spies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    jest.restoreAllMocks();
  });
});
