import { Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Platform, View } from 'react-native';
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
  DetailTopBar,
  ErrorState,
  FactGrid,
  Icon,
  InlineLoading,
  isTopBarCompact,
  isWalkFull,
  ListGroup,
  ListRow,
  ParticipantsCard,
  PressableScale,
  Screen,
  SectionHeader,
  SkeletonList,
  sizesLabel,
  StickerBadge,
  Text,
  ThreadEntryCard,
  useWalkRegistration,
  PinMarker,
  StyledMapView,
  walkStyle,
  type ActionMenuAction,
  type DetailTopBarVariant,
  type WalkRegistration,
} from '@/components';
import { isDefinitiveError } from '@/components/ErrorState';
import { hasLegalCategoryDog } from '@/lib/care';
import {
  formatDuration,
  formatMeetingDay,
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
 * The screen and its navigation layer (charter 5.1, 6.2; mock-ups « Balade »): the round « Retour »
 * and, when the walk has actions for me, the « … » menu floating over the map, then, once the map
 * is scrolled away, the compact bar with the walk's title (`DetailTopBar`). The navigation header is
 * off: the map takes its place, under the status bar.
 */
function WalkFrame({
  menu,
  title = '',
  compact = false,
  back = true,
  children,
}: {
  menu?: (variant: DetailTopBarVariant) => ReactNode;
  /** The title of the compact bar. */
  title?: string;
  /** The map is scrolled away: the compact bar replaces the round buttons. */
  compact?: boolean;
  /** `false` where the screen already offers its own « Retour » (a walk that cannot be found). */
  back?: boolean;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const router = useGuardedRouter();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      {children}
      <DetailTopBar
        compact={compact}
        title={title}
        backLabel={t.walk.backA11y}
        onBack={back ? () => router.back() : undefined}
        menu={menu}
      />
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

/**
 * A person or an organisation behind the walk (mock-ups « Balade »): a plain row of 44 on the
 * sheet, not a card: the avatar (44), the caption above (« Organisée par ») and the name under it
 * (16/22/600), a chevron when it opens a page.
 */
function OrganizerRow({
  caption,
  name,
  avatar,
  accessibilityLabel,
  onPress,
  testID,
}: {
  caption: string;
  name: string;
  avatar?: ReactNode;
  accessibilityLabel?: string;
  onPress?: () => void;
  testID?: string;
}) {
  const { spacing, controlHeights, detailMap } = useTheme();
  const content = (
    <>
      {avatar}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="caption" color="textMuted">
          {caption}
        </Text>
        <Text numberOfLines={1} style={detailMap.organizerName}>
          {name}
        </Text>
      </View>
      {onPress ? <Icon name="chevron" size="md" color="textMuted" /> : null}
    </>
  );
  const row = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: controlHeights.md,
  } as const;
  if (!onPress) {
    return (
      <View testID={testID} style={row}>
        {content}
      </View>
    );
  }
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={row}
    >
      {content}
    </PressableScale>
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
  const { spacing, detailMap, detailTopBar } = useTheme();
  const insets = useSafeAreaInsets();
  const accept = useAcceptRegistration(walk.id);
  const decline = useDeclineRegistration(walk.id);
  const cancelWalk = useCancelWalk(walk.id);
  const stopSeries = useStopSeries(walk.id);
  const [organizerError, setOrganizerError] = useState<string | null>(null);
  // The map is scrolled away: the compact bar with the title takes the round buttons' place.
  const [compact, setCompact] = useState(false);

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

  // The sheet rises over the bottom of the map (`DetailScreen` `sheet`, charter 3.4, 6.2).
  const map = (
    <View style={{ height: detailMap.height }}>
      <StyledMapView
        testID="walk-map"
        style={{ flex: 1 }}
        initialRegion={regionAround(walk.location, 0.01)}
        // Android: the Google logo sits at the bottom left of the map, under the sheet. Pad the map so
        // it shows whole above the sheet, and above the sticker of a weekly walk. iOS keeps Apple's
        // mark as it is.
        mapPadding={
          Platform.OS === 'android'
            ? {
                top: 0,
                left: 0,
                right: 0,
                bottom: detailMap.overlap + (walk.repeatsWeekly ? detailMap.stickerClearance : 0),
              }
            : undefined
        }
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
      >
        <PinMarker
          kind={walkStyle(walk.isProfessional)}
          pinTestID="walk-pin"
          coordinate={walk.location}
          title={walk.locationLabel}
        />
      </StyledMapView>
    </View>
  );

  const banners = [
    cancelled ? <Banner key="cancelled" message={t.walk.cancelledBanner} /> : null,
    !cancelled && timing === 'past' ? <Banner key="past" message={t.walk.pastBanner} /> : null,
    !cancelled && timing === 'started' ? (
      <Banner key="started" message={t.walk.startedBanner} />
    ) : null,
    walk.hasBlockedParticipant ? (
      <Banner key="blocked" tone="warning" message={t.walk.blockedWarning} />
    ) : null,
    !partial && hasLegalCategoryDog(walk.participants.map((participant) => participant.dog)) ? (
      <Banner key="legal" tone="warning" message={t.walk.legalBanner} />
    ) : null,
  ].filter(Boolean);
  const badges = [
    walk.isProfessional ? <Badge key="pro" tone="pro" label={t.walk.professional} /> : null,
    walk.access === 'Approval' ? (
      <Badge key="approval" tone="info" label={t.walk.approval} />
    ) : null,
    full ? <Badge key="full" tone="danger" label={t.walk.full} /> : null,
    walk.hasBlockedParticipant ? (
      <Badge
        key="blocked"
        tone="warning"
        icon="warning"
        label={t.walk.blockedParticipant}
        accessibilityLabel={t.walk.blockedParticipantA11y}
      />
    ) : null,
  ].filter(Boolean);

  // The top of the sheet (mock-ups « Balade »): title and date line 4 apart, then the organiser row,
  // 12 below; the « Chaque semaine » sticker sits on the sheet's edge (`sheetEdge`).
  const header = (
    <View>
      {banners.length > 0 ? (
        <View style={{ gap: spacing.sm, marginBottom: spacing.md }}>{banners}</View>
      ) : null}
      {badges.length > 0 ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: spacing.xs,
            marginBottom: spacing.sm,
          }}
        >
          {badges}
        </View>
      ) : null}
      <View style={{ gap: spacing.xs }}>
        <Text
          variant="title"
          accessibilityRole="header"
          style={{ lineHeight: detailMap.titleLineHeight }}
        >
          {walk.title}
        </Text>
        <Text variant="detail" color="textMuted">
          {`${formatWalkStart(walk.startsAt)} · ${formatDuration(walk.durationMinutes)}`}
        </Text>
      </View>
      <View style={{ marginTop: spacing.md, gap: spacing.md }}>
        {walk.organizer ? (
          <OrganizerRow
            testID="walk-organizer"
            caption={t.walk.organizer}
            name={walk.organizer.displayName}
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
          <OrganizerRow
            testID="walk-organizer"
            caption={t.walk.organizer}
            name={t.walk.organizerDeleted}
            avatar={<Avatar name="" size="md" decorative />}
          />
        )}
        {walk.organization ? (
          <OrganizerRow
            caption={t.walk.organizationOf}
            name={walk.organization.name}
            avatar={<Avatar name="" placeholderIcon="building" size="md" decorative />}
            accessibilityLabel={format(t.walk.organizationA11y, { name: walk.organization.name })}
            onPress={() => openOrganization(walk.organization!.id)}
          />
        ) : null}
      </View>
    </View>
  );

  return (
    <WalkFrame
      title={walk.title}
      compact={compact}
      menu={
        menuActions.length > 0
          ? (variant) => (
              <ActionMenu
                testID="walk-menu"
                variant={variant}
                label={t.walk.moreA11y}
                actions={menuActions}
                onAction={onMenuAction}
              />
            )
          : undefined
      }
    >
      <DetailScreen
        testID="walk-detail"
        media={map}
        sheet
        sheetEdge={
          walk.repeatsWeekly ? <StickerBadge icon="repeat" label={t.walk.weekly} /> : undefined
        }
        header={header}
        actionBar={registration?.actionBar}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onScrollOffset={(offset) =>
          setCompact(isTopBarCompact(offset, detailMap.height, detailTopBar.height, insets.top))
        }
      >
        <View style={{ marginTop: spacing.md }}>
          {/* The only coat block of the screen: where and when to meet. */}
          <CoatBlock
            coat="warmBlack"
            layout="split"
            kicker={t.walk.meetingPointKicker}
            title={formatMeetingDay(walk.startsAt)}
            titleEnd={formatTime(walk.startsAt)}
            text={walk.locationLabel}
            button={{
              label: t.walk.directions,
              icon: 'navigate',
              onPress: () => void openInMaps(walk),
            }}
          />
        </View>

        {/* The number of dogs is the figure of the participants section, further down. */}
        <View style={{ marginTop: spacing.md }}>
          <FactGrid
            testID="walk-facts"
            variant="tile"
            facts={[
              { label: t.walk.factSizes, value: sizesLabel(walk.allowedSizes) },
              { label: t.walk.leash, value: t.walk.leashFact[walk.leashRule] },
              { label: t.walk.access, value: enumLabel('WalkAccess', walk.access) },
              { label: t.walk.duration, value: formatDuration(walk.durationMinutes) },
            ]}
          />
        </View>

        {partial ? (
          <InlineLoading />
        ) : (
          <>
            {/* Not in the original mock-up: placed by the owner's extra mock-up (#81). */}
            <SectionHeader title={t.walk.description} compact />
            <Text>{walk.description || t.walk.noDescription}</Text>
            <SectionHeader title={t.walk.rules} compact />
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
                mine={registration?.mine}
                onCancel={registration?.cancel}
                cancellingId={registration?.cancellingId}
                footer={registration?.registeredLine}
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

            {/* Closes the page (owner's extra mock-up, #81): a quiet sentence until my dog is in, then
                the card « Ouvrir la discussion ». */}
            <SectionHeader title={t.thread.title} compact />
            {canUseThread(walk) ? (
              <ThreadEntryCard
                testID="thread-entry"
                onPress={() =>
                  router.push({ pathname: '/walks/[id]/messages', params: { id: walk.id } })
                }
              />
            ) : (
              <Text variant="detail" color="textMuted" testID="thread-hidden-reason">
                {t.thread.hiddenReason}
              </Text>
            )}

            {canShareSouvenirFromWalk(walk) ? (
              <>
                <SectionHeader title={t.souvenir.sectionTitle} compact />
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
      {registration?.menu}
    </WalkFrame>
  );
}
