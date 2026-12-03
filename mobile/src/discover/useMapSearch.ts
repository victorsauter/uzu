import { useCallback, useMemo, useState } from 'react';

import { searchTextFor, useSearch } from '@/api/search';
import type { SearchMember, SearchOrganization } from '@/api/types';
import { useDebouncedValue } from '@/lib/hooks';
import { useLocalities, type Locality } from '@/lib/localities';
import { useKnownPosition } from '@/lib/location';
import {
  matchSearchCategories,
  SEARCH_CATEGORIES,
  type SearchCategory,
} from '@/lib/searchCategories';
import { t } from '@/strings';

/** Typing pause before the text is sent to `GET /search`. */
export const TEXT_SEARCH_DEBOUNCE_MS = 300;

/** One row of the map search: a category shortcut, a professional, a person or a locality. */
export type SearchRow =
  | { kind: 'category'; key: string; category: SearchCategory }
  | { kind: 'organization'; key: string; organization: SearchOrganization }
  | { kind: 'member'; key: string; member: SearchMember }
  | { kind: 'locality'; key: string; locality: Locality };

export interface SearchSection {
  key: 'categories' | 'organizations' | 'members' | 'localities';
  title: string;
  data: SearchRow[];
}

const categoryRows = (categories: readonly SearchCategory[]): SearchRow[] =>
  categories.map((category) => ({
    kind: 'category' as const,
    key: `category-${category.id}`,
    category,
  }));

/**
 * The state of the map search (spec V2 §4.17, ADR 0054), wherever it is shown
 * (the panel, the list, the list's full-screen map): the text typed and what
 * answers it. Empty (or under 2 characters), the categories as shortcuts. From
 * 2 characters, after a pause of `TEXT_SEARCH_DEBOUNCE_MS`, professionals and
 * people (`GET /search`, with the device position when the app already has it,
 * never asking for it); from 3 characters and a longer pause, localities from
 * the phone's geocoder (see `useLocalities`, which fails silently). The
 * matching shortcuts come first; each section is left out when empty. While
 * the next answer loads, the previous one stays (no jump). `open` says whether
 * the search is shown: the position is only read once it is.
 */
export function useMapSearch({ open = true }: { open?: boolean } = {}) {
  const [text, setText] = useState('');
  const query = useDebouncedValue(text, TEXT_SEARCH_DEBOUNCE_MS);
  const position = useKnownPosition(open);
  const search = useSearch(query, position);
  const localities = useLocalities(text);

  const typed = text.trim();
  const active = searchTextFor(text) !== null;
  // The debounce is still running, or a request is under way.
  const refreshing = active && (typed !== query.trim() || search.isFetching);
  const stale = active && search.isPlaceholderData;
  const data = active ? search.data : undefined;

  const sections = useMemo((): SearchSection[] => {
    if (!active) {
      return [
        { key: 'categories', title: t.search.categories, data: categoryRows(SEARCH_CATEGORIES) },
      ];
    }
    const result: SearchSection[] = [];
    const matches = matchSearchCategories(typed);
    if (matches.length > 0) {
      result.push({ key: 'categories', title: t.search.categories, data: categoryRows(matches) });
    }
    if (data && data.organizations.length > 0) {
      result.push({
        key: 'organizations',
        title: t.search.professionals,
        data: data.organizations.map((organization) => ({
          kind: 'organization' as const,
          key: `organization-${organization.id}`,
          organization,
        })),
      });
    }
    if (data && data.members.length > 0) {
      result.push({
        key: 'members',
        title: t.search.people,
        data: data.members.map((member) => ({
          kind: 'member' as const,
          key: `member-${member.id}`,
          member,
        })),
      });
    }
    if (localities.length > 0) {
      result.push({
        key: 'localities',
        title: t.search.places,
        data: localities.map((locality, index) => ({
          kind: 'locality' as const,
          key: `locality-${index}-${locality.label}`,
          locality,
        })),
      });
    }
    return result;
  }, [active, typed, data, localities]);

  // A shortcut is not a result: « Aucun résultat » may sit under it.
  const hasResults = sections.some((section) => section.key !== 'categories');

  const clear = useCallback(() => setText(''), []);

  return {
    text,
    setText,
    /** Empties the text (the clear cross, « Annuler », a choice that closes the search). */
    clear,
    /** The text trimmed, as the empty state quotes it. */
    typed,
    /** The text is long enough for `GET /search`. */
    active,
    /** The debounce is running or a request is under way (the spinner of the status line). */
    refreshing,
    /** The rows shown answer an older text while the new one loads. */
    stale,
    /** The answer of `GET /search` for the current text (or the previous one while loading). */
    data,
    sections,
    hasResults,
    /** The `GET /search` query (error and retry). */
    query: search,
  };
}

export type MapSearchState = ReturnType<typeof useMapSearch>;
