import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useCreateCareRequest } from '@/api/care';
import { useMyDogs } from '@/api/dogs';
import { useFriends, useMyWalkBuddies } from '@/api/friends';
import { flattenPages } from '@/api/paging';
import { usePublicUser } from '@/api/profile';
import type { DogSummary } from '@/api/types';
import { useSession } from '@/auth';
import {
  CareDisclaimer,
  CareRequestForm,
  FormHeader,
  FormScreen,
  Screen,
  type CarePerson,
} from '@/components';
import { emptyCareRequestForm, toCreateCareRequest } from '@/lib/care';
import { useCareDisclaimer } from '@/lib/careDisclaimer';
import { dogsICanRequestCareFor } from '@/lib/dogMembers';
import { useFocusedRouter } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { plural, t } from '@/strings';

/**
 * My friends first, then my walk buddies, each person once; the person whose profile the request
 * came from (`targetUserId`) is added when they are neither.
 */
function carePeople(
  friends: readonly { user: CarePerson['user'] }[],
  buddies: readonly { user: CarePerson['user']; sharedWalks: number }[],
  target: CarePerson['user'] | null,
): CarePerson[] {
  const shared = new Map(buddies.map((buddy) => [buddy.user.id, buddy.sharedWalks]));
  const people: CarePerson[] = [];
  const seen = new Set<string>();
  const add = (person: CarePerson) => {
    if (seen.has(person.user.id)) return;
    seen.add(person.user.id);
    people.push(person);
  };
  if (target) add({ user: target });
  for (const { user } of friends) {
    const walks = shared.get(user.id) ?? 0;
    add({
      user,
      subtitle:
        walks > 0 ? `${t.care.friend} · ${plural(t.care.sharedWalks, walks)}` : t.care.friend,
    });
  }
  for (const { user, sharedWalks } of buddies) {
    add({ user, subtitle: plural(t.care.sharedWalks, sharedWalks) });
  }
  return people;
}

/**
 * « Demande de garde »: only for my dogs as primary owner or co-owner (`dogRights`); the disclaimer
 * comes first, once per device. `dogId` preselects the dog the person came from, `targetUserId` the
 * person whose profile they came from.
 */
export default function NewCareRequestScreen() {
  const { dogId, targetUserId } = useLocalSearchParams<{ dogId?: string; targetUserId?: string }>();
  const myDogs = useMyDogs();
  const disclaimer = useCareDisclaimer();

  const router = useFocusedRouter();
  const cancel = () => router.back();

  if (myDogs.isPending || disclaimer.accepted === null) {
    return <FormScreen title={t.care.newTitle} onCancel={cancel} status="loading" />;
  }
  // Only when my dogs were never read: what was typed stays when they cannot be read again.
  if (myDogs.isLoadingError) {
    return (
      <FormScreen
        title={t.care.newTitle}
        onCancel={cancel}
        status="error"
        error={{ error: myDogs.error, onRetry: () => myDogs.refetch() }}
      />
    );
  }
  const owned = dogsICanRequestCareFor(myDogs.data);
  if (owned.length === 0) {
    return (
      <FormScreen
        title={t.care.newTitle}
        onCancel={cancel}
        status="empty"
        empty={{ title: t.care.noOwnedDogTitle, message: t.care.noOwnedDogMessage }}
      />
    );
  }
  if (!disclaimer.accepted) {
    return (
      <Screen edges={['left', 'right', 'bottom']}>
        <FormHeader title={t.care.newTitle} onCancel={cancel} />
        <CareDisclaimer onAccept={disclaimer.accept} />
      </Screen>
    );
  }
  return (
    <NewCareRequestForm
      dogs={owned.map(
        ({ id, name, photoUrl, photoThumbnailUrl, photoPlaceholder, size, legalCategory }) => ({
          id,
          name,
          photoUrl,
          photoThumbnailUrl,
          photoPlaceholder,
          size,
          legalCategory,
        }),
      )}
      dogId={dogId}
      targetUserId={targetUserId}
    />
  );
}

function NewCareRequestForm({
  dogs,
  dogId,
  targetUserId,
}: {
  dogs: DogSummary[];
  dogId?: string;
  targetUserId?: string;
}) {
  const router = useFocusedRouter();
  const navigate = useGuardedRouter();
  const { user } = useSession();
  const create = useCreateCareRequest();
  const friends = useFriends();
  const buddies = useMyWalkBuddies();
  const target = usePublicUser(targetUserId ?? '', Boolean(targetUserId));
  const targetUser =
    targetUserId && target.data
      ? {
          id: target.data.id,
          displayName: target.data.displayName,
          photoUrl: target.data.photoUrl,
          photoThumbnailUrl: target.data.photoThumbnailUrl,
          photoPlaceholder: target.data.photoPlaceholder,
        }
      : null;
  const [initial] = useState(() =>
    emptyCareRequestForm({
      dogIds:
        dogId && dogs.some((dog) => dog.id === dogId)
          ? [dogId]
          : dogs.length === 1
            ? [dogs[0]!.id]
            : [],
      targetUserId: targetUserId ?? null,
    }),
  );
  const people = carePeople(
    flattenPages(friends.data).filter((friend) => friend.user.id !== user?.id),
    buddies.data ?? [],
    targetUser,
  );

  return (
    <CareRequestForm
      initial={initial}
      dogs={dogs}
      people={people}
      homeAreaLabel={user?.homeArea?.label ?? null}
      onOpenHomeArea={() => navigate.push('/home-area')}
      onCancel={() => router.back()}
      onSubmit={async (values) => {
        const request = await create.mutateAsync(toCreateCareRequest(values));
        router.replace({ pathname: '/care-requests/[id]', params: { id: request.id } });
      }}
    />
  );
}
