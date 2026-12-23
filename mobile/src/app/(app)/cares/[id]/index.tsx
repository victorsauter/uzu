import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View, type ScrollViewInstance } from 'react-native';

import { isCareOngoing, useCancelCare, useCare, useCareRequest } from '@/api/care';
import { useMyDogs } from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import { careKeys, souvenirKeys } from '@/api/keys';
import { isRefusedForGood } from '@/api/refusals';
import type { Care, UserSummary } from '@/api/types';
import { useSession } from '@/auth';
import {
  ActionMenu,
  Avatar,
  Badge,
  Banner,
  Button,
  CareJournal,
  DetailScreen,
  ErrorState,
  FactGrid,
  LegalCategoryBadge,
  ListGroup,
  ListRow,
  ReviewPrompt,
  SectionHeader,
  SkeletonList,
  Text,
  TextField,
  type ActionMenuAction,
  type BadgeTone,
} from '@/components';
import {
  careLimits,
  careStatusLabel,
  careTitle,
  formatCarePeriod,
  hasLegalCategoryDog,
  journalRights,
} from '@/lib/care';
import { dogsICanRequestCareFor } from '@/lib/dogMembers';
import { usePullToRefresh } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

function statusTone(care: Care, now: Date): BadgeTone {
  if (care.status === 'Cancelled') return 'danger';
  if (care.status === 'Completed') return 'neutral';
  return isCareOngoing(care, now) ? 'primary' : 'info';
}

/**
 * A confirmed care, on the detail template (charter 5.1): who looks after which dogs, when, where
 * (never an address), and where it stands (« À venir », « En cours », « Terminée », « Annulée »).
 * Its carer, the request's creator and the owners of its dogs may cancel it before its end, with an
 * optional reason. « Annuler la garde » is in the « … » menu: it brings the reason field into view,
 * focused, with who is told and the red button that cancels (one step, no second confirmation).
 * « Voir la demande » stays a `tonal` button in the content; the screen has no primary action.
 */
