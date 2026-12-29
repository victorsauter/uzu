# ADR 0078 — The name and kind of an approved organization change through an accepted request; organizations are administered in the app

- **Status:** Proposed
- **Date:** 23/12/2026
- **Note:** follows finding SEC-08 of the December 2026 security review; tracked under DEV-226. The rule and the seven answers below were decided by the project owner in chat on 23/12/2026 (recorded on Linear DEV-185 and DEV-226) and are final. The status waits for the rest: the owner has not read the data model, and was shown the defaults as a list without having confirmed them.
- **Refines:** [ADR 0020](0020-admin-by-configured-emails.md) (organizations get administration screens too), [ADR 0036](0036-suspension-and-reports.md) (administrators are notified of more than reports), [ADR 0037](0037-frozen-organizations-indistinguishable-block.md) (what stays locked after an approval is withdrawn; lock order), [ADR 0049](0049-content-reports-and-moderation.md) (administration in the app goes beyond reports) and [ADR 0054](0054-unified-map-and-typed-organizations.md) (what the manager may edit once approved; what an approval covers).
- **Refined by:** [ADR 0080](0080-organization-screens-validated-on-28-december-2026.md) (the screens, validated by the owner on 28/12/2026: where the administration is reached, where the owner asks, the reason in the notification, the order of the lists).

## Context

An organization is validated by hand before other members can see it (V1 specification §4.6, ADR 0054). That check protects nothing if what was checked can change afterwards. Three holes, read in the code and not reproduced:

1. **SEC-08.** `PATCH /organizations/{id}` checks the owner and refuses only a `Closed` organization. The owner of an approved club can rename it to a well-known kennel, or change its kind, and nobody looks at it again.
2. **An approval covers whatever the name is at that moment**, not what the administrator read. The update, the approval and the rejection take no lock and the approval receives no value to compare: a rename just before the approval is approved unread.
3. **A withdrawn approval gives the name back.** Rejecting an approved organization hides its page, but its walks stay public under its current name (ADR 0037), and its owner can still rename it.

Around these holes, the review loop is incomplete: a rejection sends no notification and no reason, the owner cannot ask again, administrators are not told that an organization is waiting, and organizations are administered from the command line only, although reports have had screens in the app since ADR 0049.

## What the owner decided

**The rule.** An approved organization that wants to change its **name** or its **kind** files a request. The current name and kind stay shown until an administrator accepts. The description, the photos, the contacts and the address stay freely editable.

| Question | Answer |
| --- | --- |
| Lock now, before requests exist? | Yes. Once approved, an organization can no longer change its name or kind directly. Until requests exist, the administrator corrects a name on request |
| 1. What can the owner do while a request waits? | Cancel it and send another. Only one waits at a time |
| 2. Who sees that a change is waiting? | The organization's owner and its educators. Visitors and ordinary members see nothing |
| 3. What does a refusal send? | A notification, with a **mandatory** reason, for a refused change and for a refused organization. Only the owner reads the reason |
| 4. Are administrators notified? | Yes, of a new organization and of a change request. The text gives no name, as for reports |
| 5. Is the number of requests limited? | No extra limit |
| 6. What does the administration screen list? | What is waiting, and also the approved and refused organizations, with « Retirer la validation » |
| 7. Can the owner ask again? | Yes, after a refusal and after a withdrawal of the approval: they correct the page, then « Demander une nouvelle validation » |

## Defaults, which the owner may still change

Shown to the owner as a list on 23/12/2026; no objection so far, no confirmation either. Three points of the decision below rest on one of them and change with it: point 1 for an organization whose approval was withdrawn, point 2, and the cancellation in point 6. The others do not depend on them.

- Only the owner files a request, as only the owner edits the page.
- An organization never approved stays freely editable, name and kind included. If it changed after the administrator opened it, the approval is refused and the new values are shown.
- An organization approved once keeps its name and kind locked, even after a withdrawal. Its owner can still file a request, since the name shows on its public walks.
- If the approval is withdrawn, a waiting request keeps waiting and the administrator decides. If the organization closes, the request is cancelled without a notification.
- The request of a suspended owner keeps waiting; the administrator decides.
- A refused change stays shown to the owner until they send another request, or for 30 days (confirmed on 28/12/2026 with the mock-ups, ADR 0080).
- Administrators see the earlier requests of an organization when they decide: old and new values, answer, reason and date.
- « Organisation validée » and the answers to requests always arrive, even with the registration notifications turned off. For « Organisation validée » this changes V1 §4.4.
- Members are not told when an accepted change renames their organization.
- « Mes organisations » shows no badge for a waiting change; the information is on the page of the organization.
- An administrator may decide on their own organization. They get no notification of their own action.

## Decision

