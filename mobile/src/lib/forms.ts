import { ApiError } from '@/api/errors';
import type {
  CreateDogRequest,
  CreateOrganizationChangeRequest,
  CreateOrganizationRequest,
  CreateWalkRequest,
  Dog,
  GeoPoint,
  OrganizationDetail,
  UpdateDogRequest,
  UpdateOrganizationRequest,
  UpdateWalkRequest,
  WalkDetail,
} from '@/api/types';
import type {
  CareKind,
  CarePlace,
  DayOfWeek,
  DogLegalCategory,
  DogSize,
  Housing,
  InterestTag,
  LeashHabit,
  LeashRule,
  OrganizationKind,
  Reactivity,
  ReportType,
  Sociability,
  WalkAccess,
} from '@/api/enums';
import { format, t } from '@/strings';

import { parseBirthDate, toApiDate } from './age';
import { latestWalkStart, toApiDateTime } from './dates';

/** Limits of the API (`api/openapi.json`): keep in sync with the request schemas. */
export const limits = {
  displayName: 50,
  bio: 1000,
  interestTags: 8,
  carerOtherAnimals: 200,
  carerNote: 500,
  dogName: 50,
  dogBreed: 80,
  dogDescription: 1000,
  /** Each of « Il adore »: favourite toy, treat and terrain. */
  dogFavorite: 60,
  walkTitleMin: 3,
  walkTitle: 80,
  walkDescription: 2000,
  walkLocationLabel: 120,
  walkRules: 1000,
  walkDurationMin: 15,
  walkDurationMax: 480,
  walkDurationStep: 15,
  walkDogsMin: 1,
  walkDogsMax: 50,
  /** Dogs one account may have (`Dog.MaxPerOwner` of the API). */
  dogsMax: 20,
  organizationNameMin: 3,
  organizationName: 80,
  organizationDescription: 2000,
  organizationCity: 80,
  organizationAddressLabel: 160,
  organizationPhone: 30,
  organizationWebsite: 200,
  organizationEmail: 320,
  /** The text searched for among the organisations. */
  organizationSearch: 80,
  homeAreaLabelMin: 2,
  homeAreaLabel: 80,
  reportFactsMin: 10,
  reportFacts: 4000,
  /** The test sign-in (development and demo builds). */
  devSubject: 100,
  devEmail: 320,
} as const;

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

const tooLong = (max: number) => format(t.common.tooLong, { max });

/** Refusals (409) that name one form field, by their `code`. */
const fieldOfCode: Record<string, string> = {
  'dog.size_in_use': 'size',
};

/**
 * Maps `validation.failed` field errors of the API to a French message per
 * form field. Server messages are not translated, so a generic one is shown.
 * Field names are JSON names (`displayName`), sometimes PascalCase, and nested
 * ones point to their root field (`location.latitude` → `location`).
 */
export function serverFieldErrors<K extends string>(error: unknown, fields: readonly K[]) {
  const errors: FieldErrors<K> = {};
  if (!(error instanceof ApiError)) return errors;
  // A refusal that belongs to one field (`dog.size_in_use` → the size): its own message, on the field.
  const owner = error.code ? fieldOfCode[error.code] : undefined;
  if (owner && fields.includes(owner as K)) errors[owner as K] = error.message;
  for (const name of Object.keys(error.fieldErrors)) {
    const root = name.split(/[.[]/)[0] ?? name;
    const key = (root.charAt(0).toLowerCase() + root.slice(1)) as K;
    if (fields.includes(key)) errors[key] = t.common.fieldInvalid;
  }
  return errors;
}

/** True when the API refused the `latitude` or the `longitude` that a form shows as one point. */
function refusesCoordinates(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    Object.keys(error.fieldErrors).some((name) => /^(latitude|longitude)$/i.test(name))
  );
}

// ---- Profile

export interface ProfileFormValues {
  displayName: string;
  bio: string;
  interestTags: InterestTag[];
  showLastActive: boolean;
}

export const profileFields = ['displayName', 'bio', 'interestTags'] as const;

