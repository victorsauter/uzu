/** How far ahead a walk or a care makes the Agenda button show its dot. */
export const AGENDA_SOON_WINDOW_MS = 24 * 60 * 60 * 1000;

/** What the rule needs of a walk or a care. */
export interface Outing {
  startsAt: string;
  status: string;
}

/**
 * Whether one of the walks or cares starts within the next 24 hours: after `now` (one that has
 * already started is not « to come ») and at most 24 hours from it, and not cancelled.
 */
export function startsWithin24Hours(outings: readonly Outing[], now: Date = new Date()): boolean {
  const from = now.getTime();
  const to = from + AGENDA_SOON_WINDOW_MS;
  return outings.some((outing) => {
    if (outing.status === 'Cancelled') return false;
    const start = new Date(outing.startsAt).getTime();
    return start > from && start <= to;
  });
}
