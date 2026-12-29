import { ApiError } from '@/api/errors';
import { t } from '@/strings';

import {
  dogFormFrom,
  dogFields,
  emptyDogForm,
  emptyOrganizationValues,
  limits,
  organizationServerErrors,
  profileFields,
  serverFieldErrors,
  toCreateDogRequest,
  emptyWalkForm,
  toCreateOrganizationRequest,
  toCreateWalkRequest,
  toNewDogExtras,
  toUpdateDogRequest,
  toChangeRequest,
  toUpdateOrganizationRequest,
  toUpdateWalkRequest,
  validateCarerProfile,
  validateChangeRequest,
  validateDog,
  validateHomeArea,
  validateOrganization,
  validateProfile,
  validateReport,
  type CarerProfileFormValues,
  type DogFormValues,
  type OrganizationFormValues,
  type ProfileFormValues,
  type ValidOrganizationValues,
} from '../forms';
import { testDog } from '@/test/fixtures';

const valid: DogFormValues = {
  ...emptyDogForm,
  name: ' Biscotte ',
  size: 'Medium',
  sociability: 'Easygoing',
  reactivity: 'None',
  leashHabit: 'OnLeash',
};
const now = new Date(2026, 10, 18);

describe('validateProfile', () => {
  it('requires a display name and limits lengths like the API', () => {
    const base: ProfileFormValues = {
      displayName: 'Léa',
      bio: '',
      interestTags: [],
      showLastActive: true,
    };
    expect(validateProfile({ ...base, displayName: '  ' }).displayName).toBe(t.common.required);
    expect(
      validateProfile({ ...base, displayName: 'a'.repeat(limits.displayName + 1) }),
    ).toHaveProperty('displayName');
    expect(validateProfile({ ...base, bio: 'b'.repeat(limits.bio + 1) })).toHaveProperty('bio');
    expect(validateProfile({ ...base, bio: 'b'.repeat(limits.bio) })).toEqual({});
    // The API accepts a biography of 1,000 characters (V2 spec §4.5).
    expect(limits.bio).toBe(1000);
  });

  it('allows 8 interests at most', () => {
    const base = { displayName: 'Léa', bio: '', showLastActive: true } as const;
    const tags = [
      'Hiking',
      'Canicross',
      'Training',
      'Agility',
      'Swimming',
      'Nature',
      'CityWalks',
      'Puppies',
      'SeniorDogs',
    ] as const;
    expect(validateProfile({ ...base, interestTags: [...tags.slice(0, 8)] })).toEqual({});
    expect(validateProfile({ ...base, interestTags: [...tags] })).toHaveProperty('interestTags');
  });
});

describe('validateCarerProfile', () => {
  const empty: CarerProfileFormValues = {
    isAvailable: false,
    showOnMap: false,
    careKinds: [],
    places: [],
    acceptedSizes: [],
    housing: null,
    hasEnclosedGarden: false,
    otherAnimals: '',
    usualDays: [],
    note: '',
  };

  it('asks for nothing while the person is not available', () => {
    expect(validateCarerProfile(empty)).toEqual({});
  });

  it('asks for a care kind and a size once available', () => {
    expect(validateCarerProfile({ ...empty, isAvailable: true })).toEqual({
      careKinds: t.carer.kindsRequired,
      acceptedSizes: t.carer.sizesRequired,
    });
    expect(
      validateCarerProfile({
        ...empty,
        isAvailable: true,
        careKinds: ['DayCare'],
        acceptedSizes: ['Small'],
      }),
    ).toEqual({});
  });

  it('limits the texts like the API (200 and 500 characters)', () => {
    expect(validateCarerProfile({ ...empty, otherAnimals: 'a'.repeat(200) })).toEqual({});
    expect(validateCarerProfile({ ...empty, otherAnimals: 'a'.repeat(201) })).toHaveProperty(
      'otherAnimals',
    );
    expect(validateCarerProfile({ ...empty, note: 'n'.repeat(500) })).toEqual({});
    expect(validateCarerProfile({ ...empty, note: 'n'.repeat(501) })).toHaveProperty('note');
  });
});

describe('validateDog', () => {
  it('accepts the minimal valid dog', () => {
    expect(validateDog(valid, now)).toEqual({});
  });

  it('requires the name and the four enumerations', () => {
    expect(Object.keys(validateDog(emptyDogForm, now)).sort()).toEqual(
      ['leashHabit', 'name', 'reactivity', 'size', 'sociability'].sort(),
    );
  });

  it('enforces the API limits', () => {
    const errors = validateDog(
      {
        ...valid,
        name: 'n'.repeat(limits.dogName + 1),
        breed: 'b'.repeat(limits.dogBreed + 1),
        description: 'd'.repeat(limits.dogDescription + 1),
      },
      now,
    );
    expect(Object.keys(errors).sort()).toEqual(['breed', 'description', 'name']);
  });

  it('refuses a future birth date but accepts today', () => {
    expect(validateDog({ ...valid, birthDate: new Date(2026, 10, 19) }, now).birthDate).toBe(
      t.dog.birthDateFuture,
    );
    expect(validateDog({ ...valid, birthDate: new Date(2026, 10, 18, 9) }, now)).toEqual({});
  });
});