export function validateProfile(values: ProfileFormValues) {
  const errors: FieldErrors<keyof ProfileFormValues> = {};
  const name = values.displayName.trim();
  if (!name) errors.displayName = t.common.required;
  else if (name.length > limits.displayName) errors.displayName = tooLong(limits.displayName);
  if (values.bio.trim().length > limits.bio) errors.bio = tooLong(limits.bio);
  if (values.interestTags.length > limits.interestTags) {
    errors.interestTags = format(t.profile.interestsMax, { max: limits.interestTags });
  }
  return errors;
}

// ---- Carer profile

export interface CarerProfileFormValues {
  isAvailable: boolean;
  showOnMap: boolean;
  careKinds: CareKind[];
  places: CarePlace[];
  acceptedSizes: DogSize[];
  housing: Housing | null;
  hasEnclosedGarden: boolean;
  otherAnimals: string;
  usualDays: DayOfWeek[];
  note: string;
}

export const carerProfileFields = ['careKinds', 'acceptedSizes', 'otherAnimals', 'note'] as const;

export function validateCarerProfile(values: CarerProfileFormValues) {
  const errors: FieldErrors<(typeof carerProfileFields)[number]> = {};
  // Not available: nothing is required (spec §4.5).
  if (values.isAvailable && values.careKinds.length === 0) {
    errors.careKinds = t.carer.kindsRequired;
  }
  if (values.isAvailable && values.acceptedSizes.length === 0) {
    errors.acceptedSizes = t.carer.sizesRequired;
  }
  if (values.otherAnimals.trim().length > limits.carerOtherAnimals) {
    errors.otherAnimals = tooLong(limits.carerOtherAnimals);
  }
  if (values.note.trim().length > limits.carerNote) errors.note = tooLong(limits.carerNote);
  return errors;
}

// ---- Dog

export interface DogFormValues {
  name: string;
  size: DogSize | null;
  sociability: Sociability | null;
  reactivity: Reactivity | null;
  leashHabit: LeashHabit | null;
  birthDate: Date | null;
  breed: string;
  description: string;
  favoriteToy: string;
  favoriteTreat: string;
  favoriteTerrain: string;
  legalCategory: DogLegalCategory;
}

export const dogFields = [
  'name',
  'size',
  'sociability',
  'reactivity',
  'leashHabit',
  'birthDate',
  'breed',
  'description',
  'favoriteToy',
  'favoriteTreat',
  'favoriteTerrain',
  'legalCategory',
] as const;

/** The three « Il adore » fields, in display order. */
export const dogFavoriteFields = ['favoriteToy', 'favoriteTreat', 'favoriteTerrain'] as const;

export const emptyDogForm: DogFormValues = {
  name: '',
  size: null,
  sociability: null,
  reactivity: null,
  leashHabit: null,
  birthDate: null,
  breed: '',
  description: '',
  favoriteToy: '',
  favoriteTreat: '',
  favoriteTerrain: '',
  legalCategory: 'None',
};

export function dogFormFrom(dog: Dog): DogFormValues {
  return {
    name: dog.name,
    size: dog.size,
    sociability: dog.sociability,
    reactivity: dog.reactivity,
    leashHabit: dog.leashHabit,
    birthDate: dog.birthDate ? parseBirthDate(dog.birthDate) : null,
    breed: dog.breed ?? '',
    description: dog.description,
    favoriteToy: dog.favoriteToy ?? '',
    favoriteTreat: dog.favoriteTreat ?? '',
    favoriteTerrain: dog.favoriteTerrain ?? '',
    legalCategory: dog.legalCategory,
  };
}

export function validateDog(values: DogFormValues, now: Date = new Date()) {
  const errors: FieldErrors<keyof DogFormValues> = {};
  const name = values.name.trim();
  if (!name) errors.name = t.common.required;
  else if (name.length > limits.dogName) errors.name = tooLong(limits.dogName);
  if (!values.size) errors.size = t.common.required;
  if (!values.sociability) errors.sociability = t.common.required;
  if (!values.reactivity) errors.reactivity = t.common.required;
  if (!values.leashHabit) errors.leashHabit = t.common.required;
  if (values.birthDate) {
    // Compare calendar days: the picker may return today with a time of day.
    if (toApiDate(values.birthDate) > toApiDate(now)) errors.birthDate = t.dog.birthDateFuture;
  }
  if (values.breed.trim().length > limits.dogBreed) errors.breed = tooLong(limits.dogBreed);
  if (values.description.trim().length > limits.dogDescription) {
    errors.description = tooLong(limits.dogDescription);
  }
  for (const field of dogFavoriteFields) {
    if (values[field].trim().length > limits.dogFavorite)
      errors[field] = tooLong(limits.dogFavorite);
  }
  return errors;
}

