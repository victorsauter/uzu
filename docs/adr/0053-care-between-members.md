# ADR 0053 — Care between members

- **Status:** Proposed
- **Date:** 01/12/2026
- **Note:** bringing care into V2, free of charge between members, is a decision of the project owner ([V2 scope](../scope-v2.md), block C).

## Context

V1 puts care "later": only walks exist, and only an owner registers a dog (V1 specification, §4.3). The owner decided to bring care in from the first public release, so that people immediately see the app's potential. Care is **unpaid**; no money goes through the app; payment, booking and calendars are V3.

The scope sets three kinds of request: a walk (one-off outing of about an hour), day care (a few hours, no night), care with nights. Place: at the carer's or at the owner's home. A request can target one person and/or be published. It can repeat weekly. Candidates are ranked: friends first, then mutual friends, walks done together, rating, distance. A stranger is offered a walk before being entrusted with a dog. Reviews come only after a completed care.

Constraints:

- two people may accept at the same time (two candidates invited, an owner and a candidate): only one care must come out of it;
- a weekly series must behave like a walk series (`WeeklyRecurrence`, V1 specification §4.5), daylight saving time included;
- a care must end on its own, even after a server restart, with in-memory scheduled jobs (ADR 0019);
- Uzu only connects people: the app says it at each step ([V2 scope](../scope-v2.md), guiding principles).

## Decision