describe('dog « Il adore » and legal category', () => {
  it('refuses a favourite longer than 60 characters, on its own field', () => {
    const errors = validateDog(
      { ...valid, favoriteToy: 'x'.repeat(limits.dogFavorite + 1), favoriteTreat: 'y'.repeat(60) },
      now,
    );
    expect(Object.keys(errors)).toEqual(['favoriteToy']);
  });

  it('create never sends them (POST /dogs does not take them)', () => {
    const body = toCreateDogRequest({
      ...valid,
      favoriteToy: 'Balle',
      legalCategory: 'Category1',
    });
    expect(body).not.toHaveProperty('favoriteToy');
    expect(body).not.toHaveProperty('legalCategory');
  });

  it('update sends the filled favourites trimmed and the category', () => {
    expect(
      toUpdateDogRequest({
        ...valid,
        favoriteToy: ' Balle ',
        favoriteTreat: 'Fromage',
        legalCategory: 'Category2',
      }),
    ).toMatchObject({
      favoriteToy: 'Balle',
      favoriteTreat: 'Fromage',
      favoriteTerrain: null,
      legalCategory: 'Category2',
    });
  });

  it('update clears an emptied favourite with null and sends « None », never null, for no category', () => {
    const body = toUpdateDogRequest({ ...valid, favoriteToy: '   ' });
    expect(body.favoriteToy).toBeNull();
    expect(body.legalCategory).toBe('None');
  });

  it('a new dog’s extras are a PATCH body with only what was filled in, or nothing', () => {
    expect(toNewDogExtras(valid)).toBeNull();
    expect(toNewDogExtras({ ...valid, favoriteTerrain: ' Forêt ' })).toEqual({
      favoriteTerrain: 'Forêt',
    });
    expect(toNewDogExtras({ ...valid, favoriteToy: 'Balle', legalCategory: 'Category1' })).toEqual({
      favoriteToy: 'Balle',
      legalCategory: 'Category1',
    });
  });

  it('the edit form starts from the dog', () => {
    expect(
      dogFormFrom({ ...testDog, favoriteToy: 'Balle', legalCategory: 'Category2' }),
    ).toMatchObject({
      favoriteToy: 'Balle',
      favoriteTreat: '',
      favoriteTerrain: '',
      legalCategory: 'Category2',
    });
  });
});

describe('requests', () => {
  it('create leaves empty optional fields out and trims', () => {
    expect(toCreateDogRequest(valid)).toEqual({
      name: 'Biscotte',
      size: 'Medium',
      sociability: 'Easygoing',
      reactivity: 'None',
      leashHabit: 'OnLeash',
    });
  });

  it('update clears optional fields explicitly (null date and breed, empty description)', () => {
    expect(toUpdateDogRequest(valid)).toMatchObject({
      birthDate: null,
      breed: null,
      description: '',
    });
    expect(
      toUpdateDogRequest({ ...valid, birthDate: new Date(2022, 2, 5), breed: ' Lab ' }),
    ).toMatchObject({
      birthDate: '2022-03-05',
      breed: 'Lab',
    });
  });

  it('the edit form starts from the dog', () => {
    expect(dogFormFrom(testDog)).toMatchObject({
      name: 'Biscotte',
      birthDate: new Date(2022, 2, 15),
      breed: 'Border collie',
    });
  });
});

describe('serverFieldErrors', () => {
  const error = new ApiError({
    kind: 'http',
    status: 400,
    problem: {
      code: 'validation.failed',
      errors: { Name: ['too long'], unknown: ['x'], bio: ['y'] },
    },
  });

  it('maps API fields (any casing) to form fields with a French message', () => {
    expect(serverFieldErrors(error, dogFields)).toEqual({ name: t.common.fieldInvalid });
    expect(serverFieldErrors(error, profileFields)).toEqual({ bio: t.common.fieldInvalid });
  });

  it('ignores other errors', () => {
    expect(serverFieldErrors(new Error('x'), dogFields)).toEqual({});
  });
});

