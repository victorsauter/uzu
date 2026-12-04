import { Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useGuardedRouter } from '@/lib/navigation';
import { ApiError, errorMessage } from '@/api/errors';
import type { Participant, WalkDetail } from '@/api/types';
import {
  useAcceptRegistration,
  useCancelWalk,
  useDeclineRegistration,
  useStopSeries,
  useWalk,
} from '@/api/walks';
import { useSession } from '@/auth';
import {
  ActionMenu,
  Avatar,
  Badge,
  Banner,
  CoatBlock,
  DetailScreen,
  ErrorState,
  IconButton,
  InlineLoading,
  isWalkFull,
  ListGroup,
  ListRow,
  ParticipantsCard,
  Screen,
  SectionHeader,
  SkeletonList,
  sizesLabel,
  StickerBadge,
  Text,
  useWalkRegistration,
  WalkPin,
  type ActionMenuAction,
  type WalkRegistration,
} from '@/components';
import { isDefinitiveError } from '@/components/ErrorState';
import { hasLegalCategoryDog } from '@/lib/care';
import {
  formatDuration,
  formatShortDay,
  formatTime,
  formatWalkStart,
  walkTiming,
} from '@/lib/dates';
import { regionAround } from '@/lib/geo';
import { openMapsAt } from '@/lib/linking';
import { reportHref } from '@/lib/report';
import { canShareSouvenirFromWalk } from '@/lib/souvenirs';
import { canUseThread } from '@/lib/thread';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/** Opens the meeting point in the device's maps app, or says it could not. */
async function openInMaps(walk: WalkDetail) {
  if (!(await openMapsAt(walk.location, walk.locationLabel))) {
    Alert.alert(t.walk.openInMapsFailed);
  }
}

/**
 * The screen and the round buttons floating over its top (charter 6.2): « Retour » at the left and,
 * when the walk has actions for me, the « … » menu at the right. The navigation header is off: the
 * map takes its place, under the status bar.
 */
function WalkFrame({
  menu,
  back = true,
  children,
}: {
  menu?: ReactNode;
  /** `false` where the screen already offers its own « Retour » (a walk that cannot be found). */
  back?: boolean;
  children: ReactNode;
}) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useGuardedRouter();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      {children}
      <View
        testID="walk-floating-bar"
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: insets.top + spacing.sm,
          left: spacing.lg,
          right: spacing.lg,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        {back ? (
          <IconButton
            icon="back"
            variant="material"
            accessibilityLabel={t.walk.backA11y}
            onPress={() => router.back()}
          />
        ) : (
          <View />
        )}
        {menu}
      </View>
    </View>
  );
}

/** What loading and error states keep clear at the top: the floating buttons. */
function useTopClearance() {
  const { spacing, touchTarget } = useTheme();
  return useSafeAreaInsets().top + touchTarget + spacing.lg;
}

/** Everything about a walk, registration of my dogs, and the organizer's tools. */
export default function WalkDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Opened from a list: the header shows at once, the rest waits for the detail (`partial`).
  const walk = useWalk(id, { fromLists: true });
  // Pulled by the person only: background refetches do not show the spinner.
  const [refreshing, setRefreshing] = useState(false);
  const clearance = useTopClearance();

  if (walk.isPending) {
    return (
      <WalkFrame>
        <Screen
          scroll={false}
          edges={['left', 'right', 'bottom']}
          contentStyle={{ paddingTop: clearance }}
        >
          <SkeletonList shape="detail" count={1} testID="walk-skeleton" />
        </Screen>
      </WalkFrame>
    );
  }
  if (walk.isError) {
    return (
      <WalkFrame back={!isDefinitiveError(walk.error)}>
        <Screen
          scroll={false}
          edges={['left', 'right', 'bottom']}
          contentStyle={{ paddingTop: clearance }}
        >
          <ErrorState
            error={walk.error}
            notFoundTitle={t.walk.notFoundTitle}
            onRetry={() => walk.refetch()}
          />
        </Screen>
      </WalkFrame>
    );
  }
  const refresh = {
    refreshing,
    // A request accepted, a new participant or a change by the organizer
    // happen elsewhere: pulling the page shows them.
    onRefresh: async () => {
      setRefreshing(true);
      try {
        await walk.refetch();
      } finally {
        setRefreshing(false);
      }
    },
  };
  return walk.isPlaceholderData ? (
    <WalkDetailContent walk={walk.data} partial registration={null} {...refresh} />
  ) : (
    <FullWalk walk={walk.data} {...refresh} />
  );
}

