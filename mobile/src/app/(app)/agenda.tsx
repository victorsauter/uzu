import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';

import { useCalendarFeed } from '@/api/calendarFeed';
import { useMyCareRequests, useMyCares } from '@/api/care';
import { useMyDogs } from '@/api/dogs';
import type { MyCareRole, MyWalksPeriod, MyWalksRole } from '@/api/enums';
import { useMyWalks } from '@/api/walks';
import {
  Banner,
  CareCard,
  ChoiceGroup,
  EmptyState,
  ErrorState,
  Icon,
  Screen,
  SkeletonList,
  Text,
  WalkCard,
} from '@/components';
import { agendaRows, buildAgenda, type AgendaEntry, type AgendaRow } from '@/lib/care';
import { dogsICanRequestCareFor } from '@/lib/dogMembers';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, t } from '@/strings';
import { useTheme } from '@/theme';

type Segment = 'all' | 'walks' | 'cares';

const segmentOptions: { value: Segment; label: string }[] = [
  { value: 'all', label: t.agenda.all },
  { value: 'walks', label: t.agenda.walks },
  { value: 'cares', label: t.agenda.cares },
];
const walkRoleOptions: { value: MyWalksRole; label: string }[] = [
  { value: 'Organizer', label: t.myWalks.organized },
  { value: 'Participant', label: t.myWalks.joined },
];
const careRoleOptions: { value: MyCareRole; label: string }[] = [
  { value: 'Owner', label: enumLabel('MyCareRole', 'Owner') },
  { value: 'Carer', label: enumLabel('MyCareRole', 'Carer') },
];
const whenOptions: { value: MyWalksPeriod; label: string }[] = [
  { value: 'Upcoming', label: t.myWalks.upcoming },
  { value: 'Past', label: t.myWalks.past },
];

/**
 * « Agenda », a screen pushed above the tabs (ADR 0058: the calendar button at the top right of
 * every tab opens it; it is no longer a tab): my walks, my cares and my open requests in one
 * dated list (« Tout »), or the walks (organised or joined) and the cares (my requests or the cares
 * I give) on their own; upcoming or past. The stack's header carries the title and the back button. The cares come from `GET /me/cares` (a long weekly series
 * leaves the upcoming requests after its first week, its next care does not); the requests only show
 * while they wait for a carer.
 */
