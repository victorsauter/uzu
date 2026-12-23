import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, View } from 'react-native';

import {
  useAdminReport,
  useRemoveReportContent,
  useRestoreReportContent,
  useSetUserSuspended,
  useUpdateReportStatus,
} from '@/api/admin';
import type { ReportStatus, UserStatus } from '@/api/enums';
import { errorMessage } from '@/api/errors';
import { isRefusedForGood } from '@/api/refusals';
import type { AdminReport, UserSummary } from '@/api/types';
import { useSession } from '@/auth';
import {
  AdminGate,
  Avatar,
  Badge,
  Banner,
  Button,
  Card,
  DetailScreen,
  ListGroup,
  ListRow,
  PhotoGrid,
  ReportStatusBadge,
  SectionHeader,
  SkeletonList,
  Text,
  TextField,
} from '@/components';
import {
  REMOVAL_REASON_MAX,
  canRemoveContent,
  canRestoreContent,
  closingMayErase,
  nextStatuses,
  reportSubject,
  validateRemovalReason,
} from '@/lib/admin';
import { confirmDestructive } from '@/lib/confirm';
import { formatWalkStart } from '@/lib/dates';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * A report as an administrator handles it: what the reporter wrote, the content as it was and as
 * it is, the people involved, and the actions the state allows. Administrators only. A private
 * message appears here only as its copy and its current text: never the conversation around it.
 */
export default function ReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AdminGate>
      <ReportDetail id={id ?? ''} />
    </AdminGate>
  );
}

function ReportDetail({ id }: { id: string }) {
  const { spacing } = useTheme();
  const report = useAdminReport(id);
  // Refusal of any action of the page: a banner at its top (ADR 0077).
  const [actionError, setActionError] = useState<string | null>(null);
  const data = report.data;
  // Read again under the reason being written, it may fail: the page stays, unless it is gone or refused.
  const failed = report.isLoadingError || isRefusedForGood(report);
  return (
    <DetailScreen
      scrollToTopOn={actionError}
      status={report.isPending ? 'loading' : failed ? 'error' : 'ready'}
      loading={<SkeletonList shape="detail" count={1} />}
      error={{
        error: report.error,
        notFoundTitle: t.admin.notFoundTitle,
        onRetry: () => report.refetch(),
      }}
      header={
        data ? (
          <View style={{ gap: spacing.sm }}>
            {actionError ? <Banner live message={actionError} /> : null}
            <Text variant="title">{enumLabel('ReportType', data.type)}</Text>
            <Text color="textMuted">{reportSubject(data)}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              <ReportStatusBadge status={data.status} />
              <Badge label={formatWalkStart(data.createdAt)} icon="clock" />
            </View>
          </View>
        ) : undefined
      }
    >
      {data ? (
        <>
          <FactsCard report={data} />
          <ContentCard report={data} />
          <PeopleCard report={data} />
          <ActionsCard report={data} onError={setActionError} />
        </>
      ) : null}
    </DetailScreen>
  );
}

function FactsCard({ report }: { report: AdminReport }) {
  return (
    <>
      <SectionHeader title={t.admin.factsTitle} />
      <Card>
        <Text selectable>{report.facts}</Text>
        {report.adminNote ? (
          <>
            <Text variant="label">{t.admin.noteTitle}</Text>
            <Text selectable>{report.adminNote}</Text>
          </>
        ) : null}
      </Card>
    </>
  );
}

/** The reported content as it was (the copy kept with the report) and as it is now. */
function ContentCard({ report }: { report: AdminReport }) {
  const { spacing } = useTheme();
  const { content, contentKind } = report;
  if (!contentKind || !content) return null;
  return (
    <>
      <SectionHeader title={t.admin.contentTitle} />
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          <Badge label={enumLabel('ReportContentKind', contentKind)} tone="primary" />
          {!content.exists ? (
            <Badge label={t.admin.stateDeleted} tone="danger" />
          ) : content.removedAt ? (
            <Badge
              label={format(t.admin.stateRemoved, { date: formatWalkStart(content.removedAt) })}
              tone="danger"
            />
          ) : (
            <Badge label={t.admin.stateVisible} />
          )}
          {content.purged ? <Badge label={t.admin.statePurged} tone="warning" /> : null}
        </View>
        {contentKind === 'Message' ? <Banner tone="info" message={t.admin.messagePrivacy} /> : null}
        <Text variant="label">{t.admin.snapshotTitle}</Text>
        <Text selectable color={report.contentSnapshot ? 'text' : 'textMuted'}>
          {report.contentSnapshot || t.admin.noText}
        </Text>
        {content.exists ? (
          <>
            <Text variant="label">{t.admin.currentTitle}</Text>
            <Text selectable color={content.currentText ? 'text' : 'textMuted'}>
              {content.currentText || t.admin.noText}
            </Text>
            {content.photos.length > 0 ? <PhotoGrid photos={content.photos} /> : null}
          </>
        ) : null}
      </Card>
    </>
  );
}

