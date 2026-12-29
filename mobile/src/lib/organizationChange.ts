import type { OrganizationChangeRequest } from '@/api/types';
import { enumLabel, format } from '@/strings';

/** The four values of a change request that say what it asks (V2 §4.14). */
export type OrganizationChange = Pick<
  OrganizationChangeRequest,
  'previousName' | 'previousKind' | 'requestedName' | 'requestedKind'
>;

/** What a request asks to change: it picks the sentences about it. */
export function askedChange(request: OrganizationChange): 'name' | 'kind' | 'both' {
  if (request.requestedKind === request.previousKind) return 'name';
  return request.requestedName === request.previousName ? 'kind' : 'both';
}

/** What is asked, one line for each value that would change, in the given sentences. */
export function askedLines(
  request: OrganizationChange,
  texts: { name: string; kind: string },
): string[] {
  const change = askedChange(request);
  return [
    ...(change === 'kind' ? [] : [format(texts.name, { name: request.requestedName })]),
    ...(change === 'name'
      ? []
      : [format(texts.kind, { kind: enumLabel('OrganizationKind', request.requestedKind) })]),
  ];
}
