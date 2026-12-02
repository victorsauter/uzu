import type { MapFamily } from './mapKinds';
import { t } from '@/strings';

/**
 * The category shortcuts of the search screen: what the map's chips already
 * show, offered by name (« Pensions », « Éducateurs »…). Kennels, educators
 * and clubs are more precise than the chips: the map groups educators with
 * clubs (one `Club` place kind), so both shortcuts light the same chip.
 */
export type SearchCategoryId = 'kennels' | 'educators' | 'clubs' | 'carers' | 'walks';

export interface SearchCategory {
  id: SearchCategoryId;
  label: string;
  /** The chip of the map this shortcut lights. */
  family: MapFamily;
  /** Words a person may type for it, already normalised (see `normalizeSearchText`). */
  terms: readonly string[];
}

export const SEARCH_CATEGORIES: readonly SearchCategory[] = [
  {
    id: 'kennels',
    label: t.search.categoryKennels,
    family: 'business',
    terms: ['pension', 'chenil', 'pension canine'],
  },
  {
    id: 'educators',
    label: t.search.categoryEducators,
    family: 'clubs',
    terms: [
      'educateur',
      'educatrice',
      'education',
      'dressage',
      'centre canin',
      'comportementaliste',
    ],
  },
  { id: 'clubs', label: t.search.categoryClubs, family: 'clubs', terms: ['club', 'club canin'] },
  {
    id: 'carers',
    label: t.search.categoryCarers,
    family: 'carers',
    terms: ['gardien', 'gardienne', 'garde', 'dog sitter', 'dogsitter', 'pet sitter'],
  },
  {
    id: 'walks',
    label: t.search.categoryWalks,
    family: 'walks',
    terms: ['balade', 'promenade', 'rando', 'randonnee'],
  },
];

/**
 * Lower case, without accents, hyphens and runs of spaces turned into one
 * space: « Éducateur » and « educateur », « dog-sitter » and « dog sitter »
 * compare equal.
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Shortest text that completes a word (« pens » → pension). */
const MIN_PREFIX_LENGTH = 3;

/** Plural « s » of the words typed (« pensions », « clubs »). */
function singular(text: string): string {
  return text.length > MIN_PREFIX_LENGTH && text.endsWith('s') ? text.slice(0, -1) : text;
}

/**
 * The categories a typed text points at, in the order of `SEARCH_CATEGORIES`:
 * the text is a synonym (plural or not), the start of one (3 letters at least,
 * so « pens » finds « pension »), or begins with one followed by more words
 * (« club canin du Sundgau »). Pure and accent- and case-insensitive.
 */
export function matchSearchCategories(text: string): SearchCategory[] {
  const normalized = normalizeSearchText(text);
  if (normalized.length < 2) return [];
  const forms = [normalized, singular(normalized)];
  return SEARCH_CATEGORIES.filter((category) =>
    category.terms.some((term) =>
      forms.some(
        (form) =>
          form === term ||
          (form.length >= MIN_PREFIX_LENGTH && term.startsWith(form)) ||
          form.startsWith(`${term} `),
      ),
    ),
  );
}
