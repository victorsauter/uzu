import type { OrganizationKind, PlaceKind } from '@/api/enums';
import type { PlaceResponse } from '@/api/types';
import type { IconName } from '@/components/Icon';
import { t } from '@/strings';
import type { ColorTokens } from '@/theme';

/**
 * The kinds of the map of everything (spec V2 §4.14, ADR 0054): walks come from
 * `GET /walks`, everything else from `GET /places`. A family is what one filter
 * chip shows: kennels and other professionals share one.
 */
export type MapFamily = 'walks' | 'carers' | 'business' | 'clubs' | 'requests';

/** Chip order, after « Tout ». */
export const MAP_FAMILIES: readonly MapFamily[] = [
  'walks',
  'carers',
  'business',
  'clubs',
  'requests',
];

/** What the map shows: `all` (« Tout », the default) or the families picked with the chips. */
export type MapSelection = 'all' | readonly MapFamily[];

export const DEFAULT_MAP_SELECTION: MapSelection = 'all';

/** The `PlaceKind` values of each family (none for walks). */
const FAMILY_KINDS: Record<MapFamily, readonly PlaceKind[]> = {
  walks: [],
  carers: ['Carer'],
  business: ['Kennel', 'Professional'],
  clubs: ['Club'],
  requests: ['CareRequest'],
};

export function familyOfKind(kind: PlaceKind): MapFamily {
  return MAP_FAMILIES.find((family) => FAMILY_KINDS[family].includes(kind))!;
}

export function showsFamily(selection: MapSelection, family: MapFamily): boolean {
  return selection === 'all' || selection.includes(family);
}

/** True when walks are shown (`GET /walks` is called). */
export function showsWalks(selection: MapSelection): boolean {
  return showsFamily(selection, 'walks');
}

/**
 * The `kinds` sent to `GET /places`: `undefined` for « Tout » (the parameter is
 * left out, the API returns every kind), the kinds of the picked families
 * otherwise, `null` when only walks are picked (`GET /places` is not called).
 */
export function placeKindsFor(selection: MapSelection): PlaceKind[] | undefined | null {
  if (selection === 'all') return undefined;
  const kinds = selection.flatMap((family) => FAMILY_KINDS[family]);
  return kinds.length > 0 ? kinds : null;
}

/** Keeps the places the selection shows (the previous results stay on screen while a new filter loads). */
export function placesShown(
  places: readonly PlaceResponse[],
  selection: MapSelection,
): PlaceResponse[] {
  return places.filter((place) => showsFamily(selection, familyOfKind(place.kind)));
}

/**
 * Touching a chip: « Tout » goes back to everything; a family chip, when
 * everything is shown, shows that family only, otherwise it is added or
 * removed. Removing the last one, or picking them all, is « Tout » again.
 */
export function toggleFamily(selection: MapSelection, family: MapFamily | 'all'): MapSelection {
  if (family === 'all') return 'all';
  if (selection === 'all') return [family];
  const next = selection.includes(family)
    ? selection.filter((item) => item !== family)
    : MAP_FAMILIES.filter((item) => item === family || selection.includes(item));
  return next.length === 0 || next.length === MAP_FAMILIES.length ? 'all' : next;
}

/** The glyphs of the map pins (`MapPin`), drawn by the app as in the mock-ups. */
export type PinGlyphName = 'paw' | 'house' | 'briefcase' | 'building' | 'school' | 'hand';

/** How a kind looks and what its card offers. */
export interface MapKindStyle {
  /** Its glyph on cards and chips (a native symbol). */
  glyph: IconName;
  /** Its glyph on a map pin. */
  pinGlyph: PinGlyphName;
  /** Colour of its mark and of its pin. */
  color: keyof ColorTokens;
  /** Colour of the glyph on the mark. */
  onColor: keyof ColorTokens;
  /**
   * The bare mark of the panel (mock-ups « Carte »): the glyph alone in a chip, on a soft disc in a
   * compact row. The paw is filled, the house an outline; the other kinds keep their symbol.
   */
  markGlyph: IconName;
  /** Colour of that glyph. */
  markColor: keyof ColorTokens;
  /** The soft disc behind it in a row; without one, the disc is `markColor` at a low opacity. */
  markSoft?: keyof ColorTokens;
  /** What it is, on its card. */
  label: string;
  /** The same, short (« Gardien »): the kicker of the first result and the line of a compact row. */
  shortLabel: string;
  /** The card's only button. */
  action: string;
}

export const WALK_STYLE: MapKindStyle = {
  glyph: 'pawFilled',
  pinGlyph: 'paw',
  color: 'primary',
  onColor: 'onPrimary',
  markGlyph: 'pawMark',
  markColor: 'primary',
  markSoft: 'primarySoft',
  label: t.map.kindWalk,
  shortLabel: t.map.kindWalk,
  action: t.map.openWalk,
};

