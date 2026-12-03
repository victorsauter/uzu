import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { useBlockedUsers, useBlockUser, useUnblockUser } from '@/api/blocks';
import { findDirectConversation, useStartDirectConversation } from '@/api/conversations';
import { errorMessage } from '@/api/errors';
import {
  useAcceptFriendRequest,
  useCancelFriendRequest,
  useIgnoreFriendRequest,
  useRemoveFriend,
  useSendFriendRequest,
} from '@/api/friends';
import { useMyDogs } from '@/api/dogs';
import { MESSAGE_MAX_LENGTH } from '@/api/messages';
import { usePublicUser } from '@/api/profile';
import { useSession } from '@/auth';
import {
  Button,
  CarerCard,
  DogCard,
  ErrorState,
  FriendButton,
  GallerySection,
  InlineLoading,
  SkeletonList,
  ProfileHeader,
  ProfileStats,
  Screen,
  SocialProof,
  SouvenirsSection,
  TagList,
  Text,
  TextField,
} from '@/components';
import { dogsICanRequestCareFor } from '@/lib/dogMembers';
import { reportHref } from '@/lib/report';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * « Écrire », shown when the contact rules allow it (`canMessage`: friends, or a walk or a care
 * request shared). It opens our private conversation when there is one; otherwise the first message
 * is written here, and sending it opens the conversation (`POST /conversations/direct`). Anyone else
 * only gets « Ajouter en ami », whose message starts the conversation once accepted.
 */
