# ADR 0049 — Content reports, removal and moderation screen

- **Status:** Accepted
- **Date:** 01/12/2026
- **Refines:** [ADR 0020](0020-admin-by-configured-emails.md) (a moderation screen is added to the `/admin` endpoints) and [ADR 0036](0036-suspension-and-reports.md) (the `report_created` notification carries a link; content of a suspended account is hidden).
- **Refined by:** [ADR 0078](0078-name-and-kind-of-an-approved-organization.md) (the administration in the app also covers organizations).
- **Refined by:** [ADR 0080](0080-organization-screens-validated-on-28-december-2026.md) (a section « Administration » on the Profile tab; the list of reports is titled « Signalements »; not built yet).

## Context

In V1, a report (`Report`) targets a person, a dog or a walk (`TargetUserId`, `TargetDogId`, `WalkId`), with a category (`IncidentNoInjury`, `Altercation`, `BiteOrInjury`, `HumanBehavior`) and an account of the facts (`Facts`). Only administrators read it, through `/admin` endpoints without a screen (ADR 0020). On creation, each administrator receives a `report_created` notification without a link, because no screen could open it (ADR 0036). Nothing allows removing a message.

V2 multiplies member-published content: souvenirs and their photos, comments, private messages, reviews, care requests, the message of a friend request, photos of an organization page. The stores and the EU Digital Services Act (DSA) require reporting of each piece of content, a reasoned removal sent to the author and a point of contact ([V2 scope](../scope-v2.md), "Points for the lawyer"). A single administrator moderates: they must be able to act from their phone.

Reported content may be edited or deleted by its author afterwards. Without a copy, the administrator would judge a text that is no longer the one reported.

## Decision

1. **Polymorphic target.** `POST /reports` accepts, on top of the V1 targets, a pair `{ contentKind, contentId }`. `targetUserId` is then filled with the content's author. `ReportContentKind`: `Message`, `Souvenir`, `Photo`, `Comment`, `CareRequest`, `Review`, `FriendRequest`. A photo of an organization page is reported as `Photo`.
2. **A registry of types.** Each type implements `IReportableContent` (`Features/Reports/ReportableContent.cs`): author, snapshot, visibility for the reporter, removal, restoration. The registry starts with `Message` (task 36); each task that publishes content adds its type (tasks 44, 45, 50, 52, 58, 67). Published content without a reportable type is not done.
3. **New categories.** `ReportType` gains `InappropriateContent`, `Spam`, `Harassment`, `PrivacyViolation`.
4. **Creation rules.** One can only report what one can read: otherwise 404 with the code of the content kind (`conversation.not_found` for a message, `souvenir.not_found`, `photo.not_found`, `comment.not_found`, `care.not_found`, `review.not_found`, `friend.not_found`), like non-existent content (ADR 0048). A single open report per person and per content: 409 `report.duplicate`. Reporting one's own content: 409 `report.self`.
5. **Snapshot.** On creation, the server copies the content into `Report.ContentSnapshot` (2,000 characters at most: the text, and the file names for a photo). The snapshot never changes afterwards, even if the author edits or deletes the content.
6. **Reversible removal.** `POST /admin/reports/{id}/remove-content { reason }` sets `RemovedAt` on the content. It is hidden from everyone except administrators: a message shows as `removed: true`, without text; a souvenir, comment, review, photo or care request answers 404 and leaves lists. Removing twice has no effect. `POST /admin/reports/{id}/restore-content` clears `RemovedAt`. Removing the message of a friend request sets `Friendship.messageRemovedAt` and keeps the request, without its message.
7. **Reason sent to the author.** Removal sends the author the `content_removed` notification: « Contenu retiré » / « Un de tes contenus a été retiré : {motif}. ». Category `Administration`, always sent, no preference. It never names the reporter.
8. **Retention.** Removed content is hidden at once. Its files (photos) are erased when all the reports on that content are `Closed`, and at the latest 90 days after the removal, by the scheduled purge of `BackgroundJobsService` (specification §6); the snapshot stays with the report. Restoration is therefore only possible while the files exist.
9. **Administrator reading.** `GET /admin/reports` and `GET /admin/reports/{id}` (new) return the snapshot and the current state of the content (present, edited, removed, deleted). The administrator reads a private message only through a report that targets it.
10. **Notification link.** `report_created` now carries `url = uzu://admin/reports/{id}`. The text stays that of ADR 0036 (category only, never the facts or the people).
11. **Moderation screen.** The app has screens reserved to administrators (`isAdmin`): `admin/reports` (open reports) and `admin/reports/[id]` (snapshot, current state, remove with reason and confirmation, restore, suspend, close). The entry appears in Profile for an administrator only. These screens only call the `/admin` endpoints, protected by the filter of ADR 0020 (403 `admin.forbidden`). No web version in V2.
12. **Content of a suspended account.** While an account is suspended, its souvenirs, comments, reviews and map presence are hidden; reinstatement restores them. Its `Open` and `Confirmed` care requests and upcoming cares are **cancelled** by the suspension (ADR 0053), and reinstatement restores nothing of what was cancelled. Its messages in conversations stay displayed, as in V1 (ADR 0036).

## Consequences

- **Migration.** `AddContentReports` adds `reports.content_kind`, `reports.content_id`, `reports.content_snapshot` and `messages.removed_at`; every later content table is created with `removed_at`. An index on (`content_kind`, `content_id`) serves the duplicate rule.
- **Authorization.** Removing, restoring and reading the detail are reserved to administrators (existing `/admin` filter).
- **Account deletion.** Reports are kept without reporter or target (ADR 0023); the snapshot stays. Content deleted with the account can no longer be removed or restored; the report shows it as « supprimé ».
- **Suspension.** Reversible hiding of souvenirs, comments, reviews and map presence (point 12), cumulative with removal: removed content stays hidden when the account is reinstated. Care requests and cares are cancelled, not hidden, and stay cancelled.
- **Blocking.** A person cannot report content hidden from them (404, point 4).
- **Notifications.** New type `content_removed`. `report_created` gains a link; the app routes it to the report screen.
- **Rate limits.** `POST /reports` is already a sensitive write (ADR 0031).
- **Lawyer.** Retention period of removed content and snapshots, reasoning required by the DSA, point of contact: to be validated before publication.
- **Refined ADRs.** ADR 0020: the screen is no longer out of scope. ADR 0036: `report_created` now has a link; a suspension also hides published content.

## Open questions

- **Retention period** of snapshots and removed content: to be validated by the lawyer.

## Rejected alternatives

- **One report table per content type.** Seven tables, seven admin screens and as many duplicate rules; the (`contentKind`, `contentId`) pair and the registry keep a single queue.
- **No snapshot, read the current content.** The author could erase or soften the reported content before review.
- **Permanent deletion on removal.** A moderation mistake would be irreversible, and the retention required by the DSA impossible.
- **Automatic removal beyond N reports.** Opens the door to coordinated reporting; at pilot scale, a human decides.
- **Web admin console.** Out of V2 (question 19 of the plan); the administrator moderates from the phone, where `report_created` already arrives.
- **Naming the reporter in `content_removed`.** Would expose the reporter to retaliation.
