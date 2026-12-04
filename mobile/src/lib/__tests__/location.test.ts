import { act, renderHook } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { AppState, type AppStateStatus } from 'react-native';

import { POSITION_REFRESH_DISTANCE_M, useUserLocation, type UserLocation } from '../location';

const lastKnown = jest.mocked(Location.getLastKnownPositionAsync);
const current = jest.mocked(Location.getCurrentPositionAsync);
const requestPermission = jest.mocked(Location.requestForegroundPermissionsAsync);
const readPermission = jest.mocked(Location.getForegroundPermissionsAsync);

const at = (latitude: number, longitude: number) =>
  ({ coords: { latitude, longitude } }) as Location.LocationObject;
const old = at(47.5, 7.2);
/** About 110 m north of `old`: within the refresh distance. */
const near = at(47.501, 7.2);
/** About 44 km north of `old`. */
const far = at(47.9, 7.2);

/** A promise settled by hand, for a reading that answers when the test says so. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** Renders the hook and records every distinct value it returned. */
async function renderLocation(options?: Parameters<typeof useUserLocation>[0]) {
  const seen: UserLocation[] = [];
  const hook = await renderHook(() => {
    const location = useUserLocation(options);
    if (seen.at(-1) !== location) seen.push(location);
    return location;
  });
  return { ...hook, seen };
}

function refusePermission() {
  requestPermission.mockResolvedValue({ granted: false, status: 'denied' } as never);
  readPermission.mockResolvedValue({ granted: false, status: 'denied' } as never);
}

afterEach(() => {
  requestPermission.mockResolvedValue({ granted: true, status: 'granted' } as never);
  readPermission.mockResolvedValue({ granted: true, status: 'granted' } as never);
  lastKnown.mockImplementation(async () => at(47.6234, 7.2376));
  current.mockImplementation(async () => at(47.6234, 7.2376));
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('useUserLocation, quick by default', () => {
  it('publishes the last known position, of any age, without waiting for the fresh one', async () => {
    lastKnown.mockResolvedValueOnce(old);
    const fresh = deferred<Location.LocationObject>();
    current.mockReturnValueOnce(fresh.promise);

    const { result } = await renderLocation();

    expect(result.current).toEqual({
      status: 'granted',
      coords: { latitude: 47.5, longitude: 7.2 },
    });
    // No `maxAge`: a position of any age will do for the first step.
    expect(lastKnown).toHaveBeenCalledWith();
    expect(current).toHaveBeenCalledTimes(1);

    await act(async () => fresh.resolve(old)); // the reading ends: no timer left behind
  });

  it('does not publish again for a fresh position within 500 m', async () => {
    expect(POSITION_REFRESH_DISTANCE_M).toBe(500);
    lastKnown.mockResolvedValueOnce(old);
    const fresh = deferred<Location.LocationObject>();
    current.mockReturnValueOnce(fresh.promise);
    const { result, seen } = await renderLocation();
    const first = result.current;

    await act(async () => fresh.resolve(near));

    expect(result.current).toBe(first);
    expect(seen).toHaveLength(2); // pending, then the last known position: nothing else
  });

  it('publishes a fresh position beyond 500 m', async () => {
    lastKnown.mockResolvedValueOnce(old);
    const fresh = deferred<Location.LocationObject>();
    current.mockReturnValueOnce(fresh.promise);
    const { result } = await renderLocation();

    await act(async () => fresh.resolve(far));

    expect(result.current).toEqual({
      status: 'granted',
      coords: { latitude: 47.9, longitude: 7.2 },
    });
  });

  it('waits for the fresh position when there is no last known one', async () => {
    lastKnown.mockResolvedValueOnce(null);
    const fresh = deferred<Location.LocationObject>();
    current.mockReturnValueOnce(fresh.promise);
    const { result } = await renderLocation();
    expect(result.current).toEqual({ status: 'pending', coords: null });

    await act(async () => fresh.resolve(near));

    expect(result.current).toEqual({
      status: 'granted',
      coords: { latitude: 47.501, longitude: 7.2 },
    });
  });

  it('is unavailable when there is no last known position and the fresh one times out', async () => {
    jest.useFakeTimers();
    lastKnown.mockResolvedValueOnce(null);
    current.mockReturnValueOnce(new Promise(() => {}));
    const { result } = await renderLocation();
    expect(result.current.status).toBe('pending');

    await act(() => jest.advanceTimersByTimeAsync(8000));

    expect(result.current).toEqual({ status: 'unavailable', coords: null });
  });

  it('replaces « unavailable » by the position when the fix arrives after the timeout', async () => {
    jest.useFakeTimers();
    lastKnown.mockResolvedValueOnce(null);
    const fresh = deferred<Location.LocationObject>();
    current.mockReturnValueOnce(fresh.promise);
    const { result } = await renderLocation();

    await act(() => jest.advanceTimersByTimeAsync(8000));
    expect(result.current).toEqual({ status: 'unavailable', coords: null });

    await act(async () => fresh.resolve(near));

    expect(result.current).toEqual({
      status: 'granted',
      coords: { latitude: 47.501, longitude: 7.2 },
    });
  });

  it('keeps the last known position when the fresh one times out', async () => {
    jest.useFakeTimers();
    lastKnown.mockResolvedValueOnce(old);
    current.mockReturnValueOnce(new Promise(() => {}));
    const { result } = await renderLocation();
    const first = result.current;

    await act(() => jest.advanceTimersByTimeAsync(8000));

    expect(result.current).toBe(first);
  });

  it('keeps the last known position when the fresh reading fails', async () => {
    lastKnown.mockResolvedValueOnce(old);
    current.mockRejectedValueOnce(new Error('services off'));
    const { result } = await renderLocation();

    expect(result.current).toEqual({
      status: 'granted',
      coords: { latitude: 47.5, longitude: 7.2 },
    });
  });

  it('never throws: a failing read is an unavailable position', async () => {
    lastKnown.mockRejectedValueOnce(new Error('broken'));
    const { result } = await renderLocation();

    expect(result.current).toEqual({ status: 'unavailable', coords: null });
  });

  it('never throws: a failing permission request is an unavailable position', async () => {
    requestPermission.mockRejectedValueOnce(new Error('broken'));
    const { result } = await renderLocation();

    expect(result.current).toEqual({ status: 'unavailable', coords: null });
  });

  it('asks the permission once and reads nothing when it is refused', async () => {
    refusePermission();
    const { result } = await renderLocation();

    expect(result.current).toEqual({ status: 'denied', coords: null });
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(lastKnown).not.toHaveBeenCalled();
    expect(current).not.toHaveBeenCalled();
  });

  it('publishes nothing after the screen is gone, and starts no fresh reading', async () => {
    const known = deferred<Location.LocationObject | null>();
    lastKnown.mockReturnValueOnce(known.promise);
    const { unmount } = await renderLocation();
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});

    await unmount();
    await act(async () => known.resolve(old));

    expect(current).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
  });

  it('publishes nothing when the screen goes while the fresh reading is under way', async () => {
    lastKnown.mockResolvedValueOnce(old);
    const fresh = deferred<Location.LocationObject>();
    current.mockReturnValueOnce(fresh.promise);
    const { unmount, seen } = await renderLocation();
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    const count = seen.length;

    await unmount();
    await act(async () => fresh.resolve(far));

    expect(seen).toHaveLength(count);
    expect(errors).not.toHaveBeenCalled();
  });
});

