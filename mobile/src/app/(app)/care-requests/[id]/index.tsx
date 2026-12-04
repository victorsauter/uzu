import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Alert, View } from 'react-native';

import {
  useAcceptCareApplication,
  useApplyToCareRequest,
  useCancelCareRequest,
  useCareCandidates,
  useCareRequest,
  useDeclineCareApplication,
  useStopCareSeries,
  useWithdrawCareApplication,
} from '@/api/care';
import { useMyDogs } from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import { useReviewedPerson } from '@/api/reviews';
import type { CareApplication, CareCandidate, CareRequest } from '@/api/types';
import { useSession } from '@/auth';
import {
  ActionMenu,
  Avatar,
  Badge,
  Banner,
  Button,
  CandidateRow,
  Card,
  CareDisclaimer,
  CareFacts,
  DetailScreen,
  EmptyState,
  ErrorState,
  LegalCategoryBadge,
  ListGroup,
  ListRow,
  ReviewPrompt,
  SectionHeader,
  SkeletonList,
  Text,
  TextField,
  firstName,
  type ActionBarProps,
  type ActionMenuAction,
  type CareFact,
} from '@/components';
import { careLimits, careTitle, dogNames, formatCarePeriod, hasLegalCategoryDog } from '@/lib/care';
import { useCareDisclaimer } from '@/lib/careDisclaimer';
import { useRefetchOnFocus } from '@/lib/hooks';
import { formatDate } from '@/lib/dates';
import { dogsICanRequestCareFor } from '@/lib/dogMembers';
import { useGuardedRouter } from '@/lib/navigation';
import { reportHref } from '@/lib/report';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/** Where the care happens, as the request says it: a walk starts from the owner's home. */
function placeText(request: Pick<CareRequest, 'kind' | 'place'>): string {
  if (request.kind === 'OneOffWalk') return t.care.placeWalk;
  return enumLabel('CarePlace', request.place);
}

function repeatText(request: CareRequest): string | null {
  if (!request.repeatWeekly) return null;
  if (request.seriesStopped) return t.care.seriesStopped;
  return request.repeatUntil
    ? format(t.care.repeatsWeeklyUntil, { date: formatDate(request.repeatUntil) })
    : t.care.repeatsWeekly;
}

/**
 * A care request, on the detail template (charter 5.1). Its creator (and the other owners of its
 * dogs) see the ranked candidates, accept or decline an application, offer a walk first to a
 * stranger, cancel the request or stop its repetition. Anyone else sees the request (the commune
 * only, never an address), proposes their help with an optional message, withdraws their
 * application, or answers the invitation they received. The disclaimer comes before the first
 * application, once per device. Secondary and destructive actions are in the « … » menu; the one
 * primary action (propose my help, accept the invitation) is docked.
 */
export default function CareRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const request = useCareRequest(id);
  const myDogs = useMyDogs();
  useRefetchOnFocus(request.refetch);

  if (request.isPending) {
    return (
      <DetailScreen
        status="loading"
        loading={<SkeletonList shape="detail" count={1} testID="care-request-skeleton" />}
      />
    );
  }
  if (request.isError) {
    return (
      <DetailScreen
        status="error"
        error={<ErrorState error={request.error} onRetry={() => request.refetch()} />}
      />
    );
  }
  const data = request.data;
  const isCreator = data.createdBy !== null && data.createdBy.id === user?.id;
  const ownedIds = new Set(dogsICanRequestCareFor(myDogs.data ?? []).map((dog) => dog.id));
  const ownerSide = isCreator || data.dogs.some((dog) => ownedIds.has(dog.id));
  return (
    <CareRequestView
      request={data}
      ownerSide={ownerSide}
      isCreator={isCreator}
      refetchRequest={request.refetch}
    />
  );
}

