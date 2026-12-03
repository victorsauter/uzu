import { Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Pressable, View, type ScrollViewInstance } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { useOngoingCareForDog } from '@/api/care';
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
  DogBuddies,
  ErrorState,
  GallerySection,
  Icon,
  InlineLoading,
  ListItem,
  LegalCategoryBadge,
  SkeletonList,
  Screen,
  SouvenirsSection,
  Text,
  firstName,
  type ActionMenuAction,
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
import { useFocusedRouter } from '@/lib/hooks';
import { reportHref } from '@/lib/report';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

const DOG_AVATAR = 120;

function Row({
  label,
  value,
  width = '48%',
}: {
  label: string;
  value: string;
  width?: '48%' | '100%';
}) {
  return (
    // Two per line by default: half of the card's width, the labels wrap rather than push the other column.
    <View accessible accessibilityLabel={`${label} : ${value}`} style={{ width }}>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      <Text>{value}</Text>
    </View>
  );
}

/**
 * Profile of a dog. What else the page offers depends on `myRole` (the rights matrix, ADR 0050):
 * the primary owner edits, manages every human and deletes; a co-owner edits and manages carers;
 * a regular carer only leaves. An action a person cannot do is not shown.
 */
export default function DogDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const { colors, spacing } = useTheme();
  const router = useGuardedRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  // Top of the « Ses humains » section in the scroll content, measured at layout.
  const humansTop = useRef(0);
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

  if (dog.isPending)
    return (
      <Screen scroll={false}>
        <SkeletonList shape="profileDetail" count={1} testID="dog-skeleton" />
      </Screen>
    );
  if (dog.isError) {
    return (
      <Screen scroll={false}>
        <ErrorState
          error={dog.error}
          notFoundTitle={t.dog.notFoundTitle}
          onRetry={() => dog.refetch()}
        />
      </Screen>
    );
  }

  const data = dog.data;
  // What I may do waits for the dog itself: from a list, no action is offered.
  const rights = dogRights(settled ? data.myRole : null);
  const linked = settled && data.myRole != null;
  const users = data.members.map((member) => member.user);
  const names = humanNames(data.members, user?.id);
  const showHumans = () =>
    scrollRef.current?.scrollTo({ y: Math.max(0, humansTop.current - spacing.lg), animated: true });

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

  return (
    <Screen edges={['left', 'right', 'bottom']} scrollRef={scrollRef}>
      <Stack.Screen options={{ title: data.name }} />
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <View style={{ width: DOG_AVATAR, height: DOG_AVATAR }}>
          <Avatar name={data.name} photoUrl={data.photoUrl} size={DOG_AVATAR} />
          {users.length > 0 ? (
            <View style={{ position: 'absolute', right: -spacing.sm, bottom: -spacing.xs }}>
              <AvatarStack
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
        <Text variant="title" align="center">
          {data.name}
        </Text>
        <Text color="textMuted" align="center">
          {data.breed || t.dog.noBreed}
        </Text>
        {names.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityHint={t.dog.humansScrollHint}
            onPress={showHumans}
            hitSlop={8}
          >
            <Text color="primary" align="center" style={{ fontWeight: '600' }}>
              {withHumansPhrase(data.members, user?.id)}
            </Text>
          </Pressable>
        ) : null}
        <LegalCategoryBadge category={data.legalCategory} />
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
            onPress: () => router.push({ pathname: '/cares/[id]', params: { id: ongoingCare.id } }),
          }}
        />
      ) : null}

      <Text variant="heading">{t.dog.characterTitle}</Text>
      <Card
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          rowGap: spacing.md,
        }}
      >
        <Row label={t.dog.size} value={enumLabel('DogSize', data.size)} />
        <Row label={t.dog.sociability} value={enumLabel('Sociability', data.sociability)} />
        <Row label={t.dog.reactivity} value={enumLabel('Reactivity', data.reactivity)} />
        <Row label={t.dog.leashHabit} value={enumLabel('LeashHabit', data.leashHabit)} />
        <Row label={t.dog.age} value={formatAge(data.birthDate) ?? t.dog.noBirthDate} />
      </Card>

      {favorites.length > 0 ? (
        <View testID="dog-favorites" style={{ gap: spacing.md }}>
          <Text variant="heading">{t.dog.favoritesTitle}</Text>
          <Card style={{ gap: spacing.md }}>
            {favorites.map(({ label, value }) => (
              <Row key={label} label={label} value={value} width="100%" />
            ))}
          </Card>
        </View>
      ) : null}

      <DogBuddies
        buddies={buddies.data}
        onOpenDog={(dogId) => router.push({ pathname: '/dogs/[id]', params: { id: dogId } })}
      />

      <BirthdayBadge birthDate={data.birthDate} />

      <Text variant="heading">{t.dog.descriptionTitle}</Text>
      <Card>
        <Text>{data.description || t.dog.noDescription}</Text>
      </Card>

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

      <View
        style={{ gap: spacing.lg }}
        onLayout={(event) => {
          humansTop.current = event.nativeEvent.layout.y;
        }}
      >
        <Text variant="heading">{t.dog.humansTitle}</Text>
        <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
          {data.members.map((member, index) => {
            const itsMe = member.user.id === user?.id;
            const role = memberRoleLabel(member);
            const name = itsMe ? t.dog.you : member.user.displayName;
            const actions = actionsOn(member);
            return (
              <View
                key={member.user.id}
                style={[
                  { flexDirection: 'row', alignItems: 'center' },
                  index > 0 ? { borderTopWidth: 1, borderTopColor: colors.border } : undefined,
                ]}
              >
                <View style={{ flex: 1 }}>
                  <ListItem
                    title={name}
                    accessibilityLabel={format(t.dog.memberA11y, { name, role })}
                    left={
                      <Avatar
                        name={member.user.displayName}
                        photoUrl={member.user.photoUrl}
                        size={40}
                      />
                    }
                    below={<Badge label={role} tone="primary" />}
                    right={itsMe ? undefined : <Icon name="chevron" size={16} color="textMuted" />}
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
            <View style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
              <ListItem
                title={oneOffCarer.id === user?.id ? t.dog.you : oneOffCarer.displayName}
                accessibilityLabel={format(t.dog.memberA11y, {
                  name: oneOffCarer.id === user?.id ? t.dog.you : oneOffCarer.displayName,
                  role: t.dog.roleOneOffCarer,
                })}
                left={
                  <Avatar
                    name={oneOffCarer.displayName}
                    photoUrl={oneOffCarer.photoUrl}
                    size={40}
                  />
                }
                below={<Badge label={t.dog.roleOneOffCarer} tone="info" />}
                right={
                  oneOffCarer.id === user?.id ? undefined : (
                    <Icon name="chevron" size={16} color="textMuted" />
                  )
                }
                onPress={
                  oneOffCarer.id === user?.id
                    ? undefined
                    : () => router.push({ pathname: '/users/[id]', params: { id: oneOffCarer.id } })
                }
              />
            </View>
          ) : null}
          {manageCarers
            ? (invitations.data ?? []).map((invitation) => {
                const text = format(t.dog.pendingInvitation, {
                  role: invitedRoleLabel(invitation.role),
                  date: formatDate(invitation.expiresAt),
                });
                return (
                  <View
                    key={invitation.id}
                    style={{
                      borderTopWidth: 1,
                      borderTopColor: colors.border,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: spacing.md,
                      paddingVertical: spacing.sm,
                      paddingHorizontal: spacing.lg,
                    }}
                  >
                    <Text variant="caption" color="textMuted" style={{ flex: 1 }}>
                      {text}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${t.dog.cancelInvitation}, ${text}`}
                      disabled={revokeInvitation.isPending}
                      hitSlop={8}
                      onPress={() => confirmCancelInvitation(invitation.id)}
                    >
                      <Text variant="caption" color="primary" style={{ fontWeight: '600' }}>
                        {t.dog.cancelInvitation}
                      </Text>
                    </Pressable>
                  </View>
                );
              })
            : null}
          {manageCarers ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={format(t.dog.addHumanA11y, { name: data.name })}
              onPress={() =>
                router.push({ pathname: '/dogs/[id]/invite', params: { id: data.id } })
              }
              style={({ pressed }) => ({
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                paddingVertical: spacing.sm,
                paddingHorizontal: spacing.lg,
                borderTopWidth: 1,
                borderTopColor: colors.border,
                backgroundColor: pressed ? colors.surfaceMuted : 'transparent',
              })}
            >
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  borderWidth: 1.5,
                  borderStyle: 'dashed',
                  borderColor: colors.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="plus" size={18} color="primary" />
              </View>
              <Text variant="subheading" color="primary">
                {t.dog.addHuman}
              </Text>
            </Pressable>
          ) : null}
        </Card>
      </View>

      {!settled ? <InlineLoading /> : null}
      {settled && !linked ? (
        <View style={{ gap: spacing.md }}>
          <Button
            label={t.report.action}
            variant="secondary"
            onPress={() => router.push(reportHref('dog', data.id, data.name))}
          />
        </View>
      ) : null}
      {linked ? (
        <View style={{ gap: spacing.md }}>
          {rights.canRequestCare ? (
            <Button
              label={t.care.askCare}
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/care-requests/new', params: { dogId: data.id } })
              }
            />
          ) : null}
          {rights.canEdit ? (
            <Button
              label={t.common.edit}
              onPress={() => router.push({ pathname: '/dogs/[id]/edit', params: { id: data.id } })}
            />
          ) : null}
          {canLeave ? (
            <Button
              label={format(t.dog.leave, { name: data.name })}
              variant="secondary"
              loading={leaveDog.isPending}
              onPress={confirmLeave}
            />
          ) : null}
          {rights.canDelete ? (
            <Button
              label={t.common.delete}
              variant="danger"
              loading={deleteDog.isPending}
              onPress={confirmDelete}
            />
          ) : null}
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