describe('useUserLocation after a refusal', () => {
  it('reads again when the app returns to the foreground', async () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener as (state: AppStateStatus) => void);
      return { remove: jest.fn() };
    });
    refusePermission();
    const { result } = await renderLocation();
    expect(result.current.status).toBe('denied');

    // Still refused: the same state, no re-render.
    const refused = result.current;
    await act(async () => listeners.forEach((listener) => listener('active')));
    expect(result.current).toBe(refused);

    // Allowed in the settings meanwhile.
    readPermission.mockResolvedValue({ granted: true, status: 'granted' } as never);
    lastKnown.mockResolvedValueOnce(old);
    await act(async () => listeners.forEach((listener) => listener('active')));

    expect(result.current).toEqual({
      status: 'granted',
      coords: { latitude: 47.5, longitude: 7.2 },
    });
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });
});

describe('useUserLocation with `precise`', () => {
  it('ignores a last known position over 5 minutes old and waits for the fresh one', async () => {
    lastKnown.mockResolvedValueOnce(null); // what the device answers for a position past `maxAge`
    const fresh = deferred<Location.LocationObject>();
    current.mockReturnValueOnce(fresh.promise);
    const { result, seen } = await renderLocation({ precise: true });

    expect(lastKnown).toHaveBeenCalledWith({ maxAge: 5 * 60_000 });
    expect(result.current.status).toBe('pending');

    await act(async () => fresh.resolve(far));

    expect(result.current).toEqual({
      status: 'granted',
      coords: { latitude: 47.9, longitude: 7.2 },
    });
    expect(seen).toHaveLength(2); // pending, then the one position
  });
});
