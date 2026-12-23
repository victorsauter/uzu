import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { confirmDestructive } from '@/lib/confirm';
import { useGuardedRouter } from '@/lib/navigation';
import { useBlockedUsers, useBlockUser, useUnblockUser } from '@/api/blocks';
import { findDirectConversation, useStartDirectConversation } from '@/api/conversations';
import { errorMessage } from '@/api/errors';
import {
  useCancelFriendRequest,
  useIgnoreFriendRequest,
  useRemoveFriend,
  useSendFriendRequest,
} from '@/api/friends';
import { useMyDogs } from '@/api/dogs';
import { MESSAGE_MAX_LENGTH } from '@/api/messages';
import { usePublicUser } from '@/api/profile';
import { souvenirKeys } from '@/api/souvenirs';
import { useSession } from '@/auth';
import {
  ActionMenu,
  Banner,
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
  SectionHeader,
  SocialProof,
  SouvenirsSection,
  TagList,
  Text,
  TextField,
  type ActionMenuAction,
  useRefreshControl,
} from '@/components';
import { dogsICanRequestCareFor } from '@/lib/dogMembers';
import { usePullToRefresh } from '@/lib/hooks';
import { reportHref } from '@/lib/report';
import { useAcceptFriend } from '@/lib/useAcceptFriend';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * « Écrire », shown when the contact rules allow it (`canMessage`: friends, or a walk or a care
 * request shared). It opens our private conversation when there is one; otherwise the first message
 * is written here, and sending it opens the conversation (`POST /conversations/direct`). Anyone else
 * only gets « Ajouter en ami », whose message starts the conversation once accepted.
 */
