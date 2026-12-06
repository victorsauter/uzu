import type { MyWalk } from '@/api/types';
import { walkTiming } from '@/lib/dates';

/** What picking the next walk needs of one of my walks. */
export type NextWalkCandidate = Pick<
  MyWalk,
  'id' | 'startsAt' | 'durationMinutes' | 'status' | 'myRegistrations'
>;

/**
 * « Ta prochaine balade » (Discussions tab): the nearest walk that has not started, that is not
 * cancelled, and whose discussion I can open. That is a walk I organise, or one where a dog of mine
 * is accepted: a pending request does not give access to the thread (spec V1, notifications of
 * messages: the organiser and the accepted registrations). Null when there is none, and the block
 * is not drawn.
 */
export function nextWalk<T extends NextWalkCandidate>(
  organized: readonly T[],
  joined: readonly T[],
  now: Date = new Date(),
): T | null {
  const accepted = (walk: T) => walk.myRegistrations.some((entry) => entry.status === 'Accepted');
  const candidates = [...organized, ...joined.filter(accepted)].filter(
    (walk) => walk.status !== 'Cancelled' && walkTiming(walk, now) === 'upcoming',
  );
  let next: T | null = null;
  for (const walk of candidates) {
    if (!next || new Date(walk.startsAt) < new Date(next.startsAt)) next = walk;
  }
  return next;
}
