import { type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { REPORTS_LIMIT, useAdminReports } from '@/api/admin';
import { ADMIN_ORGANIZATIONS_LIMIT, useOrganizationsToHandle } from '@/api/adminOrganizations';
import { useMyDogs } from '@/api/dogs';
import { useFriendRequests } from '@/api/friends';
import { useMyOrganizations } from '@/api/organizations';
import { flattenPages } from '@/api/paging';
import { useCarerProfile, useMe, usePublicUser } from '@/api/profile';
import { useSession } from '@/auth';
import {
  AgendaButton,
  Banner,
  Button,
  CoatBlock,
  DogTile,
  ErrorState,
  type IconName,
  ListGroup,
  ListRow,
  Mascot,
  OrganizationCard,
  ProfileHeader,
  Screen,
  SectionHeader,
  SkeletonList,
  TagList,
  Text,
} from '@/components';
import { LayoutRow } from '@/discover/LayoutSetting';
import { openReportsSummary, organizationsToHandleSummary } from '@/lib/admin';
import { adminRoutes } from '@/lib/adminRoutes';
import { ownedDogsCount } from '@/lib/dogMembers';
import { limits } from '@/lib/forms';
import { useRefetchOnFocus } from '@/lib/hooks';
import { formatAverage } from '@/lib/reviews';
import { enumLabel, format, plural, t } from '@/strings';
import { useLargeText, useTheme } from '@/theme';

interface Entry {
  label: string;
  href: Href;
}

/** « Mes organisations »: the icon rows of the mock-up, like « Mon activité ». */
const organizationEntries: (Entry & { icon: IconName })[] = [
  { label: t.organization.find, href: '/organizations', icon: 'rowSearch' },
  { label: t.organization.create, href: '/organizations/new', icon: 'rowPlus' },
];

/** After « Affichage des balades » and « Ma zone », which come first and have their own rows. */
const settingsEntries: Entry[] = [
  { label: t.notifications.open, href: '/notifications' },
  { label: t.settings.blocked, href: '/blocked' },
  { label: t.settings.terms, href: '/terms' },
  { label: t.settings.privacy, href: '/privacy' },
];

/**
 * Entry points with a chevron, as the rows of one grouped list (charter 4.8). An array, not a
 * component: a `ListGroup` numbers its direct children, and each one is one row.
 */
function entryRows(entries: (Entry & { icon?: IconName })[], open: (href: Href) => void) {
  return entries.map((entry) => (
    <ListRow
      key={entry.label}
      title={entry.label}
      icon={entry.icon}
      iconColor="primary"
      onPress={() => open(entry.href)}
    />
  ));
}

/** The dogs two by two, the last one beside an empty cell; one per row at large text. */
function pairs<T>(items: readonly T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += size)
    rows.push(items.slice(index, index + size));
  return rows;
}

/**
 * « Signalements », in the section « Administration » (administrators only): the open reports are the
 * list the screen itself reads (`GET /admin/reports`, oldest first), counted here, so no request exists
 * just for the figure.
 */
function ReportsRow() {
  const router = useGuardedRouter();
  const open = useAdminReports('Open');
  useRefetchOnFocus(open.refetch);
  return (
    <ListRow
      size="lg"
      title={t.admin.entry}
      subtitle={open.data ? openReportsSummary(open.data.length, REPORTS_LIMIT) : undefined}
      onPress={() => router.push('/admin/reports')}
    />
  );
}

/** « Organisations », under it: what waits, counted on the two lists of « À traiter » in the same way. */
function OrganizationsRow() {
  const router = useGuardedRouter();
  const { organizations, changeRequests, counts } = useOrganizationsToHandle();
  useRefetchOnFocus(organizations.refetch);
  useRefetchOnFocus(changeRequests.refetch);
  return (
    <ListRow
      size="lg"
      title={t.adminOrganizations.entry}
      subtitle={counts && organizationsToHandleSummary(counts, ADMIN_ORGANIZATIONS_LIMIT)}
      onPress={() => router.push(adminRoutes.organizations)}
    />
  );
}

