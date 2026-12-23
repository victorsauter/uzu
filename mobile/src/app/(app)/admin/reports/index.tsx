import { useState } from 'react';
import { REPORTS_LIMIT, useAdminReports } from '@/api/admin';
import { enumValues, type ReportStatus } from '@/api/enums';
import {
  AdminGate,
  AdminReportRow,
  Chip,
  ChipRow,
  ListGroup,
  ListScreen,
  SkeletonList,
  Text,
} from '@/components';
import { usePullToRefresh, useRefetchOnFocus } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, format, t } from '@/strings';
import { useLargeText } from '@/theme';

/** « Modération »: the reports, one status at a time (open first), oldest first. Administrators only. */
export default function ModerationScreen() {
  return (
    <AdminGate>
      <ReportList />
    </AdminGate>
  );
}

const statusOptions = enumValues.ReportStatus.map((value) => ({
  value,
  label: enumLabel('ReportStatus', value),
}));

function ReportList() {
  const router = useGuardedRouter();
  const [status, setStatus] = useState<ReportStatus>('Open');
  const reports = useAdminReports(status);
  useRefetchOnFocus(reports.refetch);
  const pull = usePullToRefresh(() => reports.refetch());
  const largeText = useLargeText();

  const items = reports.data ?? [];
  const screenStatus = reports.isPending
    ? 'loading'
    : reports.isError
      ? 'error'
      : items.length === 0
        ? 'empty'
        : 'ready';

  const filters = (
    <ChipRow
      wrap={largeText}
      accessibilityRole="radiogroup"
      accessibilityLabel={t.admin.statusFilter}
    >
      {statusOptions.map((option) => (
        <Chip
          key={option.value}
          label={option.label}
          role="radio"
          selected={status === option.value}
          onPress={() => setStatus(option.value)}
        />
      ))}
    </ChipRow>
  );

  return (
    <ListScreen
      edges={['left', 'right', 'bottom']}
      filters={filters}
      status={screenStatus}
      loading={<SkeletonList shape="listItem" />}
      error={{ error: reports.error, onRetry: () => reports.refetch() }}
      empty={{ title: t.admin.emptyTitle, message: t.admin.emptyMessage }}
      testID="admin-reports"
      {...pull}
    >
      <Text variant="caption" color="textMuted">
        {t.admin.listIntro}
      </Text>
      {items.length >= REPORTS_LIMIT ? (
        <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
          {format(t.admin.listCapped, { count: REPORTS_LIMIT })}
        </Text>
      ) : null}
      <ListGroup>
        {items.map((item) => (
          <AdminReportRow
            key={item.id}
            report={item}
            onPress={() =>
              router.push({ pathname: '/admin/reports/[id]', params: { id: item.id } })
            }
          />
        ))}
      </ListGroup>
    </ListScreen>
  );
}