function PersonRow({ user, role }: { user: UserSummary; role: string }) {
  const router = useGuardedRouter();
  return (
    <ListRow
      title={user.displayName}
      subtitle={role}
      accessibilityLabel={`${format(t.admin.openProfile, { name: user.displayName })}, ${role}`}
      avatar={<Avatar name={user.displayName} photo={user} size="md" />}
      onPress={() => router.push({ pathname: '/users/[id]', params: { id: user.id } })}
    />
  );
}

/** Everyone the report names, each with a link to their profile. */
function PeopleCard({ report }: { report: AdminReport }) {
  const { spacing } = useTheme();
  const rows: ReactNode[] = [];
  if (report.reporter) {
    rows.push(<PersonRow key="reporter" user={report.reporter} role={t.admin.roleReporter} />);
  }
  if (report.targetUser) {
    rows.push(
      <PersonRow
        key="target"
        user={report.targetUser}
        role={report.contentKind ? t.admin.roleAuthor : t.admin.roleReported}
      />,
    );
  }
  for (const member of report.targetDog?.members ?? []) {
    rows.push(
      <PersonRow
        key={`dog-${member.user.id}`}
        user={member.user}
        role={format(t.admin.roleDogMember, {
          role: enumLabel('DogMemberRole', member.role),
          dog: report.targetDog?.name ?? '',
        })}
      />,
    );
  }
  return (
    <>
      <SectionHeader title={t.admin.peopleTitle} />
      {report.reporter ? null : (
        <Text color="textMuted" style={{ marginBottom: spacing.md }}>
          {t.admin.reportedByUnknown}
        </Text>
      )}
      {rows.length > 0 ? <ListGroup>{rows}</ListGroup> : null}
    </>
  );
}

const statusLabel: Record<ReportStatus, string> = {
  Reviewed: t.admin.markReviewed,
  Closed: t.admin.close,
  Open: t.admin.reopen,
};

/** What the state of the report allows: change its status, remove or restore its content, suspend or reinstate the person. */
function ActionsCard({
  report,
  onError,
}: {
  report: AdminReport;
  /** The refusal to show at the top of the page, or `null` when an action starts. */
  onError: (message: string | null) => void;
}) {
  const { spacing } = useTheme();
  const updateStatus = useUpdateReportStatus(report.id);
  const restore = useRestoreReportContent(report.id);

  const fail = (cause: unknown) => onError(errorMessage(cause));
  const start = () => onError(null);

  function changeStatus(next: ReportStatus) {
    start();
    updateStatus.mutate(next, { onError: fail });
  }

  function askStatus(next: ReportStatus) {
    // Closing is what lets the files of removed content be erased, for good.
    if (next === 'Closed' && closingMayErase(report)) {
      confirmDestructive({
        title: t.admin.closeConfirmTitle,
        message: t.admin.closeConfirmMessage,
        confirmLabel: t.admin.closeConfirm,
        onConfirm: () => changeStatus(next),
      });
    } else {
      changeStatus(next);
    }
  }

  return (
    <>
      <SectionHeader title={t.admin.actionsTitle} />
      <Card style={{ gap: spacing.md }}>
        <View style={{ gap: spacing.sm }}>
          <Text variant="label">{t.admin.statusTitle}</Text>
          {nextStatuses(report.status).map((next) => (
            <Button
              key={next}
              label={statusLabel[next]}
              variant="tonal"
              loading={updateStatus.isPending && updateStatus.variables === next}
              onPress={() => askStatus(next)}
            />
          ))}
        </View>

        {canRemoveContent(report) ? (
          <RemoveContent reportId={report.id} onStart={start} onFail={fail} />
        ) : null}
        {canRestoreContent(report) ? (
          <View style={{ gap: spacing.sm }}>
            <Text variant="label">{t.admin.restoreTitle}</Text>
            <Button
              label={t.admin.restoreButton}
              variant="tonal"
              loading={restore.isPending}
              onPress={() => {
                start();
                restore.mutate(undefined, { onError: fail });
              }}
            />
          </View>
        ) : null}
        {report.content?.removedAt && report.content.purged ? (
          <Text color="textMuted">{t.admin.purgedNote}</Text>
        ) : null}

        {report.targetUser ? (
          <AccountActions user={report.targetUser} onStart={start} onFail={fail} />
        ) : null}
      </Card>
    </>
  );
}