export default function CareScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const { user } = useSession();
  const care = useCare(id);
  const myDogs = useMyDogs();
  const cancel = useCancelCare(id);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // Set by the menu, until the cancellation block it opens is laid out and scrolled to.
  const revealCancel = useRef(false);
  const queryClient = useQueryClient();
  const requestId = care.data?.careRequestId;
  const pull = usePullToRefresh(() =>
    Promise.all([
      care.refetch(),
      myDogs.refetch(),
      queryClient.invalidateQueries({ queryKey: souvenirKeys.ofCare(id) }),
      requestId ? queryClient.invalidateQueries({ queryKey: careKeys.request(requestId) }) : null,
    ]),
  );

  if (care.isPending) {
    return (
      <DetailScreen
        status="loading"
        loading={<SkeletonList shape="detail" count={1} testID="care-skeleton" />}
      />
    );
  }
  // Read again under what is being written, it may fail: the page stays, unless it is gone or hidden.
  if (care.isLoadingError || isRefusedForGood(care)) {
    return (
      <DetailScreen
        status="error"
        error={
          <ErrorState
            error={care.error}
            notFoundTitle={t.care.notFoundTitle}
            onRetry={() => care.refetch()}
          />
        }
      />
    );
  }

  const data = care.data;
  const now = new Date();
  const iAmCarer = data.carer !== null && data.carer.id === user?.id;
  const ownedIds = new Set(dogsICanRequestCareFor(myDogs.data ?? []).map((dog) => dog.id));
  const iAmOwner =
    (data.createdBy !== null && data.createdBy.id === user?.id) ||
    data.dogs.some((dog) => ownedIds.has(dog.id));
  const canCancel =
    (iAmCarer || iAmOwner) &&
    data.status === 'Scheduled' &&
    now.getTime() < new Date(data.endsAt).getTime();
  const journal = journalRights(data, user?.id, myDogs.data ?? []);
  // Who is told when I cancel: the carer when I own the dogs, the creator when I am the carer.
  const otherParty: UserSummary | null = iAmCarer ? data.createdBy : data.carer;

  function person(label: string, human: UserSummary) {
    const itsMe = human.id === user?.id;
    return (
      <ListRow
        title={label}
        avatar={<Avatar name={human.displayName} photo={human} size="md" />}
        onPress={
          itsMe
            ? undefined
            : () => router.push({ pathname: '/users/[id]', params: { id: human.id } })
        }
      />
    );
  }

  function cancelCare() {
    setActionError(null);
    cancel.mutate(reason, {
      onSuccess: () => setCancelling(false),
      onError: (error) => setActionError(errorMessage(error)),
    });
  }

  // Destructive actions go to the « … » menu (charter 5.1).
  const menuActions: ActionMenuAction[] =
    canCancel && !cancelling
      ? [{ id: 'cancelCare', label: t.care.cancelCare, destructive: true }]
      : [];
  function onMenuAction(action: string) {
    if (action !== 'cancelCare') return;
    setActionError(null);
    revealCancel.current = true;
    setCancelling(true);
  }

  /** The block ends the page: its end in view is the whole block in view. Once per opening. */
  function showCancelBlock() {
    if (!revealCancel.current) return;
    revealCancel.current = false;
    scrollRef.current?.scrollToEnd({ animated: true });
  }

  return (
    <DetailScreen
      testID="care"
      scrollRef={scrollRef}
      scrollToTopOn={actionError}
      {...pull}
      header={
        <View style={{ gap: spacing.md }}>
          <Stack.Screen options={{ title: enumLabel('CareKind', data.kind) }} />
          {actionError ? <Banner live message={actionError} /> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            <Badge label={careStatusLabel(data, now)} tone={statusTone(data, now)} />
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
              {careTitle(data)}
            </Text>
            {menuActions.length > 0 ? (
              <ActionMenu
                testID="care-menu"
                label={t.care.careActionsA11y}
                actions={menuActions}
                onAction={onMenuAction}
              />
            ) : null}
          </View>
          <Text color="textMuted">{formatCarePeriod(data.startsAt, data.endsAt, now)}</Text>
          <FactGrid
            facts={[
              {
                label: t.care.factPlace,
                value:
                  data.kind === 'OneOffWalk'
                    ? t.care.placeWalk
                    : enumLabel('CarePlace', data.place),
              },
            ]}
          />
          {data.status === 'Cancelled' ? (
            <Banner
              tone="danger"
              message={[
                data.cancelledBy
                  ? format(t.care.cancelledBy, { name: data.cancelledBy.displayName })
                  : t.enums.CareStatus.Cancelled,
                data.cancelReason
                  ? format(t.care.cancelReason, { reason: data.cancelReason })
                  : null,
              ]
                .filter(Boolean)
                .join('\n')}
            />
          ) : null}
          <ListGroup>
            {iAmCarer ? (
              <ListRow title={t.care.carerMe} />
            ) : data.carer ? (
              person(format(t.care.carerLine, { name: data.carer.displayName }), data.carer)
            ) : (
              <ListRow title={format(t.care.carerLine, { name: t.care.deletedUser })} />
            )}
            {data.createdBy
              ? person(
                  format(t.care.ownerLine, { name: data.createdBy.displayName }),
                  data.createdBy,
                )
              : null}
          </ListGroup>
          <CareReview care={data} otherParty={iAmCarer ? data.createdBy : data.carer} />
        </View>
      }
    >
      <SectionHeader title={t.care.dogsTitle} />
      <View style={{ gap: spacing.md }}>
        {hasLegalCategoryDog(data.dogs) ? (
          <Banner tone="warning" message={t.dog.legalReminder} />
        ) : null}
        <ListGroup>
          {data.dogs.map((dog) => (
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
        {data.place === 'OwnerHome' && data.status === 'Scheduled' ? (
          <Text variant="caption" color="textMuted">
            {t.care.addressLater}
          </Text>
        ) : null}
      </View>

      <CareJournal care={data} canAdd={journal.canAdd} iAmCarer={journal.iAmCarer} preview />

      <View style={{ gap: spacing.md, paddingTop: spacing.xl }}>
        <Button
          label={t.care.seeRequest}
          variant="tonal"
          onPress={() =>
            router.push({ pathname: '/care-requests/[id]', params: { id: data.careRequestId } })
          }
        />
        {canCancel && cancelling ? (
          // The confirmation step of the cancellation: the one place where red is filled.
          <View testID="care-cancel" style={{ gap: spacing.md }} onLayout={showCancelBlock}>
            <TextField
              label={t.care.cancelReasonLabel}
              optional
              autoFocus
              value={reason}
              onChangeText={setReason}
              maxLength={careLimits.cancelReason}
              multiline
            />
            <Text color="textMuted">
              {otherParty
                ? format(t.care.cancelCareMessage, { name: otherParty.displayName })
                : t.care.cancelCareMessageOthers}
            </Text>
            <Button
              label={t.care.cancelConfirm}
              variant="danger"
              loading={cancel.isPending}
              onPress={cancelCare}
            />
            <Button label={t.care.keep} variant="tonal" onPress={() => setCancelling(false)} />
          </View>
        ) : null}
      </View>
    </DetailScreen>
  );
}

/**
 * The invitation to review the care, or my review (spec V2 §4.12), read from the care's request:
 * `reviewDeadline` and `myReview` live there. Nothing while the request is loading or cannot be read.
 */
function CareReview({ care, otherParty }: { care: Care; otherParty: UserSummary | null }) {
  const router = useGuardedRouter();
  const request = useCareRequest(care.careRequestId);
  if (!request.data) return null;
  return (
    <ReviewPrompt
      request={request.data}
      other={otherParty}
      onLeave={() =>
        router.push({ pathname: '/care-requests/[id]/review', params: { id: care.careRequestId } })
      }
    />
  );
}