/** A professional walk: the strong colour of the coat, and a briefcase on its pin (mock-ups « Carte »). */
export const PRO_WALK_STYLE: MapKindStyle = {
  ...WALK_STYLE,
  pinGlyph: 'briefcase',
  color: 'pro',
  onColor: 'onPro',
};

export const PLACE_STYLES: Record<PlaceKind, MapKindStyle> = {
  Carer: {
    pinGlyph: 'house',
    glyph: 'house',
    color: 'pinCarer',
    onColor: 'onPinCarer',
    markGlyph: 'houseMark',
    markColor: 'carerMark',
    markSoft: 'successSoft',
    label: t.map.kindCarer,
    shortLabel: t.map.kindCarerShort,
    action: t.map.openProfile,
  },
  Kennel: {
    pinGlyph: 'building',
    glyph: 'building',
    color: 'pinBusiness',
    onColor: 'onPinBusiness',
    markGlyph: 'building',
    markColor: 'pinBusiness',
    label: t.map.kindKennel,
    shortLabel: t.map.kindKennel,
    action: t.map.openShowcase,
  },
  Professional: {
    pinGlyph: 'building',
    glyph: 'building',
    color: 'pinBusiness',
    onColor: 'onPinBusiness',
    markGlyph: 'building',
    markColor: 'pinBusiness',
    label: t.map.kindProfessional,
    shortLabel: t.map.kindProfessional,
    action: t.map.openShowcase,
  },
  Club: {
    pinGlyph: 'school',
    glyph: 'school',
    color: 'pinClub',
    onColor: 'onPinClub',
    markGlyph: 'school',
    markColor: 'pinClub',
    label: t.map.kindClub,
    shortLabel: t.map.kindClubShort,
    action: t.map.openShowcase,
  },
  CareRequest: {
    pinGlyph: 'hand',
    glyph: 'handRaised',
    color: 'pinRequest',
    onColor: 'onPinRequest',
    markGlyph: 'handRaised',
    markColor: 'pinRequest',
    label: t.map.kindCareRequest,
    shortLabel: t.map.kindCareRequestShort,
    action: t.map.openRequest,
  },
};

/** The kind the map gives to an organisation: an educator is shown with the clubs, as the API does. */
const PLACE_OF_ORGANIZATION: Record<OrganizationKind, PlaceKind> = {
  Club: 'Club',
  Educator: 'Club',
  Kennel: 'Kennel',
  OtherProfessional: 'Professional',
};

/** The pin of an organisation, the same on its page, in its form and on the map tab. */
export function organizationStyle(kind: OrganizationKind): MapKindStyle {
  return PLACE_STYLES[PLACE_OF_ORGANIZATION[kind]];
}

/** Label and glyph of each chip. */
export const FAMILY_CHIPS: Record<MapFamily, { label: string; style: MapKindStyle }> = {
  walks: { label: t.map.walks, style: WALK_STYLE },
  carers: { label: t.map.carers, style: PLACE_STYLES.Carer },
  business: { label: t.map.business, style: PLACE_STYLES.Kennel },
  clubs: { label: t.map.clubs, style: PLACE_STYLES.Club },
  requests: { label: t.map.requests, style: PLACE_STYLES.CareRequest },
};

/**
 * Where a place opens: the person's profile (carer), the showcase page
 * (organisation) or the request. `null` when the API gave no target.
 */
export function placeRoute(
  place: PlaceResponse,
):
  | { pathname: '/users/[id]'; params: { id: string } }
  | { pathname: '/organizations/[id]'; params: { id: string } }
  | { pathname: '/care-requests/[id]'; params: { id: string } }
  | null {
  if (place.kind === 'Carer' && place.userId) {
    return { pathname: '/users/[id]', params: { id: place.userId } };
  }
  if (place.kind === 'CareRequest' && place.careRequestId) {
    return { pathname: '/care-requests/[id]', params: { id: place.careRequestId } };
  }
  if (place.organizationId) {
    return { pathname: '/organizations/[id]', params: { id: place.organizationId } };
  }
  return null;
}

/**
 * A carer or a care request is an approximate area (the centre of a grid cell,
 * ADR 0047): it is drawn as a marker at a pseudo-random point of the zone
 * (`approximatePoint`), never as a pin at an address and never with a circle.
 */
export function isApproximate(place: Pick<PlaceResponse, 'approximate' | 'kind'>): boolean {
  return place.approximate || place.kind === 'Carer' || place.kind === 'CareRequest';
}
