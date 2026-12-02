import type { Message, WalkDetail } from '@/api/types';

import { formatDay } from './dates';

/**
 * Where a thread's messages are read and written: a walk's thread keeps its own endpoints
 * (`/walks/{id}/messages`, unchanged for the client), any other conversation uses
 * `/conversations/{id}/messages`. A walk conversation's id is the walk's id (spec V2 §4.13).
 */
export type ThreadSource = { kind: 'walk'; id: string } | { kind: 'conversation'; id: string };

/** No real time (ADR 0008): an open thread is read again this often. */
export const POLL_MS = 15_000;

/**
 * The refresh interval of a thread: every 15 s while it is `active` (the screen has focus), never
 * otherwise. React Query also pauses it while the app is in the background (`focusManager`).
 */
export function threadPollInterval(active: boolean): number | false {
  return active ? POLL_MS : false;
}

/**
 * The id of the newest message someone else wrote, the one that decides whether the conversation
 * must be marked as read again; `null` when there is none.
 */
export function newestOthersMessageId(messages: Message[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (!messages[i]!.isMine) return messages[i]!.id;
  }
  return null;
}

/** Only the organizer and the owners of an accepted dog read and write (spec §4.4). */
export function canUseThread(walk: WalkDetail): boolean {
  return walk.isOrganizer || walk.myRegistrations.some((r) => r.status === 'Accepted');
}

export type ThreadRow =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'message'; key: string; message: Message }
  | { kind: 'pending'; key: string; localId: string };

const dayKey = (iso: string) => {
  const date = new Date(iso);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

/** Messages (oldest first) with a day header before each new day. */
export function withDayHeaders(messages: Message[], now: Date = new Date()): ThreadRow[] {
  const rows: ThreadRow[] = [];
  let previous: string | null = null;
  for (const message of messages) {
    const key = dayKey(message.createdAt);
    if (key !== previous) {
      rows.push({ kind: 'day', key: `day-${key}`, label: formatDay(message.createdAt, now) });
      previous = key;
    }
    rows.push({ kind: 'message', key: message.id, message });
  }
  return rows;
}
