import { View } from 'react-native';

import type { ReportStatus } from '@/api/enums';
import type { AdminReport } from '@/api/types';
import { formatWalkStart } from '@/lib/dates';
import { reportSubject } from '@/lib/admin';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Badge, type BadgeTone } from './Badge';
import { Card } from './Card';
import { Icon } from './Icon';
import { ListItem } from './ListItem';

const statusTone: Record<ReportStatus, BadgeTone> = {
  Open: 'warning',
  Reviewed: 'info',
  Closed: 'neutral',
};

/** « Ouvert », « Examiné » or « Clos », in the tone of its urgency. */
export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  return <Badge label={enumLabel('ReportStatus', status)} tone={statusTone[status]} />;
}

export interface AdminReportRowProps {
  report: AdminReport;
  onPress: () => void;
}

/** One report of the moderation list: its category, what it is about, when, its status and whether its content is removed. */
export function AdminReportRow({ report, onPress }: AdminReportRowProps) {
  const { spacing } = useTheme();
  const type = enumLabel('ReportType', report.type);
  const subject = reportSubject(report);
  const status = enumLabel('ReportStatus', report.status);
  return (
    <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
      <ListItem
        title={type}
        subtitle={`${subject} · ${formatWalkStart(report.createdAt)}`}
        accessibilityLabel={format(t.admin.rowA11y, { type, subject, status })}
        below={
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 4 }}>
            <ReportStatusBadge status={report.status} />
            {report.content?.removedAt ? (
              <Badge label={t.admin.removedBadge} tone="danger" />
            ) : null}
          </View>
        }
        right={<Icon name="chevron" size="sm" color="textMuted" />}
        onPress={onPress}
      />
    </Card>
  );
}
