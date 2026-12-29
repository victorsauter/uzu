/**
 * API shapes used across the app, taken from the generated `schema.d.ts`
 * (`api/openapi.json`). Only RFC 9457 problem details keep a local shape, with
 * the Uzu `code` extension (spec §1), because errors are read loosely.
 */
import type { components } from './schema';

type Schemas = components['schemas'];

/** `user` in the session response: private profile of the signed-in user. */
export type SessionUser = Schemas['MeResponse'];

/** Response of `POST /api/v1/auth/{apple,google,dev,refresh}`. */
export type AuthResponse = Schemas['SessionResponse'];

/** The personal calendar feed: its state and, while enabled, its secret address (never log it). */
export type CalendarFeed = Schemas['CalendarFeedResponse'];

export type Dog = Schemas['DogResponse'];
/** One human linked to a dog: their summary, their role and whether they are the primary owner. */
export type DogMember = Schemas['DogMemberResponse'];
export type PublicUser = Schemas['PublicUserResponse'];
export type UserStats = Schemas['UserStatsResponse'];
/** What links me to another member: friends in common, walks together, friends who walked with them. */
export type SocialProof = Schemas['SocialProofResponse'];
export type Friend = Schemas['FriendResponse'];
export type FriendRequest = Schemas['FriendRequestResponse'];
export type FriendSuggestion = Schemas['FriendSuggestionResponse'];
/** « Je peux garder des chiens »: what a member offers, as the API returns it. */
export type CarerProfile = Schemas['CarerProfileResponse'];
export type SaveCarerProfileRequest = Schemas['CarerProfileRequest'];
export type DogMemberRole = Schemas['DogMemberRole'];
/** What the signed-in user is to a dog (`myRole`): null when not linked. */
export type DogMyRole = Schemas['DogMyRole'];
/** A dog's walk buddy: a short summary of the other dog and the walks they did together. */
export type DogBuddy = Schemas['DogBuddyResponse'];
export type DogSummary = Schemas['DogSummaryResponse'];
export type CreateDogRequest = Schemas['CreateDogRequest'];
export type UpdateDogRequest = Schemas['UpdateDogRequest'];