function CareRequestView({
  request,
  ownerSide,
  isCreator,
  refetchRequest,
}: {
  request: CareRequest;
  ownerSide: boolean;
  isCreator: boolean;
  refetchRequest: () => Promise<unknown>;
}) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const { user } = useSession();
  const reviewedPerson = useReviewedPerson(request, user?.id);
  const [actionError, setActionError] = useState<string | null>(null);
  // Pulled by the person only: background refetches do not show the spinner.
  const [refreshing, setRefreshing] = useState(false);
  // Applications arrive while the creator stays here: read them again with the request.
  const candidates = useCareCandidates(request.id, ownerSide);
  const refetchCandidates = candidates.refetch;
  useRefetchOnFocus(
    useCallback(
      () => (ownerSide ? refetchCandidates() : undefined),
      [ownerSide, refetchCandidates],
    ),
  );
  const cancel = useCancelCareRequest(request.id);
  const stopSeries = useStopCareSeries(request.id);
  const onError = (error: unknown) => setActionError(errorMessage(error));
  const carer = useCarerSide(request, {
    enabled: !ownerSide,
    onError,
    clearError: () => setActionError(null),
  });
  const active = request.status === 'Open' || request.status === 'Confirmed';
  const repeat = repeatText(request);
  const canStopSeries =
    active &&
    request.repeatWeekly &&
    !request.seriesStopped &&
    (ownerSide || request.myApplication?.status === 'Accepted');

  function confirmCancel() {
    setActionError(null);
    Alert.alert(
      t.care.cancelRequestTitle,
      format(t.care.cancelRequestMessage, { names: dogNames(request.dogs) }),
      [
        { text: t.care.keep, style: 'cancel' },
        {
          text: t.care.cancelRequest,
          style: 'destructive',
          onPress: () => cancel.mutate(undefined, { onError }),
        },
      ],
    );
  }

  function confirmStopSeries() {
    setActionError(null);
    Alert.alert(t.care.stopSeriesTitle, t.care.stopSeriesMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.care.stopSeriesConfirm,
        style: 'destructive',
        onPress: () => stopSeries.mutate(undefined, { onError }),
      },
    ]);
  }

  // Secondary and destructive actions go to the « … » menu (charter 5.1); « Annuler la demande »
  // comes last, in red.
  const menuActions: ActionMenuAction[] = [
    ...(canStopSeries ? [{ id: 'stopSeries', label: t.care.stopSeries }] : []),
    ...carer.menu,
    ...(!isCreator ? [{ id: 'report', label: t.report.action }] : []),
    ...(ownerSide && active
      ? [{ id: 'cancelRequest', label: t.care.cancelRequest, destructive: true }]
      : []),
  ];
  function onMenuAction(id: string) {
    if (id === 'stopSeries') confirmStopSeries();
    else if (id === 'cancelRequest') confirmCancel();
    else if (id === 'report') {
      router.push(
        reportHref('careRequest', request.id, request.createdBy?.displayName ?? t.care.deletedUser),
      );
    } else carer.onMenuAction(id);
  }

  const facts: CareFact[] = [
    { label: t.care.factPlace, value: placeText(request) },
    ...(request.areaLabel
      ? [{ label: t.care.factArea, value: format(t.care.areaLabel, { area: request.areaLabel }) }]
      : []),
    ...(repeat ? [{ label: t.care.factRepeat, value: repeat }] : []),
  ];

  return (
    <DetailScreen
      testID="care-request"
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        try {
          await Promise.all([refetchRequest(), ownerSide ? refetchCandidates() : null]);
        } finally {
          setRefreshing(false);
        }
      }}
      actionBar={carer.actionBar}
      header={
        <View style={{ gap: spacing.md }}>
          <Stack.Screen options={{ title: t.care.newTitle }} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            <Badge
              label={enumLabel('CareRequestStatus', request.status)}
              tone={request.status === 'Open' ? 'warning' : 'neutral'}
            />
            {ownerSide && request.isPublished ? (
              <Badge label={t.care.published} tone="info" />
            ) : null}
          </View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: spacing.md,
            }}
          >
            <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>
              {careTitle(request)}
            </Text>
            {menuActions.length > 0 ? (
              <ActionMenu
                testID="care-request-menu"
                label={t.care.requestActionsA11y}
                actions={menuActions}
                onAction={onMenuAction}
              />
            ) : null}
          </View>
          <Text color="textMuted">{formatCarePeriod(request.startsAt, request.endsAt)}</Text>
          <CareFacts facts={facts} />
          {isCreator ? (
            <Text color="textMuted">{t.care.byMe}</Text>
          ) : request.createdBy ? (
            <ListGroup>
              <ListRow
                avatar={
                  <Avatar
                    name={request.createdBy.displayName}
                    photo={request.createdBy}
                    size="md"
                  />
                }
                title={format(t.care.by, { name: request.createdBy.displayName })}
                onPress={() =>
                  router.push({ pathname: '/users/[id]', params: { id: request.createdBy!.id } })
                }
              />
            </ListGroup>
          ) : (
            <Text color="textMuted">{format(t.care.by, { name: t.care.deletedUser })}</Text>
          )}
          {ownerSide && request.target ? (
            <Text color="textMuted">
              {format(t.care.targetLine, { name: request.target.displayName })}
            </Text>
          ) : null}
          {actionError ? <Banner tone="danger" message={actionError} /> : null}
          <ReviewPrompt
            request={request}
            other={reviewedPerson}
            onLeave={() =>
              router.push({ pathname: '/care-requests/[id]/review', params: { id: request.id } })
            }
          />
        </View>
      }
    >
      <SectionHeader title={t.care.dogsTitle} />
      <View style={{ gap: spacing.md }}>
        {hasLegalCategoryDog(request.dogs) ? (
          <Banner tone="warning" message={t.dog.legalReminder} />
        ) : null}
        <ListGroup>
          {request.dogs.map((dog) => (
            <ListRow
              key={dog.id}
              title={dog.name}
              subtitle={enumLabel('DogSize', dog.size)}
              avatar={<Avatar name={dog.name} photo={dog} size="md" kind="dog" />}
              below={
                dog.legalCategory !== 'None' ? (
                  <LegalCategoryBadge category={dog.legalCategory} />
                ) : undefined
              }
              onPress={() => router.push({ pathname: '/dogs/[id]', params: { id: dog.id } })}
            />
          ))}
        </ListGroup>
      </View>

      {request.note ? (
        <>
          <SectionHeader title={t.care.noteTitle} />
          <Card>
            <Text>{request.note}</Text>
          </Card>
        </>
      ) : null}

      {request.currentCareId ? (
        <View style={{ paddingTop: spacing.xl }}>
          <Button
            label={t.care.seeCare}
            variant="tonal"
            onPress={() =>
              router.push({ pathname: '/cares/[id]', params: { id: request.currentCareId! } })
            }
          />
        </View>
      ) : null}

      {ownerSide ? (
        <Candidates request={request} candidates={candidates} onError={onError} />
      ) : (
        carer.content
      )}
    </DetailScreen>
  );
}