/** Body of `POST /dogs`: empty optional fields are left out. Call after `validateDog`. */
export function toCreateDogRequest(values: DogFormValues): CreateDogRequest {
  return {
    name: values.name.trim(),
    size: values.size!,
    sociability: values.sociability!,
    reactivity: values.reactivity!,
    leashHabit: values.leashHabit!,
    ...(values.birthDate ? { birthDate: toApiDate(values.birthDate) } : {}),
    ...(values.breed.trim() ? { breed: values.breed.trim() } : {}),
    ...(values.description.trim() ? { description: values.description.trim() } : {}),
  };
}

/**
 * Body of `PATCH /dogs/{id}`: every field is sent. `null` clears `birthDate`, `breed` and the
 * « Il adore » fields, an empty string clears `description` (API semantics). The legal
 * category is always sent: `'None'` means none, never `null`.
 */
export function toUpdateDogRequest(values: DogFormValues): UpdateDogRequest {
  return {
    ...toCreateDogRequest(values),
    birthDate: values.birthDate ? toApiDate(values.birthDate) : null,
    breed: values.breed.trim() || null,
    description: values.description.trim(),
    favoriteToy: values.favoriteToy.trim() || null,
    favoriteTreat: values.favoriteTreat.trim() || null,
    favoriteTerrain: values.favoriteTerrain.trim() || null,
    legalCategory: values.legalCategory,
  };
}

/**
 * What `POST /dogs` cannot take (« Il adore », legal category), as the body of the `PATCH` sent
 * right after the dog is created; `null` when there is nothing to send.
 */
export function toNewDogExtras(values: DogFormValues): UpdateDogRequest | null {
  const body: UpdateDogRequest = {
    ...(values.favoriteToy.trim() ? { favoriteToy: values.favoriteToy.trim() } : {}),
    ...(values.favoriteTreat.trim() ? { favoriteTreat: values.favoriteTreat.trim() } : {}),
    ...(values.favoriteTerrain.trim() ? { favoriteTerrain: values.favoriteTerrain.trim() } : {}),
    ...(values.legalCategory !== 'None' ? { legalCategory: values.legalCategory } : {}),
  };
  return Object.keys(body).length > 0 ? body : null;
}

// ---- Organization

export interface OrganizationFormValues {
  name: string;
  description: string;
  city: string;
  /** Required, with no default: nobody ends up a « Club » by accident. */
  kind: OrganizationKind | null;
  /** The exact point, public. `null` until the owner places it; the API cannot clear it once saved. */
  point: GeoPoint | null;
  addressLabel: string;
  phone: string;
  website: string;
  publicEmail: string;
}

/** A new page: nothing chosen yet, not even the kind. */
export const emptyOrganizationValues: OrganizationFormValues = {
  name: '',
  description: '',
  city: '',
  kind: null,
  point: null,
  addressLabel: '',
  phone: '',
  website: '',
  publicEmail: '',
};

/** The form values of a page as the API gives it (an empty field is an empty string). */
export function organizationFormValues(page: OrganizationDetail): OrganizationFormValues {
  return {
    name: page.name,
    description: page.description,
    city: page.city ?? '',
    kind: page.kind,
    point:
      page.latitude !== null && page.longitude !== null
        ? { latitude: page.latitude, longitude: page.longitude }
        : null,
    addressLabel: page.addressLabel ?? '',
    phone: page.phone ?? '',
    website: page.website ?? '',
    publicEmail: page.publicEmail ?? '',
  };
}

/** The values of a form that passed `validateOrganization`: the kind is chosen. */
export type ValidOrganizationValues = OrganizationFormValues & { kind: OrganizationKind };

export const organizationFields = [
  'name',
  'description',
  'city',
  'kind',
  'point',
  'addressLabel',
  'phone',
  'website',
  'publicEmail',
] as const;

/** Digits, spaces, `.`, `-`, `()` and an optional leading `+`; 6 to 15 digits (the API's rule). */
export function isPhoneNumber(value: string): boolean {
  let digits = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value.charAt(i);
    if (c >= '0' && c <= '9') digits++;
    else if (!(c === '+' && i === 0) && !' .-()'.includes(c)) return false;
  }
  return digits >= 6 && digits <= 15;
}