describe('the change request of an organisation', () => {
  const today = { name: 'Club canin', kind: 'Club' } as const;

  it('sends only what changes, and nothing when nothing does', () => {
    expect(toChangeRequest(today, today)).toBeNull();
    expect(toChangeRequest({ ...today, name: ' Club canin ' }, today)).toBeNull();
    expect(toChangeRequest({ ...today, name: ' Amicale ' }, today)).toEqual({ name: 'Amicale' });
    expect(toChangeRequest({ ...today, kind: 'Kennel' }, today)).toEqual({ kind: 'Kennel' });
    expect(toChangeRequest({ name: 'Amicale', kind: 'Kennel' }, today)).toEqual({
      name: 'Amicale',
      kind: 'Kennel',
    });
  });

  it('follows the rule of the creation for the name (3 to 80)', () => {
    const errorOf = (name: string) => validateChangeRequest({ ...today, name }).name;
    expect(errorOf('abc')).toBeUndefined();
    expect(errorOf('a'.repeat(80))).toBeUndefined();
    expect(errorOf('ab')).toMatch(/3 et 80/);
    expect(errorOf('a'.repeat(81))).toMatch(/3 et 80/);
    expect(errorOf(' ')).toBe(t.common.required);
  });
});

describe('validateOrganization', () => {
  const valid: OrganizationFormValues = {
    ...emptyOrganizationValues,
    name: 'Club',
    kind: 'Club',
  };

  it('mirrors the API limits (name 3 to 80, description 2 000, city 80, address 160)', () => {
    expect(validateOrganization(valid)).toEqual({});
    expect(validateOrganization({ ...valid, name: ' ' }).name).toBe(t.common.required);
    expect(validateOrganization({ ...valid, name: 'ab' }).name).toMatch(/3 et 80/);
    expect(validateOrganization({ ...valid, name: 'a'.repeat(81) }).name).toMatch(/3 et 80/);
    expect(
      validateOrganization({
        ...valid,
        description: 'a'.repeat(2001),
        city: 'b'.repeat(81),
        addressLabel: 'c'.repeat(161),
      }),
    ).toEqual({
      description: 'Maximum 2000 caractères.',
      city: 'Maximum 80 caractères.',
      addressLabel: 'Maximum 160 caractères.',
    });
  });

  it('requires a kind, with no default', () => {
    expect(validateOrganization({ ...valid, kind: null })).toEqual({ kind: t.common.required });
  });

  it('accepts the phone numbers the API accepts, and refuses the others', () => {
    for (const phone of ['+33 (0)3 89 12 34 56', '03.89.12.34.56', '03-89-12-34-56', '123456']) {
      expect(validateOrganization({ ...valid, phone }).phone).toBeUndefined();
    }
    for (const phone of [
      '12345',
      '1'.repeat(16),
      '03 89 abc 456',
      '03+89 12 34 56',
      'appelle-moi',
    ]) {
      expect(validateOrganization({ ...valid, phone }).phone).toBe(t.organization.phoneInvalid);
    }
  });

  it('accepts an https website only', () => {
    expect(
      validateOrganization({ ...valid, website: 'https://club.example/page?x=1' }).website,
    ).toBeUndefined();
    for (const website of [
      'http://club.example',
      'club.example',
      'ftp://club.example',
      'https://',
    ]) {
      expect(validateOrganization({ ...valid, website }).website).toBe(
        t.organization.websiteInvalid,
      );
    }
  });

  it('accepts a plain e-mail address only', () => {
    expect(
      validateOrganization({ ...valid, publicEmail: 'contact@club.example' }).publicEmail,
    ).toBeUndefined();
    for (const publicEmail of ['contact', 'contact@club', 'a b@club.example', '@club.example']) {
      expect(validateOrganization({ ...valid, publicEmail }).publicEmail).toBe(
        t.organization.publicEmailInvalid,
      );
    }
  });

  it('leaves the contacts and the point optional', () => {
    expect(validateOrganization({ ...valid, point: null, phone: ' ', website: '' })).toEqual({});
  });
});

