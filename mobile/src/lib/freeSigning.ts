import Constants from 'expo-constants';

/**
 * `extra.freeSigning` of the app config (`UZU_FREE_SIGNING=true`): the build is
 * signed with a free Apple ID (ADR 0043). Such a build cannot carry the Sign in
 * with Apple entitlement, and stops opening when its provisioning profile
 * expires.
 */
export function isFreeSigningBuild(): boolean {
  try {
    const extra = Constants.expoConfig?.extra as { freeSigning?: unknown } | undefined;
    return extra?.freeSigning === true;
  } catch {
    return false;
  }
}