/** An absolute `https://` address with a host and no space (the API refuses `http` and the rest). */
export function isHttpsUrl(value: string): boolean {
  return /^https:\/\/[^\s/?#@]+\S*$/i.test(value);
}

/** A plain `name@domain.tld` address. */
export function isEmailAddress(value: string): boolean {
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(value);
}

/** « Entre 3 et 80 caractères. »: the hint under the field of the name, and its error. */
export const organizationNameHint = format(t.organization.nameLength, {
  min: limits.organizationNameMin,
  max: limits.organizationName,
});

/** The rule of the name, on a page being created and in a change request alike. */
function organizationNameError(value: string): string | undefined {
  const name = value.trim();
  if (!name) return t.common.required;
  if (name.length >= limits.organizationNameMin && name.length <= limits.organizationName) {
    return undefined;
  }
  return organizationNameHint;
}

export function validateOrganization(values: OrganizationFormValues) {
  const errors: FieldErrors<keyof OrganizationFormValues> = {};
  const nameError = organizationNameError(values.name);
  if (nameError) errors.name = nameError;
  if (values.kind === null) errors.kind = t.common.required;
  if (values.description.trim().length > limits.organizationDescription) {
    errors.description = tooLong(limits.organizationDescription);
  }
  if (values.city.trim().length > limits.organizationCity) {
    errors.city = tooLong(limits.organizationCity);
  }
  if (values.addressLabel.trim().length > limits.organizationAddressLabel) {
    errors.addressLabel = tooLong(limits.organizationAddressLabel);
  }
  const phone = values.phone.trim();
  if (phone && (phone.length > limits.organizationPhone || !isPhoneNumber(phone))) {
    errors.phone = t.organization.phoneInvalid;
  }
  const website = values.website.trim();
  if (website) {
    if (website.length > limits.organizationWebsite) {
      errors.website = tooLong(limits.organizationWebsite);
    } else if (!isHttpsUrl(website)) {
      errors.website = t.organization.websiteInvalid;
    }
  }
  const email = values.publicEmail.trim();
  if (email && (email.length > limits.organizationEmail || !isEmailAddress(email))) {
    errors.publicEmail = t.organization.publicEmailInvalid;
  }
  return errors;
}

/**
 * Field errors of a refused organisation request. The point is two fields on the wire
 * (`latitude`, `longitude`), one on the screen.
 */
export function organizationServerErrors(error: unknown) {
  const errors = serverFieldErrors(error, organizationFields);
  if (refusesCoordinates(error)) errors.point = t.common.fieldInvalid;
  return errors;
}

/** The body of `POST /organizations`: only what is filled in, with the required kind. */
export function toCreateOrganizationRequest(
  values: ValidOrganizationValues,
): CreateOrganizationRequest {
  const filled = (value: string) => value.trim() || undefined;
  return {
    name: values.name.trim(),
    kind: values.kind,
    ...(filled(values.description) ? { description: filled(values.description) } : {}),
    ...(filled(values.city) ? { city: filled(values.city) } : {}),
    ...(values.point ? { latitude: values.point.latitude, longitude: values.point.longitude } : {}),
    ...(filled(values.addressLabel) ? { addressLabel: filled(values.addressLabel) } : {}),
    ...(filled(values.phone) ? { phone: filled(values.phone) } : {}),
    ...(filled(values.website) ? { website: filled(values.website) } : {}),
    ...(filled(values.publicEmail) ? { publicEmail: filled(values.publicEmail) } : {}),
  };
}

/** The name and kind the page is known to have; null when unknown (sent, without a sure answer). */
export interface SavedNameAndKind {
  name: string | null;
  kind: OrganizationKind | null;
}

/**
 * The body of `PATCH /organizations/{id}`: every other text is sent, and an empty one clears the
 * field (API semantics). The point goes as a pair, and only when there is one: it cannot be cleared.
 * The name and the kind go only when they differ from `saved`, or when that one is unknown: once an
 * organisation has been approved the API refuses different ones (ADR 0078), so a form opened before
 * they were corrected must not send the old ones back.
 */
export function toUpdateOrganizationRequest(
  values: ValidOrganizationValues,
  saved: SavedNameAndKind,
): UpdateOrganizationRequest {
  const name = values.name.trim();
  return {
    ...(name !== saved.name?.trim() ? { name } : {}),
    ...(values.kind !== saved.kind ? { kind: values.kind } : {}),
    description: values.description.trim(),
    city: values.city.trim(),
    ...(values.point ? { latitude: values.point.latitude, longitude: values.point.longitude } : {}),
    addressLabel: values.addressLabel.trim(),
    phone: values.phone.trim(),
    website: values.website.trim(),
    publicEmail: values.publicEmail.trim(),
  };
}

// ---- Change request of an approved organisation (ADR 0078)

export interface ChangeRequestFormValues {
  name: string;
  kind: OrganizationKind;
}

export const changeRequestFields = ['name', 'kind'] as const;

export function validateChangeRequest(values: ChangeRequestFormValues) {
  const errors: FieldErrors<keyof ChangeRequestFormValues> = {};
  const nameError = organizationNameError(values.name);
  if (nameError) errors.name = nameError;
  return errors;
}

/**
 * The body of `POST /organizations/{id}/change-requests`: only what differs from `today`, names
 * compared without the spaces around them, as the API does. `null` when nothing does.
 */
export function toChangeRequest(
  values: ChangeRequestFormValues,
  today: Pick<OrganizationDetail, 'name' | 'kind'>,
): CreateOrganizationChangeRequest | null {
  const name = values.name.trim();
  const body: CreateOrganizationChangeRequest = {
    ...(name !== today.name.trim() ? { name } : {}),
    ...(values.kind !== today.kind ? { kind: values.kind } : {}),
  };
  return Object.keys(body).length > 0 ? body : null;
}

// ---- Report

export interface ReportFormValues {
  type: ReportType | null;
  facts: string;
}

export const reportFields = ['type', 'facts'] as const;

export function validateReport(values: ReportFormValues) {
  const errors: FieldErrors<keyof ReportFormValues> = {};
  if (!values.type) errors.type = t.report.typeRequired;
  const facts = values.facts.trim().length;
  if (facts < limits.reportFactsMin || facts > limits.reportFacts) {
    errors.facts = format(t.report.factsLength, {
      min: limits.reportFactsMin,
      max: limits.reportFacts,
    });
  }
  return errors;
}

// ---- Home area

export interface HomeAreaFormValues {
  label: string;
  /** Whether a point is chosen (placed on the map, or the phone's position). */
  placed: boolean;
}

export const homeAreaFields = ['point', 'label'] as const;

export function validateHomeArea(values: HomeAreaFormValues) {
  const errors: FieldErrors<(typeof homeAreaFields)[number]> = {};
  if (!values.placed) errors.point = t.homeArea.pointRequired;
  const label = values.label.trim().length;
  if (label < limits.homeAreaLabelMin || label > limits.homeAreaLabel) {
    errors.label = format(t.homeArea.labelLength, {
      min: limits.homeAreaLabelMin,
      max: limits.homeAreaLabel,
    });
  }
  return errors;
}

/** Field errors of a refused area: the point is two fields on the wire, one on the screen. */
export function homeAreaServerErrors(error: unknown) {
  const errors = serverFieldErrors(error, homeAreaFields);
  if (refusesCoordinates(error)) errors.point = t.common.fieldInvalid;
  return errors;
}

// ---- Walk

export interface WalkFormValues {
  title: string;
  description: string;
  startsAt: Date;
  durationMinutes: number;
  location: GeoPoint;
  locationLabel: string;
  maxDogs: number;
  allowedSizes: DogSize[];
  leashRule: LeashRule;
  rules: string;
  access: WalkAccess;
  /** Creation only: a new walk is created every week (spec §4.5). */
  repeatWeekly: boolean;
  /** Creation only: the organisation the walk is organised for; `null` for myself (spec §4.6). */
  organizationId: string | null;
}

export const walkFields = [
  'title',
  'description',
  'startsAt',
  'durationMinutes',
  'location',
  'locationLabel',
  'maxDogs',
  'allowedSizes',
  'leashRule',
  'rules',
  'access',
] as const;

/** Defaults of a new walk: one hour, six dogs, every size, leash required, open access. */
export function emptyWalkForm(location: GeoPoint, startsAt: Date): WalkFormValues {
  return {
    title: '',
    description: '',
    startsAt,
    durationMinutes: 60,
    location,
    locationLabel: '',
    maxDogs: 6,
    allowedSizes: ['Small', 'Medium', 'Large'],
    leashRule: 'LeashRequired',
    rules: '',
    access: 'Open',
    repeatWeekly: false,
    organizationId: null,
  };
}

export function walkFormFrom(walk: WalkDetail): WalkFormValues {
  return {
    title: walk.title,
    description: walk.description,
    startsAt: new Date(walk.startsAt),
    durationMinutes: walk.durationMinutes,
    location: walk.location,
    locationLabel: walk.locationLabel,
    maxDogs: walk.maxDogs,
    allowedSizes: [...walk.allowedSizes],
    leashRule: walk.leashRule,
    rules: walk.rules,
    access: walk.access,
    repeatWeekly: walk.repeatsWeekly,
    organizationId: walk.organization?.id ?? null,
  };
}

const inRange = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

/** Client validation mirroring `CreateWalkRequest` / `UpdateWalkRequest` of the API. */
export function validateWalk(values: WalkFormValues, now: Date = new Date()) {
  const errors: FieldErrors<keyof WalkFormValues> = {};
  const title = values.title.trim();
  if (!title) errors.title = t.common.required;
  else if (title.length < limits.walkTitleMin || title.length > limits.walkTitle) {
    errors.title = format(t.walk.titleLength, { min: limits.walkTitleMin, max: limits.walkTitle });
  }
  if (values.description.trim().length > limits.walkDescription) {
    errors.description = tooLong(limits.walkDescription);
  }
  if (Number.isNaN(values.startsAt.getTime())) errors.startsAt = t.common.required;
  else if (values.startsAt.getTime() <= now.getTime()) errors.startsAt = t.walk.startsAtPast;
  else if (values.startsAt.getTime() > latestWalkStart(now).getTime()) {
    errors.startsAt = t.walk.startsAtTooFar;
  }
  if (!inRange(values.durationMinutes, limits.walkDurationMin, limits.walkDurationMax)) {
    errors.durationMinutes = t.common.fieldInvalid;
  }
  const { latitude, longitude } = values.location;
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) {
    errors.location = t.common.fieldInvalid;
  }
  const label = values.locationLabel.trim();
  if (!label) errors.locationLabel = t.common.required;
  else if (label.length > limits.walkLocationLabel) {
    errors.locationLabel = tooLong(limits.walkLocationLabel);
  }
  if (!inRange(values.maxDogs, limits.walkDogsMin, limits.walkDogsMax)) {
    errors.maxDogs = format(t.walk.countRange, {
      min: limits.walkDogsMin,
      max: limits.walkDogsMax,
    });
  }
  if (values.allowedSizes.length === 0) errors.allowedSizes = t.walk.sizesRequired;
  if (values.rules.trim().length > limits.walkRules) errors.rules = tooLong(limits.walkRules);
  return errors;
}

/** Body of `POST /walks`, sizes in their natural order. Call after `validateWalk`. */
export function toCreateWalkRequest(values: WalkFormValues): CreateWalkRequest {
  const order: DogSize[] = ['Small', 'Medium', 'Large'];
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    startsAt: toApiDateTime(values.startsAt),
    durationMinutes: values.durationMinutes,
    location: { latitude: values.location.latitude, longitude: values.location.longitude },
    locationLabel: values.locationLabel.trim(),
    maxDogs: values.maxDogs,
    allowedSizes: order.filter((size) => values.allowedSizes.includes(size)),
    leashRule: values.leashRule,
    rules: values.rules.trim(),
    access: values.access,
    repeatWeekly: values.repeatWeekly,
    ...(values.organizationId ? { organizationId: values.organizationId } : {}),
  };
}

/**
 * Body of `PATCH /walks/{id}`: every field is sent; empty strings clear
 * description and rules. The series and the organisation are fixed at creation.
 */
export function toUpdateWalkRequest(values: WalkFormValues): UpdateWalkRequest {
  const {
    repeatWeekly: _repeatWeekly,
    organizationId: _organizationId,
    ...request
  } = toCreateWalkRequest(values);
  return request;
}
