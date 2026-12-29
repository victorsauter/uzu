/**
 * Enumerations of the API (spec §2), serialized as strings.
 *
 * The types of the enumerations covered by `api/openapi.json` come from the
 * generated schema; the arrays below only serve to iterate over values (chips,
 * filters) and for the enumerations the API does not expose yet.
 */
import type { components } from './schema';

export const enumValues = {
  DogSize: ['Small', 'Medium', 'Large'],
  Sociability: ['Easygoing', 'Selective', 'Reserved'],
  Reactivity: ['None', 'Mild', 'Strong'],
  LeashHabit: ['OnLeash', 'LongLine', 'OffLeash'],
  DogLegalCategory: ['None', 'Category1', 'Category2'],
  LeashRule: ['LeashRequired', 'OffLeashAllowed'],
  WalkAccess: ['Open', 'Approval'],
  WalkStatus: ['Scheduled', 'Cancelled'],
  RegistrationStatus: ['Pending', 'Accepted', 'Declined', 'Cancelled'],
  OrganizationStatus: ['Pending', 'Approved', 'Rejected', 'Closed'],
  OrganizationKind: ['Club', 'Educator', 'Kennel', 'OtherProfessional'],
  OrganizationChangeRequestStatus: ['Pending', 'Accepted', 'Declined', 'Withdrawn', 'Cancelled'],
  DogMemberRole: ['Owner', 'Carer'],
  DogMyRole: ['PrimaryOwner', 'CoOwner', 'Carer'],
  BroughtAs: ['Owner', 'RegularCarer', 'OneOffCarer'],
  MembershipRole: ['Owner', 'Educator', 'Member'],
  MembershipStatus: ['Pending', 'Accepted', 'Declined'],
  ReportType: [
    'IncidentNoInjury',
    'Altercation',
    'BiteOrInjury',
    'HumanBehavior',
    'InappropriateContent',
    'Spam',
    'Harassment',
    'PrivacyViolation',
  ],
  ReportContentKind: [
    'Message',
    'Souvenir',
    'Photo',
    'Comment',
    'CareRequest',
    'Review',
    'FriendRequest',
  ],
  ReportStatus: ['Open', 'Reviewed', 'Closed'],
  UserStatus: ['Active', 'Suspended'],
  InterestTag: [
    'Hiking',
    'Canicross',
    'Training',
    'Agility',
    'Swimming',
    'Nature',
    'CityWalks',
    'Puppies',
    'SeniorDogs',
    'Adoption',
    'Photography',
    'DogSports',
  ],
  Housing: ['House', 'Apartment', 'Other'],
  CareKind: ['OneOffWalk', 'DayCare', 'OvernightCare'],
  CarePlace: ['CarerHome', 'OwnerHome'],
  CareRequestStatus: ['Open', 'Confirmed', 'Cancelled', 'Expired', 'Completed'],
  CareApplicationOrigin: ['Invited', 'Applied'],
  CareApplicationStatus: ['Pending', 'Accepted', 'Declined', 'Withdrawn'],
  CareStatus: ['Scheduled', 'Completed', 'Cancelled'],
  MyCareRole: ['Owner', 'Carer'],
  FriendshipState: ['None', 'RequestSent', 'RequestReceived', 'Friend'],
  FriendRequestDirection: ['Received', 'Sent'],
  SouvenirAudience: ['Members', 'Friends'],
  FriendSuggestionReason: ['WalkedTogether', 'FriendsOfFriends'],
  ConversationKind: ['Walk', 'Direct', 'Care'],
  ConversationFilter: ['All', 'Walks', 'Direct', 'Care'],
  PlaceKind: ['Carer', 'Kennel', 'Professional', 'Club', 'CareRequest'],
  /**
   * In display order: the week starts on Monday here, while the API's enumeration
   * (.NET) starts with `Sunday`.
   */
  DayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
} as const;

export type EnumName = keyof typeof enumValues;
export type EnumValue<E extends EnumName> = (typeof enumValues)[E][number];

export type DogSize = components['schemas']['DogSize'];
export type Sociability = components['schemas']['Sociability'];
export type Reactivity = components['schemas']['Reactivity'];
export type LeashHabit = components['schemas']['LeashHabit'];
export type DogLegalCategory = components['schemas']['DogLegalCategory'];
export type LeashRule = components['schemas']['LeashRule'];
export type WalkAccess = components['schemas']['WalkAccess'];
export type WalkStatus = components['schemas']['WalkStatus'];
export type RegistrationStatus = components['schemas']['RegistrationStatus'];
export type BroughtAs = components['schemas']['BroughtAs'];
export type MyWalksRole = components['schemas']['MyWalksRole'];
export type MyWalksPeriod = components['schemas']['MyWalksPeriod'];
export type OrganizationStatus = EnumValue<'OrganizationStatus'>;
export type OrganizationKind = components['schemas']['OrganizationKind'];
export type OrganizationChangeRequestStatus =
  components['schemas']['OrganizationChangeRequestStatus'];
/** What the last thing that happened to an organisation was (V2 §4.14, administration). */
export type OrganizationEventKind = components['schemas']['OrganizationEventKind'];
/** `status` of `GET /admin/organizations`: a status, or `All`. */
export type AdminOrganizationFilter = components['schemas']['AdminOrganizationFilter'];
/** The status an administrator read: `Pending` to refuse, `Approved` to withdraw the approval. */
export type RejectableOrganizationStatus = components['schemas']['RejectableOrganizationStatus'];
export type PlaceKind = components['schemas']['PlaceKind'];
export type MembershipRole = EnumValue<'MembershipRole'>;
export type MembershipStatus = EnumValue<'MembershipStatus'>;
export type ReportType = EnumValue<'ReportType'>;
export type ReportContentKind = components['schemas']['ReportContentKind'];
export type ReportStatus = EnumValue<'ReportStatus'>;
export type UserStatus = components['schemas']['UserStatus'];
export type InterestTag = components['schemas']['InterestTag'];
export type Housing = components['schemas']['Housing'];
export type CareKind = components['schemas']['CareKind'];
export type CarePlace = components['schemas']['CarePlace'];
export type CareRequestStatus = components['schemas']['CareRequestStatus'];
export type CareApplicationOrigin = components['schemas']['CareApplicationOrigin'];
export type CareApplicationStatus = components['schemas']['CareApplicationStatus'];
export type CareStatus = components['schemas']['CareStatus'];
export type MyCareRole = components['schemas']['MyCareRole'];
export type DayOfWeek = components['schemas']['DayOfWeek'];
export type FriendshipState = components['schemas']['FriendshipState'];
export type FriendRequestDirection = components['schemas']['FriendRequestDirection'];
export type FriendSuggestionReason = components['schemas']['FriendSuggestionReason'];
export type SouvenirAudience = components['schemas']['SouvenirAudience'];
export type ConversationKind = components['schemas']['ConversationKind'];
export type ConversationFilter = components['schemas']['ConversationFilter'];

/** The values of `name` present in `values`, in the order of `enumValues` (taps arrive in any order). */
export function inEnumOrder<E extends EnumName>(
  name: E,
  values: readonly string[],
): EnumValue<E>[] {
  return enumValues[name].filter((value) => values.includes(value)) as EnumValue<E>[];
}