interface RefreshProps {
  refreshing: boolean;
  onRefresh: () => void;
}

/** The walk as the detail knows it: the registration (the docked bar) is read only here. */
function FullWalk({ walk, ...refresh }: { walk: WalkDetail } & RefreshProps) {
  const router = useGuardedRouter();
  const timing = walkTiming(walk);
  const open = walk.status !== 'Cancelled' && timing === 'upcoming';
  const registration = useWalkRegistration({
    walk,
    open,
    onAddDog: () => router.push('/dogs/new'),
    onOpenCarerProfile: () => router.push('/carer-profile'),
    onOpenOrganization: (organizationId) =>
      router.push({ pathname: '/organizations/[id]', params: { id: organizationId } }),
  });
  return <WalkDetailContent walk={walk} partial={false} registration={registration} {...refresh} />;
}

/** A fact of the walk: a quiet cell with its label (`caption`) and its value (`label`). */
function Fact({ label, value }: { label: string; value: string }) {
  const { colors, radii, spacing } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label} : ${value}`}
      style={{
        flexGrow: 1,
        flexBasis: '45%',
        backgroundColor: colors.surface,
        borderRadius: radii.md,
        padding: spacing.md,
      }}
    >
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      <Text variant="label">{value}</Text>
    </View>
  );
}

/**
 * `partial`: the walk is only what a list knew (`isPlaceholderData`): title, day, place, places
 * taken, sizes, leash, access and organiser. The description, the discussion, the participants and
 * every action (register, edit, cancel, report…) wait for the detail: a spinner stands in for them.
 */
function WalkDetailContent({
  walk,
  partial,
  registration,
  refreshing,
  onRefresh,
}: {
  walk: WalkDetail;
  partial: boolean;
  registration: WalkRegistration | null;
} & RefreshProps) {
  const router = useGuardedRouter();
  const { user } = useSession();
  const { colors, radii, spacing, dark, detailMap } = useTheme();
  const accept = useAcceptRegistration(walk.id);
  const decline = useDeclineRegistration(walk.id);
  const cancelWalk = useCancelWalk(walk.id);
  const stopSeries = useStopSeries(walk.id);
  const [organizerError, setOrganizerError] = useState<string | null>(null);

  const cancelled = walk.status === 'Cancelled';
  const timing = walkTiming(walk);
  const open = !cancelled && timing === 'upcoming';
  const full = isWalkFull(walk);
  const organizer = walk.isOrganizer;

  const openDog = (dogId: string) => router.push({ pathname: '/dogs/[id]', params: { id: dogId } });
  const openUser = (userId: string) =>
    router.push({ pathname: '/users/[id]', params: { id: userId } });
  const openOrganization = (organizationId: string) =>
    router.push({ pathname: '/organizations/[id]', params: { id: organizationId } });

  const onError = (error: unknown) => setOrganizerError(errorMessage(error));
  // Accepting a request of someone who has left the organisation of a members-only walk.
  const onAcceptError = (error: unknown) =>
    setOrganizerError(
      error instanceof ApiError && error.code === 'walk.members_only'
        ? t.walk.acceptNotMember
        : errorMessage(error),
    );

  function confirmRemove(participant: Participant) {
    setOrganizerError(null);
    Alert.alert(
      format(t.walk.removeTitle, { dog: participant.dog.name }),
      format(t.walk.removeMessage, { owner: participant.owner.displayName }),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.walk.remove,
          style: 'destructive',
          onPress: () => decline.mutate(participant.registrationId, { onError }),
        },
      ],
    );
  }

  function confirmCancelWalk() {
    setOrganizerError(null);
    Alert.alert(t.walk.cancelWalkTitle, t.walk.cancelWalkMessage, [
      { text: t.walk.keep, style: 'cancel' },
      {
        text: t.walk.cancelWalkConfirm,
        style: 'destructive',
        onPress: () => cancelWalk.mutate(undefined, { onError }),
      },
    ]);
  }

  function confirmStopSeries() {
    setOrganizerError(null);
    Alert.alert(t.walk.stopSeriesTitle, t.walk.stopSeriesMessage, [
      { text: t.walk.keep, style: 'cancel' },
      {
        text: t.walk.stopSeriesConfirm,
        style: 'destructive',
        onPress: () => stopSeries.mutate(undefined, { onError }),
      },
    ]);
  }

  // The secondary and destructive actions are in the « … » menu (charter 5.1, 6.2); they wait for
  // the detail, like the rest of the actions.
  const menuActions: ActionMenuAction[] = partial
    ? []
    : [
        ...(organizer && open ? [{ id: 'edit', label: t.walk.editWalk }] : []),
        ...(organizer && walk.repeatsWeekly
          ? [{ id: 'stopSeries', label: t.walk.stopSeries, destructive: true }]
          : []),
        ...(organizer && open
          ? [{ id: 'cancel', label: t.walk.cancelWalk, destructive: true }]
          : []),
        ...(!organizer ? [{ id: 'report', label: t.report.action }] : []),
      ];
  function onMenuAction(action: string) {
    if (action === 'edit') {
      router.push({ pathname: '/walks/[id]/edit', params: { id: walk.id } });
    } else if (action === 'stopSeries') confirmStopSeries();
    else if (action === 'cancel') confirmCancelWalk();
    else if (action === 'report') router.push(reportHref('walk', walk.id, walk.title));
  }

  const map = (
    <>
      <View style={{ height: detailMap.height }}>
        <MapView
          testID="walk-map"
          userInterfaceStyle={dark ? 'dark' : 'light'}
          style={{ flex: 1 }}
          initialRegion={regionAround(walk.location, 0.01)}
          scrollEnabled={false}
          zoomEnabled={false}
          rotateEnabled={false}
          pitchEnabled={false}
          toolbarEnabled={false}
        >
          <Marker coordinate={walk.location} title={walk.locationLabel}>
            <WalkPin professional={walk.isProfessional} />
          </Marker>
        </MapView>
      </View>
      {/* The sheet rising over the map: its top corners (charter 3.4, 6.2). */}
      <View
        testID="walk-sheet-top"
        style={{
          height: radii.xl,
          marginTop: -radii.xl,
          backgroundColor: colors.background,
          borderTopLeftRadius: radii.xl,
          borderTopRightRadius: radii.xl,
        }}
      />
    </>
  );

  const header = (
    <View style={{ gap: spacing.sm }}>
      {cancelled ? <Banner message={t.walk.cancelledBanner} /> : null}
      {!cancelled && timing === 'past' ? <Banner message={t.walk.pastBanner} /> : null}
      {!cancelled && timing === 'started' ? <Banner message={t.walk.startedBanner} /> : null}
      {walk.hasBlockedParticipant ? (
        <Banner tone="warning" message={t.walk.blockedWarning} />
      ) : null}
      {!partial && hasLegalCategoryDog(walk.participants.map((participant) => participant.dog)) ? (
        <Banner tone="warning" message={t.walk.legalBanner} />
      ) : null}

      {walk.repeatsWeekly ? <StickerBadge icon="repeat" label={t.walk.weekly} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {walk.isProfessional ? <Badge tone="pro" label={t.walk.professional} /> : null}
        {walk.access === 'Approval' ? <Badge tone="info" label={t.walk.approval} /> : null}
        {full ? <Badge tone="danger" label={t.walk.full} /> : null}
        {walk.hasBlockedParticipant ? (
          <Badge
            tone="warning"
            icon="warning"
            label={t.walk.blockedParticipant}
            accessibilityLabel={t.walk.blockedParticipantA11y}
          />
        ) : null}
      </View>
      <Text variant="title" accessibilityRole="header">
        {walk.title}
      </Text>
      <Text color="textMuted">
        {`${formatWalkStart(walk.startsAt)} · ${formatDuration(walk.durationMinutes)}`}
      </Text>
      <ListGroup>
        {walk.organizer ? (
          <ListRow
            title={walk.organizer.displayName}
            subtitle={t.walk.organizer}
            avatar={
              <Avatar
                name={walk.organizer.displayName}
                photo={walk.organizer}
                size="md"
                decorative
              />
            }
            accessibilityLabel={format(t.walk.organizerA11y, { name: walk.organizer.displayName })}
            onPress={() => openUser(walk.organizer!.id)}
          />
        ) : (
          <ListRow
            title={t.walk.organizerDeleted}
            subtitle={t.walk.organizer}
            avatar={<Avatar name="" size="md" decorative />}
          />
        )}
        {walk.organization ? (
          <ListRow
            title={walk.organization.name}
            subtitle={t.walk.organizationOf}
            accessibilityLabel={format(t.walk.organizationA11y, { name: walk.organization.name })}
            onPress={() => openOrganization(walk.organization!.id)}
          />
        ) : null}
      </ListGroup>
    </View>
  );

  return (
    <WalkFrame
      menu={
        menuActions.length > 0 ? (
          <ActionMenu
            testID="walk-menu"
            variant="material"
            label={t.walk.moreA11y}
            actions={menuActions}
            onAction={onMenuAction}
          />
        ) : undefined
      }
    >
      <DetailScreen
        testID="walk-detail"
        media={map}
        header={header}
        actionBar={registration?.actionBar}
        refreshing={refreshing}
        onRefresh={onRefresh}
      >
        <View style={{ marginTop: spacing.lg }}>
          {/* The only coat block of the screen: where and when to meet. */}
          <CoatBlock
            coat="warmBlack"
            kicker={t.walk.meetingPointKicker}
            title={`${formatShortDay(walk.startsAt)} · ${formatTime(walk.startsAt)}`}
            text={walk.locationLabel}
            button={{ label: t.walk.directions, onPress: () => void openInMaps(walk) }}
          />
        </View>

        {/* The number of dogs is the figure of the participants section, further down. */}
        <View
          testID="walk-facts"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md }}
        >
          <Fact label={t.walk.factSizes} value={sizesLabel(walk.allowedSizes)} />
          <Fact label={t.walk.leash} value={enumLabel('LeashRule', walk.leashRule)} />
          <Fact label={t.walk.access} value={enumLabel('WalkAccess', walk.access)} />
          <Fact label={t.walk.duration} value={formatDuration(walk.durationMinutes)} />
        </View>

        {partial ? (
          <InlineLoading />
        ) : (
          <>
            <SectionHeader title={t.walk.description} />
            <Text>{walk.description || t.walk.noDescription}</Text>
            <SectionHeader title={t.walk.rules} />
            <Text>{walk.rules || t.walk.noRules}</Text>

            <View style={{ marginTop: spacing.xl }}>
              <ParticipantsCard
                walk={walk}
                currentUserId={user?.id}
                organizer={organizer}
                open={open}
                onOpenDog={openDog}
                onOpenUser={openUser}
                onRemove={confirmRemove}
                onAccept={(registrationId) => {
                  setOrganizerError(null);
                  accept.mutate(registrationId, { onError: onAcceptError });
                }}
                onDecline={(registrationId) => {
                  setOrganizerError(null);
                  decline.mutate(registrationId, { onError });
                }}
                acceptingId={accept.isPending ? accept.variables : undefined}
                decliningId={decline.isPending ? decline.variables : undefined}
              />
            </View>

            {organizerError ? (
              <Text
                color="danger"
                accessibilityLiveRegion="polite"
                style={{ marginTop: spacing.md }}
              >
                {organizerError}
              </Text>
            ) : null}

            {registration?.section ? (
              <View style={{ marginTop: spacing.xl }}>{registration.section}</View>
            ) : null}

            <SectionHeader title={t.thread.title} />
            {canUseThread(walk) ? (
              <ListGroup>
                <ListRow
                  icon="comment"
                  title={t.thread.open}
                  subtitle={t.thread.entryHint}
                  accessibilityLabel={t.thread.open}
                  onPress={() =>
                    router.push({ pathname: '/walks/[id]/messages', params: { id: walk.id } })
                  }
                />
              </ListGroup>
            ) : (
              <Text color="textMuted">{t.thread.hiddenReason}</Text>
            )}

            {canShareSouvenirFromWalk(walk) ? (
              <>
                <SectionHeader title={t.souvenir.sectionTitle} />
                <ListGroup>
                  <ListRow
                    icon="photo"
                    title={t.souvenir.shareFromWalk}
                    subtitle={t.souvenir.shareFromWalkHint}
                    accessibilityLabel={t.souvenir.shareFromWalk}
                    onPress={() =>
                      router.push({ pathname: '/souvenirs/new', params: { walkId: walk.id } })
                    }
                  />
                </ListGroup>
              </>
            ) : null}
          </>
        )}
      </DetailScreen>
    </WalkFrame>
  );
}