/** The reason is required (3 to 500 characters) and a confirmation says the author will be told. */
function RemoveContent({
  reportId,
  onStart,
  onFail,
}: {
  reportId: string;
  onStart: () => void;
  onFail: (error: unknown) => void;
}) {
  const { spacing } = useTheme();
  const remove = useRemoveReportContent(reportId);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();

  function ask() {
    onStart();
    const found = validateRemovalReason(reason);
    setReasonError(found);
    if (found) return;
    confirmDestructive({
      title: t.admin.removeConfirmTitle,
      message: t.admin.removeConfirmMessage,
      confirmLabel: t.admin.removeConfirm,
      onConfirm: () => remove.mutate(reason.trim(), { onError: onFail }),
    });
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="label">{t.admin.removeTitle}</Text>
      <TextField
        name="reason"
        label={t.admin.removeReason}
        value={reason}
        onChangeText={(value) => {
          setReason(value);
          setReasonError(undefined);
        }}
        error={reasonError}
        hint={t.admin.removeReasonHint}
        maxLength={REMOVAL_REASON_MAX}
        multiline
      />
      <Button
        label={t.admin.removeButton}
        variant="dangerSoft"
        loading={remove.isPending}
        onPress={ask}
      />
    </View>
  );
}

/**
 * Suspension of the account the report is about (the author of a content, or the person
 * reported). The report does not say whether the account is suspended: until a button has been
 * used both are offered (each is harmless twice); afterwards only the one that still changes
 * something. An administrator never sees the buttons for their own account.
 */
function AccountActions({
  user,
  onStart,
  onFail,
}: {
  user: UserSummary;
  onStart: () => void;
  onFail: (error: unknown) => void;
}) {
  const { spacing } = useTheme();
  const { user: me } = useSession();
  const setSuspended = useSetUserSuspended();
  const [known, setKnown] = useState<UserStatus | null>(null);
  if (me?.id === user.id) return null;

  function ask(suspend: boolean) {
    const name = user.displayName;
    Alert.alert(
      format(suspend ? t.admin.suspendConfirmTitle : t.admin.unsuspendConfirmTitle, { name }),
      suspend ? t.admin.suspendConfirmMessage : t.admin.unsuspendConfirmMessage,
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: suspend ? t.admin.suspendConfirm : t.admin.unsuspendConfirm,
          style: suspend ? 'destructive' : 'default',
          onPress: () => {
            onStart();
            setSuspended.mutate(
              { userId: user.id, suspend },
              { onSuccess: (result) => setKnown(result.status), onError: onFail },
            );
          },
        },
      ],
    );
  }

  const busy = (suspend: boolean) =>
    setSuspended.isPending && setSuspended.variables?.suspend === suspend;
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="label">{format(t.admin.accountTitle, { name: user.displayName })}</Text>
      {known ? (
        <Text color="textMuted" accessibilityLiveRegion="polite">
          {known === 'Suspended' ? t.admin.accountSuspended : t.admin.accountActive}
        </Text>
      ) : null}
      {known !== 'Suspended' ? (
        <Button
          label={t.admin.suspendButton}
          variant="dangerSoft"
          loading={busy(true)}
          onPress={() => ask(true)}
        />
      ) : null}
      {known !== 'Active' ? (
        <Button
          label={t.admin.unsuspendButton}
          variant="tonal"
          loading={busy(false)}
          onPress={() => ask(false)}
        />
      ) : null}
    </View>
  );
}
