import { type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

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
  Card,
  DogCard,
  EmptyState,
  ErrorState,
  GallerySection,
  Icon,
  ListItem,
  OrganizationCard,
  ProfileHeader,
  ProfileStats,
  Screen,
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
import { enumLabel, format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

interface Entry {
  label: string;
  href: Href;
  danger?: boolean;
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
  { label: t.settings.deleteAccount, href: '/delete-account', danger: true },
];

/** Rows with a chevron in one card: the compact way to list entry points on a small phone. */
function EntryList({ entries }: { entries: Entry[] }) {
  const router = useGuardedRouter();
  const { colors } = useTheme();
  return (
    <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
      {entries.map((entry, index) => (
        <View
          key={entry.label}
          style={index > 0 ? { borderTopWidth: 1, borderTopColor: colors.border } : undefined}
        >
          <ListItem
            title={entry.label}
            danger={entry.danger}
            right={<Icon name="chevron" size={16} color="textMuted" />}
            onPress={() => router.push(entry.href)}
          />
        </View>
      ))}
    </Card>
  );
}

/**
 * « Modération », for administrators only: the open reports are the list the screen itself reads
 * (`GET /admin/reports`, oldest first), counted here, so no request exists just for the figure.
 */
function ModerationEntry() {
  const router = useGuardedRouter();
  const open = useAdminReports('Open');
  useRefetchOnFocus(open.refetch);
  return (
    <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
      <ListItem
        title={t.admin.entry}
        subtitle={open.data ? openReportsSummary(open.data.length, REPORTS_LIMIT) : undefined}
        right={<Icon name="chevron" size={16} color="textMuted" />}
        onPress={() => router.push('/admin/reports')}
      />
    </Card>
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

  // Loaded and empty: a member without a dog (not while it loads, so the order does not jump).
  const noDog = dogs.isSuccess && dogs.data.length === 0;
  const friendsCard = (
    <Card key="friends" style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
      <ListItem
        title={t.friends.entry}
        subtitle={friendsSubtitle}
        right={<Icon name="chevron" size={16} color="textMuted" />}
        onPress={() => router.push('/friends')}
      />
    </Card>
  );
  const carerCard = (
    <Card key="carer" style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
      <ListItem
        title={t.profile.carerEntry}
        subtitle={carer.data?.isAvailable ? t.profile.carerEntryAvailable : t.profile.carerEntryOff}
        right={<Icon name="chevron" size={16} color="textMuted" />}
        onPress={() => router.push('/carer-profile')}
      />
    </Card>
  );

  return (
    <Screen edges={['top', 'left', 'right']}>
      {profile?.status === 'Suspended' ? (
        <Banner
          title={t.settings.suspendedTitle}
          message={t.settings.suspendedMessage}
          tone="danger"
        />
      ) : null}

      <ProfileHeader
        name={name}
        title={format(t.profile.greeting, { name })}
        photoUrl={profile?.photoUrl}
        coverUrl={profile?.coverUrl}
        areaLabel={profile?.homeArea?.label}
        memberSince={publicMe.data?.memberSince ?? profile?.createdAt.slice(0, 10)}
        activeRecently={publicMe.data?.activeRecently}
        action={<AgendaButton variant="floating" />}
      />
      {publicMe.data ? (
        <ProfileStats
          stats={publicMe.data.stats}
          friendCount={publicMe.data.friendCount}
          onFriendsPress={() => router.push('/friends')}
          reviews={publicMe.data.reviews}
          onReviewsPress={() =>
            router.push({ pathname: '/reviews/[userId]', params: { userId: publicMe.data.id } })
          }
          reviewsHint={t.review.seeAll}
        />
      ) : null}
      <View style={{ gap: spacing.md }}>
        <Text color={profile?.bio ? 'text' : 'textMuted'}>{profile?.bio || t.profile.noBio}</Text>
        <TagList
          labels={(profile?.interestTags ?? []).map((tag) => enumLabel('InterestTag', tag))}
        />
        <Button
          label={t.profile.editButton}
          variant="secondary"
          onPress={() => router.push('/edit-profile')}
        />
      </View>
      {/* Someone without a dog starts with what they can offer: looking after dogs. */}
      {noDog ? [carerCard, friendsCard] : [friendsCard, carerCard]}

      <Text variant="heading">{t.profile.myDogs}</Text>
      {dogs.isPending ? (
        <SkeletonList shape="dog" count={2} testID="dogs-skeleton" />
      ) : dogs.isError ? (
        <ErrorState error={dogs.error} onRetry={() => dogs.refetch()} />
      ) : dogs.data.length === 0 ? (
        <EmptyState
          title={t.dog.myDogsEmptyTitle}
          message={t.dog.myDogsEmptyMessage}
          action={{ label: t.dog.add, onPress: () => router.push('/dogs/new') }}
        />
      ) : (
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
          {ownedDogsCount(dogs.data) >= limits.dogsMax ? (
            // The API refuses a 21st dog: explain rather than offer a button that fails.
            <Text color="textMuted" accessibilityLiveRegion="polite">
              {t.errors['dog.limit_reached']}
            </Text>
          ) : (
            <Button
              label={t.dog.add}
              variant="secondary"
              onPress={() => router.push('/dogs/new')}
            />
          )}
        </View>
      )}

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

      <Text variant="heading">{t.organization.mine}</Text>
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
      <EntryList entries={organizationEntries} />

      <Text variant="heading">{t.settings.title}</Text>
      <Text variant="subheading">{t.discoverLayout.title}</Text>
      <LayoutSetting />
      {profile?.isAdmin ? <ModerationEntry /> : null}
      <EntryList entries={settingsEntries} />

      <Button
        label={t.auth.signOut}
        variant="danger"
        loading={signingOut}
        onPress={async () => {
          setSigningOut(true);
          await signOut();
        }}
      />
    </Screen>
  );
}
