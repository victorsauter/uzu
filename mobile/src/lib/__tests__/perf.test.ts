import { isPerfLoggingEnabled, logRequestTiming, pathOf, parseServerTiming } from '../perf';

// The demo flag is read at call time, so each test sets it.
const mockFlags = { demo: false };
jest.mock('@/lib/config', () => ({
  get config() {
    return { demo: mockFlags.demo };
  },
}));

const globals = globalThis as { __DEV__?: boolean };
const originalDev = globals.__DEV__;

let log: jest.SpyInstance;

beforeEach(() => {
  log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  mockFlags.demo = false;
  globals.__DEV__ = true;
});

afterEach(() => {
  globals.__DEV__ = originalDev;
  jest.restoreAllMocks();
});

describe('parseServerTiming', () => {
  it('reads app, db and the query count of a full header', () => {
    expect(parseServerTiming('app;dur=41.2, db;dur=22.8;desc="2 queries"')).toEqual({
      appMs: 41.2,
      dbMs: 22.8,
      queries: 2,
    });
  });

  it('reads only the app metric when it is the only one', () => {
    expect(parseServerTiming('app;dur=7')).toEqual({ appMs: 7 });
  });

  it('leaves out what is malformed and keeps the rest', () => {
    expect(
      parseServerTiming('app;dur=abc, db;dur=-3;desc="many queries", , ;;=;cache;dur=1'),
    ).toEqual({});
    expect(parseServerTiming('app;dur=oops, db;dur=12;desc="3 queries"')).toEqual({
      dbMs: 12,
      queries: 3,
    });
    expect(parseServerTiming('app;dur=, db;desc="2 queries"')).toEqual({ queries: 2 });
  });

  it('returns nothing for a missing or empty header', () => {
    expect(parseServerTiming(null)).toEqual({});
    expect(parseServerTiming(undefined)).toEqual({});
    expect(parseServerTiming('')).toEqual({});
  });
});

describe('pathOf', () => {
  it('keeps only the path, without origin, query string or hash', () => {
    expect(pathOf('https://api.example.test/api/v1/walks?q=secret&lat=47.5#top')).toBe(
      '/api/v1/walks',
    );
    expect(pathOf('http://localhost:5080/api/v1/me')).toBe('/api/v1/me');
    expect(pathOf('https://api.example.test?x=1')).toBe('/');
  });
});

describe('logRequestTiming', () => {
  it('logs one line with the path only, the status, the rounded duration and the server timing', () => {
    logRequestTiming({
      method: 'get',
      url: 'https://api.example.test/api/v1/walks?q=secret#frag',
      status: 200,
      durationMs: 411.6,
      serverTiming: 'app;dur=41.2, db;dur=22.8;desc="2 queries"',
    });

    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      '[perf] GET /api/v1/walks 200 412ms app=41.2ms db=22.8ms queries=2',
    );
  });

  it('never logs a query string or a hash', () => {
    logRequestTiming({
      method: 'GET',
      url: 'https://api.example.test/api/v1/search?q=Jean+Dupont&lat=47.53#x',
      status: 'ERR',
      durationMs: 20_000,
    });

    const line = log.mock.calls[0]?.[0] as string;
    expect(line).toBe('[perf] GET /api/v1/search ERR 20000ms');
    expect(line).not.toContain('Jean');
    expect(line).not.toContain('?');
    expect(line).not.toContain('#');
  });

  it('logs no server timing when the header is absent', () => {
    logRequestTiming({
      method: 'PUT',
      url: 'https://api.example.test/api/v1/me/photo',
      status: 204,
      durationMs: 5,
      serverTiming: null,
    });

    expect(log).toHaveBeenCalledWith('[perf] PUT /api/v1/me/photo 204 5ms');
  });

  it('logs nothing in a release build that is not a demo build', () => {
    globals.__DEV__ = false;

    logRequestTiming({
      method: 'GET',
      url: 'https://api.example.test/api/v1/me',
      status: 200,
      durationMs: 10,
    });

    expect(isPerfLoggingEnabled()).toBe(false);
    expect(log).not.toHaveBeenCalled();
  });

  it('logs in a demo build even when it is a release build', () => {
    globals.__DEV__ = false;
    mockFlags.demo = true;

    logRequestTiming({
      method: 'GET',
      url: 'https://api.example.test/api/v1/me',
      status: 200,
      durationMs: 10,
    });

    expect(isPerfLoggingEnabled()).toBe(true);
    expect(log).toHaveBeenCalledWith('[perf] GET /api/v1/me 200 10ms');
  });
});

describe('markLaunch', () => {
  it('logs the first-content mark once per app run', () => {
    jest.isolateModules(() => {
      const perf = jest.requireActual<typeof import('../perf')>('../perf');

      perf.markLaunch('first-content');
      perf.markLaunch('first-content');

      expect(log).toHaveBeenCalledTimes(1);
      expect(log.mock.calls[0]?.[0]).toMatch(/^\[perf\] launch first-content \d+ms$/);
    });
  });

  it('logs nothing when logging is disabled', () => {
    globals.__DEV__ = false;
    jest.isolateModules(() => {
      const perf = jest.requireActual<typeof import('../perf')>('../perf');

      perf.markLaunch('first-content');

      expect(log).not.toHaveBeenCalled();
    });
  });
});