/** Creator's view: the candidates, ranked by the API, and the answer to each application. */
function Candidates({
  request,
  candidates,
  onError,
}: {
  request: CareRequest;
  candidates: ReturnType<typeof useCareCandidates>;
  onError: (error: unknown) => void;
}) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const accept = useAcceptCareApplication(request.id);
  const decline = useDeclineCareApplication(request.id);
  const busy = accept.isPending || decline.isPending;
  const open = request.status === 'Open';

  function confirmAccept(candidate: CareCandidate) {
    const name = firstName(candidate.carer.displayName);
    Alert.alert(format(t.care.acceptTitle, { name }), format(t.care.acceptMessage, { name }), [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: format(t.care.accept, { name }),
        onPress: () => accept.mutate(candidate.application.id, { onError }),
      },
    ]);
  }

  function confirmDecline(candidate: CareCandidate) {
    const name = firstName(candidate.carer.displayName);
    Alert.alert(format(t.care.declineTitle, { name }), format(t.care.declineMessage, { name }), [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.care.decline,
        style: 'destructive',
        onPress: () => decline.mutate(candidate.application.id, { onError }),
      },
    ]);
  }

  return (
    <View>
      <SectionHeader title={t.care.candidatesTitle} />
      <View style={{ gap: spacing.md }}>
        {candidates.isPending ? (
          <SkeletonList shape="listItem" count={2} testID="candidates-skeleton" />
        ) : candidates.isError ? (
          <ErrorState error={candidates.error} onRetry={() => candidates.refetch()} />
        ) : candidates.data.length === 0 ? (
          <EmptyState compact message={t.care.candidatesEmpty} />
        ) : (
          candidates.data.map((candidate) => (
            <CandidateRow
              key={candidate.application.id}
              candidate={candidate}
              open={open}
              busy={busy}
              onAccept={() => confirmAccept(candidate)}
              onDecline={() => confirmDecline(candidate)}
              onProposeWalk={() => router.push('/walks/new')}
              onOpenProfile={() =>
                router.push({ pathname: '/users/[id]', params: { id: candidate.carer.id } })
              }
              onOpenConversation={
                candidate.application.conversationId
                  ? () =>
                      router.push({
                        pathname: '/conversations/[id]',
                        params: { id: candidate.application.conversationId! },
                      })
                  : undefined
              }
            />
          ))
        )}
      </View>
    </View>
  );
}

