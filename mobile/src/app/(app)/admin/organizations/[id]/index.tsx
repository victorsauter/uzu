import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useAdminOrganization, useApproveOrganization } from '@/api/adminOrganizations';
import { isRefusedForGood } from '@/api/refusals';
import type { AdminOrganizationDetail } from '@/api/types';
import {
  ActionMenu,
  AdminGate,
  AdminPersonRow,
  BadgeLine,
  Banner,
  DetailScreen,
  ListGroup,
  OrganizationAddress,
  OrganizationContact,
  OrganizationGallery,
  SectionHeader,
  SkeletonList,
  Text,
  useToast,
  type ActionBarProps,
} from '@/components';
import {
  besideStateBadges,
  missingFromPage,
  organizationState,
  ownerDateText,
  refusalBanner,
  refusedApprovalText,
  sentMomentText,
  stateBadge,
  type ReadValues,
} from '@/lib/adminOrganizations';
import { adminRoutes } from '@/lib/adminRoutes';
import { usePullToRefresh } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * One organisation as an administrator decides on it (V2 §4.14, mock-ups A4 and A7): the page a
 * visitor will see, who created it and when, what it lacks, and what its state allows. Administrators
 * only.
 */
export default function AdminOrganizationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AdminGate>
      <OrganizationPage id={id ?? ''} />
    </AdminGate>
  );
}

function OrganizationPage({ id }: { id: string }) {
  const organization = useAdminOrganization(id);
  const pull = usePullToRefresh(() => organization.refetch());

  if (organization.isPending) {
    return <DetailScreen status="loading" loading={<SkeletonList shape="detail" count={1} />} />;
  }
  // Read again under the refusal just shown, it may fail: the page stays, unless it is gone or refused.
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
  return <OrganizationContent organization={organization.data} pull={pull} />;
}

function OrganizationContent({
  organization,
  pull,
}: {
  organization: AdminOrganizationDetail;
  pull: ReturnType<typeof usePullToRefresh>;
}) {
  const router = useGuardedRouter();
  const toast = useToast();
  const { spacing } = useTheme();
  const approval = useApproveOrganization(organization.id);
  // The last refusal of « Valider », with the values and the status it was pressed on.
  const [refusal, setRefusal] = useState<{
    error: unknown;
    read: ReadValues;
    status: AdminOrganizationDetail['status'];
  } | null>(null);
  // Decided since, here or by someone else: there is nothing left to read again or to try again.
  if (refusal && refusal.status !== organization.status) setRefusal(null);

  const state = organizationState(organization);
  const texts = t.adminOrganizations;
  const params = { id: organization.id };
  const error = refusal && refusedApprovalText(refusal.error, refusal.read, organization);
  const earlier = refusalBanner(organization);
  const missing = state === 'Pending' ? missingFromPage(organization) : null;

  function approve() {
    const { name, kind, status } = organization;
    const read = { name, kind };
    setRefusal(null);
    // On the promise and not in the options of `mutate`: the toast also tells who already left the page.
    approval.mutateAsync(read).then(
      () => toast.show({ message: texts.approvedToast }),
      (cause: unknown) => setRefusal({ error: cause, read, status }),
    );
  }

  const approveAction = {
    label: state === 'Withdrawn' ? texts.approveAgain : texts.approve,
    loading: approval.isPending,
    onPress: approve,
  };
  const actionBar: Partial<Record<typeof state, ActionBarProps>> = {
    Pending: {
      primary: approveAction,
      secondary: {
        label: texts.refuse,
        disabled: approval.isPending,
        onPress: () => router.push({ pathname: adminRoutes.rejectOrganization, params }),
      },
    },
    Rejected: { primary: approveAction },
    Withdrawn: { primary: approveAction },
  };

  // An organisation that closed has nobody left to run it (V2 §4.16): no section then.
  const showsPerson = state !== 'Closed' || organization.owner !== null;

  return (
    <DetailScreen
      testID="admin-organization"
      scrollToTopOn={error}
      {...pull}
      actionBar={actionBar[state]}
      media={
        organization.photos.length > 0 ? (
          <OrganizationGallery photos={organization.photos} />
        ) : undefined
      }
      header={
        <View style={{ gap: spacing.lg }}>
          {error ? <Banner live message={error} /> : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md }}>
            <View style={{ flex: 1, gap: spacing.xs }}>
              <Text variant="title">{organization.name}</Text>
              <Text color="textMuted">
                {[organization.city, plural(t.organization.memberCount, organization.memberCount)]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <BadgeLine
                badges={[
                  { label: enumLabel('OrganizationKind', organization.kind), tone: 'primary' },
                  stateBadge(organization),
                  ...besideStateBadges(organization),
                ]}
              />
            </View>
            {state === 'Approved' ? (
              <ActionMenu
                testID="admin-organization-menu"
                label={format(t.organization.actionsA11y, { name: organization.name })}
                actions={[
                  { id: 'public', label: texts.openPublicPage },
                  { id: 'withdraw', label: texts.withdraw, destructive: true },
                ]}
                onAction={(action) =>
                  router.push({
                    pathname:
                      action === 'withdraw' ? adminRoutes.withdrawApproval : '/organizations/[id]',
                    params,
                  })
                }
              />
            ) : null}
          </View>
          {earlier ? <Banner tone="info" {...earlier} /> : null}
          {state === 'Closed' ? <Banner tone="info" message={texts.closed} /> : null}
          <Text>{organization.description || t.organization.noDescription}</Text>
        </View>
      }
    >
      <Stack.Screen options={{ title: state === 'Pending' ? texts.newTitle : texts.detailTitle }} />
      <View style={{ gap: spacing.xl, marginTop: spacing.xl }}>
        {showsPerson ? (
          <View>
            <SectionHeader first title={state === 'Pending' ? texts.createdBy : texts.owner} />
            <ListGroup>
              {state === 'Pending' ? (
                <AdminPersonRow
                  user={organization.createdBy}
                  subtitle={sentMomentText(organization)}
                />
              ) : (
                <AdminPersonRow user={organization.owner} subtitle={ownerDateText(organization)} />
              )}
            </ListGroup>
          </View>
        ) : null}
        <OrganizationAddress {...organization} />
        <OrganizationContact {...organization} />
        {missing ? (
          <View>
            <SectionHeader first title={texts.missingTitle} />
            <Text color="textMuted">{missing}</Text>
          </View>
        ) : null}
      </View>
    </DetailScreen>
  );
}
