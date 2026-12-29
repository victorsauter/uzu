import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useAcceptChangeRequest, useAdminChangeRequest } from '@/api/adminOrganizations';
import { isRefusedForGood } from '@/api/refusals';
import type { AdminChangeRequestDetail } from '@/api/types';
import { useSession } from '@/auth';
import {
  AdminGate,
  AdminPersonRow,
  BadgeLine,
  Banner,
  DetailScreen,
  EarlierRequestRow,
  FactGrid,
  ListGroup,
  ListRow,
  SectionHeader,
  SkeletonList,
  Text,
  useToast,
} from '@/components';
import {
  changeFacts,
  isOutdatedChange,
  notWaitingText,
  refusedAcceptanceText,
  requestBadge,
} from '@/lib/adminOrganizations';
import { adminRoutes } from '@/lib/adminRoutes';
import { formatRequestedAt } from '@/lib/dates';
import { usePullToRefresh } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * A change of name or type to decide on (V2 §4.14, mock-ups A5): before and after, who asked, and the
 * earlier requests of the organisation. Administrators only.
 */
export default function AdminChangeRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AdminGate>
      <ChangeRequestPage id={id ?? ''} />
    </AdminGate>
  );
}

function ChangeRequestPage({ id }: { id: string }) {
  const request = useAdminChangeRequest(id);
  const pull = usePullToRefresh(() => request.refetch());

  if (request.isPending) {
    return <DetailScreen status="loading" loading={<SkeletonList shape="detail" count={1} />} />;
  }
  // Read again under the refusal just shown, it may fail: the page stays, unless it is gone or refused.
  if (request.isLoadingError || isRefusedForGood(request)) {
    return (
      <DetailScreen
        status="error"
        error={{ error: request.error, onRetry: () => request.refetch() }}
      />
    );
  }
  return <ChangeRequestContent request={request.data} pull={pull} />;
}

function ChangeRequestContent({
  request,
  pull,
}: {
  request: AdminChangeRequestDetail;
  pull: ReturnType<typeof usePullToRefresh>;
}) {
  const router = useGuardedRouter();
  const toast = useToast();
  const { spacing } = useTheme();
  const { user: me } = useSession();
  const accept = useAcceptChangeRequest(request.id);
  const [refusal, setRefusal] = useState<string | null>(null);
  const waiting = request.status === 'Pending';
  const [sawItWait, setSawItWait] = useState(waiting);
  if (waiting && !sawItWait) setSawItWait(true);

  const texts = t.adminOrganizations;
  const params = { id: request.id };
  // The page may not have been read again yet when the API says so.
  const outdated = isOutdatedChange(request) || refusal === texts.changeOutdated;
  // Why it no longer waits says more than the refusal that made the page read it again.
  const banner = waiting ? refusal : notWaitingText(request, { me: me?.id, sawItWait });

  function acceptChange() {
    setRefusal(null);
    // On the promise and not in the options of `mutate`: the toast also tells who already left the page.
    accept.mutateAsync().then(
      () => toast.show({ message: texts.acceptedToast }),
      (cause: unknown) => setRefusal(refusedAcceptanceText(cause)),
    );
  }

  return (
    <DetailScreen
      testID="admin-change-request"
      scrollToTopOn={banner}
      {...pull}
      actionBar={
        waiting
          ? {
              primary: {
                label: texts.accept,
                loading: accept.isPending,
                disabled: outdated,
                onPress: acceptChange,
              },
              secondary: {
                label: texts.refuse,
                disabled: accept.isPending,
                onPress: () => router.push({ pathname: adminRoutes.declineChangeRequest, params }),
              },
              reason: texts.changeOutdated,
            }
          : undefined
      }
      header={
        <View style={{ gap: spacing.lg }}>
          {banner ? <Banner live message={banner} /> : null}
          <View style={{ gap: spacing.xs }}>
            <Text variant="title">{request.organization.name}</Text>
            <Text color="textMuted">
              {format(texts.changeSent, { when: formatRequestedAt(request.createdAt) })}
            </Text>
            <BadgeLine badges={[requestBadge(request.status)]} />
          </View>
        </View>
      }
    >
      <SectionHeader title={texts.whatChanges} />
      <FactGrid facts={changeFacts(request)} />

      <SectionHeader title={texts.requestedBy} />
      <ListGroup>
        <AdminPersonRow
          user={request.requestedBy}
          subtitle={enumLabel('MembershipRole', 'Owner')}
        />
        <ListRow
          title={texts.openOrganization}
          onPress={() =>
            router.push({
              pathname: adminRoutes.organization,
              params: { id: request.organization.id },
            })
          }
        />
      </ListGroup>

      <SectionHeader title={texts.earlierRequests} />
      {request.earlierRequests.length > 0 ? (
        <ListGroup>
          {request.earlierRequests.map((earlier) => (
            <EarlierRequestRow key={earlier.id} request={earlier} />
          ))}
        </ListGroup>
      ) : (
        <Text color="textMuted">{texts.noEarlierRequest}</Text>
      )}
    </DetailScreen>
  );
}
