import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, View, type ScrollViewInstance, type ViewInstance } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { careKeys, useOngoingCareForDog } from '@/api/care';
import {
  useDeleteDog,
  useDog,
  useDogBuddies,
  useDogInvitations,
  useHandOverDogPrimaryOwner,
  useLeaveDog,
  useRemoveDogMember,
  useRevokeDogInvitation,
} from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import { profileKeys } from '@/api/profile';
import { souvenirKeys } from '@/api/souvenirs';
import type { DogMember } from '@/api/types';
import { useSession } from '@/auth';
import {
  ActionMenu,
  Avatar,
  AvatarStack,
  Badge,
  Banner,
  BirthdayBadge,
  Button,
  Card,
  DetailScreen,
  DogBuddies,
  FactGrid,
  GallerySection,
  InlineLoading,
  LegalCategoryBadge,
  ListGroup,
  ListRow,
  SectionHeader,
  SkeletonList,
  SouvenirsSection,
  Text,
  TextLink,
  firstName,
  type ActionMenuAction,
  type Fact,
} from '@/components';
import { formatAge } from '@/lib/age';
import { formatDate } from '@/lib/dates';
import {
  dogRights,
  humanNames,
  isOwnerRole,
  invitedRoleLabel,
  listNames,
  memberRoleLabel,
  withHumansPhrase,
} from '@/lib/dogMembers';
import { useFocusedRouter, usePullToRefresh } from '@/lib/hooks';
import { reportHref } from '@/lib/report';
import { enumLabel, format, t } from '@/strings';
import { avatarSizes, useTheme } from '@/theme';

const DOG_AVATAR = avatarSizes.xl;

/**
 * Profile of a dog, on the detail template (charter 5.1): the header block (picture and humans,
 * name, breed, « avec … »), the facts as quiet cells, then the sections. What else the page offers
 * depends on `myRole` (the rights matrix, ADR 0050): the primary owner edits (the docked primary
 * action), manages every human and deletes; a co-owner edits and manages carers; a regular carer
 * only leaves. Leaving, deleting and reporting are in the « … » menu; « Demander une garde » stays
 * a tonal button in the content. An action a person cannot do is not shown.
 */