export default function AgendaScreen() {
  const router = useGuardedRouter();
  const { colors, spacing, minTouchSize } = useTheme();
  const [segment, setSegment] = useState<Segment>('all');
  const [walkRole, setWalkRole] = useState<MyWalksRole>('Organizer');
  const [careRole, setCareRole] = useState<MyCareRole>('Owner');
  const [when, setWhen] = useState<MyWalksPeriod>('Upcoming');
  const [refreshing, setRefreshing] = useState(false);

  const all = segment === 'all';
  const walksOnly = segment === 'walks';
  const caresOnly = segment === 'cares';
  const organized = useMyWalks('Organizer', when, all || (walksOnly && walkRole === 'Organizer'));
  const joined = useMyWalks('Participant', when, all || (walksOnly && walkRole === 'Participant'));
  const ownerCares = useMyCares('Owner', when, all || (caresOnly && careRole === 'Owner'));
  const carerCares = useMyCares('Carer', when, all || (caresOnly && careRole === 'Carer'));
  const ownerRequests = useMyCareRequests(
    'Owner',
    when,
    all || (caresOnly && careRole === 'Owner'),
  );
  const carerRequests = useMyCareRequests(
    'Carer',
    when,
    all || (caresOnly && careRole === 'Carer'),
  );
  const calendarFeed = useCalendarFeed();
  const myDogs = useMyDogs();
  const canAskCare = dogsICanRequestCareFor(myDogs.data ?? []).length > 0;

  const queries = all
    ? [organized, joined, ownerCares, carerCares, ownerRequests, carerRequests]
    : walksOnly
      ? [walkRole === 'Organizer' ? organized : joined]
      : careRole === 'Owner'
        ? [ownerCares, ownerRequests]
        : [carerCares, carerRequests];
  const anyPending = queries.some((query) => query.isPending);
  const failures = queries.filter((query) => query.isError);
  // Nothing could be read: the error screen. Only a part: what was read, and a notice to retry.
  const failed = failures.length === queries.length ? failures[0] : undefined;
  const partlyFailed = failures.length > 0 && !failed;

  const entries: AgendaEntry[] = buildAgenda(
    {
      walks: [
        ...(all || (walksOnly && walkRole === 'Organizer') ? (organized.data ?? []) : []),
        ...(all || (walksOnly && walkRole === 'Participant') ? (joined.data ?? []) : []),
      ],
      cares: [
        ...(all || (caresOnly && careRole === 'Owner')
          ? [{ role: 'Owner' as const, items: ownerCares.data ?? [] }]
          : []),
        ...(all || (caresOnly && careRole === 'Carer')
          ? [{ role: 'Carer' as const, items: carerCares.data ?? [] }]
          : []),
      ],
      requests: [
        ...(all || (caresOnly && careRole === 'Owner')
          ? [{ role: 'Owner' as const, items: ownerRequests.data ?? [] }]
          : []),
        ...(all || (caresOnly && careRole === 'Carer')
          ? [{ role: 'Carer' as const, items: carerRequests.data ?? [] }]
          : []),
      ],
    },
    when,
  );
  const rows = agendaRows(entries);
  // Placeholders only while there is nothing at all to show: what was already read stays on screen.
  const loading = anyPending && rows.length === 0;

  async function refresh() {
    setRefreshing(true);
    try {
      await Promise.all(queries.map((query) => query.refetch()));
    } finally {
      setRefreshing(false);
    }
  }

  const askCare = () => router.push('/care-requests/new');

  function empty() {
    if (when === 'Past') {
      return walksOnly ? (
        <EmptyState
          icon="paw"
          title={t.myWalks.emptyPastTitle}
          message={t.myWalks.emptyPastMessage}
        />
      ) : (
        <EmptyState
          icon="calendar"
          title={t.agenda.emptyPastTitle}
          message={t.agenda.emptyPastMessage}
        />
      );
    }
    if (walksOnly) {
      return walkRole === 'Organizer' ? (
        <EmptyState
          icon="paw"
          title={t.myWalks.emptyOrganizedTitle}
          message={t.myWalks.emptyOrganizedMessage}
          action={{ label: t.myWalks.createWalk, onPress: () => router.push('/walks/new') }}
        />
      ) : (
        <EmptyState
          icon="map"
          title={t.myWalks.emptyJoinedTitle}
          message={t.myWalks.emptyJoinedMessage}
          action={{ label: t.myWalks.findWalk, onPress: () => router.navigate('/') }}
        />
      );
    }
    if (caresOnly) {
      return careRole === 'Owner' ? (
        <EmptyState
          icon="paw"
          title={t.agenda.emptyOwnerTitle}
          // Someone with no dog to entrust (no dog, or only dogs they look after) has nothing to ask for.
          message={
            myDogs.isSuccess && !canAskCare
              ? t.agenda.emptyOwnerNoDogMessage
              : t.agenda.emptyOwnerMessage
          }
          action={canAskCare ? { label: t.agenda.askCare, onPress: askCare } : undefined}
        />
      ) : (
        <EmptyState
          icon="feed"
          title={t.agenda.emptyCarerTitle}
          message={t.agenda.emptyCarerMessage}
          action={{ label: t.agenda.seeFeed, onPress: () => router.navigate('/feed') }}
        />
      );
    }
    return (
      <EmptyState
        icon="calendar"
        title={t.agenda.emptyAllTitle}
        message={t.agenda.emptyAllMessage}
        action={{ label: t.myWalks.findWalk, onPress: () => router.navigate('/') }}
        secondaryAction={canAskCare ? { label: t.agenda.askCare, onPress: askCare } : undefined}
      />
    );
  }

  function renderRow(row: AgendaRow) {
    if (row.type === 'day') {
      return (
        <Text variant="label" color="textMuted" accessibilityRole="header">
          {row.label}
        </Text>
      );
    }
    const { entry } = row;
    switch (entry.type) {
      case 'walk':
        return (
          <WalkCard
            walk={entry.walk}
            onPress={() => router.push({ pathname: '/walks/[id]', params: { id: entry.walk.id } })}
          />
        );
      case 'care':
        return (
          <CareCard
            care={entry.care}
            role={entry.role}
            onPress={() => router.push({ pathname: '/cares/[id]', params: { id: entry.care.id } })}
          />
        );
      case 'request':
        return (
          <CareCard
            request={entry.request}
            role={entry.role}
            onPress={() =>
              router.push({ pathname: '/care-requests/[id]', params: { id: entry.request.id } })
            }
          />
        );
    }
  }

  return (
    <Screen scroll={false} padded={false} edges={['left', 'right']}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm }}>
        {canAskCare ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.agenda.askCare}
            onPress={askCare}
            hitSlop={8}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              alignSelf: 'flex-end',
              gap: spacing.xs,
            }}
          >
            <Icon name="plus" size={18} color="primary" />
            <Text variant="label" color="primary">
              {t.agenda.askCare}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.agenda.addToCalendar}
          accessibilityHint={t.agenda.addToCalendarHint}
          onPress={() => router.push('/calendar-sync')}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            minHeight: minTouchSize,
          }}
        >
          <Icon name="calendar" size={20} color="primary" />
          <View style={{ flex: 1 }}>
            <Text variant="label" color="primary">
              {t.agenda.addToCalendar}
            </Text>
            {calendarFeed.data?.enabled ? (
              <Text variant="caption" color="textMuted">
                {t.agenda.calendarSynced}
              </Text>
            ) : null}
          </View>
          <Icon name="chevron" size={16} color="textMuted" />
        </Pressable>
        <ChoiceGroup
          accessibilityLabel={t.agenda.segment}
          options={segmentOptions}
          value={segment}
          onChange={setSegment}
        />
        {walksOnly ? (
          <ChoiceGroup
            accessibilityLabel={t.myWalks.role}
            options={walkRoleOptions}
            value={walkRole}
            onChange={setWalkRole}
          />
        ) : null}
        {caresOnly ? (
          <ChoiceGroup
            accessibilityLabel={t.agenda.careRole}
            options={careRoleOptions}
            value={careRole}
            onChange={setCareRole}
          />
        ) : null}
        <ChoiceGroup
          accessibilityLabel={t.myWalks.when}
          options={whenOptions}
          value={when}
          onChange={setWhen}
        />
        {partlyFailed && !loading ? (
          <Banner
            tone="warning"
            message={t.agenda.partialError}
            action={{ label: t.common.retry, onPress: () => void refresh() }}
          />
        ) : null}
      </View>
      {loading ? (
        <SkeletonList
          shape="card"
          count={4}
          testID="agenda-skeleton"
          style={{ padding: spacing.lg }}
        />
      ) : failed ? (
        <ErrorState error={failed.error} onRetry={() => void refresh()} />
      ) : (
        <FlatList
          style={{ flex: 1 }}
          data={rows}
          keyExtractor={(row) => row.key}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, flexGrow: 1 }}
          renderItem={({ item }) => renderRow(item)}
          ListEmptyComponent={empty()}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        />
      )}
    </Screen>
  );
}
