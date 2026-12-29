import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { confirmDestructive } from '@/lib/confirm';
import { useGuardedRouter } from '@/lib/navigation';
import { errorMessage } from '@/api/errors';
import {
  useOrganization,
  useRemoveMembership,
  useRequestMembership,
  useResubmitOrganization,
  useWithdrawChangeRequest,
  waitingChangeRequest,
} from '@/api/organizations';
import { isRefusedForGood } from '@/api/refusals';
import type { OrganizationChangeRequest, OrganizationDetail } from '@/api/types';
import {
  ActionMenu,
  Avatar,
  Banner,
  DetailScreen,
  InlineLoading,
  ListGroup,
  ListRow,
  OrganizationAddress,
  OrganizationContact,
  OrganizationGallery,
  OrganizationHeader,
  SectionHeader,
  SkeletonList,
  Text,
  WalkCard,
  type ActionMenuAction,
  type BadgeText,
} from '@/components';
import { usePullToRefresh, useRefetchOnFocus } from '@/lib/hooks';
import { askedChange } from '@/lib/organizationChange';
import { organizationSituation } from '@/lib/organizationSituation';
import { reportHref } from '@/lib/report';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/** An organisation: who runs it, its next walks, and my membership. */
export default function OrganizationDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Opened from a list: name, city, description and member count at once (`partial`), the rest when the page is read.
  const organization = useOrganization(id, { fromLists: true });
  useRefetchOnFocus(organization.refetch);
  const pull = usePullToRefresh(() => organization.refetch());

  if (organization.isPending) {
    return (
      <DetailScreen
        status="loading"
        loading={<SkeletonList shape="detail" count={1} testID="organization-skeleton" />}
      />
    );
  }
  // Read again under a refusal just shown, it may fail: the page stays, unless it is gone or hidden.
  if (organization.isLoadingError || isRefusedForGood(organization)) {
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
  return (
    <OrganizationContent
      organization={organization.data}
      partial={organization.isPlaceholderData}
      pull={pull}
    />
  );
}

/**
 * The organisation on the detail template (charter 5.1): the photos edge to edge at the top, the
 * header (name, kind, city and members, description), then the sections. The docked primary action
 * depends on my membership: « Demander à rejoindre » for a visitor, « Membres » for the owner and
 * the educators; leaving, withdrawing a request and editing are in the « … » menu. One banner under
 * the name explains the situation of the organisation (`organizationSituation`, charter 6.8).
 *
 * `partial`: the organisation is only what a list knew (`isPlaceholderData`): name, city,
 * description, status and member count. The kind, the photos, the address, the contact, the
 * educators, my membership (join, leave, edit…) and the walks wait for the page: a spinner stands
 * in for them. The banner of the situation waits too, unless the organisation is closed: what is
 * taken from a list does not tell a refusal from a withdrawn approval, nor a first request from one
 * sent again. The refusal of an action is a banner at the top.
 */