export default function DogDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  // The « Ses humains » section, measured against the scroll content when the person asks for it.
  const humansRef = useRef<ViewInstance>(null);
  const focusedRouter = useFocusedRouter();
  // Opened from a list of dogs: shown at once, but the dog is not "settled" (no right, no action)
  // until it has been read itself.
  const dog = useDog(id, { fromLists: true });
  const settled = !dog.isPlaceholderData;
  const buddies = useDogBuddies(id);
  const deleteDog = useDeleteDog();
  const leaveDog = useLeaveDog(id);
  const revokeInvitation = useRevokeDogInvitation(id);
  const removeMember = useRemoveDogMember(id);
  const handOver = useHandOverDogPrimaryOwner(id);
  const manageCarers = dog.data && settled ? dogRights(dog.data.myRole).canManageCarers : false;
  const invitations = useDogInvitations(id, manageCarers);
  // A care in progress for this dog: among my cares as owner, or the ones I give.
  const ongoingCare = useOngoingCareForDog(
    id,
    dog.data && settled ? (isOwnerRole(dog.data.myRole) ? 'Owner' : 'Carer') : null,
  );
  // Refusal of delete, leave, remove, hand over or cancel-invitation: the state may have changed meanwhile (409).
  const [actionError, setActionError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  // The dog's key is also the prefix of its buddies and its invitations.
  const pull = usePullToRefresh(() =>
    Promise.all(
      [
        profileKeys.dog(id),
        careKeys.myLists,
        souvenirKeys.ofDog(id),
        souvenirKeys.galleryOfDog(id),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    ),
  );

  if (dog.isPending)
    return (
      <DetailScreen
        status="loading"
        loading={<SkeletonList shape="profileDetail" count={1} testID="dog-skeleton" />}
      />
    );
  if (dog.isError) {
    return (
      <DetailScreen
        status="error"
        error={{
          error: dog.error,
          notFoundTitle: t.dog.notFoundTitle,
          onRetry: () => dog.refetch(),
        }}
      />
    );
  }

  const data = dog.data;
  // What I may do waits for the dog itself: from a list, no action is offered.
  const rights = dogRights(settled ? data.myRole : null);
  const linked = settled && data.myRole != null;
  const users = data.members.map((member) => member.user);
  const names = humanNames(data.members, user?.id);
  const showHumans = () => {
    const content = scrollRef.current?.getInnerViewRef();
    if (!content) return;
    humansRef.current?.measureLayout(content, (_x, y) =>
      scrollRef.current?.scrollTo({ y: Math.max(0, y - spacing.lg), animated: true }),
    );
  };

  // « Il adore »: only the lines that are filled in; the whole card is absent when none is.
  const favoriteLines: { label: string; value: string | null }[] = [
    { label: t.dog.favoriteToy, value: data.favoriteToy },
    { label: t.dog.favoriteTreat, value: data.favoriteTreat },
    { label: t.dog.favoriteTerrain, value: data.favoriteTerrain },
  ];
  const favorites = favoriteLines.flatMap(({ label, value }) =>
    value?.trim() ? [{ label, value: value.trim() }] : [],
  );

  const owners = data.members.filter((member) => member.role === 'Owner');
  // The one-off carer of the care in progress, when not already one of the dog's humans: « Garde en cours ».
  const oneOffCarer =
    ongoingCare?.carer && !data.members.some((member) => member.user.id === ongoingCare.carer!.id)
      ? ongoingCare.carer
      : null;
  // Leaving: a carer or a co-owner always may; the primary owner only when a co-owner can take the role over.
  const canLeave = linked && (data.myRole !== 'PrimaryOwner' || owners.length > 1);
  const otherOwners = humanNames(
    owners.filter((member) => member.user.id !== user?.id),
    user?.id,
  );

  function confirmDelete() {
    setActionError(null);
    Alert.alert(format(t.dog.deleteConfirmTitle, { name: data.name }), t.dog.deleteConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: () => {
          deleteDog.mutate(data.id, {
            onSuccess: () => focusedRouter.back(),
            onError: (error) => setActionError(errorMessage(error)),
          });
        },
      },
    ]);
  }

  function confirmLeave() {
    setActionError(null);
    Alert.alert(
      format(t.dog.leaveConfirmTitle, { name: data.name }),
      format(
        data.myRole === 'PrimaryOwner'
          ? t.dog.leavePrimaryConfirmMessage
          : data.myRole === 'Carer'
            ? t.dog.leaveCarerConfirmMessage
            : t.dog.leaveConfirmMessage,
        { name: data.name, others: listNames(otherOwners, 3) },
      ),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.dog.leaveConfirmAction,
          style: 'destructive',
          onPress: () => {
            leaveDog.mutate(undefined, {
              onSuccess: () => focusedRouter.back(),
              onError: (error) => setActionError(errorMessage(error)),
            });
          },
        },
      ],
    );
  }

  /** « … » menu of a human of the dog: what my rights allow on them, never on me or on the primary owner. */
  function actionsOn(member: DogMember): ActionMenuAction[] {
    if (member.user.id === user?.id || member.isPrimary) return [];
    const actions: ActionMenuAction[] = [];
    if (member.role === 'Owner' && rights.canHandOver) {
      actions.push({
        id: 'handOver',
        label: format(t.dog.handOver, { name: member.user.displayName }),
      });
    }
    if (member.role === 'Owner' ? rights.canRemoveOwner : rights.canManageCarers) {
      actions.push({ id: 'remove', label: t.dog.removeMember, destructive: true });
    }
    return actions;
  }

  function confirmRemove(member: DogMember) {
    setActionError(null);
    const name = member.user.displayName;
    Alert.alert(
      format(t.dog.removeMemberTitle, { name }),
      format(member.role === 'Owner' ? t.dog.removeCoOwnerMessage : t.dog.removeCarerMessage, {
        name,
        dog: data.name,
      }),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.dog.removeMember,
          style: 'destructive',
          onPress: () => {
            removeMember.mutate(member.user.id, {
              onError: (error) => setActionError(errorMessage(error)),
            });
          },
        },
      ],
    );
  }

  function confirmHandOver(member: DogMember) {
    setActionError(null);
    const name = member.user.displayName;
    Alert.alert(
      format(t.dog.handOverTitle, { name }),
      format(t.dog.handOverMessage, { name, dog: data.name }),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.dog.handOverAction,
          onPress: () => {
            handOver.mutate(member.user.id, {
              onError: (error) => setActionError(errorMessage(error)),
            });
          },
        },
      ],
    );
  }

  function confirmCancelInvitation(invitationId: string) {
    setActionError(null);
    Alert.alert(t.dog.cancelInvitationTitle, t.dog.cancelInvitationMessage, [
      { text: t.dog.cancelInvitationKeep, style: 'cancel' },
      {
        text: t.dog.cancelInvitation,
        style: 'destructive',
        onPress: () => {
          revokeInvitation.mutate(invitationId, {
            onError: (error) => setActionError(errorMessage(error)),
          });
        },
      },
    ]);
  }

  // Secondary and destructive actions go to the « … » menu (charter 5.1): what my rights allow on
  // the dog, and « Signaler » for someone who is not one of its humans.
  const menuActions: ActionMenuAction[] = [
    ...(settled && !linked ? [{ id: 'report', label: t.report.action }] : []),
    ...(canLeave
      ? [{ id: 'leave', label: format(t.dog.leave, { name: data.name }), destructive: true }]
      : []),
    ...(rights.canDelete ? [{ id: 'delete', label: t.common.delete, destructive: true }] : []),
  ];
  function onMenuAction(action: string) {
    if (action === 'report') router.push(reportHref('dog', data.id, data.name));
    else if (action === 'leave') confirmLeave();
    else if (action === 'delete') confirmDelete();
  }

  const facts: Fact[] = [
    { label: t.dog.size, value: enumLabel('DogSize', data.size) },
    { label: t.dog.sociability, value: enumLabel('Sociability', data.sociability) },
    { label: t.dog.reactivity, value: enumLabel('Reactivity', data.reactivity) },
    { label: t.dog.leashHabit, value: enumLabel('LeashHabit', data.leashHabit) },
    { label: t.dog.age, value: formatAge(data.birthDate) ?? t.dog.noBirthDate },
  ];

  return (
    <DetailScreen
      testID="dog-detail"
      scrollRef={scrollRef}
      scrollToTopOn={actionError}
      {...pull}
      actionBar={
        linked && rights.canEdit
          ? {
              primary: {
                label: t.common.edit,
                onPress: () =>
                  router.push({ pathname: '/dogs/[id]/edit', params: { id: data.id } }),
              },
            }
          : undefined
      }
      header={
        <View style={{ gap: spacing.lg }}>
          {actionError ? <Banner live message={actionError} /> : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg }}>
            <View style={{ width: DOG_AVATAR, height: DOG_AVATAR }}>
              <Avatar name={data.name} photo={data} size="xl" kind="dog" />
              {users.length > 0 ? (
                <View style={{ position: 'absolute', right: -spacing.sm, bottom: -spacing.xs }}>
                  <AvatarStack
                    ringColor="background"
                    testID="dog-humans-stack"
                    users={users}
                    accessibilityLabel={format(t.dog.humansOf, {
                      name: data.name,
                      names: listNames(
                        users.map((human) => human.displayName),
                        users.length,
                      ),
                    })}
                    accessibilityHint={t.dog.humansScrollHint}
                    onPress={showHumans}
                  />
                </View>
              ) : null}
            </View>
            <View style={{ flex: 1, gap: spacing.xs }}>
              <Text variant="title">{data.name}</Text>
              <Text color="textMuted">{data.breed || t.dog.noBreed}</Text>
              {names.length > 0 ? (
                <View style={{ alignSelf: 'flex-start' }}>
                  <TextLink
                    label={withHumansPhrase(data.members, user?.id)}
                    accessibilityRole="button"
                    accessibilityHint={t.dog.humansScrollHint}
                    onPress={showHumans}
                  />
                </View>
              ) : null}
              <LegalCategoryBadge category={data.legalCategory} />
            </View>
            {menuActions.length > 0 ? (
              <ActionMenu
                testID="dog-menu"
                label={format(t.dog.actionsA11y, { name: data.name })}
                actions={menuActions}
                onAction={onMenuAction}
              />
            ) : null}
          </View>

          {data.legalCategory !== 'None' ? (
            <Banner tone="warning" message={t.dog.legalReminder} />
          ) : null}

          {ongoingCare ? (
            <Banner
              tone="info"
              message={
                ongoingCare.carer?.id === user?.id
                  ? format(t.care.inCareWithMe, {
                      dog: data.name,
                      date: formatDate(ongoingCare.endsAt),
                    })
                  : format(t.care.inCareAt, {
                      name: ongoingCare.carer
                        ? firstName(ongoingCare.carer.displayName)
                        : t.care.deletedUser,
                      date: formatDate(ongoingCare.endsAt),
                    })
              }
              action={{
                label: t.care.seeCare,
                onPress: () =>
                  router.push({ pathname: '/cares/[id]', params: { id: ongoingCare.id } }),
              }}
            />
          ) : null}

          <FactGrid facts={facts} testID="dog-facts" />

          {linked && rights.canRequestCare ? (
            <Button
              label={t.care.askCare}
              variant="tonal"
              onPress={() =>
                router.push({ pathname: '/care-requests/new', params: { dogId: data.id } })
              }
            />
          ) : null}
        </View>
      }
    >
      <Stack.Screen options={{ title: data.name }} />
      <View style={{ gap: spacing.xl, marginTop: spacing.xl }}>
        {favorites.length > 0 ? (
          <View testID="dog-favorites">
            <SectionHeader first title={t.dog.favoritesTitle} />
            <FactGrid facts={favorites} columns={1} />
          </View>
        ) : null}

        <DogBuddies
          buddies={buddies.data}
          onOpenDog={(dogId) => router.push({ pathname: '/dogs/[id]', params: { id: dogId } })}
        />

        <BirthdayBadge birthDate={data.birthDate} />

        <View>
          <SectionHeader first title={t.dog.descriptionTitle} />
          <Card>
            <Text>{data.description || t.dog.noDescription}</Text>
          </Card>
        </View>

        <GallerySection owner={{ kind: 'dog', id: data.id }} />
        <SouvenirsSection
          owner={{ kind: 'dog', id: data.id }}
          onAdd={
            rights.canTag
              ? () => router.push({ pathname: '/souvenirs/new', params: { dogId: data.id } })
              : undefined
          }
          emptyMessage={t.souvenir.emptyDog}
        />

        <View ref={humansRef} collapsable={false}>
          <SectionHeader first title={t.dog.humansTitle} />
          <ListGroup>
            {data.members.map((member) => {
              const itsMe = member.user.id === user?.id;
              const role = memberRoleLabel(member);
              const name = itsMe ? t.dog.you : member.user.displayName;
              const actions = actionsOn(member);
              const label = format(t.dog.memberA11y, { name, role });
              return (
                // The « … » menu is a sibling of the row, not inside its target: a screen reader
                // reaches both.
                <View key={member.user.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View
                    style={{ flex: 1 }}
                    accessible={itsMe ? true : undefined}
                    accessibilityLabel={itsMe ? label : undefined}
                  >
                    <ListRow
                      title={name}
                      avatar={
                        <Avatar name={member.user.displayName} photo={member.user} size="md" />
                      }
                      below={<Badge label={role} tone="primary" />}
                      accessibilityLabel={label}
                      onPress={
                        itsMe
                          ? undefined
                          : () =>
                              router.push({
                                pathname: '/users/[id]',
                                params: { id: member.user.id },
                              })
                      }
                    />
                  </View>
                  {actions.length > 0 ? (
                    <ActionMenu
                      testID={`dog-member-menu-${member.user.id}`}
                      label={format(t.dog.memberActionsA11y, { name: member.user.displayName })}
                      actions={actions}
                      onAction={(action) => {
                        if (action === 'remove') confirmRemove(member);
                        else if (action === 'handOver') confirmHandOver(member);
                      }}
                    />
                  ) : null}
                </View>
              );
            })}
            {oneOffCarer ? (
              <ListRow
                title={oneOffCarer.id === user?.id ? t.dog.you : oneOffCarer.displayName}
                avatar={<Avatar name={oneOffCarer.displayName} photo={oneOffCarer} size="md" />}
                below={<Badge label={t.dog.roleOneOffCarer} tone="info" />}
                accessibilityLabel={format(t.dog.memberA11y, {
                  name: oneOffCarer.id === user?.id ? t.dog.you : oneOffCarer.displayName,
                  role: t.dog.roleOneOffCarer,
                })}
                onPress={
                  oneOffCarer.id === user?.id
                    ? undefined
                    : () => router.push({ pathname: '/users/[id]', params: { id: oneOffCarer.id } })
                }
              />
            ) : null}
            {manageCarers
              ? (invitations.data ?? []).map((invitation) => {
                  const detail = format(t.dog.pendingInvitationDetail, {
                    role: invitedRoleLabel(invitation.role),
                    date: formatDate(invitation.expiresAt),
                  });
                  return (
                    <ListRow
                      key={invitation.id}
                      title={t.dog.pendingInvitation}
                      subtitle={detail}
                      trailing={
                        <TextLink
                          label={t.dog.cancelInvitation}
                          accessibilityRole="button"
                          accessibilityLabel={`${t.dog.cancelInvitation}, ${t.dog.pendingInvitation}, ${detail}`}
                          disabled={revokeInvitation.isPending}
                          onPress={() => confirmCancelInvitation(invitation.id)}
                        />
                      }
                    />
                  );
                })
              : null}
            {manageCarers ? (
              <ListRow
                icon="plus"
                title={t.dog.addHuman}
                chevron={false}
                accessibilityLabel={format(t.dog.addHumanA11y, { name: data.name })}
                onPress={() =>
                  router.push({ pathname: '/dogs/[id]/invite', params: { id: data.id } })
                }
              />
            ) : null}
          </ListGroup>
        </View>

        {!settled ? <InlineLoading /> : null}
      </View>
    </DetailScreen>
  );
}
