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
import type { AdminReport, UserSummary } from '@/api/types';
import { useSession } from '@/auth';
import {
  AdminGate,
  Avatar,
  Badge,
  Banner,
  Button,
  Card,
  ErrorState,
  ListItem,
  LoadingState,
  PhotoGrid,
  ReportStatusBadge,
  Screen,
  Text,
  TextField,
  Icon,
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

  if (report.isPending) {
    return (
      <Screen scroll={false}>
        <LoadingState />
      </Screen>
    );
  }
  if (report.isError) {
    return (
      <Screen scroll={false}>
        <ErrorState
          error={report.error}
          notFoundTitle={t.admin.notFoundTitle}
          onRetry={() => report.refetch()}
        />
      </Screen>
    );
  }
  const data = report.data;
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <View style={{ gap: spacing.sm }}>
        <Text variant="title">{enumLabel('ReportType', data.type)}</Text>
        <Text color="textMuted">{reportSubject(data)}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          <ReportStatusBadge status={data.status} />
          <Badge label={formatWalkStart(data.createdAt)} icon="clock" />
        </View>
      </View>
      <FactsCard report={data} />
      <ContentCard report={data} />
      <PeopleCard report={data} />
      <ActionsCard report={data} />
    </Screen>
  );
}

function FactsCard({ report }: { report: AdminReport }) {
  return (
    <Card>
      <Text variant="heading">{t.admin.factsTitle}</Text>
      <Text selectable>{report.facts}</Text>
      {report.adminNote ? (
        <>
          <Text variant="label">{t.admin.noteTitle}</Text>
          <Text selectable>{report.adminNote}</Text>
        </>
      ) : null}
    </Card>
  );
}

/** The reported content as it was (the copy kept with the report) and as it is now. */
function ContentCard({ report }: { report: AdminReport }) {
  const { spacing } = useTheme();
  const { content, contentKind } = report;
  if (!contentKind || !content) return null;
  return (
    <Card>
      <Text variant="heading">{t.admin.contentTitle}</Text>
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
  );
}

function PersonRow({ user, role }: { user: UserSummary; role: string }) {
  const router = useGuardedRouter();
  return (
    <ListItem
      title={user.displayName}
      subtitle={role}
      accessibilityLabel={format(t.admin.openProfile, { name: user.displayName })}
      left={<Avatar name={user.displayName} photoUrl={user.photoUrl} size={40} />}
      right={<Icon name="chevron" size={16} color="textMuted" />}
      onPress={() => router.push({ pathname: '/users/[id]', params: { id: user.id } })}
    />
  );
}

/** Everyone the report names, each with a link to their profile. */
function PeopleCard({ report }: { report: AdminReport }) {
  const { colors, spacing } = useTheme();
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
    <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
      <Text variant="heading" style={{ padding: spacing.lg, paddingBottom: spacing.sm }}>
        {t.admin.peopleTitle}
      </Text>
      {report.reporter ? null : (
        <Text
          color="textMuted"
          style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}
        >
          {t.admin.reportedByUnknown}
        </Text>
      )}
      {rows.map((row, index) => (
        <View key={index} style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
          {row}
        </View>
      ))}
    </Card>
  );
}

const statusLabel: Record<ReportStatus, string> = {
  Reviewed: t.admin.markReviewed,
  Closed: t.admin.close,
  Open: t.admin.reopen,
};

/** What the state of the report allows: change its status, remove or restore its content, suspend or reinstate the person. */
function ActionsCard({ report }: { report: AdminReport }) {
  const { spacing } = useTheme();
  const updateStatus = useUpdateReportStatus(report.id);
  const restore = useRestoreReportContent(report.id);
  const [error, setError] = useState<string | null>(null);

  const fail = (cause: unknown) => setError(errorMessage(cause));
  const start = () => setError(null);

  function changeStatus(next: ReportStatus) {
    start();
    updateStatus.mutate(next, { onError: fail });
  }

  function askStatus(next: ReportStatus) {
    // Closing is what lets the files of removed content be erased, for good.
    if (next === 'Closed' && closingMayErase(report)) {
      Alert.alert(t.admin.closeConfirmTitle, t.admin.closeConfirmMessage, [
        { text: t.common.cancel, style: 'cancel' },
        { text: t.admin.closeConfirm, style: 'destructive', onPress: () => changeStatus(next) },
      ]);
    } else {
      changeStatus(next);
    }
  }

  return (
    <Card style={{ gap: spacing.md }}>
      <Text variant="heading">{t.admin.actionsTitle}</Text>
      {error ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      <View style={{ gap: spacing.sm }}>
        <Text variant="label">{t.admin.statusTitle}</Text>
        {nextStatuses(report.status).map((next) => (
          <Button
            key={next}
            label={statusLabel[next]}
            variant="secondary"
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
            variant="secondary"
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
    Alert.alert(t.admin.removeConfirmTitle, t.admin.removeConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.admin.removeConfirm,
        style: 'destructive',
        onPress: () => remove.mutate(reason.trim(), { onError: onFail }),
      },
    ]);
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
        variant="danger"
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
          variant="danger"
          loading={busy(true)}
          onPress={() => ask(true)}
        />
      ) : null}
      {known !== 'Active' ? (
        <Button
          label={t.admin.unsuspendButton}
          variant="secondary"
          loading={busy(false)}
          onPress={() => ask(false)}
        />
      ) : null}
    </View>
  );
}