function OrganizationContent({
  organization,
  partial,
  pull,
}: {
  organization: OrganizationDetail;
  partial: boolean;
  pull: ReturnType<typeof usePullToRefresh>;
}) {
  const router = useGuardedRouter();
  const { spacing } = useTheme();
  const request = useRequestMembership(organization.id);
  const remove = useRemoveMembership(organization.id);
  const withdrawChange = useWithdrawChangeRequest(organization.id);
  const resubmit = useResubmitOrganization(organization.id);
  const [error, setError] = useState<string | null>(null);

  const membership = organization.myMembership;
  const approved = organization.status === 'Approved';
  const isMember = membership?.status === 'Accepted';
  const requestPending = membership?.status === 'Pending';
  const requestDeclined = membership?.status === 'Declined';
  const staff = isMember && (membership.role === 'Owner' || membership.role === 'Educator');
  const owner = isMember && membership.role === 'Owner';
  const changeRequest = owner ? waitingChangeRequest(organization) : null;
  const situation =
    partial && organization.status !== 'Closed'
      ? null
      : organizationSituation(organization, { owner, staff });
  // Asked for in the « … » menu: the banner first explains the state of the organisation.
  const cancellingFromMenu = withdrawChange.isPending && !approved;
  const onError = (e: unknown) => setError(errorMessage(e));

  function confirmWithdraw() {
    setError(null);
    confirmDestructive({
      title: t.organization.withdrawTitle,
      message: t.organization.withdrawMessage,
      confirmLabel: t.organization.withdraw,
      cancelLabel: t.organization.keep,
      onConfirm: () => remove.mutate(membership!.id, { onError }),
    });
  }

  function confirmLeave() {
    setError(null);
    confirmDestructive({
      title: format(t.organization.leaveTitle, { name: organization.name }),
      message: t.organization.leaveMessage,
      confirmLabel: t.organization.leaveConfirm,
      cancelLabel: t.organization.keep,
      onConfirm: () => remove.mutate(membership!.id, { onError }),
    });
  }

  function confirmCancelChange(waiting: OrganizationChangeRequest) {
    // Already being sent: the menu may have been open since before.
    if (withdrawChange.isPending) return;
    const texts = t.organization.change;
    setError(null);
    confirmDestructive({
      title: texts.cancelTitle,
      message: format(texts.cancelMessage[askedChange(waiting)], {
        name: organization.name,
        kind: enumLabel('OrganizationKind', organization.kind),
      }),
      confirmLabel: texts.cancel,
      cancelLabel: texts.cancelKeep,
      onConfirm: () => withdrawChange.mutate(waiting.id, { onError }),
    });
  }

  const badges: BadgeText[] = [
    ...(partial
      ? []
      : [{ tone: 'primary' as const, label: enumLabel('OrganizationKind', organization.kind) }]),
    ...(isMember
      ? [{ tone: 'info' as const, label: enumLabel('MembershipRole', membership.role) }]
      : []),
    ...(requestPending
      ? [{ tone: 'info' as const, icon: 'clock' as const, label: t.organization.requested }]
      : []),
  ];

  /** The button of the banner under the name: only the owner has one. */
  const situationActions = {
    cancelChange: {
      label: t.organization.change.cancel,
      loading: withdrawChange.isPending,
      onPress: () => (changeRequest ? confirmCancelChange(changeRequest) : undefined),
    },
    askAnotherChange: {
      label: t.organization.answer.askAnotherChange,
      onPress: () =>
        router.push({
          pathname: '/organizations/[id]/change-request',
          params: { id: organization.id },
        }),
    },
    resubmit: {
      label: t.organization.answer.resubmit,
      loading: resubmit.isPending,
      onPress: () => {
        setError(null);
        resubmit.mutate(undefined, { onError });
      },
    },
  };

  // The primary action: join, or open the members; nothing while the page is only what a list knew.
  const canJoin = !partial && !isMember && !requestPending && approved;
  const actionBar = partial
    ? undefined
    : canJoin
      ? {
          primary: {
            label: t.organization.join,
            loading: request.isPending,
            onPress: () => {
              setError(null);
              request.mutate(undefined, { onError });
            },
          },
        }
      : staff
        ? {
            primary: {
              label: t.organization.openMembers,
              onPress: () =>
                router.push({
                  pathname: '/organizations/[id]/members',
                  params: { id: organization.id },
                }),
            },
          }
        : undefined;

  // Secondary and destructive actions go to the « … » menu (charter 5.1).
  const menuActions: ActionMenuAction[] = partial
    ? []
    : [
        ...(owner ? [{ id: 'edit', label: t.organization.edit }] : []),
        // The banner explains the state of the organisation first: its button is not this one.
        ...(changeRequest && !approved && !withdrawChange.isPending
          ? [
              {
                id: 'cancel-change',
                label: t.organization.answer.cancelChange,
                destructive: true,
              },
            ]
          : []),
        ...(isMember ? [{ id: 'leave', label: t.organization.leave, destructive: true }] : []),
        ...(requestPending
          ? [{ id: 'withdraw', label: t.organization.withdraw, destructive: true }]
          : []),
      ];
  function onMenuAction(action: string) {
    if (action === 'edit')
      router.push({ pathname: '/organizations/[id]/edit', params: { id: organization.id } });
    else if (action === 'cancel-change' && changeRequest) confirmCancelChange(changeRequest);
    else if (action === 'leave') confirmLeave();
    else if (action === 'withdraw') confirmWithdraw();
  }

  return (
    <DetailScreen
      testID="organization-detail"
      scrollToTopOn={error}
      {...pull}
      actionBar={actionBar}
      media={
        !partial && organization.photos.length > 0 ? (
          <OrganizationGallery
            photos={organization.photos}
            // The owner manages the photos in the edit form; anyone else may report one.
            onReport={
              owner
                ? undefined
                : (photo) => router.push(reportHref('photo', photo.id, organization.name))
            }
          />
        ) : undefined
      }
      header={
        <View style={{ gap: spacing.lg }}>
          {error ? <Banner live message={error} /> : null}
          <OrganizationHeader organization={organization} badges={badges}>
            {menuActions.length > 0 ? (
              <ActionMenu
                testID="organization-menu"
                label={format(t.organization.actionsA11y, { name: organization.name })}
                actions={menuActions}
                onAction={onMenuAction}
              />
            ) : null}
          </OrganizationHeader>

          {situation ? (
            <Banner
              tone={situation.tone}
              title={situation.title}
              message={situation.message}
              action={situation.action ? situationActions[situation.action] : undefined}
            />
          ) : null}
          {/* The banner has no button for this one: nothing else would say that it is being sent. */}
          {cancellingFromMenu ? <InlineLoading /> : null}

          <Text>{organization.description || t.organization.noDescription}</Text>

          {isMember ? <Text color="textMuted">{t.organization.joined}</Text> : null}
          {requestPending ? <Text color="textMuted">{t.organization.requestedHint}</Text> : null}
          {requestDeclined && approved ? (
            <Text color="textMuted">{t.organization.declinedHint}</Text>
          ) : null}
        </View>
      }
    >
      <Stack.Screen options={{ title: organization.name }} />
      {partial ? (
        <View style={{ marginTop: spacing.xl }}>
          <InlineLoading />
        </View>
      ) : (
        <View style={{ gap: spacing.xl, marginTop: spacing.xl }}>
          <OrganizationAddress {...organization} />
          <OrganizationContact {...organization} />

          <View>
            <SectionHeader first title={t.organization.educators} />
            <ListGroup>
              {organization.educators.map(({ user, role }) => (
                <ListRow
                  key={user.id}
                  title={user.displayName}
                  subtitle={enumLabel('MembershipRole', role)}
                  avatar={<Avatar name={user.displayName} photo={user} size="md" />}
                  accessibilityLabel={format(t.organization.educatorA11y, {
                    name: user.displayName,
                    role: enumLabel('MembershipRole', role),
                  })}
                  onPress={() => router.push({ pathname: '/users/[id]', params: { id: user.id } })}
                />
              ))}
            </ListGroup>
          </View>

          {approved ? (
            <View>
              <SectionHeader first title={t.organization.upcomingWalks} />
              {organization.upcomingWalks.length === 0 ? (
                <Text color="textMuted">{t.organization.noUpcomingWalks}</Text>
              ) : (
                <View style={{ gap: spacing.md }}>
                  {organization.upcomingWalks.map((walk) => (
                    <WalkCard
                      key={walk.id}
                      walk={walk}
                      onPress={() =>
                        router.push({ pathname: '/walks/[id]', params: { id: walk.id } })
                      }
                    />
                  ))}
                </View>
              )}
            </View>
          ) : null}
        </View>
      )}
    </DetailScreen>
  );
}
