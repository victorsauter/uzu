import { View } from 'react-native';

import type { ReportStatus } from '@/api/enums';
import type { AdminReport } from '@/api/types';
import { formatWalkStart } from '@/lib/dates';
import { reportSubject } from '@/lib/admin';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

import type { BadgeTone } from './Badge';
import { BadgeLine, type BadgeText } from './BadgeLine';
import { ListRow } from './ListRow';

const statusTone: Record<ReportStatus, BadgeTone> = {
  Open: 'warning',
  Reviewed: 'info',
  Closed: 'neutral',
};

/** « Ouvert », « Examiné » or « Clos », in the tone of its urgency. */
export function reportStatusBadge(status: ReportStatus): BadgeText {
  return { label: enumLabel('ReportStatus', status), tone: statusTone[status] };
}

export interface AdminReportRowProps {
  report: AdminReport;
  onPress: () => void;
}

/**
 * One report of « Signalements », a `ListRow` of a `ListGroup` (charter 4.8): its category, what
 * it is about and when, then its status and whether its content is removed, in badges.
 */
export function AdminReportRow({ report, onPress }: AdminReportRowProps) {
  const { spacing } = useTheme();
  const type = enumLabel('ReportType', report.type);
  const subject = reportSubject(report);
  const status = enumLabel('ReportStatus', report.status);
  return (
    <ListRow
      title={type}
      subtitle={`${subject} · ${formatWalkStart(report.createdAt)}`}
      accessibilityLabel={format(t.admin.rowA11y, { type, subject, status })}
      below={
        <View style={{ marginTop: spacing.xs }}>
          <BadgeLine
            badges={[
              reportStatusBadge(report.status),
              ...(report.content?.removedAt
                ? [{ label: t.admin.removedBadge, tone: 'danger' as const }]
                : []),
            ]}
          />
        </View>
      }
      onPress={onPress}
    />
  );
}
