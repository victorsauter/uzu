import { format, plural, t } from '@/strings';

/** « Léa », from « Léa Martin »: how the app names someone in a sentence. */
export function firstName(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? displayName;
}

export interface JoinNamesOptions {
  /** Parts of the list at most: past it, `max - 1` names, then the number left. */
  max?: number;
  /** How many there are in all, when `names` holds only some of them. */
  total?: number;
}

/**
 * Names as a French list, written as given: « Léa », « Léa et Hugo », « Léa, Hugo et Sam »,
 * « Léa, Hugo et 2 autres » (past `max`, or when `total` counts more than the names).
 */
export function joinNames(names: readonly string[], options: JoinNamesOptions = {}): string {
  const { max = names.length, total = names.length } = options;
  const shown = names.length > max ? names.slice(0, max - 1) : names;
  const others = total - shown.length;
  const parts = others > 0 ? [...shown, plural(t.common.listOthers, others)] : shown;
  if (parts.length < 2) return parts[0] ?? '';
  return format(t.common.listAnd, {
    names: parts.slice(0, -1).join(', '),
    last: parts[parts.length - 1]!,
  });
}
