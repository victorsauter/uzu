import { config } from '@/lib/config';

import { EXPIRY_REMINDER_ID, expiryReminderTime, scheduleExpiryReminder } from '../expiryReminder';
import { unregisterDevice } from '../registration';

type NotificationsMock = typeof import('expo-notifications') & {
  __reset(): void;
  __state: {
    permission: { granted: boolean; status: string; canAskAgain: boolean };
    scheduled: Map<string, { content: { title: string; body: string }; trigger: { date: Date } }>;
  };
};
// eslint-disable-next-line @typescript-eslint/no-require-imports -- the mock of jest.setup.ts
const notifications = require('expo-notifications') as NotificationsMock;

/** Monday 7 December 2026, 11:15 in Paris (the time zone of the tests). */
const expiry = new Date('2026-12-07T11:15:00+01:00');
const now = new Date('2026-12-03T09:00:00+01:00');

const scheduled = () => [...notifications.__state.scheduled.values()];

function permission(status: 'granted' | 'denied' | 'undetermined') {
  notifications.__state.permission = {
    granted: status === 'granted',
    status,
    canAskAgain: status === 'undetermined',
  };
}

beforeEach(() => {
  notifications.__reset();
  config.easProjectId = undefined;
});

afterEach(() => {
  config.easProjectId = undefined;
  jest.restoreAllMocks();
});

describe('expiryReminderTime', () => {
  const at = (expiresAt: string, from = '2026-01-01T00:00:00+01:00') =>
    expiryReminderTime(new Date(expiresAt), new Date(from))?.getTime();
  const instant = (value: string) => new Date(value).getTime();

  it('is the day before the expiry day at 18:00', () => {
    expect(at('2026-12-07T11:15:00+01:00')).toBe(instant('2026-12-06T18:00:00+01:00'));
    expect(at('2026-12-07T23:50:00+01:00')).toBe(instant('2026-12-06T18:00:00+01:00'));
  });

  it('stays on the day before for an expiry early in the morning', () => {
    expect(at('2026-12-07T00:05:00+01:00')).toBe(instant('2026-12-06T18:00:00+01:00'));
  });

  it('goes back across a month, a year and a daylight saving change', () => {
    expect(at('2026-12-01T09:00:00+01:00')).toBe(instant('2026-11-30T18:00:00+01:00'));
    expect(at('2027-01-01T09:00:00+01:00')).toBe(instant('2026-12-31T18:00:00+01:00'));
    expect(at('2026-03-01T09:00:00+01:00')).toBe(instant('2026-02-28T18:00:00+01:00'));
    expect(at('2026-03-29T09:00:00+02:00')).toBe(instant('2026-03-28T18:00:00+01:00'));
  });

  it('is nothing once that moment is past', () => {
    expect(at('2026-12-07T11:15:00+01:00', '2026-12-06T17:59:59+01:00')).toBeDefined();
    expect(at('2026-12-07T11:15:00+01:00', '2026-12-06T18:00:00+01:00')).toBeUndefined();
    expect(at('2026-12-07T11:15:00+01:00', '2026-12-07T08:00:00+01:00')).toBeUndefined();
  });
});

describe('scheduleExpiryReminder', () => {
  it('asks for the permission, then schedules the reminder, without any EAS project', async () => {
    await scheduleExpiryReminder(expiry, now);
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: EXPIRY_REMINDER_ID,
      content: {
        title: 'Uzu expire demain',
        body: 'L’application expire lundi 7 décembre à 11 h 15. Pense à la réinstaller depuis ton Mac.',
      },
      trigger: { type: 'date', date: new Date('2026-12-06T18:00:00+01:00') },
    });
    expect(notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('replaces the reminder at each start, and asks only the first time', async () => {
    await scheduleExpiryReminder(expiry, now);
    await scheduleExpiryReminder(new Date('2026-12-10T11:15:00+01:00'), now);
    expect(notifications.cancelScheduledNotificationAsync).toHaveBeenLastCalledWith(
      EXPIRY_REMINDER_ID,
    );
    expect(scheduled()).toHaveLength(1);
    expect(scheduled()[0]?.trigger.date).toEqual(new Date('2026-12-09T18:00:00+01:00'));
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('removes the previous one and asks nothing once the moment is past', async () => {
    permission('granted');
    await scheduleExpiryReminder(expiry, now);
    permission('undetermined');
    await scheduleExpiryReminder(expiry, new Date('2026-12-06T20:00:00+01:00'));
    expect(scheduled()).toEqual([]);
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('respects a refusal, without asking again', async () => {
    permission('denied');
    await expect(scheduleExpiryReminder(expiry, now)).resolves.toBeUndefined();
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(scheduled()).toEqual([]);
  });

  it('schedules nothing when the permission is refused in the prompt', async () => {
    jest.mocked(notifications.requestPermissionsAsync).mockResolvedValueOnce({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    } as Awaited<ReturnType<typeof notifications.requestPermissionsAsync>>);
    await scheduleExpiryReminder(expiry, now);
    expect(scheduled()).toEqual([]);
  });

  it('never throws when the system refuses to schedule', async () => {
    jest.spyOn(console, 'info').mockImplementation(() => undefined);
    permission('granted');
    jest.mocked(notifications.scheduleNotificationAsync).mockRejectedValueOnce(new Error('no'));
    await expect(scheduleExpiryReminder(expiry, now)).resolves.toBeUndefined();
  });

  it('shows the reminder while the app is open when push does not do it', async () => {
    await scheduleExpiryReminder(expiry, now);
    expect(notifications.setNotificationHandler).toHaveBeenCalledTimes(1);
  });

  it('leaves the handler to the push code when push is configured', async () => {
    config.easProjectId = 'project-id';
    await scheduleExpiryReminder(expiry, now);
    expect(notifications.setNotificationHandler).not.toHaveBeenCalled();
    expect(scheduled()).toHaveLength(1);
  });

  it('survives the removal of the push registration (sign-out)', async () => {
    permission('granted');
    await scheduleExpiryReminder(expiry, now);
    jest.mocked(notifications.cancelScheduledNotificationAsync).mockClear();
    await unregisterDevice();
    expect(notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
    expect(scheduled()).toHaveLength(1);
  });
});
