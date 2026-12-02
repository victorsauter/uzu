import { useSyncExternalStore } from 'react';

import type { SessionUser } from '@/api/types';

/** Display name given by the API to an account created without a name (spec §1, lot 1). */
export const DEFAULT_DISPLAY_NAME = 'Nouveau membre';

/** The two screens of the welcome: the profile of a new member, then the « J'ai un chien / Je peux garder des chiens » choice. */
export type WelcomeStep = 'profile' | 'choice';

const shown = new Set<string>();
/**
 * The welcome steps whose screen is up. A set of named steps rather than a flag or a count: the
 * choice opens while the profile step is being replaced, and each one releases only its own hold,
 * however many times its screen mounts and unmounts.
 */
const open = new Set<WelcomeStep>();
const listeners = new Set<() => void>();

function change(step: WelcomeStep, up: boolean) {
  const before = open.size > 0;
  if (up) open.add(step);
  else open.delete(step);
  if (before !== open.size > 0) listeners.forEach((listener) => listener());
}

/**
 * True once per user and app launch when the display name is still the API
 * default: the app then opens the edit-profile screen with a welcome sentence.
 * The welcome then counts as in progress until `endWelcome()` (the screen left).
 */
export function shouldShowWelcome(user: SessionUser): boolean {
  if (user.displayName !== DEFAULT_DISPLAY_NAME || shown.has(user.id)) return false;
  shown.add(user.id);
  change('profile', true);
  return true;
}

/** The choice that follows the profile step is up. */
export function beginWelcome(step: WelcomeStep = 'choice'): void {
  change(step, true);
}

/** A welcome screen is gone, however it was left (saved, « Plus tard », swiped away). */
export function endWelcome(step: WelcomeStep = 'profile'): void {
  change(step, false);
}

/** Whether a welcome screen is up now (read inside an effect, where a hook value may be one render late). */
export function isWelcomeInProgress(): boolean {
  return open.size > 0;
}

/** True while a welcome screen is up: anything else that wants the screen (a pending invitation) waits. */
export function useWelcomeInProgress(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => open.size > 0,
  );
}

/** Forgets what was shown (tests). */
export function resetWelcomeNudge(): void {
  shown.clear();
  const before = open.size > 0;
  open.clear();
  if (before) listeners.forEach((listener) => listener());
}
