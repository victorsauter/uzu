import { useState } from 'react';
import { FlatList, View } from 'react-native';

import { REPORTS_LIMIT, useAdminReports } from '@/api/admin';
import { enumValues, type ReportStatus } from '@/api/enums';
import {
  AdminGate,
  AdminReportRow,
  ChoiceGroup,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  Text,
} from '@/components';
import { useRefetchOnFocus } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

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
  const { spacing } = useTheme();
  const [status, setStatus] = useState<ReportStatus>('Open');
  const reports = useAdminReports(status);
  useRefetchOnFocus(reports.refetch);

  const filters = (
    <View style={{ gap: spacing.sm, marginBottom: spacing.md }}>
      <ChoiceGroup
        accessibilityLabel={t.admin.statusFilter}
        options={statusOptions}
        value={status}
        onChange={setStatus}
      />
      <Text variant="caption" color="textMuted">
        {t.admin.listIntro}
      </Text>
      {reports.data && reports.data.length >= REPORTS_LIMIT ? (
        <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
          {format(t.admin.listCapped, { count: REPORTS_LIMIT })}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen scroll={false} edges={['left', 'right', 'bottom']}>
      <FlatList
        data={reports.data ?? []}
        keyExtractor={(report) => report.id}
        contentContainerStyle={{ gap: spacing.md, flexGrow: 1 }}
        refreshing={reports.isRefetching}
        onRefresh={() => void reports.refetch()}
        ListHeaderComponent={filters}
        ListEmptyComponent={
          reports.isPending ? (
            <LoadingState />
          ) : reports.isError ? (
            <ErrorState error={reports.error} onRetry={() => reports.refetch()} />
          ) : (
            <EmptyState icon="info" title={t.admin.emptyTitle} message={t.admin.emptyMessage} />
          )
        }
        renderItem={({ item }) => (
          <AdminReportRow
            report={item}
            onPress={() =>
              router.push({ pathname: '/admin/reports/[id]', params: { id: item.id } })
            }
          />
        )}
      />
    </Screen>
  );
}
