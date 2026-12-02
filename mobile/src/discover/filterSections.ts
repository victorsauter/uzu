import { enumValues, type CareKind, type DogSize } from '@/api/enums';
import {
  defaultWalkFilters,
  type PeriodFilter,
  type SizeFilter,
  type WalkFilters,
} from '@/api/walks';
import type { ChoiceOption } from '@/components';
import { showsFamily, type MapFamily, type MapSelection } from '@/lib/mapKinds';
import { enumLabel, t } from '@/strings';

/**
 * What the « Filtres » sheet offers, as data, so that another section can be
 * added later without touching the sheet: a section is a title, an optional
 * help line, the kind (chip family) it belongs to and its groups of chips.
 *
 * - « Mon chien » is general: the dog size applies to walks and to carers
 *   (`family: null`: it never depends on the kind chips).
 * - « Balades » holds the filters that only concern walks (`GET /walks`).
 * - « Gardes » holds the kind of care, which applies to carers and to care
 *   requests (`GET /places`, `careKinds`): general too, as it spans two chips.
 */
interface FilterGroupBase {
  id: string;
  /** Visible name of the group, above its chips (also the accessible name of the chip group). */
  label: string;
  options: readonly ChoiceOption<string>[];
  isDefault: (filters: WalkFilters) => boolean;
}

/** One choice among several (radio chips). */
export interface SingleFilterGroup extends FilterGroupBase {
  multiple?: false;
  valueOf: (filters: WalkFilters) => string;
  apply: (filters: WalkFilters, value: string) => WalkFilters;
}

/** Several choices at once (checkbox chips); none is the default. */
export interface MultiFilterGroup extends FilterGroupBase {
  multiple: true;
  valueOf: (filters: WalkFilters) => readonly string[];
  apply: (filters: WalkFilters, values: string[]) => WalkFilters;
}

export type FilterGroup = SingleFilterGroup | MultiFilterGroup;

export interface FilterSection {
  id: string;
  title: string;
  /** Help line under the title. */
  hint?: string;
  /** The chip family this section is about; `null` for a general section (several kinds). */
  family: MapFamily | null;
  /** Shown instead of nothing when the section's family is not lit on the map. */
  hiddenNote?: string;
  groups: readonly FilterGroup[];
}

export const periodOptions: ChoiceOption<PeriodFilter>[] = [
  { value: 'today', label: t.discover.periodToday },
  { value: 'week', label: t.discover.periodWeek },
  { value: 'all', label: t.discover.periodAll },
];

export const sizeOptions: ChoiceOption<SizeFilter>[] = [
  { value: 'all', label: t.discover.sizeAll },
  ...enumValues.DogSize.map((size) => ({
    value: size as DogSize,
    label: enumLabel('DogSize', size),
  })),
];

const sizeGroup: SingleFilterGroup = {
  id: 'size',
  label: t.filters.sizeLabel,
  options: sizeOptions,
  valueOf: (filters) => filters.size,
  apply: (filters, value) => ({ ...filters, size: value as SizeFilter }),
  isDefault: (filters) => filters.size === defaultWalkFilters.size,
};

const periodGroup: SingleFilterGroup = {
  id: 'period',
  label: t.discover.period,
  options: periodOptions,
  valueOf: (filters) => filters.period,
  apply: (filters, value) => ({ ...filters, period: value as PeriodFilter }),
  isDefault: (filters) => filters.period === defaultWalkFilters.period,
};

export const careKindOptions: ChoiceOption<CareKind>[] = enumValues.CareKind.map((kind) => ({
  value: kind,
  label: enumLabel('CareKind', kind),
}));

const careKindGroup: MultiFilterGroup = {
  id: 'careKinds',
  label: t.filters.careKindLabel,
  multiple: true,
  options: careKindOptions,
  valueOf: (filters) => filters.careKinds,
  apply: (filters, values) => ({
    ...filters,
    // Kept in the API's order, so the same choice always makes the same request.
    careKinds: enumValues.CareKind.filter((kind) => values.includes(kind)),
  }),
  isDefault: (filters) => filters.careKinds.length === 0,
};

export const FILTER_SECTIONS: readonly FilterSection[] = [
  {
    id: 'dog',
    title: t.filters.dogTitle,
    hint: t.filters.dogHint,
    family: null,
    groups: [sizeGroup],
  },
  {
    id: 'walks',
    title: t.filters.walksTitle,
    family: 'walks',
    hiddenNote: t.filters.walksHiddenNote,
    groups: [periodGroup],
  },
  {
    id: 'care',
    title: t.filters.careTitle,
    hint: t.filters.careHint,
    family: null,
    groups: [careKindGroup],
  },
];

/** How many filters differ from their default (the badge of the « Filtres » pill). */
export function activeFilterCount(filters: WalkFilters): number {
  return FILTER_SECTIONS.flatMap((section) => section.groups).filter(
    (group) => !group.isDefault(filters),
  ).length;
}

/** The note a section shows when its kind is not lit on the map, if any. */
export function hiddenNoteFor(section: FilterSection, selection: MapSelection): string | null {
  return section.family !== null && !showsFamily(selection, section.family)
    ? (section.hiddenNote ?? null)
    : null;
}
