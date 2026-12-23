import { useState, type ReactNode } from 'react';
import { View, type GestureResponderEvent } from 'react-native';

import { useMyCares } from '@/api/care';
import { useMyDogs } from '@/api/dogs';
import { ApiError, errorMessage } from '@/api/errors';
import type { Dog, UserSummary, WalkDetail } from '@/api/types';
import { useCancelRegistration, useRegisterDogs } from '@/api/walks';
import { useSession } from '@/auth';
import { confirmDestructive } from '@/lib/confirm';
import { formatSoonDay, formatTime } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { careDogsForWalk, hasLegalCategoryDog } from '@/lib/care';
import { dogRights, isOwnerRole } from '@/lib/dogMembers';
import { offerNotifications } from '@/notifications';
import { enumLabel, format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

import type { ActionBarProps } from './ActionBar';
import { AnchoredMenu, type Anchor } from './AnchoredMenu';
import { Button } from './Button';
import { DogSelector } from './DogSelector';
import { ErrorState } from './ErrorState';
import { InlineLoading } from './LoadingState';
import { Mascot } from './Mascot';
import type { OwnRegistration } from './ParticipantsCard';
import { SectionHeader } from './SectionHeader';
import { Text } from './Text';
import { isWalkFull } from './WalkCard';

export interface WalkRegistrationOptions {
  walk: WalkDetail;
  /** Registrations are open: the walk is scheduled and has not started. */
  open: boolean;
  onAddDog: () => void;
  /** Opens « Je peux garder des chiens »: what a member without a dog can do to come to walks. */
  onOpenCarerProfile?: () => void;
  /** Opens the organisation page (professional walks reserved to members). */
  onOpenOrganization?: (organizationId: string) => void;
}

/** The registration of a walk, in the places the screen puts it. */
export interface WalkRegistration {
  /** In the content: what replaces the bar (no dog, full, refusal) and its messages. `null` when empty. */
  section: ReactNode;
  /** The docked bar (dog selector and the main button), or `undefined` when there is nothing to do. */
  actionBar: ActionBarProps | undefined;
  /** Under the participant rows once a dog of mine is in: the happy mascot and the day. */
  registeredLine: ReactNode;
  /** My registrations and my dogs', for the rows of the participants block. */
  mine: OwnRegistration[];
  /** Asks to cancel one of `mine` (an alert confirms). */
  cancel: (registrationId: string) => void;
  /** The registration whose cancellation is on its way. */
  cancellingId: string | undefined;
  /** The menu of « Modifier mon inscription » while it is open (a modal: anywhere in the screen). */
  menu: ReactNode;
}

const isActive = (status: string) => status === 'Pending' || status === 'Accepted';

/** What the panel needs of a dog: one of mine, or one I look after during a care. */
type RegistrableDog = Pick<
  Dog,
  'id' | 'name' | 'photoUrl' | 'photoThumbnailUrl' | 'photoPlaceholder' | 'size' | 'legalCategory'
>;

/**
 * The registration of one of my dogs made by another of its owners
 * (`myDogsRegistrations`, ADR 0042), or `undefined`. Mine are in `myRegistrations`.
 */
function registrationByOtherOwner(dogId: string, walk: WalkDetail, meId: string | undefined) {
  return walk.myDogsRegistrations.find(
    (r) => r.dogId === dogId && isActive(r.status) && r.registeredBy.id !== meId,
  );
}

/** Why a dog cannot be picked, or `null` when it can. */
export function dogUnavailableReason(
  dog: Pick<Dog, 'id' | 'size'>,
  walk: WalkDetail,
  meId?: string,
): string | null {
  const byOther = registrationByOtherOwner(dog.id, walk, meId);
  if (byOther) {
    return format(
      byOther.status === 'Accepted' ? t.walk.alreadyRegisteredBy : t.walk.alreadyPendingBy,
      { name: byOther.registeredBy.displayName },
    );
  }
  const registration = walk.myRegistrations.find((r) => r.dogId === dog.id && isActive(r.status));
  if (registration?.status === 'Accepted') return t.walk.alreadyRegistered;
  if (registration?.status === 'Pending') return t.walk.alreadyPending;
  if (!walk.allowedSizes.includes(dog.size)) {
    return format(t.walk.sizeNotAllowed, { size: enumLabel('DogSize', dog.size) });
  }
  return null;
}

/**
 * The dogs chosen when the walk opens (mock-ups « Balade »: the bar reads « Inscrire Filou » at
 * once): the first of my dogs that can be picked (`unavailableReason` empty: size allowed, not
 * already registered by anyone). Nothing is chosen on a walk I already have a registration on,
 * whatever its status (in, waiting, declined or cancelled), or that another owner of one of my dogs
 * joined with it: the bar then shows that state, and a second registration stays a choice.
 */
export function defaultDogSelection(
  choices: readonly { id: string; unavailableReason?: string | null }[],
  walk: Pick<WalkDetail, 'myRegistrations' | 'myDogsRegistrations'>,
): string[] {
  const touched =
    // A cancelled registration is left behind: the walk is open to me again as before.
    walk.myRegistrations.some((r) => r.status !== 'Cancelled') ||
    walk.myDogsRegistrations.some((r) => isActive(r.status));
  if (touched) return [];
  const first = choices.find((choice) => !choice.unavailableReason);
  return first ? [first.id] : [];
}

/**
 * Registration on a walk (charter 6.2, mock-ups « Balade » and « Balade, inscrit »): the docked bar
 * with the dog selector and the button. Before any registration, the primary « Inscrire Filou », the
 * first dog that can come chosen beforehand (`defaultDogSelection`); the member may change it. Dogs
 * whose size is not allowed or that are already registered by someone else are shown disabled with
 * the reason. The reason why the button is disabled shows above the bar; the confirmation and the
 * refusals of the server take the same place.
 *
 * Once I have a registration I may cancel, and while no other dog is chosen, the bar holds my
 * registered dogs (ring and check) and the tonal « Modifier mon inscription » (#81): its menu offers
 * « Annuler l'inscription de Filou » for each, confirmed in an alert. Pressing a registered dog asks
 * the same. My registrations are rows of the participants block (`mine`, with `cancel`); the line of
 * the happy mascot (`registeredLine`) goes under them.
 *
 * The state is shared by these parts, so it is a hook: the screen puts `section` and the rest in its
 * content, and `actionBar` in its docked footer.
 */
export function useWalkRegistration({
  walk,
  open,
  onAddDog,
  onOpenCarerProfile,
  onOpenOrganization,
}: WalkRegistrationOptions): WalkRegistration {
  const { spacing, participantsBlock, controlHeights } = useTheme();
  const { user } = useSession();
  const dogs = useMyDogs();
  // The dogs of a care I give are not in `me/dogs`: a one-off carer registers them for walks during the care.
  const cares = useMyCares('Carer', 'Upcoming', open);
  const register = useRegisterDogs(walk.id);
  const cancel = useCancelRegistration(walk.id);
  // `null` until the member touches the selection: the first dog that can come is chosen meanwhile.
  const [picked, setPicked] = useState<string[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [membersOnly, setMembersOnly] = useState(false);
  // The menu of « Modifier mon inscription », open at the finger.
  const [menuAnchor, setMenuAnchor] = useState<Anchor | null>(null);
  const full = isWalkFull(walk);
  // The dogs I may register: owners and regular carers (rights matrix, ADR 0050), and the dogs of a
  // care that covers the start of this walk (one-off carer, a link wins over a care).
  const linkedDogs = (dogs.data ?? []).filter((dog) => dogRights(dog.myRole).canRegister);
  const careDogs = careDogsForWalk(cares.data ?? [], walk.startsAt).filter(
    (dog) => !(dogs.data ?? []).some((linked) => linked.id === dog.id),
  );
  const registrable: RegistrableDog[] = [...linkedDogs, ...careDogs];

  const dogOf = (dogId: string | null): Pick<RegistrableDog, 'name'> & Partial<RegistrableDog> =>
    dogs.data?.find((dog) => dog.id === dogId) ??
    careDogs.find((dog) => dog.id === dogId) ??
    walk.participants.find((p) => p.dog.id === dogId)?.dog ?? { name: t.walk.deletedDog };

  // My registrations, then those another owner of one of my dogs made (their row names them).
  const registrations = [
    ...walk.myRegistrations.map((r) => ({ ...r, madeBy: null as UserSummary | null })),
    ...walk.myDogsRegistrations
      .filter(
        (r) => r.registeredBy.id !== user?.id && !walk.myRegistrations.some((m) => m.id === r.id),
      )
      .map((r) => ({ id: r.id, dogId: r.dogId, status: r.status, madeBy: r.registeredBy })),
  ];
  // A registration made by someone else is cancelled by an owner of the dog (primary or co-owner),
  // not by a regular carer, who cancels only their own (ADR 0050, spec §4.10).
  const mayCancel = (registration: { dogId: string | null; madeBy: UserSummary | null }) =>
    registration.madeBy === null ||
    isOwnerRole(dogs.data?.find((dog) => dog.id === registration.dogId)?.myRole);
  const me: UserSummary | null = user
    ? {
        id: user.id,
        displayName: user.displayName,
        photoUrl: user.photoUrl,
        photoThumbnailUrl: user.photoThumbnailUrl,
        photoPlaceholder: user.photoPlaceholder,
      }
    : null;
  const mine: OwnRegistration[] = registrations.flatMap((registration) => {
    const human = registration.madeBy ?? me;
    if (!human) return [];
    const dog = dogOf(registration.dogId);
    return [
      {
        id: registration.id,
        status: registration.status,
        dog: {
          id: registration.dogId,
          name: dog.name,
          size: dog.size,
          legalCategory: dog.legalCategory,
          photoUrl: dog.photoUrl ?? null,
          photoThumbnailUrl: dog.photoThumbnailUrl ?? null,
          photoPlaceholder: dog.photoPlaceholder ?? null,
        },
        human,
        cancellable: open && isActive(registration.status) && mayCancel(registration),
      },
    ];
  });
  const cancellable = mine.filter((registration) => registration.cancellable);
  // A dog in by my own registration, that I may cancel: drawn chosen in the bar (« inscrit »).
  const registeredDog = (dogId: string) =>
    cancellable.find((r) => r.dog.id === dogId && r.status === 'Accepted' && r.human.id === me?.id);

  const choices = registrable.map((dog) => {
    const registration = registeredDog(dog.id);
    return {
      id: dog.id,
      name: dog.name,
      photo: dog,
      registered: Boolean(registration),
      unavailableReason: registration ? null : dogUnavailableReason(dog, walk, user?.id),
    };
  });
  const selected = picked ?? defaultDogSelection(choices, walk);
  const selectedDogs = registrable.filter((dog) => selected.includes(dog.id));

  function confirmCancel(registration: OwnRegistration) {
    setMessage(null);
    setError(null);
    const madeByOther = registration.human.id !== me?.id;
    confirmDestructive({
      title: format(t.walk.cancelRegistrationTitle, { name: registration.dog.name }),
      message: madeByOther
        ? format(t.walk.cancelRegistrationOfOtherMessage, { name: registration.human.displayName })
        : t.walk.cancelRegistrationMessage,
      confirmLabel: t.walk.cancelRegistration,
      cancelLabel: t.common.keep,
      onConfirm: () =>
        cancel.mutate(registration.id, { onError: (e) => setError(errorMessage(e)) }),
    });
  }
  function cancelById(registrationId: string) {
    const registration = cancellable.find((r) => r.id === registrationId);
    if (registration) confirmCancel(registration);
  }

  function toggle(id: string) {
    setMessage(null);
    setError(null);
    // A registered dog: unchecking it is cancelling its registration, which asks first.
    const registration = registeredDog(id);
    if (registration) {
      confirmCancel(registration);
      return;
    }
    setPicked(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  }

  function submit() {
    setMessage(null);
    setError(null);
    setMembersOnly(false);
    register.mutate(selected, {
      onSuccess: (created) => {
        setPicked([]);
        const pending = created.some((r) => r.status === 'Pending');
        // The success moment (charter 6.2) is for a registration that is in: the success haptic, the
        // bar turning to « Modifier mon inscription » and the line of the happy mascot. A request
        // waiting for the organiser keeps its message and has no haptic.
        if (pending) setMessage(t.walk.registeredApproval);
        else haptics.success();
        // Meaningful moment to offer notifications (asked once, never when unavailable).
        void offerNotifications();
      },
      onError: (e) => {
        if (e instanceof ApiError && e.code === 'walk.members_only') setMembersOnly(true);
        else setError(errorMessage(e));
      },
    });
  }

  const loading = open && (dogs.isPending || cares.isPending);
  // Only when my dogs were never read: the dogs chosen stay when they cannot be read again.
  const dogsFailed = dogs.isLoadingError;
  const canPick = choices.some((choice) => !choice.unavailableReason && !choice.registered);
  const barShown = open && !loading && !dogsFailed && !full && registrable.length > 0;
  // « Modifier mon inscription » stands in for the primary button while no other dog is chosen.
  const editing = cancellable.length > 0 && selected.length === 0;
  // Full, or without a dog to register any more, my registration keeps its way out: a bar with
  // « Modifier mon inscription » only.
  const editBarShown = !barShown && open && !loading && !dogsFailed && cancellable.length > 0;

  // What stands in for the bar: loading, an error, no dog to register, or a full walk.
  const instead = !open ? null : loading ? (
    <InlineLoading />
  ) : dogsFailed ? (
    <ErrorState error={dogs.error} onRetry={() => dogs.refetch()} />
  ) : registrable.length === 0 ? (
    editBarShown ? null : (
      <View style={{ gap: spacing.sm }}>
        <SectionHeader title={t.walk.noDogTitle} />
        <Text color="textMuted">{t.walk.noDogMessage}</Text>
        <Button label={t.walk.addDog} variant="tonal" onPress={onAddDog} />
        {onOpenCarerProfile ? (
          <Button label={t.walk.openCarerProfile} variant="tonal" onPress={onOpenCarerProfile} />
        ) : null}
      </View>
    )
  ) : full ? (
    <Text color="textMuted">{t.walk.fullHint}</Text>
  ) : null;

  // The refusal « réservée aux membres » stays in the content, with its way out.
  const refusal = membersOnly ? (
    <View style={{ gap: spacing.sm }}>
      <SectionHeader title={t.walk.membersOnlyTitle} />
      <Text accessibilityLiveRegion="polite">{t.walk.membersOnlyMessage}</Text>
      {walk.organization && onOpenOrganization ? (
        <Button
          label={t.walk.membersOnlyAction}
          variant="tonal"
          onPress={() => onOpenOrganization(walk.organization!.id)}
        />
      ) : null}
    </View>
  ) : null;

  // Without the bar there is no « above the bar »: the message and the error stay in the content.
  const docked = barShown || editBarShown;
  const notice = (text: string | null, color: 'success' | 'danger') =>
    text && !docked ? (
      <Text color={color} accessibilityLiveRegion="polite">
        {text}
      </Text>
    ) : null;

  // At rest once a dog of mine is in (mock-ups « Balade, inscrit »): the happy mascot and the day.
  const accepted = walk.myRegistrations.some((registration) => registration.status === 'Accepted');
  const registeredLine =
    open && accepted ? (
      <View
        testID="registered-line"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: participantsBlock.lineGap,
          paddingTop: spacing.xs,
        }}
      >
        <Mascot expression="happy" size="xs" />
        <Text variant="label" style={{ flex: 1 }}>
          {format(t.walk.registeredLine, {
            day: formatSoonDay(walk.startsAt),
            time: formatTime(walk.startsAt),
          })}
        </Text>
      </View>
    ) : null;

  const hasSection = instead || refusal || (!docked && (message || error));
  const section = hasSection ? (
    <View testID="registration" style={{ gap: spacing.md }}>
      {instead}
      {refusal}
      {notice(message, 'success')}
      {notice(error, 'danger')}
    </View>
  ) : null;

  const edit: ActionBarProps['primary'] = {
    label: t.walk.editRegistration,
    variant: 'tonal',
    loading: cancel.isPending,
    onPress: (event?: GestureResponderEvent) => {
      // The menu opens on the button, from its left edge, above it (no room below in the bar):
      // the finger's page position less its place in the button. Without a position, top left.
      const { pageX, pageY, locationX, locationY } = event?.nativeEvent ?? {};
      const located =
        pageX !== undefined &&
        pageY !== undefined &&
        locationX !== undefined &&
        locationY !== undefined;
      setMenuAnchor(
        located
          ? { x: pageX - locationX, y: pageY - locationY, width: 0, height: controlHeights.lg }
          : { x: spacing.lg, y: 0, width: 0, height: 0 },
      );
    },
  };
  const menu = menuAnchor ? (
    <AnchoredMenu
      label={t.walk.editRegistration}
      anchor={menuAnchor}
      options={cancellable.map((registration) => ({
        value: registration.id,
        label: format(t.walk.cancelRegistrationOf, { name: registration.dog.name }),
        destructive: true,
      }))}
      onChoose={(registrationId) => {
        haptics.selection();
        cancelById(registrationId);
      }}
      onClose={() => setMenuAnchor(null)}
    />
  ) : null;

  const actionBar: ActionBarProps | undefined = barShown
    ? {
        testID: 'registration-bar',
        leading: (
          <DogSelector
            testID="registration-dogs"
            showNames={false}
            dogs={choices}
            selected={selected}
            onToggle={toggle}
          />
        ),
        primary: editing
          ? edit
          : {
              label:
                selected.length === 0
                  ? t.walk.registerIdle
                  : selected.length === 1
                    ? format(t.walk.registerOne, { name: selectedDogs[0]?.name ?? '' })
                    : plural(t.walk.registerButton, selected.length),
              disabled: selected.length === 0,
              loading: register.isPending,
              onPress: submit,
            },
        // The answer of the server takes the place of the reason, above the bar where the finger is.
        reason:
          error || message || editing
            ? undefined
            : canPick
              ? t.walk.registerPick
              : t.walk.registerNone,
        summary:
          error ??
          message ??
          (hasLegalCategoryDog(selectedDogs) ? t.walk.legalRegisterReminder : undefined),
      }
    : editBarShown
      ? { testID: 'registration-bar', primary: edit, summary: error ?? message ?? undefined }
      : undefined;

  return {
    section,
    actionBar,
    registeredLine,
    mine,
    cancel: cancelById,
    cancellingId: cancel.isPending ? cancel.variables : undefined,
    menu,
  };
}
