import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';

// `uzu.` prefix, like the other storage keys (ADR 0041).
export const CARE_DISCLAIMER_STORAGE_KEY = 'uzu.careDisclaimerAccepted';

/**
 * Whether the care disclaimer (« Uzu met en relation… », spec V2 §4.11) was accepted on this
 * device: `null` while it is read (a few milliseconds), then `true` or `false`. It is shown before
 * the first request or application, accepted once, and remembered on the device. A storage that
 * cannot be read counts as not accepted: the notice shows again, nothing breaks.
 */
export function useCareDisclaimer(): { accepted: boolean | null; accept: () => void } {
  const [accepted, setAccepted] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(CARE_DISCLAIMER_STORAGE_KEY)
      .catch(() => null)
      .then((stored) => {
        if (active) setAccepted((current) => current ?? stored === '1');
      });
    return () => {
      active = false;
    };
  }, []);

  const accept = useCallback(() => {
    setAccepted(true);
    void SecureStore.setItemAsync(CARE_DISCLAIMER_STORAGE_KEY, '1').catch(() => undefined);
  }, []);

  return { accepted, accept };
}