describe('organisation requests', () => {
  const filled: ValidOrganizationValues = {
    name: ' Pension du lac ',
    description: ' Chiens de tous âges ',
    city: ' Annecy ',
    kind: 'Kennel',
    point: { latitude: 45.9, longitude: 6.12 },
    addressLabel: ' 12 rue des Prés ',
    phone: ' 04 50 00 00 00 ',
    website: ' https://pension.example ',
    publicEmail: ' contact@pension.example ',
  };

  it('creates with what is filled in, trimmed, and the point as a pair', () => {
    expect(toCreateOrganizationRequest(filled)).toEqual({
      name: 'Pension du lac',
      kind: 'Kennel',
      description: 'Chiens de tous âges',
      city: 'Annecy',
      latitude: 45.9,
      longitude: 6.12,
      addressLabel: '12 rue des Prés',
      phone: '04 50 00 00 00',
      website: 'https://pension.example',
      publicEmail: 'contact@pension.example',
    });
    expect(
      toCreateOrganizationRequest({
        ...emptyOrganizationValues,
        name: 'Club',
        kind: 'Club',
      }),
    ).toEqual({ name: 'Club', kind: 'Club' });
  });

  it('updates every text (an empty one clears it) and never sends half a point', () => {
    const cleared = toUpdateOrganizationRequest(
      { ...filled, point: null, phone: '', website: '', publicEmail: '', addressLabel: '' },
      filled,
    );
    expect(cleared).toEqual({
      description: 'Chiens de tous âges',
      city: 'Annecy',
      addressLabel: '',
      phone: '',
      website: '',
      publicEmail: '',
    });
    expect(toUpdateOrganizationRequest(filled, filled)).toMatchObject({
      latitude: 45.9,
      longitude: 6.12,
    });
  });

  it('updates the name and the kind only when they differ from the opened form', () => {
    const update = (change: Partial<ValidOrganizationValues>) =>
      toUpdateOrganizationRequest({ ...filled, ...change }, { ...filled, name: 'Pension du lac' });

    // Spaces around the name are not a change.
    expect(update({})).not.toHaveProperty('name');
    expect(update({})).not.toHaveProperty('kind');

    expect(update({ name: ' Pension des prés ' })).toHaveProperty('name', 'Pension des prés');
    expect(update({ name: 'Pension des prés' })).not.toHaveProperty('kind');

    expect(update({ kind: 'Club' })).toHaveProperty('kind', 'Club');
    expect(update({ kind: 'Club' })).not.toHaveProperty('name');
  });

  it('updates a name or a kind whose saved value is unknown, whatever it is', () => {
    const nameUnknown = toUpdateOrganizationRequest(filled, { name: null, kind: filled.kind });
    expect(nameUnknown).toHaveProperty('name', 'Pension du lac');
    expect(nameUnknown).not.toHaveProperty('kind');

    const kindUnknown = toUpdateOrganizationRequest(filled, { name: filled.name, kind: null });
    expect(kindUnknown).toHaveProperty('kind', 'Kennel');
    expect(kindUnknown).not.toHaveProperty('name');
  });

  it('shows a refused point on the point field, whatever the casing', () => {
    const error = new ApiError({
      kind: 'http',
      status: 400,
      problem: {
        code: 'validation.failed',
        errors: { Latitude: ['required'], website: ['https'] },
      },
    });
    expect(organizationServerErrors(error)).toEqual({
      point: t.common.fieldInvalid,
      website: t.common.fieldInvalid,
    });
  });
});

describe('validateReport', () => {
  it('needs a type and 10 to 4 000 characters of facts', () => {
    expect(validateReport({ type: 'Altercation', facts: 'a'.repeat(10) })).toEqual({});
    expect(validateReport({ type: null, facts: 'a'.repeat(4000) })).toEqual({
      type: t.report.typeRequired,
    });
    expect(Object.keys(validateReport({ type: 'Altercation', facts: ' 123456789 ' }))).toEqual([
      'facts',
    ]);
    expect(Object.keys(validateReport({ type: 'Altercation', facts: 'a'.repeat(4001) }))).toEqual([
      'facts',
    ]);
  });
});

describe('validateHomeArea', () => {
  it('needs a point and a label of 2 to 80 characters once trimmed', () => {
    expect(validateHomeArea({ placed: true, label: ' Altkirch ' })).toEqual({});
    expect(validateHomeArea({ placed: true, label: 'ab' })).toEqual({});
    expect(validateHomeArea({ placed: true, label: 'a'.repeat(80) })).toEqual({});
    expect(Object.keys(validateHomeArea({ placed: true, label: ' a ' }))).toEqual(['label']);
    expect(Object.keys(validateHomeArea({ placed: true, label: 'a'.repeat(81) }))).toEqual([
      'label',
    ]);
    expect(validateHomeArea({ placed: false, label: 'Altkirch' })).toEqual({
      point: t.homeArea.pointRequired,
    });
    expect(Object.keys(validateHomeArea({ placed: false, label: '' }))).toEqual(['point', 'label']);
  });
});

describe('organisation of a walk', () => {
  const form = {
    ...emptyWalkForm({ latitude: 1, longitude: 2 }, new Date('2030-01-01T10:00:00Z')),
    title: 'Cours',
    locationLabel: 'Parc',
  };

  it('is sent on creation only when chosen', () => {
    expect(toCreateWalkRequest(form)).not.toHaveProperty('organizationId');
    expect(toCreateWalkRequest({ ...form, organizationId: 'org-1' })).toMatchObject({
      organizationId: 'org-1',
    });
  });

  it('is never sent when editing (the API ignores it)', () => {
    expect(toUpdateWalkRequest({ ...form, organizationId: 'org-1' })).not.toHaveProperty(
      'organizationId',
    );
  });
});
