import type { Href } from 'expo-router';

import type { ReportContentKind, ReportType } from '@/api/enums';
import type { CreateReportRequest } from '@/api/types';

/**
 * What a report can be about: a piece of content (a message, a souvenir, a photo of a souvenir, a
 * comment, a published review, the note of a care request, the message of a pending friend request)
 * or a person, a dog or a walk.
 */
export const contentReportKinds = [
  'message',
  'souvenir',
  'photo',
  'comment',
  'review',
  'careRequest',
  'friendRequest',
] as const;
export type ContentReportKind = (typeof contentReportKinds)[number];

export const reportKinds = [...contentReportKinds, 'user', 'dog', 'walk'] as const;
export type ReportKind = (typeof reportKinds)[number];

export const isReportKind = (value: unknown): value is ReportKind =>
  reportKinds.includes(value as ReportKind);

export const isContentReportKind = (kind: ReportKind): kind is ContentReportKind =>
  contentReportKinds.includes(kind as ContentReportKind);

/** The `contentKind` the API expects for each kind of content. */
const contentKindOf: Record<ContentReportKind, ReportContentKind> = {
  message: 'Message',
  souvenir: 'Souvenir',
  photo: 'Photo',
  comment: 'Comment',
  review: 'Review',
  careRequest: 'CareRequest',
  friendRequest: 'FriendRequest',
};

/** Categories offered for a person, a dog or a walk. */
export const incidentReportTypes: readonly ReportType[] = [
  'IncidentNoInjury',
  'Altercation',
  'BiteOrInjury',
  'HumanBehavior',
];

/** Categories offered for a piece of content. */
export const contentReportTypes: readonly ReportType[] = [
  'InappropriateContent',
  'Spam',
  'Harassment',
  'PrivacyViolation',
];

/** Categories offered for a kind of report (the API accepts every category with every target). */
export const reportTypesFor = (kind: ReportKind): readonly ReportType[] =>
  isContentReportKind(kind) ? contentReportTypes : incidentReportTypes;

/** The target fields of the request: exactly one form, never a mix (the API refuses both together). */
export function reportTarget(
  kind: ReportKind,
  id: string,
): Pick<
  CreateReportRequest,
  'targetUserId' | 'targetDogId' | 'walkId' | 'contentKind' | 'contentId'
> {
  if (isContentReportKind(kind)) return { contentKind: contentKindOf[kind], contentId: id };
  if (kind === 'user') return { targetUserId: id };
  if (kind === 'dog') return { targetDogId: id };
  return { walkId: id };
}

/** Link to the report screen, with the target and its display name already filled in. */
export function reportHref(kind: ReportKind, id: string, name: string): Href {
  return { pathname: '/report', params: { kind, id, name } };
}
