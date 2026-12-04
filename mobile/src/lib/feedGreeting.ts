import type { FeedVisit } from '@/api/types';
import { format, t } from '@/strings';

/** Words stop at nine: from 10 the count is written in digits (spec V2 §4.8). */
const LAST_WORD = 9;

/**
 * The caption under the feed greeting (charter 6.1, spec V2 §4.8), from what `POST /feed/visit`
 * answered:
 * - nothing new, or no count at all (`null`: an older API, or no answer yet): « Tu es à jour. »;
 * - one: « Une nouvelle à renifler. »;
 * - 2 to 9 in words, 10 and above in digits: « Deux nouvelles à renifler. », « 12 nouvelles à renifler. »;
 * - capped: « Plus de 20 nouvelles à renifler. », the figure being the cap the API answered.
 */
export function newCountCaption(visit: FeedVisit | null): string {
  if (visit === null || visit.newCount <= 0) return t.states.upToDate;
  const { newCount, capped } = visit;
  if (capped) return format(t.feed.newCapped, { count: newCount });
  if (newCount === 1) return t.feed.newOne;
  // `newWords[0]` is « Deux ».
  const word = newCount <= LAST_WORD ? t.feed.newWords[newCount - 2] : undefined;
  return format(t.feed.newMany, { count: word ?? newCount });
}
