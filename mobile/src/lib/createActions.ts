/**
 * What the « Créer » sheet offers, and in which order (ADR 0058). The order is
 * contextual: the action that belongs to the tab the member is on comes first,
 * the others keep the default order.
 */

/** One entry of the « Créer » sheet. */
export type CreateActionId = 'walk' | 'care' | 'souvenir' | 'dog' | 'organization';

/** The default order of the sheet. */
export const CREATE_ACTION_ORDER: readonly CreateActionId[] = [
  'walk',
  'care',
  'souvenir',
  'dog',
  'organization',
];

/** Route names of the tabs (the files of `src/app/(app)/(tabs)/`), where the sheet can be opened. */
export type CreateTab = 'index' | 'feed' | 'inbox' | 'profile';

/**
 * The action put first on each tab: « Carte » proposes a walk, « Fil » a souvenir, « Profil » a
 * dog. « Discussions » has none: it keeps the default order.
 */
export const FIRST_ACTION_BY_TAB: Readonly<Partial<Record<CreateTab, CreateActionId>>> = {
  index: 'walk',
  feed: 'souvenir',
  profile: 'dog',
};

export interface CreateActionContext {
  /** The member owns, or co-owns, at least one dog they can ask someone to look after. */
  canAskCare: boolean;
}

/**
 * The actions to show, in order, for the tab the member is on. `care` is left out for someone with
 * no dog to entrust; an unknown tab gives the default order.
 */
export function createActionsFor(
  tab: string | null | undefined,
  { canAskCare }: CreateActionContext,
): CreateActionId[] {
  const available = CREATE_ACTION_ORDER.filter((id) => id !== 'care' || canAskCare);
  const first = tab ? FIRST_ACTION_BY_TAB[tab as CreateTab] : undefined;
  if (!first) return available;
  return [first, ...available.filter((id) => id !== first)];
}