/** The area of a person: commune label and the centre and radius of its approximate circle. */
export type HomeArea = Schemas['HomeAreaResponse'];
export type GeoPoint = Schemas['GeoPoint'];
export type UserSummary = Schemas['UserSummaryResponse'];
export type WalkSearchResult = Schemas['WalkSearchResult'];
/** A marker of the map other than a walk (`GET /places`, ADR 0054). */
export type PlaceResponse = Schemas['PlaceResponse'];
export type WalkDetail = Schemas['WalkDetailResponse'];
export type MyWalk = Schemas['MyWalkResponse'];
export type Participant = Schemas['ParticipantResponse'];
export type MyRegistration = Schemas['MyRegistrationResponse'];
export type Registration = Schemas['RegistrationResponse'];
export type CreateWalkRequest = Schemas['CreateWalkRequest'];
export type UpdateWalkRequest = Schemas['UpdateWalkRequest'];
export type Message = Schemas['MessageResponse'];
export type MessagePage = Schemas['MessagePageResponse'];
/** A row of the Discussions tab: a walk discussion, a private conversation or a care conversation. */
export type ConversationSummary = Schemas['ConversationSummaryResponse'];
export type ConversationPage = Schemas['ConversationPageResponse'];
/** A conversation opened: the summary, its members and whether I may still write (`canSend`). */
export type Conversation = Schemas['ConversationResponse'];
export type ConversationKind = Schemas['ConversationKind'];
export type ConversationFilter = Schemas['ConversationFilter'];
export type UnreadCount = Schemas['UnreadCountResponse'];
export type NotificationPreferences = Schemas['NotificationPreferencesResponse'];
export type DevicePlatform = Schemas['DevicePlatform'];
export type OrganizationSummary = Schemas['OrganizationSummaryResponse'];
export type OrganizationDetail = Schemas['OrganizationDetailResponse'];
export type MyOrganization = Schemas['MyOrganizationResponse'];
export type MyMembership = Schemas['MyMembershipResponse'];
export type Membership = Schemas['MembershipResponse'];
export type CreateOrganizationRequest = Schemas['CreateOrganizationRequest'];
export type UpdateOrganizationRequest = Schemas['UpdateOrganizationRequest'];
/** What an owner asks: a new name, a new kind or both (V2 §4.14); a missing one means today's. */
export type CreateOrganizationChangeRequest = Schemas['CreateOrganizationChangeRequestRequest'];
export type OrganizationChangeRequest = Schemas['OrganizationChangeRequestResponse'];
export type CreateReportRequest = Schemas['CreateReportRequest'];
/** A report as an administrator reads it: reporter, target, and for content its copy and current state. */
export type AdminReport = Schemas['AdminReportResponse'];
/** The reported content as it is now (`exists`, `removedAt`, `purged`, `currentText`, `photos`). */
export type AdminReportContent = Schemas['AdminReportContentResponse'];
/** An organisation in a list of the administration: its state, its owner, its last event. */
export type AdminOrganization = Schemas['AdminOrganizationResponse'];
/** One organisation as an administrator reads it: its page, its dates, its refusal, its requests. */
export type AdminOrganizationDetail = Schemas['AdminOrganizationDetailResponse'];
/** The name and the kind an administrator read, sent back to approve the organisation. */
export type ApproveOrganizationRequest = Schemas['ApproveOrganizationRequest'];
/** A change request in the list of the administration, with its organisation as it is now. */
export type AdminChangeRequest = Schemas['AdminOrganizationChangeRequestResponse'];
/** The same with the requests this organisation sent before. */
export type AdminChangeRequestDetail = Schemas['AdminOrganizationChangeRequestDetailResponse'];
/** A photo with its thumbnail (`url` is the original): draft uploads and galleries. */
export type Photo = Schemas['PhotoResponse'];
/** A souvenir: text, photos, tagged dogs, linked walk, and the paws and comments counts. */
export type Souvenir = Schemas['SouvenirResponse'];
export type CreateSouvenirRequest = Schemas['CreateSouvenirRequest'];
export type UpdateSouvenirRequest = Schemas['UpdateSouvenirRequest'];
export type Comment = Schemas['CommentResponse'];
/** One card of the news feed: only the field of its `kind` is set. */
export type FeedItem = Schemas['FeedItemResponse'];
export type FeedPage = Schemas['FeedPageResponse'];
export type FeedVisit = Schemas['FeedVisitResponse'];
export type FeedFilter = Schemas['FeedFilter'];
/** Care (spec V2 §4.11): a request, its applications and ranked candidates, and the confirmed cares. */
export type CareRequestSummary = Schemas['CareRequestSummaryResponse'];
export type CareRequest = Schemas['CareRequestResponse'];
export type CreateCareRequest = Schemas['CreateCareRequestRequest'];
export type CareApplication = Schemas['CareApplicationResponse'];
export type CareCandidate = Schemas['CandidateResponse'];
export type Care = Schemas['CareResponse'];
/** A review after a care (spec V2 §4.12): private to its author until both parties wrote, or the deadline. */
export type CareReview = Schemas['CareReviewResponse'];
/** `reviews { count, average }` of a profile or a candidate; `average` is null without a review. */
export type ReviewSummary = Schemas['ReviewSummaryResponse'];

/** Fields every walk shape shares (search result, my walks, detail): what `WalkCard` shows. */
export type WalkSummary = Pick<
  WalkSearchResult,
  | 'id'
  | 'title'
  | 'startsAt'
  | 'durationMinutes'
  | 'location'
  | 'locationLabel'
  | 'maxDogs'
  | 'acceptedDogsCount'
  | 'allowedSizes'
  | 'leashRule'
  | 'access'
  | 'status'
  | 'organizer'
  | 'isProfessional'
  | 'organization'
  | 'hasBlockedParticipant'
  | 'repeatsWeekly'
> & {
  distanceMeters?: number;
  myRegistrations?: MyRegistration[];
};

/** RFC 9457 problem details, with the Uzu `code` extension (spec §1). */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  code?: string;
  /** Validation errors: field name → messages. */
  errors?: Record<string, string[]>;
}

/** `GET /search`: organisations (with a position) and members (never one, by design). */
export type SearchResponse = Schemas['SearchResponse'];
export type SearchOrganization = Schemas['SearchOrganizationResponse'];
export type SearchMember = Schemas['SearchMemberResponse'];