1. **Three objects.**
   - `CareRequest`: `Id`, `CreatedById`, `Kind` (`OneOffWalk` « Promenade », `DayCare` « Garde à la journée », `OvernightCare` « Garde avec nuits »), `Place` (`CarerHome` « Chez le gardien », `OwnerHome` « Chez le propriétaire »; for a walk, departure from the owner's home), `StartsAt`, `EndsAt`, `RepeatWeekly`, `RepeatUntil?`, `Note` (≤ 1,000), `TargetUserId?`, `IsPublished`, `Area?`, `Status` (`Open`, `Confirmed`, `Cancelled`, `Expired`, `Completed`), `CreatedAt`. `CareRequestDog` links 1 to 5 dogs.
   - `CareApplication`: `Id`, `CareRequestId`, `CarerId`, `Origin` (`Invited`, `Applied`), `Message` (≤ 500), `Status` (`Pending`, `Accepted`, `Declined`, `Withdrawn`), `CreatedAt`.
   - `Care` (confirmed care, one row per occurrence): `Id`, `CareRequestId`, `CarerId`, `StartsAt`, `EndsAt`, `Status` (`CareStatus`: `Scheduled`, `Cancelled`, `Completed`), `CancelledById?`, `CreatedAt`.
2. **Who creates.** Only an owner, primary or co-owner, of **each** dog of the request (matrix of ADR 0050); a regular or one-off carer cannot: 403 `care.forbidden`. Periods: walk ≤ 3 h; day care on the same local date, ≤ 14 h; nights from 1 to 30; start in the future, at most 6 months ahead; otherwise `care.invalid_period`. Publishing requires an area (409 `care.home_area_required`); the published area is the creator's cell (ADR 0047).
3. **Targeted and/or published.** A targeted request creates an `Invited` application for the target. If the target blocked or is blocked by the creator, nothing is created and the answer is identical (ADR 0048). A published request is listed by `GET /care-requests?lat&lng&radiusKm&from&to&kind`, shown in the feed (ADR 0051) and on the map (ADR 0054).
4. **Applications.** One per person and per request: 409 `care.already_applied`. An owner of the request's dogs does not apply. Each application, `Invited` as well as `Applied`, opens one care conversation between the creator and that candidate (ADR 0052). `Invited`: the target accepts or declines (declining notifies the creator with `care_declined`); `Applied`: the creator accepts or declines; anyone else: 403. A candidate withdraws (`DELETE …/applications/{applicationId}`).
5. **Accepting: lock on the request.** Accepting locks the request row (`FOR UPDATE`), checks it is still `Open`, creates the `Care`, sets the request to `Confirmed`, declines the other pending applications and notifies them. Of two simultaneous acceptances, only one succeeds; the other gets 409 `care.not_open`. Lock order, the same everywhere: account, care request, dogs, then walks (ADR 0037 order, with the request inserted before the dogs). Deleting a dog, deleting an account and suspending an account lock the affected care requests before the dog rows (ADR 0050), so that accepting (request, then dogs) cannot deadlock with them.
6. **Candidate ranking.** `GET /care-requests/{id}/applications` sorts: friends of the creator first, then more mutual friends, then walks done together, then average rating, then distance. `CandidateResponse { application, carer, isFriend, mutualFriendCount, walksTogether, suggestWalkFirst, reviews? }`. `suggestWalkFirst` is true only if the candidate is neither a friend of the creator nor has done any walk with them; the app then offers « Proposer une balade d'abord ».
7. **Temporary rights.** During a `Scheduled` care, the carer has the rights of the one-off carer column of ADR 0050: registering the request's dogs for a walk that starts between `StartsAt` and `EndsAt` (`BroughtAs = OneOffCarer`), tagging them in a souvenir during the care and for 24 h after. No rights before, after, or on a cancelled care. Computed by `DogAccess`; no link is created.
8. **Lifecycle (`CareJob`).** A periodic job sets a care to `Completed` at its end, once only, even after a restart (condition on the status, like walk reminders, ADR 0019). It sends the reminder 2 h before the start, to the carer and the creator, once only. It also sets to `Expired` an `Open` request whose start has passed without a chosen carer (reading of this ADR: the plan lists the status without naming who sets it). Cancelling (`POST /cares/{id}/cancel { reason }`, by an owner of the dogs or the carer, before the end) cancels the upcoming registrations made by the carer for these dogs and notifies the other party.
9. **Weekly series.** With `RepeatWeekly`, the next occurrence is created at the start of the previous one, same local time (`Europe/Paris`), same carer, until `RepeatUntil` or stop (`POST /care-requests/{id}/stop-series`); never two upcoming occurrences. The `WeeklyRecurrence` logic of walks is reused without changing its behavior.
10. **Care journal.** `GET /cares/{id}/journal?before&limit` lists the souvenirs linked to the care (`Souvenir.CareId`), visible to the dogs' humans and the carer whatever the souvenir's audience, including « Amis seulement » between non-friends. Linking a souvenir to a care: carer and owners (primary or co-owner) only, otherwise 403 `care.forbidden`.
11. **Double-blind reviews.** `CareReview`: `Id`, `CareRequestId`, `AuthorId?`, `SubjectUserId`, `Rating` (1 to 5), `Text` (10 to 500), `CreatedAt`, `PublishedAt?`, `RemovedAt?`. The creator rates the carer, the carer rates the creator; nobody else (403). Only after at least one `Completed` care of the request; one review per author and per request, series included (409 `review.duplicate`); within 14 days after the end of the last care (409 `review.window_closed`). A review is published when both have written, or when the window ends; invisible before. `PublicUserResponse.reviews { count, average }` excludes hidden and removed reviews.
12. **Several owners.** The request's creator chooses the carer; the dogs' other owners see the request and the care in their Agenda and can cancel them (question 21 of the plan).
13. **Address at the owner's home.** The address only goes through the care conversation (ADR 0052), once the carer is accepted; no field stores it.
14. **Disclaimer.** Before the first request or application, the app shows « Uzu met en relation… », to be accepted once, remembered on the device.
15. **Endpoints.** `POST /care-requests`, `GET /care-requests/{id}`, `PATCH /care-requests/{id}` (while `Open`), `POST /care-requests/{id}/cancel`, `GET /me/care-requests?role&when`, `POST /care-requests/{id}/applications`, `GET /care-requests/{id}/applications`, `POST …/applications/{applicationId}/accept`, `…/decline`, `DELETE …/applications/{applicationId}`, `GET /cares/{id}`, `GET /me/cares?role&when`, `POST /care-requests/{id}/reviews`, `GET /users/{id}/reviews?before&limit`.

## Consequences

- **Migrations.** `AddCareRequests`, `AddCareLifecycle` (`souvenirs.care_id`), `AddCareReviews`.
- **Account deletion.** The `Open` and `Confirmed` requests of the deleted creator are cancelled (pending candidates and carer notified); upcoming cares are cancelled whether the deleted person is the creator or the carer, and the other parties are notified; applications as carer deleted; reviews written kept without author; reviews received deleted.
- **Suspension.** The `Open` and `Confirmed` requests of the suspended creator are cancelled (pending candidates and carer notified); upcoming cares are cancelled whether the suspended person is the creator or the carer, and the other parties are notified; `Pending` applications as carer are withdrawn without notification (specification §4.16). Reinstatement restores nothing of what was cancelled (ADR 0036).
- **Dog deletion.** The dog leaves the cares; a care is cancelled if it was the only dog.
- **Blocking.** A hidden person's request answers 404 and leaves lists; a targeted request towards a hidden person is silent (point 3).
- **Reports.** `CareRequest` and `Review` are reportable types (ADR 0049).
- **Notifications.** Preference `care` (new): `care_invited`, `care_application`, `care_accepted`, `care_declined`, `care_request_cancelled`, `care_cancelled`, `care_completed`, `review_published`. `care_starting` is a reminder and follows the existing `reminders` preference, like the walk reminder.
- **Rate limits.** `createCareRequest`, `applyToCareRequest`, `createCareReview` are sensitive writes.
- **Lawyer.** Liability during a care, limit between mutual help and undeclared work, category 1 and 2 dogs, reviews: to be settled before publication.
- **V1 specification §4.3.** Registration is no longer reserved to owners: `DogAccess.CanRegisterAsync` also accepts carers (ADR 0050).

## Open questions

- **Review format.** Rating and text, both directions, double blind within 14 days (question 13 of the plan); to revisit after the pilot.
- **Lock order.** The care request is placed between the account and the dogs; to confirm by the concurrency tests of tasks 50 and 51.

## Rejected alternatives

- **Rights through a temporary `Carer` link.** Could outlive the care; computing them from the care leaves nothing behind (ADR 0050).
- **Accepting without a lock, then checking.** Two confirmed cares for the same request; the lock on the request row gives a single winner.
- **All occurrences of a series created up front.** Many rows to cancel when the series stops, and a carer bound for months; one upcoming occurrence, like walks, stays simple.
- **Public reviews as soon as written.** The second author would answer under influence; double blind avoids retaliatory reviews.
- **Payment or deposit from V2.** Provider, refunds, disputes and taxes to frame: V3.
- **Address in a field of the request.** Would be stored and exposed to every candidate; the conversation limits it to the accepted carer.