function WriteButton({
  userId,
  name,
  primary = true,
  onComposingChange,
}: {
  userId: string;
  name: string;
  /** `false`: the friend request is being written and holds the screen's `primary` button. */
  primary?: boolean;
  onComposingChange?: (composing: boolean) => void;
}) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const start = useStartDirectConversation();
  const [looking, setLooking] = useState(false);
  const [composing, setComposing] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    onComposingChange?.(composing);
    return () => onComposingChange?.(false);
  }, [composing, onComposingChange]);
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
        variant="tonal"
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
        variant={primary ? 'primary' : 'tonal'}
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
        variant="plain"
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
 * Public profile of any user (charter 6.4): avatar and name on one row (no cover photo), commune,
 * figures (the friend count opens the list when I may see it), the friend button and « Ce qui vous
 * relie », « À propos » with the interests, the dogs and the « Garde » block (first for a member
 * without a dog). When it is not me, the « … » menu at the top right holds « Signaler » and
 * « Bloquer »; the friend action is the one primary button, « Écrire » and « Demander une garde »
 * are tonal. A refused action is a banner at the top. My own profile, seen as the others see it,
 * speaks in the first person: « Mes chiens », « Mes amis » (ADR 0077).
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
  const { accept, isPending: accepting } = useAcceptFriend();
  const ignoreRequest = useIgnoreFriendRequest();
  const removeFriend = useRemoveFriend();
  const myDogs = useMyDogs();
  const [actionError, setActionError] = useState<string | null>(null);
  const [friendError, setFriendError] = useState<string | null>(null);
  // The friend request and the first message are both written in place: whichever is open holds the
  // screen's `primary` button, and the other one stays `tonal` (charter 4.1).
  const [friendComposing, setFriendComposing] = useState(false);
  const [writing, setWriting] = useState(false);
  const queryClient = useQueryClient();
  const pull = usePullToRefresh(() =>
    Promise.all([
      user.refetch(),
      blocks.refetch(),
      myDogs.refetch(),
      queryClient.invalidateQueries({ queryKey: souvenirKeys.ofUser(id) }),
      queryClient.invalidateQueries({ queryKey: souvenirKeys.galleryOfUser(id) }),
    ]),
  );
  const refreshControl = useRefreshControl(pull.refreshing, pull.onRefresh);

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
        <ProfileHeader name={user.data.displayName} photo={user.data} />
        <InlineLoading />
      </Screen>
    );
  }
  const {
    displayName,
    bio,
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
    accepting ||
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
    confirmDestructive({
      title: format(t.block.confirmTitle, { name: displayName }),
      message: format(t.block.confirmMessage, { name: displayName }),
      confirmLabel: t.block.confirm,
      onConfirm: () => block.mutate(id, { onError }),
    });
  }

  const dogsSection = (
    <View>
      <SectionHeader
        first
        title={itsMe ? t.profile.myDogs : format(t.profile.dogsOf, { name: displayName })}
      />
      {dogs.length === 0 ? (
        <Text color="textMuted">{t.profile.noDogsPublic}</Text>
      ) : (
        <View style={{ gap: spacing.md }}>
          {dogs.map((dog) => (
            <DogCard
              key={dog.id}
              dog={dog}
              profileUserId={id}
              onPress={() => router.push({ pathname: '/dogs/[id]', params: { id: dog.id } })}
            />
          ))}
        </View>
      )}
    </View>
  );
  // « Demander une garde » to someone who offers to look after dogs, for my dogs as owner or co-owner.
  const canAskCare = !itsMe && !blocked && dogsICanRequestCareFor(myDogs.data ?? []).length > 0;
  const carerSection = carerProfile ? (
    <View>
      <SectionHeader first title={t.carer.blockTitle} />
      <View style={{ gap: spacing.md }}>
        <CarerCard profile={carerProfile} />
        {canAskCare ? (
          <Button
            label={t.care.askCare}
            variant="tonal"
            onPress={() =>
              router.push({ pathname: '/care-requests/new', params: { targetUserId: id } })
            }
          />
        ) : null}
      </View>
    </View>
  ) : null;
  // Secondary and destructive actions go to the « … » menu (charter 5.1, 6.4); unblocking, the one
  // action of a blocked profile, stays visible as a tonal button.
  const menuActions: ActionMenuAction[] = [
    { id: 'report', label: t.report.action },
    ...(blocked || blocks.isPending
      ? []
      : [{ id: 'block', label: t.block.action, destructive: true }]),
  ];
  function onMenuAction(action: string) {
    if (action === 'report') router.push(reportHref('user', id, displayName));
    else if (action === 'block') confirmBlock();
  }

  return (
    <Screen
      testID="public-profile"
      edges={['left', 'right', 'bottom']}
      contentStyle={{ gap: spacing.xl }}
      refreshControl={refreshControl}
      scrollToTopOn={actionError}
    >
      <View style={{ gap: spacing.lg }}>
        {actionError ? <Banner live message={actionError} /> : null}
        <ProfileHeader
          name={displayName}
          photo={user.data}
          areaLabel={homeAreaLabel}
          memberSince={memberSince}
          activeRecently={activeRecently}
          action={
            itsMe ? undefined : (
              <ActionMenu
                testID="profile-menu"
                label={format(t.profile.actionsA11y, { name: displayName })}
                actions={menuActions}
                onAction={onMenuAction}
              />
            )
          }
        />
        {blocked ? <Text color="textMuted">{t.block.blockedNote}</Text> : null}
        {!itsMe && !blocked ? (
          <FriendButton
            state={friendshipState}
            name={displayName}
            busy={friendBusy}
            error={friendError}
            primary={!writing}
            onComposingChange={setFriendComposing}
            onSend={(message) => {
              setFriendError(null);
              sendRequest.mutate({ userId: id, message }, friendOptions);
            }}
            onCancel={friendWrite(
              () => friendshipId && cancelRequest.mutate(friendshipId, friendOptions),
            )}
            onAccept={friendWrite(
              () => friendshipId && accept({ friendshipId, userId: id }, { onError }),
            )}
            onIgnore={friendWrite(
              () => friendshipId && ignoreRequest.mutate(friendshipId, friendOptions),
            )}
            onRemove={friendWrite(() => removeFriend.mutate(id, friendOptions))}
          />
        ) : null}
        {!itsMe && !blocked && canMessage ? (
          <WriteButton
            userId={id}
            name={displayName}
            primary={!friendComposing}
            onComposingChange={setWriting}
          />
        ) : null}
        {!itsMe && blocked ? (
          <Button
            label={t.block.unblock}
            accessibilityLabel={format(t.block.unblockA11y, { name: displayName })}
            variant="tonal"
            loading={unblock.isPending}
            onPress={() => {
              setActionError(null);
              unblock.mutate(id, { onError });
            }}
          />
        ) : null}
      </View>
      <View style={{ gap: spacing.md }}>
        <ProfileStats
          stats={stats}
          friendCount={friendCount}
          onFriendsPress={
            friendsVisible
              ? () =>
                  router.push(itsMe ? '/friends' : { pathname: '/friends', params: { userId: id } })
              : undefined
          }
          friendsHint={
            itsMe ? t.friends.entry : format(t.friends.figureOpenA11y, { name: displayName })
          }
          reviews={reviews}
          onReviewsPress={() =>
            router.push({ pathname: '/reviews/[userId]', params: { userId: id } })
          }
          reviewsHint={
            itsMe
              ? t.profile.activityReviews
              : format(t.review.figureOpenA11y, { name: displayName })
          }
        />
        {!itsMe && socialProof ? <SocialProof proof={socialProof} name={displayName} /> : null}
      </View>
      <View>
        <SectionHeader first title={t.profile.about} />
        <View style={{ gap: spacing.md }}>
          <Text color={bio ? 'text' : 'textMuted'}>{bio || t.profile.noBio}</Text>
          <TagList labels={interestTags.map((tag) => enumLabel('InterestTag', tag))} />
        </View>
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
    </Screen>
  );
}
