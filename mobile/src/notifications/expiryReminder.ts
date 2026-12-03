import { config } from '@/lib/config';
import { formatExactMoment } from '@/lib/dates';
import { format, t } from '@/strings';

import { devLog, requireNotifications } from './native';

/**
 * The local notification that warns, the day before, that a free-signing build is
 * about to stop opening (`src/signing/`). It needs no EAS project and no push
 * entitlement. There is only ever one, under this identifier.
 */
export const EXPIRY_REMINDER_ID = 'uzu.signing-expiry';

/** Local time of the reminder, the day before the day of the expiry. */
const REMINDER_HOUR = 18;

/** The day before the expiry day at 18:00, local time, or `null` when that moment is past. */
export function expiryReminderTime(expiry: Date, now: Date = new Date()): Date | null {
  // Built from calendar fields: months, years and daylight saving take care of themselves.
  const at = new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate() - 1, REMINDER_HOUR);
  return at.getTime() > now.getTime() ? at : null;
}

/**
 * Replaces the reminder of a previous start with the one of this expiry (none when
 * its moment is past). Asks for the permission when the system has not been asked
 * yet; a refusal is respected. Best effort: never throws.
 */
export async function scheduleExpiryReminder(expiry: Date, now: Date = new Date()): Promise<void> {
  const notifications = requireNotifications();
  if (!notifications) return;
  try {
    // With push configured, `NotificationsEffects` sets the handler. Without it, one is needed
    // here for the reminder to show while the app is open.
    if (!config.easProjectId) {
      notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: false,
          shouldSetBadge: false,
        }),
      });
    }
    await notifications.cancelScheduledNotificationAsync(EXPIRY_REMINDER_ID);
    const at = expiryReminderTime(expiry, now);
    if (!at) return;
    let permission = await notifications.getPermissionsAsync();
    if (!permission.granted && permission.status === 'undetermined') {
      permission = await notifications.requestPermissionsAsync();
    }
    if (!permission.granted) return;
    await notifications.scheduleNotificationAsync({
      identifier: EXPIRY_REMINDER_ID,
      content: {
        title: t.signingExpiry.reminderTitle,
        body: format(t.signingExpiry.reminderBody, { when: formatExactMoment(expiry, at) }),
      },
      trigger: { type: notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
  } catch (error) {
    devLog('cannot schedule the expiry reminder', error);
  }
}