1. **The lock.** `approved_at` records the first approval and is never cleared. Once it is set, `PATCH /organizations/{id}` refuses a *different* name or kind and saves nothing (409 `organization.review_required`), whatever the status: that it also holds after a withdrawal is a default. An `Approved` status locks them too, even without the date. Unchanged values are accepted, because the app versions already installed send the whole form on every save.
2. **An approval covers what was read.** `approve` requires the name and the kind the administrator had on screen, and is refused if they are no longer current (409 `organization.changed_since_review`). This is a default. In the same way, `reject` requires the status the administrator had on screen, since one call refuses a waiting organization and withdraws an approval: it is refused if that status is no longer current (409 `organization.decided_meanwhile`).
3. **One lock for the three writes.** The update, the approval and the rejection lock the organization row, then read its status. The lock alone is not enough: a rename that commits just before the approval is legal, and only point 2 stops it.
4. **A separate, immutable record per request.** `OrganizationChangeRequest` holds the complete old and new values, which never change once sent, a status and the answer. The administrator accepts or refuses that exact record. A partial unique index guarantees one waiting request per organization. Accepting applies the name and the kind together.
5. **Lock order:** accounts, care requests, dogs, walks, **organizations, change requests**. A change to the photos of a page already locks the photo after the organization. This extends ADR 0037; a registration and an account deletion already take the organization after the walks. A rejection must never lock a walk after the organization. An administrator's decision first takes a `FOR KEY SHARE` lock on their own account, since the row records who decided and that account may be deleted at the same moment.
6. **Closing cancels.** Every path that closes an organization (account deletion, removal of the demo data) cancels its waiting request through one shared helper. This is a default.
7. **Administration stays in the app**, behind the same `/admin` filter as the reports. It is reached from a section « Administration » of the Profile tab (ADR 0080). No web console, as in ADR 0049.

The rules, fields, codes, endpoints and notifications are in the [V2 specification](../specification-v2.md), §4.14 and the sections it cites.

## Order of delivery

| Step | What | Waits for |
| --- | --- | --- |
| 1 | The lock (points 1 to 3), API | Nothing |
| 2 | The edit form of the app leaves out an unchanged name or kind and explains the refusal; ships with step 1 or just after | Step 1 |
| 3 | Change requests, then administration, reasons, asking again and notifications, API | Step 1 and this ADR |
| 4 | Screens of the administrator, of the owner and of the educators | Step 3. The mock-ups were approved by the owner on 28/12/2026 (ADR 0080) |

## Consequences

- **Between the lock and the requests, an honest owner cannot change the name or the kind of their organization in the app.** The administrator corrected a name or a kind on request, directly in the database. Since 29/12/2026 the API answers the change requests (step 3), and that procedure is removed from the [deployment guide](../deployment.md#5-minimal-monitoring); the owner sends and cancels a request in the app, and the screens of the administrators are still to come (step 4).
- App versions already installed always send the name and the kind. A refused rename shows them a general error, and nothing else in that form is saved.
- Organizations that exist before the lock are marked as approved once when they are `Approved`, or `Rejected` with a walk or a membership other than the owner's, whatever its status, since a walk and a join request both required an approval. An organization approved, then withdrawn, without a walk, another member or a join request is missed: its name and kind stay editable, but its name shows nowhere publicly. The real date of an earlier approval is not known. The demo data creates organizations already `Approved`, without going through `approve`: it sets `approved_at` too.
- Past renames cannot be detected: there is no history. The approved organizations should be read again once, when the lock is live.
- `approve` gains a required body with step 1, `reject` with step 3: the documented commands and the tests that send none change with them.
- The free fields can still mislead: a description or a photo can carry someone else's name. The answer is « Retirer la validation », which hides the page, but neither the walks already planned nor the name on them.
- The history keeps the names an organization asked for after its owner's account is deleted, as the organization row does today. For a small professional it can be a personal name: a point for the lawyer, with the retention of the reasons.
- No delay is promised to the owner: a single administrator who is away leaves requests waiting.
- The hosted demo cannot show the administration screens: it must have no administrator ([hosted demo](../hosted-demo.md)).

## Rejected alternatives

- **Waiting values on the organization row.** The least work, but no history, one more version check to accept exactly what was read, and unreviewed values next to the public ones, one forgotten filter away from being shown.
- **One moderation queue shared with the reports.** A report has a reporter, a target and content that can be removed; a rename has none of these. It would rewrite the reports to join two unrelated life cycles. The app can still present both under one administration area.
- **Lock the name for good.** A club that merges or a professional who changes activity would have to create a new organization and lose its members.
- **Let the change through and review it afterwards.** The misleading name would be public until someone looks.
- **Send the organization back to `Pending` on a rename.** It would hide the page and freeze the walks of a club for a typo.
- **Unlock the name when the approval is withdrawn.** The name still shows on public walks (hole 3).
- **Release the lock with the requests, not before.** The hole would have stayed open until the screens were drawn and built.

## Open questions for the project owner

- Confirm or change the defaults, and accept the data model.
- The points "Still to settle" of the [V2 specification](../specification-v2.md), §4.14. Those marked "by delegation" in §4.14 and §4.15 were decided on 29/12/2026 without the owner, who had delegated the choice: to confirm.
