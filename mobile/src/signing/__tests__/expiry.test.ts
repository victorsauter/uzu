import { Platform } from 'react-native';

import { config } from '@/lib/config';
import { isFreeSigningBuild } from '@/lib/freeSigning';
import { provisioningProfile } from '@/test/provisioningProfile';

import { isInExpiryBannerWindow, readSigningExpiry } from '../expiry';

jest.mock('@/lib/freeSigning', () => ({ isFreeSigningBuild: jest.fn(() => true) }));

/** The profile of the app bundle: `null` is a build without one (simulator, Expo Go). */
const mockBundle: { profile: Uint8Array | null; failure: boolean; opened: string[] } = {
  profile: null,
  failure: false,
  opened: [],
};
jest.mock('expo-file-system', () => ({
  Paths: { bundle: 'file:///Uzu.app' },
  File: class {
    constructor(directory: string, name: string) {
      mockBundle.opened.push(`${directory}/${name}`);
    }
    get exists() {
      return mockBundle.profile !== null;
    }
    async bytes() {
      if (mockBundle.failure) throw new Error('Missing permission');
      return mockBundle.profile;
    }
  },
}));

const freeSigning = jest.mocked(isFreeSigningBuild);

beforeEach(() => {
  freeSigning.mockReturnValue(true);
  mockBundle.profile = provisioningProfile();
  mockBundle.failure = false;
  mockBundle.opened = [];
});

afterEach(() => {
  delete config.signingExpiryOverride;
  jest.restoreAllMocks();
});

describe('readSigningExpiry', () => {
  it('reads the profile at the root of the app bundle in a free-signing iOS build', async () => {
    await expect(readSigningExpiry()).resolves.toEqual(new Date('2026-12-07T10:15:00Z'));
    expect(mockBundle.opened).toEqual(['file:///Uzu.app/embedded.mobileprovision']);
  });

  it('gives nothing, without opening anything, without free signing', async () => {
    freeSigning.mockReturnValue(false);
    config.signingExpiryOverride = '2026-12-07T11:15:00+01:00';
    await expect(readSigningExpiry()).resolves.toBeNull();
    expect(mockBundle.opened).toEqual([]);
  });

  it('gives nothing on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await expect(readSigningExpiry()).resolves.toBeNull();
    expect(mockBundle.opened).toEqual([]);
  });

  it('gives nothing without a profile', async () => {
    mockBundle.profile = null;
    await expect(readSigningExpiry()).resolves.toBeNull();
  });

  it('gives nothing, silently, for an unreadable profile', async () => {
    mockBundle.failure = true;
    const spies = (['log', 'info', 'warn', 'error'] as const).map((method) =>
      jest.spyOn(console, method).mockImplementation(() => undefined),
    );
    await expect(readSigningExpiry()).resolves.toBeNull();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('prefers the development override, and ignores an invalid one', async () => {
    config.signingExpiryOverride = '2026-12-20T08:00:00+01:00';
    await expect(readSigningExpiry()).resolves.toEqual(new Date('2026-12-20T07:00:00Z'));
    config.signingExpiryOverride = 'demain';
    await expect(readSigningExpiry()).resolves.toEqual(new Date('2026-12-07T10:15:00Z'));
  });
});

describe('isInExpiryBannerWindow', () => {
  const expiry = new Date('2026-12-07T11:15:00+01:00');

  it.each([
    ['2026-12-05T11:14:59+01:00', false],
    ['2026-12-05T11:15:00+01:00', true],
    ['2026-12-06T18:00:00+01:00', true],
    ['2026-12-07T11:14:59+01:00', true],
    ['2026-12-07T11:15:00+01:00', false],
    ['2026-12-08T09:00:00+01:00', false],
  ])('at %s: %p', (now, shown) => {
    expect(isInExpiryBannerWindow(expiry, new Date(now))).toBe(shown);
  });
});
