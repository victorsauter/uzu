import { useRef, useState } from 'react';
import { Alert, Platform, Share, View } from 'react-native';

import {
  useCalendarFeed,
  useDisableCalendarFeed,
  useEnableCalendarFeed,
  useResetCalendarFeed,
} from '@/api/calendarFeed';
import { errorMessage } from '@/api/errors';
import type { CalendarFeed } from '@/api/types';
import { Banner, Button, Card, ErrorState, LoadingState, Screen, Text } from '@/components';
import { googleCalendarAddUrl } from '@/lib/calendarFeed';
import { formatDate } from '@/lib/dates';
import { openExternal } from '@/lib/linking';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * « Calendrier »: subscribes the phone's calendar to the personal feed of the Agenda (ADR 0059).
 * The member never grants a calendar permission: the system (iOS, via the `webcal://` address) or
 * Google Calendar (via its « add by URL » page) does the subscribing. The feed address is a
 * secret: it only lives in the query cache, and goes to the system, the share sheet or Google
 * Calendar; it is never logged, put in a route or shown on screen.
 */
export default function CalendarSyncScreen() {
  const { spacing } = useTheme();
  const feed = useCalendarFeed();
  const enable = useEnableCalendarFeed();
  const reset = useResetCalendarFeed();
  const disable = useDisableCalendarFeed();
  const [error, setError] = useState<string | null>(null);
  const [openFailed, setOpenFailed] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  // State updates are asynchronous: the ref refuses a second press that comes before the re-render.
  const lock = useRef(false);

  const busy = working !== null || enable.isPending || reset.isPending || disable.isPending;
  const isApple = Platform.OS === 'ios';

  /** Runs one action at a time; a refusal becomes the message under the buttons. */
  async function run(kind: string, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setWorking(kind);
    setError(null);
    setOpenFailed(false);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      lock.current = false;
      setWorking(null);
    }
  }

  /** The feed with its addresses, turned on first when it is off (the call is idempotent). */
  async function ensureFeed(): Promise<CalendarFeed> {
    const current = feed.data;
    if (current?.enabled && current.url && current.webcalUrl) return current;
    return enable.mutateAsync();
  }

  async function openAddress(address: (feed: CalendarFeed) => string | null) {
    const ready = await ensureFeed();
    const target = address(ready);
    if (!target || !(await openExternal(target))) setOpenFailed(true);
  }

  const subscribeApple = () => run('apple', () => openAddress((f) => f.webcalUrl));
  const addGoogle = () =>
    run('google', () =>
      openAddress((f) => (f.webcalUrl ? googleCalendarAddUrl(f.webcalUrl) : null)),
    );
  const share = () =>
    run('share', async () => {
      const ready = await ensureFeed();
      if (!ready.url) {
        setOpenFailed(true);
        return;
      }
      try {
        await Share.share({ message: ready.url });
      } catch {
        // Not `errorMessage`: this is not an API failure, and nothing about the address goes in it.
        setError(t.calendarSync.shareFailed);
      }
    });

  function confirmReset() {
    Alert.alert(t.calendarSync.resetConfirmTitle, t.calendarSync.resetConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.calendarSync.resetConfirm,
        style: 'destructive',
        onPress: () => void run('reset', async () => void (await reset.mutateAsync())),
      },
    ]);
  }

  function confirmStop() {
    Alert.alert(t.calendarSync.stopConfirmTitle, t.calendarSync.stopConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.calendarSync.stopConfirm,
        style: 'destructive',
        onPress: () => void run('stop', async () => void (await disable.mutateAsync())),
      },
    ]);
  }

  if (feed.isPending) {
    return (
      <Screen scroll={false} edges={['left', 'right', 'bottom']}>
        <LoadingState />
      </Screen>
    );
  }
  if (feed.isError) {
    return (
      <Screen scroll={false} edges={['left', 'right', 'bottom']}>
        <ErrorState error={feed.error} onRetry={() => void feed.refetch()} />
      </Screen>
    );
  }

  const enabled = feed.data.enabled;
  const googleButton = (variant: 'primary' | 'secondary') => (
    <Button
      label={t.calendarSync.addGoogle}
      accessibilityHint={t.calendarSync.addGoogleHint}
      variant={variant}
      disabled={busy}
      loading={working === 'google'}
      onPress={() => void addGoogle()}
    />
  );

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Text>{t.calendarSync.intro}</Text>
      <Card>
        {t.calendarSync.points.map((point) => (
          <View key={point} style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Text>•</Text>
            <Text style={{ flex: 1 }}>{point}</Text>
          </View>
        ))}
      </Card>

      {isApple ? (
        <Button
          label={t.calendarSync.subscribeApple}
          accessibilityHint={t.calendarSync.subscribeAppleHint}
          disabled={busy}
          loading={working === 'apple'}
          onPress={() => void subscribeApple()}
        />
      ) : (
        googleButton('primary')
      )}
      {isApple ? googleButton('secondary') : null}
      <Button
        label={t.calendarSync.share}
        accessibilityHint={t.calendarSync.shareHint}
        variant="secondary"
        disabled={busy}
        loading={working === 'share'}
        onPress={() => void share()}
      />

      {openFailed ? (
        <Banner
          message={t.calendarSync.openFailed}
          action={{ label: t.calendarSync.share, onPress: () => void share() }}
        />
      ) : null}
      {error ? (
        <View accessibilityLiveRegion="polite">
          <Text color="danger">{error}</Text>
        </View>
      ) : null}

      <Card>
        <Text variant="subheading">{t.calendarSync.privacyTitle}</Text>
        <Text color="textMuted">{t.calendarSync.privacyNote}</Text>
      </Card>

      {enabled ? (
        <View style={{ gap: spacing.md }}>
          {feed.data.createdAt ? (
            <Text color="textMuted">
              {format(t.calendarSync.enabledSince, { date: formatDate(feed.data.createdAt) })}
            </Text>
          ) : null}
          <Button
            label={t.calendarSync.reset}
            accessibilityHint={t.calendarSync.resetHint}
            variant="secondary"
            disabled={busy}
            loading={working === 'reset'}
            onPress={confirmReset}
          />
          <Button
            label={t.calendarSync.stop}
            accessibilityHint={t.calendarSync.stopHint}
            variant="danger"
            disabled={busy}
            loading={working === 'stop'}
            onPress={confirmStop}
          />
        </View>
      ) : null}
    </Screen>
  );
}
