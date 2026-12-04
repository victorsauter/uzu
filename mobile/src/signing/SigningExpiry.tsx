import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { Icon, Text } from '@/components';
import { formatExactMoment } from '@/lib/dates';
import { useWindowInsets, WindowInsetsContext } from '@/lib/windowInsets';
import { scheduleExpiryReminder } from '@/notifications/expiryReminder';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { isInExpiryBannerWindow, readSigningExpiry, signingExpiryApplies } from './expiry';

interface SigningExpiryState {
  /** iOS build signed with a free Apple ID; constant for the life of the app. */
  applies: boolean;
  /** When the installation stops opening; `null` until read, or when unknown. */
  expiry: Date | null;
  /** In the last 48 hours, and not dismissed. */
  bannerVisible: boolean;
  dismiss: () => void;
}

const SigningExpiryContext = createContext<SigningExpiryState>({
  applies: false,
  expiry: null,
  bannerVisible: false,
  dismiss: () => undefined,
});

export function useSigningExpiry(): SigningExpiryState {
  return useContext(SigningExpiryContext);
}

/**
 * Expiry of a free-signing build, mounted once: reads the date at app start,
 * replaces the local reminder, and decides whether the banner shows. The time is
 * looked at again each time the app comes back in front; a dismissal lasts until
 * then (leaving the background: a system dialog over the app does not count) or
 * until the next start. Elsewhere it does nothing.
 */
export function SigningExpiryProvider({ children }: PropsWithChildren) {
  const [applies] = useState(signingExpiryApplies);
  const [expiry, setExpiry] = useState<Date | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!applies) return;
    let active = true;
    void readSigningExpiry().then((date) => {
      if (!date || !active) return;
      setNow(new Date());
      setExpiry(date);
      void scheduleExpiryReminder(date);
    });
    return () => {
      active = false;
    };
  }, [applies]);

  useEffect(() => {
    if (!applies) return;
    let leftForBackground = false;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftForBackground = true;
      if (state !== 'active') return;
      setNow(new Date());
      if (leftForBackground) setDismissed(false);
      leftForBackground = false;
    });
    return () => subscription.remove();
  }, [applies]);

  const dismiss = useCallback(() => setDismissed(true), []);
  const bannerVisible = expiry !== null && !dismissed && isInExpiryBannerWindow(expiry, now);
  const value = useMemo(
    () => ({ applies, expiry, bannerVisible, dismiss }),
    [applies, expiry, bannerVisible, dismiss],
  );
  return <SigningExpiryContext.Provider value={value}>{children}</SigningExpiryContext.Provider>;
}

/**
 * Puts the expiry banner under its content, in its own space: nothing is covered,
 * headers are untouched and the tab bar moves up. While the banner shows, it
 * holds the bottom safe area and the content gets a bottom inset of zero.
 *
 * Used around the root navigator, and again inside each screen presented as a
 * modal sheet, which covers the root one. The tree keeps its shape when the banner
 * appears or goes: the content is never mounted again.
 */
export function SigningExpiryFrame({ children }: PropsWithChildren) {
  const { applies, expiry, bannerVisible, dismiss } = useSigningExpiry();
  const windowInsets = useWindowInsets();
  const { colors, spacing, minTouchSize } = useTheme();
  if (!applies) return <>{children}</>;
  const shown = bannerVisible && expiry !== null;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <WindowInsetsContext.Provider value={windowInsets}>
        <SafeAreaInsetsContext.Provider
          value={shown ? { ...windowInsets, bottom: 0 } : windowInsets}
        >
          <View style={{ flex: 1 }}>{children}</View>
        </SafeAreaInsetsContext.Provider>
      </WindowInsetsContext.Provider>
      {shown ? (
        <View
          testID="signing-expiry-banner"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            backgroundColor: colors.surfaceMuted,
            borderTopColor: colors.border,
            borderTopWidth: StyleSheet.hairlineWidth,
            paddingTop: spacing.xs,
            paddingBottom: windowInsets.bottom + spacing.xs,
            paddingLeft: windowInsets.left + spacing.lg,
            paddingRight: windowInsets.right + spacing.sm,
          }}
        >
          <Icon name="warning" size="md" color="warning" />
          <View accessibilityRole="alert" style={{ flex: 1 }}>
            <Text variant="caption" color="warning">
              {format(t.signingExpiry.bannerMessage, { when: formatExactMoment(expiry) })}
            </Text>
          </View>
          <Pressable
            onPress={dismiss}
            accessibilityRole="button"
            accessibilityLabel={t.signingExpiry.dismiss}
            style={{
              width: minTouchSize,
              height: minTouchSize,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="close" size="sm" color="textMuted" />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
