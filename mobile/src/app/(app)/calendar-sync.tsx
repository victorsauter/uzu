import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Share, View } from 'react-native';

import {
  useCalendarFeed,
  useDisableCalendarFeed,
  useEnableCalendarFeed,
  useResetCalendarFeed,
} from '@/api/calendarFeed';
import { errorMessage } from '@/api/errors';
import type { CalendarFeed } from '@/api/types';
import { Banner, Card, ListGroup, ListRow, SettingsScreen, SkeletonList, Text } from '@/components';
import { googleCalendarAddUrl } from '@/lib/calendarFeed';
import { formatDate } from '@/lib/dates';
import { openExternal } from '@/lib/linking';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

/** One action of the screen: a row of 56 (charter 4.8), a spinner at its end while it runs. */
function ActionRow({
  title,
  hint,
  running,
  disabled,
  onPress,
}: {
  title: string;
  hint: string;
  running: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <ListRow
      title={title}
      accessibilityLabel={title}
      accessibilityHint={hint}
      trailing={
        running ? (
          <View accessibilityState={{ busy: true }}>
            <ActivityIndicator color={colors.textMuted} />
          </View>
        ) : undefined
      }
      chevron={!running}
      disabled={disabled}
      onPress={onPress}
    />
  );
}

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

  const busy = working !== null;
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

  const status = feed.isPending ? 'loading' : feed.isError ? 'error' : 'ready';
  const enabled = feed.data?.enabled ?? false;

  const googleRow = (
    <ActionRow
      key="google"
      title={t.calendarSync.addGoogle}
      hint={t.calendarSync.addGoogleHint}
      running={working === 'google'}
      disabled={busy}
      onPress={() => void addGoogle()}
    />
  );

  return (
    <SettingsScreen
      status={status}
      loading={<SkeletonList shape="listItem" />}
      error={{ error: feed.error, onRetry: () => void feed.refetch() }}
      destructive={
        enabled
          ? {
              label: t.calendarSync.stop,
              accessibilityLabel: t.calendarSync.stop,
              accessibilityHint: t.calendarSync.stopHint,
              onPress: confirmStop,
            }
          : undefined
      }
    >
      <Text>{t.calendarSync.intro}</Text>
      <Card style={{ marginTop: spacing.lg }}>
        {t.calendarSync.points.map((point) => (
          <View key={point} style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Text>•</Text>
            <Text style={{ flex: 1 }}>{point}</Text>
          </View>
        ))}
      </Card>

      <ListGroup style={{ marginTop: spacing.xl }}>
        {isApple ? (
          <ActionRow
            title={t.calendarSync.subscribeApple}
            hint={t.calendarSync.subscribeAppleHint}
            running={working === 'apple'}
            disabled={busy}
            onPress={() => void subscribeApple()}
          />
        ) : (
          googleRow
        )}
        {isApple ? googleRow : null}
        <ActionRow
          title={t.calendarSync.share}
          hint={t.calendarSync.shareHint}
          running={working === 'share'}
          disabled={busy}
          onPress={() => void share()}
        />
      </ListGroup>

      {openFailed ? (
        <View style={{ marginTop: spacing.lg }}>
          <Banner
            message={t.calendarSync.openFailed}
            action={{ label: t.calendarSync.share, onPress: () => void share() }}
          />
        </View>
      ) : null}
      {error ? (
        <View accessibilityLiveRegion="polite" style={{ marginTop: spacing.lg }}>
          <Text color="danger">{error}</Text>
        </View>
      ) : null}

      <Card style={{ marginTop: spacing.xl }}>
        <Text variant="subheading">{t.calendarSync.privacyTitle}</Text>
        <Text color="textMuted">{t.calendarSync.privacyNote}</Text>
      </Card>

      {enabled && feed.data ? (
        <View style={{ marginTop: spacing.xl, gap: spacing.md }}>
          {feed.data.createdAt ? (
            <Text color="textMuted">
              {format(t.calendarSync.enabledSince, { date: formatDate(feed.data.createdAt) })}
            </Text>
          ) : null}
          <ListGroup>
            <ActionRow
              title={t.calendarSync.reset}
              hint={t.calendarSync.resetHint}
              running={working === 'reset'}
              disabled={busy}
              onPress={confirmReset}
            />
          </ListGroup>
        </View>
      ) : null}
    </SettingsScreen>
  );
}
