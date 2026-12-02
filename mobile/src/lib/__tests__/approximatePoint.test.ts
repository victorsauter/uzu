import { distanceMeters } from '@/lib/geo';
import { carerPlace, placeResult, requestPlace } from '@/test/fixtures';

import { approximatePoint, FALLBACK_RADIUS_M, MAX_OFFSET_SHARE } from '../approximatePoint';

const centre = (place: { latitude: number; longitude: number }) => ({
  latitude: place.latitude,
  longitude: place.longitude,
});

const manyCarers = Array.from({ length: 200 }, (_, index) =>
  carerPlace({ id: `b1b1b1b1-0000-4000-8000-${String(index).padStart(12, '0')}` }),
);

describe('approximatePoint', () => {
  it('is deterministic: the same id gives the same point, whatever else changes', () => {
    const carer = carerPlace();
    expect(approximatePoint(carer)).toEqual(approximatePoint(carer));
    expect(approximatePoint({ ...carer })).toEqual(approximatePoint(carer));
    // Only the id and the cell decide it: not the title, the user or the request behind it.
    const renamed = carerPlace({
      title: 'Autre nom',
      userId: 'ffffffff-0000-4000-8000-000000000000',
    });
    expect(approximatePoint(renamed)).toEqual(approximatePoint(carer));
  });

  it('never uses Math.random', () => {
    const random = jest.spyOn(Math, 'random');
    approximatePoint(carerPlace());
    approximatePoint(requestPlace());
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });

  it('stays inside the zone, within 0.75 × radiusMeters of the cell centre', () => {
    for (const carer of manyCarers) {
      const point = approximatePoint(carer);
      expect(distanceMeters(centre(carer), point)).toBeLessThanOrEqual(
        carer.radiusMeters! * MAX_OFFSET_SHARE + 0.5,
      );
    }
    const request = requestPlace({ radiusMeters: 500 });
    expect(distanceMeters(centre(request), approximatePoint(request))).toBeLessThanOrEqual(375.5);
  });

  it('uses the whole disc, not a ring or a corner', () => {
    const distances = manyCarers.map((carer) =>
      distanceMeters(centre(carer), approximatePoint(carer)),
    );
    const radius = manyCarers[0]!.radiusMeters! * MAX_OFFSET_SHARE;
    expect(Math.min(...distances)).toBeLessThan(radius * 0.2);
    expect(Math.max(...distances)).toBeGreaterThan(radius * 0.9);
    // Even over the disc: about a quarter of the points lie in the inner half of the radius.
    const inner = distances.filter((distance) => distance < radius / 2).length;
    expect(inner).toBeGreaterThan(manyCarers.length * 0.15);
    expect(inner).toBeLessThan(manyCarers.length * 0.35);
    // And on every side of the centre.
    const points = manyCarers.map(approximatePoint);
    expect(points.some((p) => p.latitude > manyCarers[0]!.latitude)).toBe(true);
    expect(points.some((p) => p.latitude < manyCarers[0]!.latitude)).toBe(true);
    expect(points.some((p) => p.longitude > manyCarers[0]!.longitude)).toBe(true);
    expect(points.some((p) => p.longitude < manyCarers[0]!.longitude)).toBe(true);
  });

  it('gives different points to different ids of the same cell', () => {
    const points = manyCarers.map((carer) => JSON.stringify(approximatePoint(carer)));
    expect(new Set(points).size).toBe(manyCarers.length);
    const [a, b] = [carerPlace(), requestPlace({ latitude: 47.6271, longitude: 7.2402 })];
    expect(approximatePoint(a)).not.toEqual(approximatePoint(b));
    // Two people of the same cell are not drawn on top of each other.
    expect(distanceMeters(approximatePoint(a), approximatePoint(b))).toBeGreaterThan(20);
  });

  it('leaves an exact place at its own point', () => {
    const kennel = placeResult();
    expect(approximatePoint(kennel)).toEqual(centre(kennel));
    const club = placeResult({ kind: 'Club', approximate: false, radiusMeters: 1414 });
    expect(approximatePoint(club)).toEqual(centre(club));
  });

  it('moves a carer or a request even if the API forgot the flag, and falls back on a default radius', () => {
    const forgot = carerPlace({ approximate: false, radiusMeters: null });
    const point = approximatePoint(forgot);
    expect(point).not.toEqual(centre(forgot));
    expect(distanceMeters(centre(forgot), point)).toBeLessThanOrEqual(
      FALLBACK_RADIUS_M * MAX_OFFSET_SHARE + 0.5,
    );
  });
});