/**
 * Someone else's side of the request: answer the invitation I received, propose my help, or
 * withdraw my application. The disclaimer comes first, once per device. The one primary action
 * (accept the invitation, propose my help) is docked; withdrawing and declining go to the « … »
 * menu (charter 5.1). It is called whatever the side, so that the hooks keep their order:
 * `enabled` is false for the owners, who get nothing from it.
 */
function useCarerSide(
  request: CareRequest,
  {
    enabled,
    onError,
    clearError,
  }: { enabled: boolean; onError: (error: unknown) => void; clearError: () => void },
): {
  content: ReactNode;
  actionBar: ActionBarProps | undefined;
  menu: ActionMenuAction[];
  onMenuAction: (id: string) => void;
} {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const disclaimer = useCareDisclaimer();
  const [message, setMessage] = useState('');
  const apply = useApplyToCareRequest(request.id);
  const accept = useAcceptCareApplication(request.id);
  const decline = useDeclineCareApplication(request.id);
  const withdraw = useWithdrawCareApplication(request.id);
  const mine: CareApplication | null = request.myApplication;
  const open = request.status === 'Open';
  const creatorName = request.createdBy ? firstName(request.createdBy.displayName) : '';
  const busy = apply.isPending || accept.isPending || decline.isPending || withdraw.isPending;
  const none = {
    content: null,
    actionBar: undefined,
    menu: [] as ActionMenuAction[],
    onMenuAction: () => undefined,
  };
  if (!enabled) return none;

  const addressLater =
    request.place === 'OwnerHome' ? (
      <Text variant="caption" color="textMuted">
        {t.care.addressLater}
      </Text>
    ) : null;

  // The disclaimer stands before any answer that commits me: applying or accepting an invitation.
  // Its own button is the one primary action while it shows (no docked bar).
  const needsDisclaimer =
    open &&
    (mine === null ? request.isPublished : mine.status === 'Pending' && mine.origin === 'Invited');
  if (needsDisclaimer && disclaimer.accepted === false) {
    return {
      ...none,
      content: (
        <View style={{ paddingTop: spacing.xl }}>
          <CareDisclaimer onAccept={disclaimer.accept} />
        </View>
      ),
    };
  }

  // The care conversation with the creator, opened with my application or invitation.
  const conversationId = mine?.conversationId ?? null;
  const discuss = conversationId ? (
    <Button
      label={t.conversation.discuss}
      accessibilityLabel={format(t.conversation.discussA11y, {
        name: request.createdBy?.displayName ?? t.care.deletedUser,
      })}
      variant="tonal"
      onPress={() =>
        router.push({ pathname: '/conversations/[id]', params: { id: conversationId } })
      }
    />
  ) : null;

  if (mine) {
    const status = enumLabel('CareApplicationStatus', mine.status);
    if (open && mine.status === 'Pending' && mine.origin === 'Invited') {
      return {
        content: (
          <View style={{ gap: spacing.md, paddingTop: spacing.xl }}>
            <Text variant="subheading">{format(t.care.myInvitation, { name: creatorName })}</Text>
            {addressLater}
            {discuss}
          </View>
        ),
        actionBar: {
          primary: {
            label: t.care.acceptInvitation,
            loading: accept.isPending,
            disabled: busy,
            onPress: () => {
              clearError();
              Alert.alert(
                t.care.acceptInvitationTitle,
                format(t.care.acceptInvitationMessage, { name: creatorName }),
                [
                  { text: t.common.cancel, style: 'cancel' },
                  {
                    text: t.care.acceptInvitation,
                    onPress: () => accept.mutate(mine.id, { onError }),
                  },
                ],
              );
            },
          },
        },
        menu: [{ id: 'declineInvitation', label: t.care.declineInvitation, destructive: true }],
        onMenuAction: (id) => {
          if (id !== 'declineInvitation' || busy) return;
          clearError();
          Alert.alert(
            t.care.declineInvitationTitle,
            format(t.care.declineMessage, { name: creatorName }),
            [
              { text: t.common.cancel, style: 'cancel' },
              {
                text: t.care.declineInvitation,
                style: 'destructive',
                onPress: () => decline.mutate(mine.id, { onError }),
              },
            ],
          );
        },
      };
    }
    const canWithdraw = mine.status === 'Pending' && mine.origin === 'Applied';
    return {
      content: (
        <View style={{ gap: spacing.md, paddingTop: spacing.xl }}>
          <Text variant="subheading">{format(t.care.myApplication, { status })}</Text>
          {mine.message ? <Text color="textMuted">{mine.message}</Text> : null}
          {discuss}
        </View>
      ),
      actionBar: undefined,
      menu: canWithdraw ? [{ id: 'withdraw', label: t.care.withdraw, destructive: true }] : [],
      onMenuAction: (id) => {
        if (id !== 'withdraw' || busy) return;
        clearError();
        Alert.alert(t.care.withdrawTitle, t.care.withdrawMessage, [
          { text: t.common.cancel, style: 'cancel' },
          {
            text: t.care.withdrawConfirm,
            style: 'destructive',
            onPress: () => withdraw.mutate(mine.id, { onError }),
          },
        ]);
      },
    };
  }

  if (!open || !request.isPublished) {
    return {
      ...none,
      content: (
        <Text color="textMuted" style={{ paddingTop: spacing.xl }}>
          {t.care.notOpen}
        </Text>
      ),
    };
  }
  return {
    ...none,
    content: (
      <View>
        <SectionHeader title={t.care.help} />
        <View style={{ gap: spacing.md }}>
          {addressLater}
          <TextField
            label={t.care.helpMessage}
            optional
            hint={t.care.helpMessageHint}
            value={message}
            onChangeText={setMessage}
            maxLength={careLimits.applicationMessage}
            multiline
          />
        </View>
      </View>
    ),
    actionBar: {
      primary: {
        label: t.care.help,
        loading: apply.isPending,
        disabled: busy || disclaimer.accepted === null,
        onPress: () => {
          clearError();
          apply.mutate(message, { onError });
        },
      },
    },
  };
}
