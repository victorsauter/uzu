import type { DogMember } from '@/api/types';

import {
  alsoWithPhrase,
  dogRights,
  dogsICanRequestCareFor,
  humanNames,
  invitedRoleLabel,
  isDogMember,
  isDogOwner,
  isOwnerRole,
  listNames,
  memberRoleLabel,
  ownedDogsCount,
  withHumansPhrase,
} from '../dogMembers';

const human = (id: string, displayName = id): DogMember => ({
  user: { id, displayName, photoUrl: null, photoThumbnailUrl: null, photoPlaceholder: null },
  role: 'Owner',
  isPrimary: false,
});
const camille = human('c', 'Camille');
const victor = human('v', 'Victor');
const lea = human('l', 'Léa');
const marc = human('m', 'Marc');
const me = human('me', 'Moi-même');

describe('isDogOwner', () => {
  it('is true when the user is a member with the Owner role', () => {
    expect(isDogOwner({ members: [camille, me] }, 'me')).toBe(true);
  });
  it('is false for someone who is not a member, or without a user', () => {
    expect(isDogOwner({ members: [camille] }, 'me')).toBe(false);
    expect(isDogOwner({ members: [camille] }, undefined)).toBe(false);
    expect(isDogOwner({ members: [] }, 'me')).toBe(false);
  });
});

describe('listNames', () => {
  it('writes one, two and three names', () => {
    expect(listNames(['A'], 3)).toBe('A');
    expect(listNames(['A', 'B'], 3)).toBe('A et B');
    expect(listNames(['A', 'B', 'C'], 3)).toBe('A, B et C');
  });
  it('counts the rest past the limit', () => {
    expect(listNames(['A', 'B', 'C', 'D'], 3)).toBe('A, B et 2 autres');
    expect(listNames(['A', 'B', 'C'], 2)).toBe('A et 2 autres');
  });
});

describe('withHumansPhrase', () => {
  it('names one, two, three and four humans without me', () => {
    expect(withHumansPhrase([camille], 'me')).toBe('avec Camille');
    expect(withHumansPhrase([camille, victor], 'me')).toBe('avec Camille et Victor');
    expect(withHumansPhrase([camille, victor, lea], 'me')).toBe('avec Camille, Victor et Léa');
    expect(withHumansPhrase([camille, victor, lea, marc], 'me')).toBe(
      'avec Camille, Victor et 2 autres',
    );
  });
  it('puts me last as « toi », wherever I come in the list', () => {
    expect(withHumansPhrase([me], 'me')).toBe('avec toi');
    expect(withHumansPhrase([me, camille], 'me')).toBe('avec Camille et toi');
    expect(withHumansPhrase([camille, me, victor], 'me')).toBe('avec Camille, Victor et toi');
    expect(humanNames([me, camille], 'me')).toEqual(['Camille', 'toi']);
  });
  it('past three, keeps « toi » visible before the count of the others', () => {
    expect(withHumansPhrase([me, camille, victor, lea], 'me')).toBe(
      'avec Camille, toi et 2 autres',
    );
    expect(withHumansPhrase([camille, victor, me, lea, marc], 'me')).toBe(
      'avec Camille, toi et 3 autres',
    );
  });
});

describe('alsoWithPhrase', () => {
  it('is null when the profile’s owner is the only human', () => {
    expect(alsoWithPhrase([camille], 'c')).toBeNull();
  });
  it('names the other humans, two at most', () => {
    expect(alsoWithPhrase([camille, victor], 'c')).toBe('aussi avec Victor');
    expect(alsoWithPhrase([camille, victor, lea], 'c')).toBe('aussi avec Victor et Léa');
    expect(alsoWithPhrase([camille, victor, lea, marc], 'c')).toBe('aussi avec Victor et 2 autres');
  });
});

describe('roles and rights', () => {
  const carer: DogMember = { ...human('k', 'Karim'), role: 'Carer' };
  const primary: DogMember = { ...human('p', 'Paul'), isPrimary: true };

  it('labels each human by role: « Propriétaire », « Copropriétaire », « Gardien régulier »', () => {
    expect(memberRoleLabel(primary)).toBe('Propriétaire');
    expect(memberRoleLabel(camille)).toBe('Copropriétaire');
    expect(memberRoleLabel(carer)).toBe('Gardien régulier');
  });

  it('labels what an invitation makes the person: an Owner invitation gives a co-owner', () => {
    expect(invitedRoleLabel('Owner')).toBe('Copropriétaire');
    expect(invitedRoleLabel('Carer')).toBe('Gardien régulier');
  });

  it('tells the humans linked to a dog, whatever the role, from the owners', () => {
    const dog = { members: [primary, camille, carer] };
    expect(isDogMember(dog, 'k')).toBe(true);
    expect(isDogOwner(dog, 'k')).toBe(false);
    expect(isDogOwner(dog, 'c')).toBe(true);
    expect(isDogMember(dog, 'x')).toBe(false);
    expect(isDogMember(dog, null)).toBe(false);
    expect(isOwnerRole('PrimaryOwner')).toBe(true);
    expect(isOwnerRole('CoOwner')).toBe(true);
    expect(isOwnerRole('Carer')).toBe(false);
    expect(isOwnerRole(null)).toBe(false);
  });

  it('counts only the dogs I own towards the cap of 20', () => {
    expect(
      ownedDogsCount([{ myRole: 'PrimaryOwner' }, { myRole: 'CoOwner' }, { myRole: 'Carer' }]),
    ).toBe(2);
  });

  it('lets only the primary owner and the co-owners ask for a care (care.forbidden otherwise)', () => {
    expect(dogRights('PrimaryOwner').canRequestCare).toBe(true);
    expect(dogRights('CoOwner').canRequestCare).toBe(true);
    expect(dogRights('Carer').canRequestCare).toBe(false);
    expect(dogRights(null).canRequestCare).toBe(false);
    expect(
      dogsICanRequestCareFor([
        { id: 'a', myRole: 'PrimaryOwner' as const },
        { id: 'b', myRole: 'Carer' as const },
        { id: 'c', myRole: 'CoOwner' as const },
        { id: 'd', myRole: null },
      ]).map((dog) => dog.id),
    ).toEqual(['a', 'c']);
  });

  it('gives a person with no link no right at all', () => {
    expect(Object.values(dogRights(null)).some(Boolean)).toBe(false);
    expect(Object.values(dogRights(undefined)).some(Boolean)).toBe(false);
  });
});
