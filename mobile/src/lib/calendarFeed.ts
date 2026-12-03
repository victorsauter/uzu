/**
 * Address of Google Calendar's « add by URL » page for a feed (Android's main action, and iOS's
 * second one). It is the `cid` parameter of the Google Calendar web app, which takes the
 * `webcal://` address of the feed, percent-encoded. This form is widely used but not part of
 * Google's published documentation: it has not been checked on a device (see `mobile/README.md`).
 * The feed address is the only thing that goes into it: it is a secret, so nothing else is added,
 * and the result is never logged.
 */
export function googleCalendarAddUrl(webcalUrl: string): string {
  return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl)}`;
}
