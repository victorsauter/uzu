import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import {
  ADMIN_ORGANIZATIONS_LIMIT,
  adminOrganizationFilters,
  isAdminOrganizationsListCapped,
  useAdminOrganizations,
  useOrganizationsToHandle,
} from '@/api/adminOrganizations';
import type { AdminChangeRequest, AdminOrganization } from '@/api/types';
import {
  AdminChangeRequestRow,
  AdminGate,
  AdminOrganizationRow,
  Chip,
  ChipRow,
  countBadgeText,
  ListGroup,
  ListScreen,
  SectionHeader,
  SkeletonList,
  Text,
} from '@/components';
import { adminRoutes } from '@/lib/adminRoutes';
import { usePullToRefresh, useRefetchOnFocus } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { format, t } from '@/strings';
import { useLargeText, useTheme } from '@/theme';

type Filter = (typeof adminOrganizationFilters)[number];

/**
 * « Organisations », for administrators only (V2 §4.14, mock-ups A2 and A3): what waits for them, then
 * every organisation by its state.
 */
export default function AdminOrganizationsScreen() {
  return (
    <AdminGate>
      <OrganizationLists />
    </AdminGate>
  );
}

function OrganizationLists() {
  const router = useGuardedRouter();
  const largeText = useLargeText();
  const [filter, setFilter] = useState<Filter>('Pending');
  const waiting = filter === 'Pending';

  // Read whatever the filter: the first chip carries their count.
  const { organizations: toApprove, changeRequests, counts } = useOrganizationsToHandle();
  const filtered = useAdminOrganizations(filter);
  const shown = waiting ? [toApprove, changeRequests] : [filtered];
  const refetchToHandle = () => Promise.all([toApprove.refetch(), changeRequests.refetch()]);
  const refetchAll = () =>
    waiting ? refetchToHandle() : Promise.all([refetchToHandle(), filtered.refetch()]);
  // What the filter of the moment shows: read when the focus comes back, not when the filter changes.
  const latest = useRef(refetchAll);
  useEffect(() => {
    latest.current = refetchAll;
  });
  useRefetchOnFocus(useCallback(() => latest.current(), []));
  const pull = usePullToRefresh(refetchAll);

  const failed = shown.find((query) => query.isError);
  const empty = waiting ? counts?.total === 0 : filtered.data?.length === 0;
  const status = failed
    ? 'error'
    : shown.some((query) => query.isPending)
      ? 'loading'
      : empty
        ? 'empty'
        : 'ready';

  const openOrganization = (id: string) =>
    router.push({ pathname: adminRoutes.organization, params: { id } });

  const chips = adminOrganizationFilters.map((value) => {
    const label = t.adminOrganizations.filters[value];
    const count = value === 'Pending' ? (counts?.total ?? 0) : 0;
    return (
      <Chip
        key={value}
        label={label}
        role="radio"
        selected={filter === value}
        count={count}
        accessibilityLabel={
          count > 0
            ? format(t.adminOrganizations.filterA11y, {
                filter: label,
                count: countBadgeText(count),
              })
            : undefined
        }
        onPress={() => setFilter(value)}
      />
    );
  });

  return (
    <ListScreen
      edges={['left', 'right', 'bottom']}
      filters={
        <ChipRow
          wrap={largeText}
          accessibilityRole="radiogroup"
          accessibilityLabel={t.adminOrganizations.filterLabel}
        >
          {chips}
        </ChipRow>
      }
      status={status}
      loading={<SkeletonList shape="listItem" />}
      error={{ error: failed?.error, onRetry: () => void refetchAll() }}
      empty={{ ...t.adminOrganizations.empty[filter], expression: 'asleep' }}
      testID="admin-organizations"
      {...pull}
    >
      {waiting ? (
        <ToHandle
          organizations={toApprove.data ?? []}
          changeRequests={changeRequests.data ?? []}
          onOpenOrganization={openOrganization}
          onOpenRequest={(id) =>
            router.push({ pathname: adminRoutes.changeRequest, params: { id } })
          }
        />
      ) : (
        <ByLastEvent organizations={filtered.data ?? []} onOpen={openOrganization} />
      )}
    </ListScreen>
  );
}

/** The sentence that says the order, then one for each list cut at the most the API gives. */
function Intro({ order, capped }: { order: string; capped: (string | false)[] }) {
  const { spacing } = useTheme();
  return (
    // 16 under the chips and above the list, as drawn: the template puts 12 between its blocks.
    <View style={{ marginTop: spacing.xs, marginBottom: spacing.lg }}>
      <Text variant="caption" color="textMuted">
        {order}
      </Text>
      {capped.map((sentence) =>
        sentence ? (
          <Text key={sentence} variant="caption" color="textMuted" accessibilityLiveRegion="polite">
            {format(sentence, { count: ADMIN_ORGANIZATIONS_LIMIT })}
          </Text>
        ) : null,
      )}
    </View>
  );
}

/** The figure of a section: its rows, « 100 ou plus » when the list came back full. */
const figureOf = (count: number) =>
  isAdminOrganizationsListCapped(count)
    ? format(t.adminOrganizations.atLeast, { count })
    : String(count);

/** « À traiter »: the two sections, each with its count and the oldest first. An empty one is hidden. */
function ToHandle({
  organizations,
  changeRequests,
  onOpenOrganization,
  onOpenRequest,
}: {
  organizations: readonly AdminOrganization[];
  changeRequests: readonly AdminChangeRequest[];
  onOpenOrganization: (id: string) => void;
  onOpenRequest: (id: string) => void;
}) {
  return (
    <View>
      <Intro
        order={t.adminOrganizations.oldestFirst}
        capped={[
          isAdminOrganizationsListCapped(organizations.length) &&
            t.adminOrganizations.cappedToApprove,
          isAdminOrganizationsListCapped(changeRequests.length) &&
            t.adminOrganizations.cappedChanges,
        ]}
      />
      {organizations.length > 0 ? (
        <>
          <SectionHeader
            first
            title={t.adminOrganizations.toApprove}
            figure={figureOf(organizations.length)}
            figureVariant="label"
          />
          <ListGroup>
            {organizations.map((organization) => (
              <AdminOrganizationRow
                key={organization.id}
                variant="waiting"
                organization={organization}
                onPress={() => onOpenOrganization(organization.id)}
              />
            ))}
          </ListGroup>
        </>
      ) : null}
      {changeRequests.length > 0 ? (
        <>
          <SectionHeader
            first={organizations.length === 0}
            title={t.adminOrganizations.changes}
            figure={figureOf(changeRequests.length)}
            figureVariant="label"
          />
          <ListGroup>
            {changeRequests.map((request) => (
              <AdminChangeRequestRow
                key={request.id}
                request={request}
                onPress={() => onOpenRequest(request.id)}
              />
            ))}
          </ListGroup>
        </>
      ) : null}
    </View>
  );
}

/** « Toutes », « Validées », « Refusées »: one list, what moved last at the top (the order of the API). */
function ByLastEvent({
  organizations,
  onOpen,
}: {
  organizations: readonly AdminOrganization[];
  onOpen: (id: string) => void;
}) {
  return (
    <View>
      <Intro
        order={t.adminOrganizations.latestFirst}
        capped={[
          isAdminOrganizationsListCapped(organizations.length) && t.adminOrganizations.capped,
        ]}
      />
      <ListGroup>
        {organizations.map((organization) => (
          <AdminOrganizationRow
            key={organization.id}
            variant="event"
            organization={organization}
            onPress={() => onOpen(organization.id)}
          />
        ))}
      </ListGroup>
    </View>
  );
}
