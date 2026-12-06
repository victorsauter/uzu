import { useState, type ReactNode } from 'react';
import { Alert, View } from 'react-native';

import { useMyCares } from '@/api/care';
import { useMyDogs } from '@/api/dogs';
import { ApiError, errorMessage } from '@/api/errors';
import type { Dog, UserSummary, WalkDetail } from '@/api/types';
import { useCancelRegistration, useRegisterDogs } from '@/api/walks';
import { useSession } from '@/auth';
import { formatDay, formatTime } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { careDogsForWalk, hasLegalCategoryDog } from '@/lib/care';
import { dogRights, isOwnerRole } from '@/lib/dogMembers';
import { offerNotifications } from '@/notifications';
import { enumLabel, format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

import type { ActionBarProps } from './ActionBar';
import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { Button } from './Button';
import { DogSelector } from './DogSelector';
import { ErrorState } from './ErrorState';
import { ListGroup } from './ListGroup';
import { ListRow } from './ListRow';
import { InlineLoading } from './LoadingState';
import { Mascot } from './Mascot';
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

/** The registration of a walk, in the two places the screen puts it. */
export interface WalkRegistration {
  /** In the content: my registrations, and what replaces the bar (no dog, full, refusal). `null` when empty. */
  section: ReactNode;
  /** The docked bar (dog selector and the one primary button), or `undefined` when there is nothing to register. */
  actionBar: ActionBarProps | undefined;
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
    walk.myRegistrations.length > 0 || walk.myDogsRegistrations.some((r) => isActive(r.status));
  if (touched) return [];
  const first = choices.find((choice) => !choice.unavailableReason);
  return first ? [first.id] : [];
}

/**
 * Registration on a walk (charter 6.2): my registrations with their status (cancellable) in the
 * content, and the docked bar with the dog selector and the primary button, « Inscrire Filou », the
 * first dog that can come chosen beforehand (`defaultDogSelection`); the member may change it.
 * Dogs whose size is not allowed or that are already registered are shown disabled with the
 * reason. The reason why the button is disabled shows above the bar; the confirmation and the
 * refusals of the server take the same place.
 *
 * The state is shared by the two parts, so it is a hook: the screen puts `section` in its content
 * and `actionBar` in its docked footer.
 */
export function useWalkRegistration({
  walk,
  open,
  onAddDog,
  onOpenCarerProfile,
  onOpenOrganization,
}: WalkRegistrationOptions): WalkRegistration {
  const { spacing } = useTheme();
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
  // The user just registered (every registration accepted): the button turns into the capsule.
  const [justJoined, setJustJoined] = useState(false);
  const full = isWalkFull(walk);
  // The dogs I may register: owners and regular carers (rights matrix, ADR 0050), and the dogs of a
  // care that covers the start of this walk (one-off carer, a link wins over a care).
  const linkedDogs = (dogs.data ?? []).filter((dog) => dogRights(dog.myRole).canRegister);
  const careDogs = careDogsForWalk(cares.data ?? [], walk.startsAt).filter(
    (dog) => !(dogs.data ?? []).some((linked) => linked.id === dog.id),
  );
  const registrable: RegistrableDog[] = [...linkedDogs, ...careDogs];
  const choices = registrable.map((dog) => ({
    id: dog.id,
    name: dog.name,
    photo: dog,
    unavailableReason: dogUnavailableReason(dog, walk, user?.id),
  }));
  const selected = picked ?? defaultDogSelection(choices, walk);
  const selectedDogs = registrable.filter((dog) => selected.includes(dog.id));

  const dogOf = (dogId: string | null): Pick<RegistrableDog, 'name'> & Partial<RegistrableDog> =>
    dogs.data?.find((dog) => dog.id === dogId) ??
    careDogs.find((dog) => dog.id === dogId) ??
    walk.participants.find((p) => p.dog.id === dogId)?.dog ?? { name: t.walk.deletedDog };

  function toggle(id: string) {
    setMessage(null);
    setError(null);
    setJustJoined(false);
    setPicked(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  }

  function submit() {
    setMessage(null);
    setError(null);
    setMembersOnly(false);
    register.mutate(selected, {
      onSuccess: (registrations) => {
        setPicked([]);
        const pending = registrations.some((r) => r.status === 'Pending');
        // The success moment (charter 6.2) is for a registration that is in; a request waiting for
        // the organiser keeps its message and has no haptic.
        if (pending) setMessage(t.walk.registeredApproval);
        else {
          setJustJoined(true);
          haptics.success();
        }
        // Meaningful moment to offer notifications (asked once, never when unavailable).
        void offerNotifications();
      },
      onError: (e) => {
        if (e instanceof ApiError && e.code === 'walk.members_only') setMembersOnly(true);
        else setError(errorMessage(e));
      },
    });
  }

  function confirmCancel(registrationId: string, name: string, madeBy: UserSummary | null) {
    setMessage(null);
    setError(null);
    Alert.alert(
      format(t.walk.cancelRegistrationTitle, { name }),
      madeBy
        ? format(t.walk.cancelRegistrationOfOtherMessage, { name: madeBy.displayName })
        : t.walk.cancelRegistrationMessage,
      [
        { text: t.walk.keep, style: 'cancel' },
        {
          text: t.walk.cancelRegistration,
          style: 'destructive',
          onPress: () =>
            cancel.mutate(registrationId, {
              onSuccess: () => setJustJoined(false),
              onError: (e) => setError(errorMessage(e)),
            }),
        },
      ],
    );
  }

  // My registrations, then those another owner of one of my dogs made (shown « par {prénom} »).
  const mine = [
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

  const loading = open && (dogs.isPending || cares.isPending);
  const canPick = choices.some((choice) => !choice.unavailableReason);
  const barShown = open && !loading && !dogs.isError && !full && registrable.length > 0;

  // Registered: one of my dogs is in, by my own registration (a dog another owner registered keeps
  // its reason « Déjà inscrit par … »). The capsule stands in for the button while no other dog is chosen.
  const accepted = walk.myRegistrations.some((registration) => registration.status === 'Accepted');
  const registered = open && (justJoined || accepted) && selected.length === 0;

  const registrations =
    mine.length > 0 ? (
      <View testID="my-registrations">
        <SectionHeader title={t.walk.myRegistrations} />
        <ListGroup>
          {mine.map((registration) => {
            const dog = dogOf(registration.dogId);
            const name = dog.name;
            return (
              <ListRow
                key={registration.id}
                title={name}
                subtitle={
                  registration.madeBy
                    ? format(t.walk.registeredBy, { name: registration.madeBy.displayName })
                    : undefined
                }
                avatar={<Avatar name={name} photo={dog} size="md" kind="dog" decorative />}
                trailing={
                  <Badge
                    tone={
                      registration.status === 'Accepted'
                        ? 'primary'
                        : registration.status === 'Pending'
                          ? 'info'
                          : 'neutral'
                    }
                    label={enumLabel('RegistrationStatus', registration.status)}
                  />
                }
                below={
                  open && isActive(registration.status) && mayCancel(registration) ? (
                    <View style={{ alignSelf: 'flex-start', marginTop: spacing.xs }}>
                      <Button
                        size="sm"
                        variant="dangerSoft"
                        label={t.walk.cancelRegistration}
                        accessibilityLabel={`${t.walk.cancelRegistration} : ${name}`}
                        loading={cancel.isPending && cancel.variables === registration.id}
                        onPress={() => confirmCancel(registration.id, name, registration.madeBy)}
                      />
                    </View>
                  ) : undefined
                }
              />
            );
          })}
        </ListGroup>
      </View>
    ) : null;

  // What stands in for the bar: loading, an error, no dog to register, or a full walk.
  const instead = !open ? null : loading ? (
    <InlineLoading />
  ) : dogs.isError ? (
    <ErrorState error={dogs.error} onRetry={() => dogs.refetch()} />
  ) : registrable.length === 0 ? (
    <View style={{ gap: spacing.sm }}>
      <SectionHeader title={t.walk.noDogTitle} />
      <Text color="textMuted">{t.walk.noDogMessage}</Text>
      <Button label={t.walk.addDog} variant="tonal" onPress={onAddDog} />
      {onOpenCarerProfile ? (
        <Button label={t.walk.openCarerProfile} variant="tonal" onPress={onOpenCarerProfile} />
      ) : null}
    </View>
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
  const notice = (text: string | null, color: 'success' | 'danger') =>
    text && !barShown ? (
      <Text color={color} accessibilityLiveRegion="polite">
        {text}
      </Text>
    ) : null;

  const registeredLine =
    open && accepted ? (
      <View
        testID="registered-line"
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
      >
        <Mascot expression="happy" size="sm" />
        <Text style={{ flex: 1 }}>
          {format(t.walk.registeredLine, {
            day: formatDay(walk.startsAt).toLocaleLowerCase('fr'),
            time: formatTime(walk.startsAt),
          })}
        </Text>
      </View>
    ) : null;

  const hasSection =
    registeredLine || registrations || instead || refusal || (!barShown && (message || error));
  const section = hasSection ? (
    <View testID="registration" style={{ gap: spacing.md }}>
      {registeredLine}
      {registrations}
      {instead}
      {refusal}
      {notice(message, 'success')}
      {notice(error, 'danger')}
    </View>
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
        primary: {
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
        done: registered ? { label: t.walk.registered, animate: justJoined } : undefined,
        // The answer of the server takes the place of the reason, above the bar where the finger is.
        reason:
          error || message || registered
            ? undefined
            : canPick
              ? t.walk.registerPick
              : t.walk.registerNone,
        summary:
          error ??
          message ??
          (hasLegalCategoryDog(selectedDogs) ? t.walk.legalRegisterReminder : undefined),
      }
    : undefined;

  return { section, actionBar };
}
