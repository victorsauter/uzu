import type { SearchMember, SearchOrganization } from '@/api/types';
import { enumLabel, format, plural, t } from '@/strings';

import { formatDistance } from './geo';

const SEPARATOR = ' · ';

/**
 * « Pension · Altkirch · 3,2 km »: the kind, the city and the distance of an
 * organisation, each left out when the API did not give it.
 */
export function organizationLine(organization: SearchOrganization): string {
  return [
    enumLabel('OrganizationKind', organization.kind),
    organization.city?.trim() || null,
    organization.distanceMeters !== null ? formatDistance(organization.distanceMeters) : null,
  ]
    .filter(Boolean)
    .join(SEPARATOR);
}

/**
 * « Ami · avec Milo, Nala » or « 3 amis en commun · avec Milo »: what links the
 * member to me, then their dogs. Never a distance nor a place: the API gives a
 * member no position, by design (privacy).
 */
export function memberLine(member: SearchMember): string {
  const link = member.isFriend
    ? t.search.friend
    : member.mutualFriendsCount > 0
      ? plural(t.search.mutualFriends, member.mutualFriendsCount)
      : null;
  const dogs =
    member.dogs.length > 0
      ? format(t.search.withDogs, { dogs: member.dogs.map((dog) => dog.name).join(', ') })
      : null;
  return [link, dogs].filter(Boolean).join(SEPARATOR);
}
