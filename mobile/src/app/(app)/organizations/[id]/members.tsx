import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { ApiError, errorMessage } from '@/api/errors';
import {
  isMembersListCapped,
  useChangeRole,
  useDecideMembership,
  useOrganization,
  useOrganizationMembers,
  useRemoveMembership,
} from '@/api/organizations';
import type { Membership } from '@/api/types';
import {
  ActionMenu,
  Avatar,
  Badge,
  Banner,
  Button,
  DetailScreen,
  ListGroup,
  ListRow,
  SectionHeader,
  SkeletonList,
  Text,
  type ActionMenuAction,
} from '@/components';
import { usePullToRefresh, useRefetchOnFocus } from '@/lib/hooks';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * Members and requests, for the owner and the educators (the API answers 403 to anyone else), on
 * the detail template: two grouped lists, the requests (accept and decline under the person) and
 * the members. The owner also changes roles; educators only handle requests and remove simple
 * members: those actions are in the « … » menu of the member's row. The screen has no primary
 * action to dock: each request has its own two buttons, both tonal or plain.
 */
export default function MembersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useGuardedRouter();
  const { spacing } = useTheme();
  const organization = useOrganization(id);
  const members = useOrganizationMembers(id);
  useRefetchOnFocus(members.refetch);
  const pull = usePullToRefresh(() => Promise.all([organization.refetch(), members.refetch()]));
  const decide = useDecideMembership(id);
  const remove = useRemoveMembership(id);
  const changeRole = useChangeRole(id);
  const [error, setError] = useState<string | null>(null);
  const onError = (e: unknown) => setError(errorMessage(e));

  if (organization.isPending || members.isPending) {
    return (
      <DetailScreen
        status="loading"
        loading={<SkeletonList shape="listItem" testID="members-skeleton" />}
      />
    );
  }
  if (members.isError) {
    const forbidden = members.error instanceof ApiError && members.error.status === 403;
    return forbidden ? (
      <DetailScreen status="empty" empty={{ title: t.organization.membersForbidden }} />
    ) : (
      <DetailScreen
        status="error"
        error={{ error: members.error, onRetry: () => members.refetch() }}
      />
    );
  }
  if (organization.isError) {
    return (
      <DetailScreen
        status="error"
        error={{
          error: organization.error,
          notFoundTitle: t.organization.notFoundTitle,
          onRetry: () => organization.refetch(),
        }}
      />
    );
  }

  const mine = organization.data.myMembership;
  const owner = mine?.status === 'Accepted' && mine.role === 'Owner';

  function confirmRemove(member: Membership) {
    setError(null);
    Alert.alert(
      format(t.organization.removeTitle, { name: member.user.displayName }),
      t.organization.removeMessage,
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.organization.remove,
          style: 'destructive',
          onPress: () => remove.mutate(member.id, { onError }),
        },
      ],
    );
  }

  const openUser = (userId: string) =>
    router.push({ pathname: '/users/[id]', params: { id: userId } });

  /** The « … » menu of a member: what my role allows on them, never on me or on the owner. */
  function actionsOn(member: Membership): ActionMenuAction[] {
    const itsMe = member.id === mine?.id;
    // The owner removes educators and members; educators remove members; nobody removes the owner or themselves.
    const canRemove = !itsMe && member.role !== 'Owner' && (owner || member.role === 'Member');
    const canChangeRole = owner && !itsMe && member.role !== 'Owner';
    return [
      ...(canChangeRole
        ? [
            {
              id: 'role',
              label: member.role === 'Educator' ? t.organization.demote : t.organization.promote,
            },
          ]
        : []),
      ...(canRemove ? [{ id: 'remove', label: t.organization.remove, destructive: true }] : []),
    ];
  }

  function onMemberAction(member: Membership, action: string) {
    if (action === 'remove') {
      confirmRemove(member);
      return;
    }
    setError(null);
    changeRole.mutate(
      { membershipId: member.id, role: member.role === 'Educator' ? 'Member' : 'Educator' },
      { onError },
    );
  }

  return (
    <DetailScreen testID="members" scrollToTopOn={error} {...pull}>
      <Stack.Screen options={{ title: t.organization.membersTitle }} />
      {error ? (
        <View style={{ marginBottom: spacing.lg }}>
          <Banner live message={error} />
        </View>
      ) : null}

      <SectionHeader first title={t.organization.requests} />
      {members.data.requests.length === 0 ? (
        <Text color="textMuted">{t.organization.noRequests}</Text>
      ) : (
        <ListGroup>
          {members.data.requests.map((request) => {
            const name = request.user.displayName;
            return (
              <View key={request.id}>
                <ListRow
                  title={name}
                  avatar={<Avatar name={name} photo={request.user} size="md" />}
                  accessibilityLabel={format(t.walk.organizerA11y, { name })}
                  onPress={() => openUser(request.user.id)}
                />
                <View
                  style={{
                    flexDirection: 'row',
                    gap: spacing.sm,
                    paddingHorizontal: spacing.lg,
                    paddingBottom: spacing.md,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Button
                      label={t.organization.accept}
                      accessibilityLabel={format(t.organization.acceptA11y, { name })}
                      variant="tonal"
                      size="sm"
                      loading={
                        decide.isPending &&
                        decide.variables?.membershipId === request.id &&
                        decide.variables.accept
                      }
                      onPress={() => {
                        setError(null);
                        decide.mutate({ membershipId: request.id, accept: true }, { onError });
                      }}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      label={t.organization.decline}
                      accessibilityLabel={format(t.organization.declineA11y, { name })}
                      variant="plain"
                      size="sm"
                      loading={
                        decide.isPending &&
                        decide.variables?.membershipId === request.id &&
                        !decide.variables.accept
                      }
                      onPress={() => {
                        setError(null);
                        decide.mutate({ membershipId: request.id, accept: false }, { onError });
                      }}
                    />
                  </View>
                </View>
              </View>
            );
          })}
        </ListGroup>
      )}

      {isMembersListCapped(members.data.requests.length) ? (
        <View style={{ marginTop: spacing.md }}>
          <Text color="textMuted" accessibilityLiveRegion="polite">
            {format(t.organization.requestsPartial, { count: members.data.requests.length })}
          </Text>
        </View>
      ) : null}

      <SectionHeader title={t.organization.members} />
      {members.data.members.length === 0 ? (
        <Text color="textMuted">{t.organization.noMembers}</Text>
      ) : (
        <ListGroup>
          {members.data.members.map((member) => {
            const name = member.user.displayName;
            const actions = actionsOn(member);
            const role = enumLabel('MembershipRole', member.role);
            return (
              // The « … » menu is a sibling of the row, not inside its target.
              <View key={member.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <ListRow
                    title={name}
                    avatar={<Avatar name={name} photo={member.user} size="md" />}
                    below={
                      <Badge tone={member.role === 'Member' ? 'neutral' : 'primary'} label={role} />
                    }
                    accessibilityLabel={`${format(t.walk.organizerA11y, { name })}, ${role}`}
                    onPress={() => openUser(member.user.id)}
                  />
                </View>
                {actions.length > 0 ? (
                  <ActionMenu
                    label={format(t.organization.memberActionsA11y, { name })}
                    actions={actions}
                    onAction={(action) => onMemberAction(member, action)}
                  />
                ) : null}
              </View>
            );
          })}
        </ListGroup>
      )}

      {isMembersListCapped(members.data.members.length) ? (
        <View style={{ marginTop: spacing.md }}>
          <Text color="textMuted" accessibilityLiveRegion="polite">
            {format(t.organization.membersPartial, { count: members.data.members.length })}
          </Text>
        </View>
      ) : null}
    </DetailScreen>
  );
}
