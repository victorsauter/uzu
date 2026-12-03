import { Platform } from 'react-native';

import { config } from '@/lib/config';
import { isFreeSigningBuild } from '@/lib/freeSigning';

import { parseProvisionExpiry } from './provision';

/** The profile Xcode puts at the root of the app bundle on a device. */
const PROFILE_NAME = 'embedded.mobileprovision';

/** The banner is shown during this long before the expiry. */
export const EXPIRY_BANNER_WINDOW_MS = 48 * 60 * 60 * 1000;

/** Only an iOS build signed with a free Apple ID has an expiry to warn about. */
export function signingExpiryApplies(): boolean {
  return Platform.OS === 'ios' && isFreeSigningBuild();
}

/** Within the last 48 hours before the expiry (not after: the app no longer opens then). */
export function isInExpiryBannerWindow(expiry: Date, now: Date): boolean {
  const left = expiry.getTime() - now.getTime();
  return left > 0 && left <= EXPIRY_BANNER_WINDOW_MS;
}

/** `config.signingExpiryOverride` exists in development builds only (see `config.ts`). */
function readOverride(): Date | null {
  if (!config.signingExpiryOverride) return null;
  const date = new Date(config.signingExpiryOverride);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The date of the real profile. No file (simulator, Expo Go) or an unreadable one: `null`. */
async function readProfileExpiry(): Promise<Date | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy: free-signing builds only
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const profile = new File(Paths.bundle, PROFILE_NAME);
    if (!profile.exists) return null;
    return parseProvisionExpiry(await profile.bytes());
  } catch {
    return null;
  }
}

/** When this installation stops opening, or `null` when that does not apply or cannot be known. */
export async function readSigningExpiry(): Promise<Date | null> {
  if (!signingExpiryApplies()) return null;
  return readOverride() ?? (await readProfileExpiry());
}