function WriteButton({ userId, name }: { userId: string; name: string }) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const start = useStartDirectConversation();
  const [looking, setLooking] = useState(false);
  const [composing, setComposing] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const openConversation = (conversationId: string) =>
    router.push({ pathname: '/conversations/[id]', params: { id: conversationId } });

  async function write() {
    setError(null);
    setLooking(true);
    let existing: string | null = null;
    try {
      existing = await findDirectConversation(userId);
    } catch {
      existing = null;
    } finally {
      setLooking(false);
    }
    if (existing) openConversation(existing);
    else setComposing(true);
  }

  if (!composing) {
    return (
      <Button
        label={t.conversation.write}
        accessibilityLabel={format(t.conversation.writeA11y, { name })}
        variant="secondary"
        loading={looking}
        onPress={() => void write()}
      />
    );
  }
  return (
    <View style={{ gap: spacing.md }}>
      <TextField
        label={t.conversation.firstMessageLabel}
        placeholder={t.conversation.firstMessagePlaceholder}
        value={text}
        onChangeText={setText}
        maxLength={MESSAGE_MAX_LENGTH}
        multiline
      />
      <Button
        label={t.conversation.send}
        loading={start.isPending}
        disabled={!text.trim()}
        onPress={() => {
          setError(null);
          start.mutate(
            { userId, text },
            {
              onSuccess: (conversation) => {
                setComposing(false);
                setText('');
                openConversation(conversation.id);
              },
              onError: (failure) => setError(errorMessage(failure)),
            },
          );
        }}
      />
      <Button
        label={t.conversation.cancel}
        variant="secondary"
        disabled={start.isPending}
        onPress={() => setComposing(false)}
      />
      {error ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Public profile of any user: cover, name, commune, figures (the friend count opens the list when I
 * may see it), the friend button and « Ce qui vous relie », « À propos » with the interests, the dogs
 * and the « Garde » block (first for a member without a dog); block and report when it is not me.
 */
export default function PublicProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const { user: me } = useSession();
  // Opened from a list: name and photo at once (`isPlaceholderData`), the rest when the profile is read.
  const user = usePublicUser(id, true, { fromLists: true });
  const blocks = useBlockedUsers();
  const block = useBlockUser();
  const unblock = useUnblockUser();
  const sendRequest = useSendFriendRequest();
  const cancelRequest = useCancelFriendRequest();
  const acceptRequest = useAcceptFriendRequest();
  const ignoreRequest = useIgnoreFriendRequest();
  const removeFriend = useRemoveFriend();
  const myDogs = useMyDogs();
  const [actionError, setActionError] = useState<string | null>(null);
  const [friendError, setFriendError] = useState<string | null>(null);

  if (user.isPending)
    return (
      <Screen scroll={false}>
        <SkeletonList shape="profileDetail" count={1} testID="user-skeleton" />
      </Screen>
    );
  if (user.isError) {
    return (
      <Screen scroll={false}>
        <ErrorState
          error={user.error}
          notFoundTitle={t.profile.notFoundTitle}
          onRetry={() => user.refetch()}
        />
      </Screen>
    );
  }
  if (user.isPlaceholderData) {
    // A list only knows the name and the photo: no figure, no friend, message, block or report
    // button until the profile itself is read.
    return (
      <Screen edges={['left', 'right', 'bottom']}>
        <ProfileHeader name={user.data.displayName} photoUrl={user.data.photoUrl} />
        <InlineLoading />
      </Screen>
    );
  }
  const {
    displayName,
    bio,
    photoUrl,
    coverUrl,
    homeAreaLabel,
    interestTags,
    memberSince,
    activeRecently,
    stats,
    carerProfile,
    dogs,
    friendCount,
    friendshipState,
    friendshipId,
    socialProof,
    reviews,
    canMessage,
  } = user.data;
  const itsMe = me?.id === id;
  const blocked = blocks.data?.some((entry) => entry.user.id === id) ?? false;
  const onError = (error: unknown) => setActionError(errorMessage(error));
  // The list of friends is mine, or that of a friend: the count of anyone else stays a figure.
  const friendsVisible = itsMe || friendshipState === 'Friend';
  const friendBusy =
    sendRequest.isPending ||
    cancelRequest.isPending ||
    acceptRequest.isPending ||
    ignoreRequest.isPending ||
    removeFriend.isPending;
  const friendOptions = { onError: (error: unknown) => setFriendError(errorMessage(error)) };
  /** Starts a friend write, forgetting the last refusal. */
  const friendWrite = (run: () => void) => () => {
    setFriendError(null);
    run();
  };

  function confirmBlock() {
    setActionError(null);
    Alert.alert(
      format(t.block.confirmTitle, { name: displayName }),
      format(t.block.confirmMessage, { name: displayName }),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.block.confirm,
          style: 'destructive',
          onPress: () => block.mutate(id, { onError }),
        },
      ],
    );
  }

  const dogsSection = (
    <View style={{ gap: spacing.md }}>
      <Text variant="heading">{format(t.profile.dogsOf, { name: displayName })}</Text>
      {dogs.length === 0 ? (
        <Text color="textMuted">{t.profile.noDogsPublic}</Text>
      ) : (
        dogs.map((dog) => (
          <DogCard
            key={dog.id}
            dog={dog}
            profileUserId={id}
            onPress={() => router.push({ pathname: '/dogs/[id]', params: { id: dog.id } })}
          />
        ))
      )}
    </View>
  );
  // « Demander une garde » to someone who offers to look after dogs, for my dogs as owner or co-owner.
  const canAskCare = !itsMe && !blocked && dogsICanRequestCareFor(myDogs.data ?? []).length > 0;
  const carerSection = carerProfile ? (
    <View style={{ gap: spacing.md }}>
      <Text variant="heading">{t.carer.blockTitle}</Text>
      <CarerCard profile={carerProfile} />
      {canAskCare ? (
        <Button
          label={t.care.askCare}
          onPress={() =>
            router.push({ pathname: '/care-requests/new', params: { targetUserId: id } })
          }
        />
      ) : null}
    </View>
  ) : null;

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <ProfileHeader
        name={displayName}
        photoUrl={photoUrl}
        coverUrl={coverUrl}
        areaLabel={homeAreaLabel}
        memberSince={memberSince}
        activeRecently={activeRecently}
      />
      {blocked ? <Text color="textMuted">{t.block.blockedNote}</Text> : null}
      {!itsMe && !blocked ? (
        <FriendButton
          state={friendshipState}
          name={displayName}
          busy={friendBusy}
          error={friendError}
          onSend={(message) => {
            setFriendError(null);
            sendRequest.mutate({ userId: id, message }, friendOptions);
          }}
          onCancel={friendWrite(
            () => friendshipId && cancelRequest.mutate(friendshipId, friendOptions),
          )}
          onAccept={friendWrite(
            () => friendshipId && acceptRequest.mutate(friendshipId, friendOptions),
          )}
          onIgnore={friendWrite(
            () => friendshipId && ignoreRequest.mutate(friendshipId, friendOptions),
          )}
          onRemove={friendWrite(() => removeFriend.mutate(id, friendOptions))}
        />
      ) : null}
      {!itsMe && !blocked && canMessage ? <WriteButton userId={id} name={displayName} /> : null}
      <ProfileStats
        stats={stats}
        friendCount={friendCount}
        onFriendsPress={
          friendsVisible
            ? () =>
                router.push(itsMe ? '/friends' : { pathname: '/friends', params: { userId: id } })
            : undefined
        }
        friendsHint={format(t.friends.figureOpenA11y, { name: displayName })}
        reviews={reviews}
        onReviewsPress={() =>
          router.push({ pathname: '/reviews/[userId]', params: { userId: id } })
        }
        reviewsHint={format(t.review.figureOpenA11y, { name: displayName })}
      />
      {!itsMe && socialProof ? <SocialProof proof={socialProof} name={displayName} /> : null}
      <View style={{ gap: spacing.md }}>
        <Text variant="heading">{t.profile.about}</Text>
        <Text color={bio ? 'text' : 'textMuted'}>{bio || t.profile.noBio}</Text>
        <TagList labels={interestTags.map((tag) => enumLabel('InterestTag', tag))} />
      </View>
      {dogs.length === 0 ? (
        // Without a dog, what the person offers comes first; an empty « chiens » list only shows without it.
        (carerSection ?? dogsSection)
      ) : (
        <>
          {dogsSection}
          {carerSection}
        </>
      )}
      <GallerySection owner={{ kind: 'user', id }} />
      <SouvenirsSection
        owner={{ kind: 'user', id }}
        onAdd={itsMe ? () => router.push('/souvenirs/new') : undefined}
        emptyMessage={itsMe ? t.souvenir.emptyMine : t.souvenir.emptyOther}
      />
      {!itsMe ? (
        <View style={{ gap: spacing.md }}>
          {blocked ? (
            <Button
              label={t.block.unblock}
              accessibilityLabel={format(t.block.unblockA11y, { name: displayName })}
              variant="secondary"
              loading={unblock.isPending}
              onPress={() => {
                setActionError(null);
                unblock.mutate(id, { onError });
              }}
            />
          ) : (
            <Button
              label={t.block.action}
              accessibilityLabel={format(t.block.actionA11y, { name: displayName })}
              variant="secondary"
              disabled={blocks.isPending}
              loading={block.isPending}
              onPress={confirmBlock}
            />
          )}
          <Button
            label={t.report.action}
            variant="secondary"
            onPress={() => router.push(reportHref('user', id, displayName))}
          />
          {actionError ? (
            <Text color="danger" accessibilityLiveRegion="polite">
              {actionError}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}