export default function ProfileScreen() {
  const { user, signOut } = useSession();
  const { colors, spacing, controlHeights, profileLayout } = useTheme();
  const stacked = useLargeText();
  const router = useGuardedRouter();
  const me = useMe();
  // My own public profile: the figures other members see (walks done, walk buddies).
  const publicMe = usePublicUser(user?.id ?? '');
  const carer = useCarerProfile();
  const friendRequests = useFriendRequests('Received');
  const dogs = useMyDogs();
  const organizations = useMyOrganizations();
  const [signingOut, setSigningOut] = useState(false);
  useRefetchOnFocus(organizations.refetch);
  useRefetchOnFocus(me.refetch);
  useRefetchOnFocus(publicMe.refetch);
  useRefetchOnFocus(carer.refetch);
  useRefetchOnFocus(friendRequests.refetch);
  const profile = me.data ?? user;
  const name = profile?.displayName ?? '';
  // « Refusée » memberships are requests that went nowhere: they are not « mine » any more.
  const receivedRequests = flattenPages(friendRequests.data).length;
  const friendCount = publicMe.data?.friendCount;
  // What the « Mes amis » row answers: how many friends I have.
  const friendsValue =
    friendCount === undefined
      ? undefined
      : friendCount === 0
        ? t.friends.entryNone
        : plural(t.friends.entryFriends, friendCount);
  // Under the row: the requests waiting for an answer, only when there are some.
  const friendsSubtitle =
    receivedRequests > 0
      ? friendRequests.hasNextPage
        ? format(t.friends.entryRequestsMore, { count: receivedRequests })
        : plural(t.friends.entryRequests, receivedRequests)
      : undefined;
  const myOrganizations = (organizations.data ?? []).filter(
    ({ membership }) => membership.status !== 'Declined',
  );
  const stats = publicMe.data?.stats;
  const reviews = publicMe.data?.reviews;
  const average =
    reviews && reviews.count > 0 && reviews.average !== null
      ? formatAverage(reviews.average)
      : undefined;
  const open = (href: Href) => router.push(href);
  // Photos and souvenirs have no list screen of their own: my public profile shows both.
  const openMyPublicProfile = () =>
    router.push({ pathname: '/users/[id]', params: { id: user?.id ?? '' } });

  // Loaded and empty: a member without a dog (not while it loads, so the order does not jump).
  const noDog = dogs.isSuccess && dogs.data.length === 0;
  const dogLimitReached = dogs.isSuccess && ownedDogsCount(dogs.data) >= limits.dogsMax;
  const addDog = { label: t.dog.add, onPress: () => router.push('/dogs/new') };
  const dogColumns = stacked ? 1 : profileLayout.dogColumns;
  const carerRow = (
    <ListRow
      key="carer"
      icon="rowCarer"
      iconColor="primary"
      title={t.profile.carerEntry}
      onPress={() => router.push('/carer-profile')}
    />
  );

  // « Mes chiens »: the one coat block of the screen (charter 6.4, 2.3). The « + Ajouter un chien »
  // link is in its header; the API refuses a 21st dog, so without the link the block says why.
  const dogsBlock = dogs.isPending ? (
    <CoatBlock coat="sand" title={t.profile.myDogs}>
      <SkeletonList shape="dog" count={2} testID="dogs-skeleton" />
    </CoatBlock>
  ) : dogs.isError ? (
    <CoatBlock coat="sand" title={t.profile.myDogs}>
      <ErrorState error={dogs.error} onRetry={() => dogs.refetch()} />
    </CoatBlock>
  ) : dogs.data.length === 0 ? (
    <CoatBlock coat="sand" title={t.profile.myDogs} action={addDog}>
      <Text variant="subheading">{t.dog.myDogsEmptyTitle}</Text>
      <Text>{t.dog.myDogsEmptyMessage}</Text>
    </CoatBlock>
  ) : (
    <CoatBlock coat="sand" title={t.profile.myDogs} action={dogLimitReached ? undefined : addDog}>
      <View testID="dog-grid" style={{ gap: spacing.md }}>
        {pairs(dogs.data, dogColumns).map((row) => (
          <View key={row[0]?.id} style={{ flexDirection: 'row', gap: spacing.md }}>
            {row.map((dog) => (
              <DogTile
                key={dog.id}
                dog={dog}
                profileUserId={user?.id}
                showMyRole
                onPress={() => router.push({ pathname: '/dogs/[id]', params: { id: dog.id } })}
              />
            ))}
            {/* The last tile of an odd list keeps the width of the others. */}
            {row.length < dogColumns ? <View style={{ flex: 1 }} /> : null}
          </View>
        ))}
      </View>
      {dogLimitReached ? (
        <Text accessibilityLiveRegion="polite">{t.errors['dog.limit_reached']}</Text>
      ) : null}
    </CoatBlock>
  );

  return (
    <Screen edges={['top', 'left', 'right']} contentStyle={{ gap: spacing.xl }}>
      {profile?.status === 'Suspended' ? (
        <Banner
          title={t.settings.suspendedTitle}
          message={t.settings.suspendedMessage}
          tone="danger"
        />
      ) : null}

      <View style={{ gap: spacing.sm }}>
        {/* The mascot at the left, the Agenda at the right, on a row of 44 above the header. */}
        <View
          testID="profile-top-row"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            height: controlHeights.md,
          }}
        >
          <Mascot expression="neutral" size="xs" />
          <AgendaButton />
        </View>
        <View style={{ gap: spacing.md }}>
          <ProfileHeader
            name={name}
            photo={profile}
            areaLabel={profile?.homeArea?.label}
            memberSince={publicMe.data?.memberSince ?? profile?.createdAt.slice(0, 10)}
            activeRecently={publicMe.data?.activeRecently}
          />
          <Text color={profile?.bio ? 'text' : 'textMuted'}>{profile?.bio || t.profile.noBio}</Text>
          <TagList
            labels={(profile?.interestTags ?? []).map((tag) => enumLabel('InterestTag', tag))}
          />
          <Button
            label={t.profile.editButton}
            variant="tonal"
            icon="editPencil"
            onPress={() => router.push('/edit-profile')}
          />
        </View>
      </View>

      {dogsBlock}

      <View>
        <SectionHeader first title={t.profile.activityTitle} />
        <ListGroup>
          {/* Someone without a dog starts with what they can offer: looking after dogs. */}
          {noDog ? carerRow : null}
          {stats ? (
            <ListRow
              key="walks"
              icon="rowRoute"
              iconColor="primary"
              title={t.profile.activityWalks}
              value={String(stats.walksDone)}
              valueVariant="figure"
            />
          ) : null}
          {stats ? (
            <ListRow
              key="buddies"
              icon="rowPaw"
              iconColor="primary"
              title={t.profile.activityBuddies}
              value={String(stats.walkBuddies)}
              valueVariant="figure"
            />
          ) : null}
          <ListRow
            key="friends"
            icon="rowFriends"
            iconColor="primary"
            title={t.friends.entry}
            subtitle={friendsSubtitle}
            value={friendsValue}
            valueVariant="detail"
            onPress={() => router.push('/friends')}
          />
          {reviews && average ? (
            <ListRow
              key="reviews"
              icon="rowReviews"
              iconColor="primary"
              title={t.profile.activityReviews}
              value={`${average} · ${plural(t.review.count, reviews.count)}`}
              valueVariant="detail"
              accessibilityLabel={format(t.review.summaryA11y, { count: reviews.count, average })}
              onPress={() =>
                router.push({ pathname: '/reviews/[userId]', params: { userId: user?.id ?? '' } })
              }
            />
          ) : null}
          {user ? (
            <ListRow
              key="photos"
              icon="rowPhotos"
              iconColor="primary"
              title={t.souvenir.galleryTitle}
              onPress={openMyPublicProfile}
            />
          ) : null}
          {user ? (
            <ListRow
              key="souvenirs"
              icon="rowSouvenirs"
              iconColor="primary"
              title={t.souvenir.sectionTitle}
              onPress={openMyPublicProfile}
            />
          ) : null}
          {noDog ? null : carerRow}
        </ListGroup>
      </View>

      <View>
        <SectionHeader first title={t.organization.mine} />
        <View style={{ gap: spacing.md }}>
          {organizations.isPending ? (
            <SkeletonList shape="card" count={1} testID="organizations-skeleton" />
          ) : organizations.isError ? (
            <ErrorState error={organizations.error} onRetry={() => organizations.refetch()} />
          ) : myOrganizations.length === 0 ? (
            <Text variant="detail" color="textMuted">
              {t.organization.mineEmpty}
            </Text>
          ) : (
            myOrganizations.map(({ organization, membership, approvedAt }) => (
              <OrganizationCard
                key={organization.id}
                organization={organization}
                membership={membership}
                approvedAt={approvedAt}
                onPress={() =>
                  router.push({ pathname: '/organizations/[id]', params: { id: organization.id } })
                }
              />
            ))
          )}
          <ListGroup>{entryRows(organizationEntries, open)}</ListGroup>
        </View>
      </View>

      {profile?.isAdmin ? (
        <View>
          <SectionHeader first title={t.adminOrganizations.sectionTitle} />
          <ListGroup>
            <ReportsRow />
            <OrganizationsRow />
          </ListGroup>
        </View>
      ) : null}

      <View>
        <SectionHeader first title={t.settings.title} />
        <View style={{ gap: spacing.md }}>
          <ListGroup>
            <LayoutRow key="layout" />
            <ListRow
              key="area"
              title={t.homeArea.entry}
              value={profile?.homeArea?.label}
              valueVariant="detail"
              onPress={() => router.push('/home-area')}
            />
            {entryRows(settingsEntries, open)}
          </ListGroup>
          {/* One group for the account, without a title: signing out, then the irreversible action as plain red text (charter 5.4). */}
          <ListGroup>
            <ListRow
              title={t.auth.signOut}
              chevron={false}
              trailing={
                signingOut ? (
                  <ActivityIndicator color={colors.primary} accessibilityLabel={t.common.loading} />
                ) : undefined
              }
              // The row is one element for a screen reader: it says the wait too.
              accessibilityLabel={
                signingOut ? `${t.auth.signOut}, ${t.common.loading}` : t.auth.signOut
              }
              onPress={async () => {
                if (signingOut) return;
                setSigningOut(true);
                await signOut();
              }}
            />
            <ListRow
              title={t.settings.deleteAccount}
              danger
              chevron
              onPress={() => router.push('/delete-account')}
            />
          </ListGroup>
        </View>
      </View>
    </Screen>
  );
}
