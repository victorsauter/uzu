# ADR 0036 — Account suspension (freeze, cancel, let go) and push notification of reports; refines ADRs 0020 and 0023

- **Status:** Accepted
- **Date:** 19/11/2026
- **Refined by:** [ADR 0049](0049-content-reports-and-moderation.md) (`report_created` carries a link to the moderation screen; a suspension also hides published content); [ADR 0075](0075-suspension-and-blocks-survive-account-deletion.md) (deleting a suspended account no longer lifts the suspension: signing in again is refused for a limited time).
- **Refined by:** [ADR 0078](0078-name-and-kind-of-an-approved-organization.md) (administrators are also notified of a new organization and of a change request).

## Context

Until now, suspending an account (ADR 0020) refused its writes and revoked its tokens, nothing more. Its upcoming walks stayed displayed and open to registrations although the organizer could no longer manage them, its weekly series kept creating some, its devices still received notifications, and its registrations blocked spots. A suspended account also could not delete itself (ADR 0023, consequence noted "to review"), which deprived it of its right to erasure.

For reports, ADR 0020 planned an e-mail to `Admin:ReportEmail`; for lack of a provider, the implementation only logged. Without an administration screen, nobody saw a report arrive.

The project owner decided: on suspension, "freeze, cancel, let go"; for reports, a push notification to the administrators.

## Decision

**Suspension**, in one transaction (`AccountSuspension`, `Features/Users/`), which locks the user's row:

- **freeze**: status `Suspended` (writes refused right away by `AccountStatusMiddleware`), refresh tokens revoked;
- **cancel**: weekly series stopped (`active = false`, the series task rereads this field under the series lock); unstarted `Scheduled` walks set to `Cancelled`, `Accepted` and `Pending` registrations notified (`walk_cancelled`) after the commit, exactly like a cancellation by the organizer. This code is shared with account deletion (`UpcomingWalksCancellation`);
- notification devices deleted: nothing reaches the account any more;
- **extension**, not requested word for word and isolated so that it can be removed: its `Pending` and `Accepted` registrations to others' unstarted walks go to `Cancelled`, under the walks lock (ADR 0015, taken in identifier order), which frees the spots; without notification, like a cancellation by the person;
- **let go**: `DELETE /me` is the only write allowed to a suspended account (`AllowWhileSuspended` metadata read by the middleware). The deletion keeps the reports that concern it, without author or target (ADR 0023).

Left intact: past walks, dogs, messages, memberships, reports. **Reinstating** (`unsuspend`) only puts the status back to `Active` and restores nothing. Suspension stays idempotent.

**Reports.** `AdminReportNotifier` replaces `LoggingReportNotifier`. Once the report is saved, it keeps the log line (identifier, type) and puts in the notification queue (ADR 0019) a `report_created` notification for each administrator, following the full rule of ADR 0031 (active account, listed e-mail, test account only in Development and Testing), except the reporter. The text ("Nouveau signalement", "New report"; "Un signalement « {catégorie} » attend d'être examiné.", "A report « {category} » is waiting to be reviewed.") gives only the category, never the facts or the people, since it is displayed on the lock screen. This notification depends on no preference (`Administration` category, always allowed). It carries no `url` field: the mobile app displays the notification and ignores the tap (`targetForNotification` returns `null` without a link), for lack of an administration screen. `Admin:ReportEmail` stays unused.

**Administrator displayed.** `isAdmin` of `GET /me` and of the sessions now follows the same full rule (lifting the limit noted in ADR 0031).

## Consequences

- A suspension has visible effects for others: walks cancelled and notified, spots freed. A reinstatement does not undo them; the reinstated organizer recreates their walks and series, signs in again, and the app registers their device again.
- Organizers whose participant is suspended see the spot freed without a notification, as with an account deletion.
- A suspended account can still read and delete itself; nothing else.
- Administrators must have the app installed and notifications allowed to be notified; otherwise, `GET /admin/reports` remains the only way to see the reports.
- The `report_created` type is new for the app: it does not know it (`notificationTypes`) and cleanly ignores it; an administration screen could later give it a link.

## Rejected alternatives

- **Suspension that only freezes.** Leaves ghost walks open to registrations and series that keep going.
- **Delete the series like an account deletion.** Nothing to keep for a deleted account; for a suspended account, deactivating them is enough and keeps the link of the walks to their series.
- **Reinstatement that restores.** The registered people were told of the cancellation and could organize otherwise; reopening walks without them would be misleading.
- **Refuse deletion to a suspended account.** Deprives the person of the right to erasure; the useful history (reports) is kept anyway.
- **Facts or name of the targeted person in the notification.** Exposed on a phone's lock screen.
- **Link to a screen that does not exist.** The app would ignore it or display a not-found page.
- **E-mail to `Admin:ReportEmail`.** No provider chosen; push reuses an existing mechanism.
