import type { Dog, DogMember, DogMemberRole, DogMyRole, UserSummary } from '@/api/types';
import { enumLabel, format, t } from '@/strings';

/** `true` when `userId` is one of the dog's humans with the `Owner` role (primary owner or co-owner). */
export function isDogOwner(dog: Pick<Dog, 'members'>, userId: string | null | undefined): boolean {
  if (!userId) return false;
  return dog.members.some((member) => member.role === 'Owner' && member.user.id === userId);
}

/** `true` for the primary owner and the co-owners (`myRole`): the humans who own the dog. */
export function isOwnerRole(role: DogMyRole | null | undefined): boolean {
  return role === 'PrimaryOwner' || role === 'CoOwner';
}

/** `true` when `userId` is linked to the dog, whatever the role (primary owner, co-owner or regular carer). */
export function isDogMember(dog: Pick<Dog, 'members'>, userId: string | null | undefined): boolean {
  if (!userId) return false;
  return dog.members.some((member) => member.user.id === userId);
}

/**
 * What a person may do with a dog, one flag per row of the rights matrix (ADR 0050,
 * spec §4.9). The API enforces the same matrix (`dog.forbidden`, `dog.not_primary_owner`):
 * the app only offers what is allowed, so nobody meets a dead button.
 */
export interface DogRights {
  /** Edit the dog's page and photos. */
  canEdit: boolean;
  /** Register the dog for walks. */
  canRegister: boolean;
  /** Publish souvenirs tagging the dog. */
  canTag: boolean;
  /** Invite or remove a regular carer. */
  canManageCarers: boolean;
  /** Invite a co-owner. */
  canInviteOwner: boolean;
  /** Remove a co-owner. */
  canRemoveOwner: boolean;
  /** Delete the dog. */
  canDelete: boolean;
  /** Hand the primary role over to a co-owner. */
  canHandOver: boolean;
  /**
   * Ask for a care (« Demander une garde »): the primary owner and the co-owners only, never a
   * carer (spec V2 §4.11, 403 `care.forbidden`).
   */
  canRequestCare: boolean;
}

const NO_RIGHTS: DogRights = {
  canEdit: false,
  canRegister: false,
  canTag: false,
  canManageCarers: false,
  canInviteOwner: false,
  canRemoveOwner: false,
  canDelete: false,
  canHandOver: false,
  canRequestCare: false,
};

/** The rights matrix for `myRole` (`DogResponse.myRole`); nothing at all when not linked. */
export function dogRights(role: DogMyRole | null | undefined): DogRights {
  switch (role) {
    case 'PrimaryOwner':
      return {
        canEdit: true,
        canRegister: true,
        canTag: true,
        canManageCarers: true,
        canInviteOwner: true,
        canRemoveOwner: true,
        canDelete: true,
        canHandOver: true,
        canRequestCare: true,
      };
    case 'CoOwner':
      return {
        ...NO_RIGHTS,
        canEdit: true,
        canRegister: true,
        canTag: true,
        canManageCarers: true,
        canRequestCare: true,
      };
    case 'Carer':
      return { ...NO_RIGHTS, canRegister: true, canTag: true };
    default:
      return NO_RIGHTS;
  }
}

/** The dogs I may ask a care for: those I own, as primary owner or co-owner (`dogRights`). */
export function dogsICanRequestCareFor<D extends Pick<Dog, 'myRole'>>(dogs: readonly D[]): D[] {
  return dogs.filter((dog) => dogRights(dog.myRole).canRequestCare);
}

/**
 * The dogs that count towards the cap of 20 (`dog.limit_reached`): the ones I own, as primary
 * owner or co-owner. The dogs I only look after have their own cap (ADR 0050).
 */
export function ownedDogsCount(dogs: readonly Pick<Dog, 'myRole'>[]): number {
  return dogs.filter((dog) => dog.myRole !== 'Carer').length;
}

/** « Propriétaire », « Copropriétaire » or « Gardien régulier »: the pill of a human of the dog. */
export function memberRoleLabel(member: Pick<DogMember, 'role' | 'isPrimary'>): string {
  if (member.role === 'Carer') return enumLabel('DogMyRole', 'Carer');
  return enumLabel('DogMyRole', member.isPrimary ? 'PrimaryOwner' : 'CoOwner');
}

/**
 * What an invitation of this role makes the person: an `Owner` invitation always creates a
 * co-owner (the primary role is only handed over), a `Carer` one a regular carer.
 */
export function invitedRoleLabel(role: DogMemberRole): string {
  return enumLabel('DogMyRole', role === 'Owner' ? 'CoOwner' : 'Carer');
}

/**
 * Names as a French list, at most `max` entries: « A », « A et B », « A, B et C »,
 * and past `max`, « A, B et 2 autres » (`max - 1` names, then the number left).
 */
export function listNames(names: string[], max: number): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length <= max) {
    return format(t.dog.listAnd, {
      names: names.slice(0, -1).join(', '),
      last: names[names.length - 1]!,
    });
  }
  return format(t.dog.listOthers, {
    names: names.slice(0, max - 1).join(', '),
    count: names.length - (max - 1),
  });
}

/** The humans of a dog, `me` (if among them) moved to the end and called « toi ». */
export function humanNames(members: DogMember[], meId: string | null | undefined): string[] {
  const others = members.filter((member) => member.user.id !== meId);
  const names = others.map((member) => member.user.displayName);
  return others.length < members.length ? [...names, t.dog.youInline] : names;
}

const WITH_HUMANS_MAX = 3;

/**
 * « avec Camille et Victor », « avec Camille et toi », « avec toi », « avec A, B et 2 autres ».
 * Past three humans, « toi » stays visible: « avec Camille, toi et 2 autres ».
 */
export function withHumansPhrase(members: DogMember[], meId: string | null | undefined): string {
  const names = humanNames(members, meId);
  const meIncluded = members.some((member) => member.user.id === meId);
  if (meIncluded && names.length > WITH_HUMANS_MAX) {
    // « toi » is last; move it to the last name shown before « N autres ».
    const you = names.pop()!;
    names.splice(WITH_HUMANS_MAX - 2, 0, you);
  }
  return format(t.dog.withHumans, { names: listNames(names, WITH_HUMANS_MAX) });
}

/** The dog's humans other than the one whose profile is shown, in API order. */
export function otherHumans(members: DogMember[], profileUserId: string): UserSummary[] {
  return members.filter((member) => member.user.id !== profileUserId).map((member) => member.user);
}

/**
 * « aussi avec Camille » on a dog's card in the profile of `profileUserId`: the
 * dog's other humans. `null` when there are none.
 */
export function alsoWithPhrase(members: DogMember[], profileUserId: string): string | null {
  const others = otherHumans(members, profileUserId);
  if (others.length === 0) return null;
  return format(t.dog.alsoWithHumans, {
    names: listNames(
      others.map((user) => user.displayName),
      2,
    ),
  });
}
