import { type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { REPORTS_LIMIT, useAdminReports } from '@/api/admin';
import { useMyDogs } from '@/api/dogs';
import { flattenPages, useFriendRequests } from '@/api/friends';
import { useMyOrganizations } from '@/api/organizations';
import { useCarerProfile, useMe, usePublicUser } from '@/api/profile';
import { useSession } from '@/auth';
import {
  AgendaButton,
  Banner,
  Button,
  CoatBlock,
  DogCard,
  ErrorState,
  GallerySection,
  ListGroup,
  ListRow,
  OrganizationCard,
  ProfileHeader,
  Screen,
  SectionHeader,
  SkeletonList,
  SouvenirsSection,
  TagList,
  Text,
} from '@/components';
import { LayoutSetting } from '@/discover/LayoutSetting';
import { openReportsSummary } from '@/lib/admin';
import { ownedDogsCount } from '@/lib/dogMembers';
import { limits } from '@/lib/forms';
import { useRefetchOnFocus } from '@/lib/hooks';
import { formatAverage } from '@/lib/reviews';
import { enumLabel, format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

interface Entry {
  label: string;
  href: Href;
}

const organizationEntries: Entry[] = [
  { label: t.organization.find, href: '/organizations' },
  { label: t.organization.create, href: '/organizations/new' },
];

const settingsEntries: Entry[] = [
  { label: t.homeArea.entry, href: '/home-area' },
  { label: t.notifications.open, href: '/notifications' },
  { label: t.settings.blocked, href: '/blocked' },
  { label: t.settings.terms, href: '/terms' },
  { label: t.settings.privacy, href: '/privacy' },
];

/**
 * Entry points with a chevron, as the rows of one grouped list (charter 4.8). An array, not a
 * component: a `ListGroup` numbers its direct children, and each one is one row.
 */
function entryRows(entries: Entry[], open: (href: Href) => void) {
  return entries.map((entry) => (
    <ListRow key={entry.label} title={entry.label} onPress={() => open(entry.href)} />
  ));
}

/**
 * « Modération », for administrators only: the open reports are the list the screen itself reads
 * (`GET /admin/reports`, oldest first), counted here, so no request exists just for the figure.
 */
function ModerationRow() {
  const router = useGuardedRouter();
  const open = useAdminReports('Open');
  useRefetchOnFocus(open.refetch);
  return (
    <ListRow
      title={t.admin.entry}
      subtitle={open.data ? openReportsSummary(open.data.length, REPORTS_LIMIT) : undefined}
      onPress={() => router.push('/admin/reports')}
    />
  );
}

export default function ProfileScreen() {
  const { user, signOut } = useSession();
  const { spacing } = useTheme();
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
  // What the « Mes amis » row says: the requests waiting for an answer first, else how many friends I have.
  const friendsSubtitle =
    receivedRequests > 0
      ? friendRequests.hasNextPage
        ? format(t.friends.entryRequestsMore, { count: receivedRequests })
        : plural(t.friends.entryRequests, receivedRequests)
      : friendCount === undefined
        ? undefined
        : friendCount === 0
          ? t.friends.entryNone
          : plural(t.friends.entryFriends, friendCount);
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

  // Loaded and empty: a member without a dog (not while it loads, so the order does not jump).
  const noDog = dogs.isSuccess && dogs.data.length === 0;
  const dogLimitReached = dogs.isSuccess && ownedDogsCount(dogs.data) >= limits.dogsMax;
  const addDog = { label: t.dog.add, onPress: () => router.push('/dogs/new') };
  const friendsRow = (
    <ListRow
      key="friends"
      title={t.friends.entry}
      subtitle={friendsSubtitle}
      onPress={() => router.push('/friends')}
    />
  );
  const carerRow = (
    <ListRow
      key="carer"
      title={t.profile.carerEntry}
      subtitle={carer.data?.isAvailable ? t.profile.carerEntryAvailable : t.profile.carerEntryOff}
      onPress={() => router.push('/carer-profile')}
    />
  );

  // « Mes chiens »: the one coat block of the screen (charter 6.4, 2.3).
  const dogsBlock = dogs.isPending ? (
    <CoatBlock coat="sand" title={t.profile.myDogs}>
      <SkeletonList shape="dog" count={2} testID="dogs-skeleton" />
    </CoatBlock>
  ) : dogs.isError ? (
    <CoatBlock coat="sand" title={t.profile.myDogs}>
      <ErrorState error={dogs.error} onRetry={() => dogs.refetch()} />
    </CoatBlock>
  ) : dogs.data.length === 0 ? (
    <CoatBlock coat="sand" title={t.profile.myDogs} button={addDog}>
      <Text variant="subheading">{t.dog.myDogsEmptyTitle}</Text>
      <Text>{t.dog.myDogsEmptyMessage}</Text>
    </CoatBlock>
  ) : (
    // The API refuses a 21st dog: explain rather than offer a button that fails.
    <CoatBlock coat="sand" title={t.profile.myDogs} button={dogLimitReached ? undefined : addDog}>
      <View style={{ gap: spacing.md }}>
        {dogs.data.map((dog) => (
          <DogCard
            key={dog.id}
            dog={dog}
            profileUserId={user?.id}
            showMyRole
            onPress={() => router.push({ pathname: '/dogs/[id]', params: { id: dog.id } })}
          />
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

      <View style={{ gap: spacing.lg }}>
        <ProfileHeader
          name={name}
          title={format(t.profile.greeting, { name })}
          photo={profile}
          areaLabel={profile?.homeArea?.label}
          memberSince={publicMe.data?.memberSince ?? profile?.createdAt.slice(0, 10)}
          activeRecently={publicMe.data?.activeRecently}
          action={<AgendaButton variant="floating" />}
        />
        <Text color={profile?.bio ? 'text' : 'textMuted'}>{profile?.bio || t.profile.noBio}</Text>
        <TagList
          labels={(profile?.interestTags ?? []).map((tag) => enumLabel('InterestTag', tag))}
        />
        <Button
          label={t.profile.editButton}
          variant="tonal"
          onPress={() => router.push('/edit-profile')}
        />
      </View>

      {dogsBlock}

      <View>
        <SectionHeader first title={t.profile.activityTitle} />
        <ListGroup>
          {/* Someone without a dog starts with what they can offer: looking after dogs. */}
          {noDog ? carerRow : null}
          {stats ? (
            <ListRow key="walks" title={t.profile.activityWalks} value={String(stats.walksDone)} />
          ) : null}
          {stats ? (
            <ListRow
              key="buddies"
              title={t.profile.activityBuddies}
              value={String(stats.walkBuddies)}
            />
          ) : null}
          {friendsRow}
          {reviews && average ? (
            <ListRow
              key="reviews"
              title={t.profile.activityReviews}
              value={`${average} · ${plural(t.review.count, reviews.count)}`}
              accessibilityLabel={format(t.review.summaryA11y, { count: reviews.count, average })}
              onPress={() =>
                router.push({ pathname: '/reviews/[userId]', params: { userId: user?.id ?? '' } })
              }
            />
          ) : null}
          {noDog ? null : carerRow}
        </ListGroup>
      </View>

      {user ? (
        <>
          <GallerySection owner={{ kind: 'user', id: user.id }} />
          <SouvenirsSection
            owner={{ kind: 'user', id: user.id }}
            onAdd={() => router.push('/souvenirs/new')}
            emptyMessage={t.souvenir.emptyMine}
          />
        </>
      ) : null}

      <View>
        <SectionHeader first title={t.organization.mine} />
        {organizations.isPending ? (
          <SkeletonList shape="card" count={1} testID="organizations-skeleton" />
        ) : organizations.isError ? (
          <ErrorState error={organizations.error} onRetry={() => organizations.refetch()} />
        ) : myOrganizations.length === 0 ? (
          <Text color="textMuted">{t.organization.mineEmpty}</Text>
        ) : (
          <View style={{ gap: spacing.md }}>
            {myOrganizations.map(({ organization, membership }) => (
              <OrganizationCard
                key={organization.id}
                organization={organization}
                membership={membership}
                onPress={() =>
                  router.push({ pathname: '/organizations/[id]', params: { id: organization.id } })
                }
              />
            ))}
          </View>
        )}
        <View style={{ marginTop: spacing.md }}>
          <ListGroup>{entryRows(organizationEntries, open)}</ListGroup>
        </View>
      </View>

      <View>
        <SectionHeader first title={t.settings.title} />
        <View style={{ gap: spacing.sm, marginBottom: spacing.md }}>
          <Text variant="subheading">{t.discoverLayout.title}</Text>
          <LayoutSetting />
        </View>
        <ListGroup>
          {profile?.isAdmin ? <ModerationRow key="moderation" /> : null}
          {entryRows(settingsEntries, open)}
        </ListGroup>
      </View>

      <View>
        <SectionHeader first title={t.profile.accountTitle} />
        <View style={{ gap: spacing.md }}>
          <ListGroup>
            <ListRow
              title={t.auth.signOut}
              chevron={false}
              trailing={signingOut ? <ActivityIndicator /> : undefined}
              onPress={async () => {
                if (signingOut) return;
                setSigningOut(true);
                await signOut();
              }}
            />
          </ListGroup>
          {/* Irreversible: plain red text here; the filled button is only in its confirmation (charter 5.4). */}
          <ListGroup>
            <ListRow
              title={t.settings.deleteAccount}
              chevron={false}
              danger
              onPress={() => router.push('/delete-account')}
            />
          </ListGroup>
        </View>
      </View>
    </Screen>
  );
}
