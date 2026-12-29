# Uzu — Open points to settle

**Date:** 23/11/2026, last updated 28/12/2026 · offline working document, drawn from the repository documents (nothing is invented; what is a deduction is marked "(deduced)").

## How to use this document

- Each point is a checkbox: `- [ ]` becomes `- [x]` once settled.
- Write the decision in place, after `Decision:`. One sentence is enough.
- The sections go from the most blocking (publication) to the least urgent. Points that depend on the same thing are grouped; the sources are cited under each point.
- On return: carry the decisions over into the scope, the specification or an ADR (a validated "Proposed" ADR becomes "Accepted", see [the list of ADRs](adr/README.md)).

## Overview

| Section | Points | Priority |
| --- | --- | --- |
| 1. Product decisions to settle before publication | 17 | High: blocks the stores and the pilot |
| 2. "Proposed" ADRs to validate | 14 | Low: the ADRs are accepted (23/12/2026); those accepted by delegation remain to be confirmed |
| 3. Choices made autonomously in the specification | 14 | Medium: easy to change as long as the pilot has not started |
| 4. V1 scope exclusions and V2 candidates | 14 | Low: confirm that they stay out |
| 5. Technical work remaining | 9 | Medium: device tests, Android, Walks |
| 6. Infrastructure and going online | 7 | High for the production host, low for the rest |
| 7. V2 implementation: points to validate | 11 | Medium: behaviours built but not decided by the product |
| 8. UI charter: points to settle | 4 | Medium: block parts of the UI migration, not the publication |
| 9. Ideas noted for later | 4 | Low: after V2 |
| **Total** | **94** | |

---

## 🔴 1. Product decisions to settle before publication

What the plan calls "what belongs to you": accounts, content, rules. Until this is done, the app can be neither published nor opened to testers.

### Legal content and privacy

- [ ] **Legal texts to provide** — Which publisher, which address, which contact, which host and which retention period should go in the terms of use and the privacy policy?
  - Context: these fields are `[…]` placeholders displayed as is in the app, under a banner "Version provisoire — à faire valider avant la publication". This is content, not code.
  - Sources: [review (MOB-3)](review-v1.md), [plan](plan.md), [ADR 0025](adr/0025-legal-pages-outside-auth-guard.md), [deployment](deployment.md).
  - Decision:

- [ ] **Legal framing by a lawyer** — Have a lawyer frame, before launch, the platform's liability, personal data and the terms of use? Who, when?
  - Context: three subjects listed in the scope: (1) liability if a dog already reported injures someone afterwards; (2) named reports: retention period and response to an access request from the person targeted; (3) French rules on category 1 and 2 dogs.
  - Sources: [scope](scope-v1.md) (Safety and reports section), [plan](plan.md) (Legal line), [review](review-v1.md).
  - Decision:

- [x] **Category 1 and 2 dogs** — Add a field or a rule (leash, muzzle in public places) to walks and dogs, or reword the scope's promise?
  - Context: the scope says to include them in the walk rules; the review finds that neither a rule nor a field exists.
  - Sources: [scope](scope-v1.md), [review](review-v1.md) (Documentation section).
  - Decision: reminder that the muzzle is mandatory, and maybe some kind of tag to flag the dog's category. hoping it's not too discriminatory

- [ ] **Personal data declarations** — Which GDPR declaration and which store privacy declarations (Google Play "data safety" form, App Store labels)? With which subprocessors?
  - Context: the deployment guide says that the GDPR declaration, the host and the subprocessors are "to be confirmed" and blocking for testers; the mobile README lists the privacy policy and data safety among the Play Console listing tasks.
  - Sources: [deployment](deployment.md) (section 6), [mobile README](../mobile/README.md), [plan](plan.md).
  - Decision:

- [ ] **Revoking the Apple token when an account is deleted** — What must be done to meet Apple's current requirements?
  - Context: the review notes that these requirements have not been checked; account deletion is required by the App Store (deduced: to handle before the first iOS submission).
  - Sources: [review](review-v1.md) ("What could not be verified"), [plan](plan.md) (Risks).
  - Decision:

### Moderation and reports

- [x] **Contact channel and right of reply** — Which contact e-mail address, and which procedure for the right of reply of a reported person?
  - Context: the scope says the right of reply goes through e-mail; the review finds that no channel or contact is defined.
  - Sources: [scope](scope-v1.md), [review](review-v1.md).
  - Decision: couldn't we dev a specific view to manage conflicts? with an admin view to see everything

- [x] **Report alert** — Is the push notification to administrators enough for V1, or is sending e-mails needed (hence an e-mail provider)?
  - Context: the scope promises that a report "arrives at your place"; in practice it is logged and notified by push (category only), and readable through `GET /admin/reports`. `Admin:ReportEmail` exists but is not used; no e-mail provider is chosen.
  - Sources: [review (SEC-10)](review-v1.md), [ADR 0036](adr/0036-suspension-and-reports.md), [specification §7](specification-v1.md#7-choices-made-autonomously), [deployment](deployment.md), [API README](../api/README.md).
  - Decision: I think we will need to think about creating an e-mail or else, as said above, dev a specific view or app for the admin part

- [x] **Administration without a screen** — Keep administration through `/admin` endpoints (approving organizations, reading reports, suspension) for the pilot, or build a screen first?
  - Context: administrators are designated by their e-mail (`Admin__Emails`); the deployment guide says a better administration tool should be planned if the pilot grows; tooled moderation is outside V1 ("when volume requires it").
  - Sources: [ADR 0020](adr/0020-admin-by-configured-emails.md), [deployment](deployment.md), [scope](scope-v1.md), [specification §7](specification-v1.md#7-choices-made-autonomously).
  - Decision: I think it would be great to build a view,
  - Follow-up (23/12/2026): the reports have their screens in the app, « Signalements » (first titled « Modération »), for administrators only ([ADR 0049](adr/0049-content-reports-and-moderation.md)); suspending the author of a content is done there too. The organizations were still approved through the `/admin` endpoints then: the owner decided on 23/12/2026 what their screens list and how a change of name or kind is requested ([ADR 0078](adr/0078-name-and-kind-of-an-approved-organization.md), [V2 §4.14](specification-v2.md#414-map-and-typed-organizations)); they are specified, and built in the API since 29/12/2026: change requests, lists, decisions with their reason, asking again, notifications. In the app, the owner can send and cancel a request, read the answer with its reason and ask for a new validation, and the administrators have their screens. The project owner validated the mock-ups on 28/12/2026 ([ADR 0080](adr/0080-organization-screens-validated-on-28-december-2026.md)): a section « Administration » on the Profile tab holds the reports, retitled « Signalements », and the organizations. What stays open is listed in V2 §4.14, "Still to settle"; the points marked "by delegation" there were decided on 29/12/2026 without the owner, who had delegated the choice, and are to be confirmed.

- [x] **Suspended account that deletes its account (RF-1)** — Allow a suspended account to log in for this one action?
  - Context: the API accepts the deletion, but a suspended account can no longer authenticate: it is possible only during the 15 minutes of its open session. Review recommendation: allow it for this one action.
  - Sources: [review](review-v1.md) (Decisions to make, What remains open), [ADR 0036](adr/0036-suspension-and-reports.md).
  - Decision: OK

- [ ] **Scope sentences that are no longer true** — Reword these promises (report "at your place", right of reply, category 1 and 2 dogs, roadmap)?
  - Context: review recommendation: reword them. Settled at the same time as the three previous points.
  - Sources: [review](review-v1.md), [scope](scope-v1.md).
  - Decision:

### Accounts and publication

- [x] **Apple Developer account and Apple login** — Create the account (99 USD per year) and set up Apple login?
  - Context: essential for TestFlight, Apple login in a build and iOS notifications. Until it exists, the test login replaces Apple login, and the demo build with a free Apple ID has neither Apple login nor notifications.
  - Sources: [plan](plan.md) (What this plan does not cover), [mobile README](../mobile/README.md), [ADR 0006](adr/0006-apple-google-sign-in.md), [ADR 0043](adr/0043-hosted-demo.md).
  - Decision: TODO yes, but in a month I think, first we finalize the work. Maybe we should use github issues so we don't forget? or something else?

- [ ] **Google login** — Create the Google Cloud project and the OAuth credentials (iOS, Android)?
  - Context: without a Google client ID, Android has no way to log in; Google login has never been tried on a real device.
  - Sources: [plan](plan.md), [review (MOB-4)](review-v1.md), [mobile README](../mobile/README.md).
  - Decision:

- [ ] **Expo account and project (EAS), real notifications** — Create the Expo account and the EAS project, and a Firebase project (FCM) for Android notifications?
  - Context: without an EAS project, notifications are logged on the server side, not received. Free EAS: about 15 builds per platform (quota "to be verified"), then from 19 USD per month.
  - Sources: [plan](plan.md), [mobile README](../mobile/README.md), [ADR 0022](adr/0022-mobile-push-notifications.md), [ADR 0039](adr/0039-eas-build-profiles.md).
  - Decision:

- [x] **Distribute Android to the pilot?** — Yes or no, and if yes, when to start the closed test?
  - Context: Android requires a Google Maps key (billing account with a bank card), Google credentials, a Play Console account (25 USD, identity verification) and, for a recent personal account, a closed test with 12 testers for 14 days before production. Android has never been validated on a real device. The Walks tab plan says the 14-day duration cannot be shortened and that the test must be opened as early as possible.
  - Options: iPhone only for the pilot / iPhone and Android.
  - Sources: [review (MOB-4)](review-v1.md), [mobile README](../mobile/README.md), [plan](plan.md) (Risks), [Walks plan](plan-walks-panel.md).
  - Decision: Yes I would like to launch a test with android and apple at the same time. the plan would be to open it to the company Energy Dog first

- [ ] **Store listings** — Who writes the texts, screenshots and classification answers of the two listings, and when to submit?
  - Context: publication requires accounts, listings and validation; the identifier `com.victorsauter.uzu` is frozen at the first upload to a store.
  - Sources: [plan](plan.md), [specification §7](specification-v1.md#7-choices-made-autonomously), [mobile README](../mobile/README.md).
  - Decision:

### Pilot

- [x] **Pilot success criterion** — Which threshold, once the number of partner educators is known?
  - Context: the only open decision of the scope. Proposed starting point: 10 walks per week for 4 weeks, half of them created by individuals. It blocks the decision to move on to the next step.
  - Sources: [scope](scope-v1.md).
  - Decision: success if the selected educator manages to get their clientele to join and use the app. Goal: one organization with 3 dog educators and 20 clients minimum.

- [x] **Partner educators and payment** — What to do if an educator refuses without built-in payment: move pro lot 2 before V1.1?
  - Context: this is the main bootstrapping risk identified; V1 recruits 1 to 3 educators or clubs before individuals. The scope says pro lot 2 moves before V1.1 if the educators make it a condition.
  - Sources: [scope](scope-v1.md) (Bootstrapping, Roadmap).
  - Decision: Then we can look at developing everything before the release. we have the whole month of December to dev

---

## 🟡 2. "Proposed" ADRs to validate

The twelve ADRs listed here had the "Proposed" status. The owner accepted them on 23/12/2026, together with the later ADRs still "Proposed", up to 0073. The ADRs accepted by delegation remain to be confirmed. An accepted ADR is not rewritten.

- [x] **[ADR 0031](adr/0031-api-hardening.md) — API hardening** — Validate or modify?
  - Decides: environments in an allow list (development tools only in `Development` and `Testing`, any other name treated as production), rate limiting (429) in three windows, forwarded headers read only behind a configured proxy, HSTS, `nosniff`, body limited to 256 KB. Clarified by ADR 0043 (`Demo` environment); amended on 23/12/2026 (limits on reads, search and photo files, two more startup refusals in Production).
  - Source: [ADR 0031](adr/0031-api-hardening.md), [review](review-v1.md).
  - Decision: accepted (owner, 23/12/2026).

- [x] **[ADR 0032](adr/0032-photo-cleaning.md) — Photo cleaning** — Validate or modify?
  - Decides: server-side decoding then rewriting (SkiaSharp) without any metadata (GPS included), HEIC refused, 25 megapixels at most, reduction to 2,048 px, private cache of one day. Clarifies ADR 0010.
  - Source: [ADR 0032](adr/0032-photo-cleaning.md).
  - Decision: ok

- [x] **[ADR 0033](adr/0033-session-end-and-network-timeouts.md) — End of session and network timeouts (mobile)** — Validate or modify?
  - Decides: only a 401 or a 403 `account.suspended` on renewal closes the session; end of session explained on screen; 20 s timeout per request; configuration error screen outside development; safe persistence of the session. Decided by the mobile agent, by delegation. Clarifies ADRs 0014 and 0022.
  - Source: [ADR 0033](adr/0033-session-end-and-network-timeouts.md).
  - Decision: accepted (owner, 23/12/2026).

- [x] **[ADR 0034](adr/0034-screen-robustness.md) — Screen robustness** — Validate or modify?
  - Decides: message thread in a cumulative cache, writes that return control without waiting for the reload, navigation only if the screen still has focus, walk marker placed deliberately, notification preferences saved one after the other. Decided by the mobile agent, by delegation.
  - Source: [ADR 0034](adr/0034-screen-robustness.md).
  - Decision: accepted (owner, 23/12/2026).

- [x] **[ADR 0035](adr/0035-refresh-token-rotation-grace-period.md) — Refresh token rotation** — Validate or modify?
  - Decides: token families, grace period (60 s by default) that gives a new session instead of an alert, revocation by family (not all devices), purge at 30 days. Clarifies ADR 0009.
  - Source: [ADR 0035](adr/0035-refresh-token-rotation-grace-period.md).
  - Decision: accepted (owner, 23/12/2026).

- [x] **[ADR 0036](adr/0036-suspension-and-reports.md) — Suspension and reports** — Validate or modify?
  - Decides: suspending an account = "freeze, cancel, let go" (series stopped, upcoming walks cancelled, devices removed, registrations for other people's walks cancelled); a suspended account can delete its account; a report is notified by push to administrators. Decisions of the project owner, except the cancellation of registrations for other people's walks (an addition that was not requested, see section 3). Clarifies ADRs 0020 and 0023.
  - Source: [ADR 0036](adr/0036-suspension-and-reports.md), [review](review-v1.md).
  - Decision: accepted (owner, 23/12/2026).

- [x] **[ADR 0037](adr/0037-frozen-organizations-indistinguishable-block.md) — Frozen organizations, indistinguishable block, concurrency** — Validate or modify?
  - Decides: an unapproved organization freezes its walks without cancelling them; a blocked person receives the exact response of a full walk (`walk.full`); concurrent writes through conditions and locks. The first two rules are decisions of the project owner; the anti-race mechanism is a choice of the API agent. Clarifies ADR 0015.
  - Source: [ADR 0037](adr/0037-frozen-organizations-indistinguishable-block.md).
  - Decision: accepted (owner, 23/12/2026).

- [x] **[ADR 0038](adr/0038-production-image-and-migrations.md) — API image and migrations in production** — Validate or modify?
  - Decides: non-root .NET Ubuntu image (uid 1654), volume `/data/photos`, EF Core migration bundle run at every deployment; a single writing instance. Clarified by ADR 0043 (migrations at startup in `Demo`).
  - Source: [ADR 0038](adr/0038-production-image-and-migrations.md), [deployment](deployment.md).
  - Decision: accepted (owner, 23/12/2026).

- [x] **[ADR 0039](adr/0039-eas-build-profiles.md) — EAS build profiles** — Validate or modify?
  - Decides: four profiles (`development`, `development-simulator`, `preview`, `production`), EAS environment variables (never in the repository), remote build numbers, TestFlight through `preview`, a safeguard that refuses a distribution build without an `https` API or with the test login. Decided by the mobile agent, by delegation, from the Expo documentation of the day.
  - Source: [ADR 0039](adr/0039-eas-build-profiles.md), [mobile README](../mobile/README.md).
  - Decision: accepted (owner, 23/12/2026).

- [x] **[ADR 0040](adr/0040-guarded-navigation-and-refresh-after-refusal.md) — Guarded navigation and refresh after refusal** — Validate or modify?
  - Decides: a guard against repeated taps, data refresh after a 404 or 409 refusal, "Retour" rather than "Réessayer" on a final error, layout that follows the text size. Decided by the mobile agent, by delegation; known limit: a tap that lands on a new screen acts on it.
  - Source: [ADR 0040](adr/0040-guarded-navigation-and-refresh-after-refusal.md).
  - Decision: accepted (owner, 23/12/2026).

- [x] **[ADR 0042](adr/0042-dog-linked-to-several-humans.md) — A dog linked to several humans** — Validate or modify?
  - Decides: `DogMember` links (`Owner` role only in V1.x), equal rights between owners, invitation by link `uzu://invitation/{token}` (single-use, 7 days, revocable), cap of 20 dogs per human. Decisions of the project owner, "to be confirmed at implementation"; four questions remain open in the ADR (see section 4). Clarifies ADRs 0023 and 0037.
  - Source: [ADR 0042](adr/0042-dog-linked-to-several-humans.md), [specification §4.1](specification-v1.md).
  - Decision: accepted (owner, 23/12/2026).

- [x] **[ADR 0043](adr/0043-hosted-demo.md) — Free hosted demo** — Validate or modify?
  - Decides: `Demo` environment (test login and demonstration data open), photos in S3 storage, API on Render, database and storage on Supabase, periodic health call (made by a Supabase scheduled job, [hosted demo](hosted-demo.md) section 3), iPhone build with a free Apple ID. Decides nothing for production. Clarifies ADRs 0010, 0027, 0031 and 0038.
  - Source: [ADR 0043](adr/0043-hosted-demo.md), [hosted demo](hosted-demo.md).
  - Decision: accepted (owner, 23/12/2026).

- [ ] **ADRs "accepted by delegation, to be confirmed" (22)** — Confirm them as a block, or take some back up?
  - Context: "Accepted" status in the file, but with a note saying that the orchestrator (or an agent) accepted or decided it by delegation, "to be confirmed". Numbers: 0005, 0007, 0008, 0009, 0010, 0011, 0012, 0013, 0014, 0015, 0017, 0018, 0019, 0020, 0021, 0022, 0023, 0025, 0026, 0027, 0064, 0065. ADRs 0033, 0034, 0039 and 0040 carry the same kind of note but are not in this list: the owner accepted them on 23/12/2026. The review counted 18; this count is that of the current files.
  - Sources: [list of ADRs](adr/README.md), [review](review-v1.md) (Decisions to make).
  - Decision:

- [x] **Statuses of 0033 and 0034** — Fix the sentence in the ADR README?
  - Context: it says that ADRs 0033 and 0034 are "already Accepted in their file (to be confirmed)", but their files and the table say "Proposed" (deduced: outdated sentence).
  - Source: [list of ADRs](adr/README.md).
  - Decision: settled (23/12/2026): both are accepted and the sentence of the ADR README is corrected.

---

## 🟡 3. Choices made autonomously in the specification

The specification (§7) lists the choices made without explicit validation; they are easy to change as long as the pilot has not started. Common question: **keep** or **change**? The "report alert" and "administration through `/admin`" points of that same table are already in section 1.

- [ ] **Size categories** — Keep Petit, Moyen, Grand?
  - Context: the scope asks for at least small and large; three categories were chosen.
  - Source: [specification §7](specification-v1.md#7-choices-made-autonomously).
  - Decision:

- [ ] **Sociability and reactivity scales** — Keep three levels each?
  - Context: enough to filter, without claiming a diagnosis.
  - Source: [specification §7](specification-v1.md#7-choices-made-autonomously).
  - Decision:

- [ ] **Choice of meeting place** — Keep "a point dropped on the map and a label written by the organizer", without address search?
  - Context: avoids depending on an address search service. The scope wants the exact point visible to everyone.
  - Source: [specification §7](specification-v1.md#7-choices-made-autonomously), [scope](scope-v1.md).
  - Decision:

- [ ] **Reminder delay** — Keep 2 hours before the start?
  - Context: early enough to get organized, late enough to be useful.
  - Source: [specification §7](specification-v1.md#7-choices-made-autonomously).
  - Decision:

- [ ] **Time zone of series and display of times** — Keep `Europe/Paris` for weekly series, and the display of a walk's time in the time zone of the person looking at it?
  - Context: the pilot is in France. The mobile README marks the display in the device's time zone (not that of the place) as a "product choice to be confirmed".
  - Sources: [specification §7](specification-v1.md#7-choices-made-autonomously), [mobile README](../mobile/README.md).
  - Decision:

- [ ] **Default map center** — Keep Seppois-le-Haut, adjustable by configuration?
  - Source: [specification §7](specification-v1.md#7-choices-made-autonomously).
  - Decision:

- [ ] **Test login and demonstration data** — Keep the `/auth/dev` endpoint (disabled by default) and the fictional dataset around Seppois-le-Haut, enabled outside production only?
  - Context: allows testing without Apple or Google accounts. The photos of the generated accounts come from DiceBear and Wikimedia Commons, some under a CC BY or CC BY-SA license: they must not be published.
  - Sources: [specification §7](specification-v1.md#7-choices-made-autonomously), [ADR 0027](adr/0027-demo-data.md), [hosted demo](hosted-demo.md).
  - Decision:

- [ ] **Photos on the server's disk** — Keep local storage in production, or switch to the S3 storage already written for the demo?
  - Context: chosen because hosting was not chosen; the disk forces a single instance. See also section 6.
  - Sources: [specification §7](specification-v1.md#7-choices-made-autonomously), [ADR 0010](adr/0010-photo-storage.md), [ADR 0043](adr/0043-hosted-demo.md).
  - Decision:

- [ ] **App identifiers** — Confirm the name Uzu, `com.victorsauter.uzu` and the `uzu://` scheme before the first upload to a store?
  - Context: decided by the project owner (ADR 0041) but frozen at the first upload to a store (ADR 0039); changing afterwards is no longer simple (deduced).
  - Sources: [specification §7](specification-v1.md#7-choices-made-autonomously), [ADR 0041](adr/0041-app-name-uzu.md), [ADR 0039](adr/0039-eas-build-profiles.md).
  - Decision:

- [ ] **Form of the dog invitation** — Validate the link `uzu://invitation/{token}`, the token kept hashed, and the invitation remaining valid after its author leaves?
  - Context: the invitation itself is a decision of the project owner; the form of the link, the hashing and the survival after the author are choices of the agent.
  - Sources: [specification §7](specification-v1.md#7-choices-made-autonomously), [ADR 0042](adr/0042-dog-linked-to-several-humans.md).
  - Decision: partly settled (owner, 23/12/2026): an invitation does not remain valid after its author leaves. It is revoked as soon as the author is no longer linked to the dog, whatever the reason ([ADR 0074](adr/0074-invitations-revoked-when-the-link-to-the-dog-ends.md)). Still open: the form of the link and the token kept hashed.

- [ ] **Departure of an owner** — Do their registrations already made for the dog stay (current choice), or are they cancelled?
  - Context: avoids silently cancelling what a human organized; marked "to be confirmed". ADR 0042 says "to be revisited if it surprises in use".
  - Sources: [specification §7](specification-v1.md#7-choices-made-autonomously), [ADR 0042](adr/0042-dog-linked-to-several-humans.md).
  - Decision:

- [ ] **`myDogsRegistrations` list on the walk page** — Keep a list next to `myRegistrations` rather than changing the meaning of the latter?
  - Context: makes it possible to display "Déjà inscrit par {prénom}"; choice of the API agent.
  - Source: [specification §7](specification-v1.md#7-choices-made-autonomously).
  - Decision:

- [ ] **Walk at one year at most** — Keep the rule "a walk starts one year at most after its creation or modification"?
  - Context: rule added by the review, "to be confirmed by the project owner".
  - Sources: [specification §4.2](specification-v1.md), [review](review-v1.md).
  - Decision:

- [ ] **Additions made without an explicit request, removable (6)** — Keep them all (review recommendation) or remove some?
  - Context: (1) suspension also cancels the account's registrations for other people's walks; (2) walk start at one year at most; (3) the meeting pin must be placed deliberately even when the position is known; (4) a member's departure cancels their registrations without notifying the organizer; (5) mobile dependencies added: `expo-dev-client`, `expo-system-ui`; (6) provisional notification icon (white paw).
  - Source: [review](review-v1.md) (Corrections, Additions made without an explicit request).
  - Decision:

---

## 🔵 4. V1 scope exclusions and V2 candidates

Nothing is abandoned: each subject is placed in a later stage. Common question: **does it stay out** at the planned date, or should it come in earlier?

- [ ] **Post-walk mini-evaluation and community badges (V1.1)** — Stay in V1.1?
  - Context: requires volume and a minimum threshold of answers to preserve anonymity; v0.2 placed them in both MVP and V1.1, settled as V1.1.
  - Source: [scope](scope-v1.md).
  - Decision:

- [ ] **Favorites and affinities between dogs (V1.1)** — Stay in V1.1?
  - Context: useful only once people have already met.
  - Source: [scope](scope-v1.md).
  - Decision:

- [ ] **Pro lot 2: payment, catalog, calendar, dashboard** — Stay after V1, with payment outside the app?
  - Context: payment provider, refunds, cancellations and commission not defined; catalog, calendar and booking are "a product in itself"; the dashboard depends on payment. Moves before V1.1 if the educators require it (see section 1).
  - Source: [scope](scope-v1.md).
  - Decision:

- [ ] **Educator certification and educator badges (later)** — Stay out?
  - Context: verification process not defined.
  - Source: [scope](scope-v1.md).
  - Decision: yes later, because a lot of things to define

- [ ] **Tooled moderation** — Stay manual (graduated restrictions, in-app appeal outside V1)?
  - Context: manageable by hand at the scale of a pilot area; "when volume requires it". To link with the "administration without a screen" point of section 1 (closed: the screens exist; graduated restrictions and in-app appeal stay open).
  - Source: [scope](scope-v1.md).
  - Decision:

- [x] **Support for dogs in difficulty, assistance AI (later)** — Stay out?
  - Context: assumes certified educators and an incident history.
  - Source: [scope](scope-v1.md).
  - Decision: stylish that, what AI tech would you suggest for that?

- [ ] **Health, pet sitting, boarding, sports activities (later)** — Stay out?
  - Context: outside the initial promise.
  - Source: [scope](scope-v1.md).
  - Decision: To integrate at the start, so that people grasp the app's potential right away

- [x] **Equine app** — Still set aside until the canine V1 reaches its success criterion?
  - Context: stable comparison tool, other users and journeys; no shared package as long as there is only one product. Idea to keep: distinguish what is declared by the stable from what is confirmed by customers.
  - Source: [scope](scope-v1.md).
  - Decision: out of scope. Will be in a separate app.

- [ ] **`Trusted` and `Educator` roles on a dog (phase 2)** — Which rights, who assigns them, which display, which effect on registration and the cap?
  - Context: planned but not accepted by the API; open question of ADR 0042.
  - Source: [ADR 0042](adr/0042-dog-linked-to-several-humans.md#open-questions), [specification §4.1](specification-v1.md).
  - Decision:

- [x] **Removing another owner from a dog** — Allow it, and with which protection against an abusive removal?
  - Context: today only an owner can remove themselves; cases mentioned: separation, invitation sent to the wrong person.
  - Source: [ADR 0042](adr/0042-dog-linked-to-several-humans.md#open-questions).
  - Decision: have a main owner. will always be the first one who created the dog. then the other co-owners

- [x] **Cap on pending invitations per dog** — None for now; add one only if abuse appears?
  - Context: the rate limiting of ADR 0031 already applies.
  - Source: [ADR 0042](adr/0042-dog-linked-to-several-humans.md#open-questions).
  - Decision: Max 10

- [x] **No real time** — Confirm that other people's changes appear only on returning to the screen, by pulling to refresh, or every 15 s in the thread?
  - Context: "planned behavior in V1"; push notifications without real time.
  - Sources: [plan](plan.md), [ADR 0008](adr/0008-notifications-without-real-time.md).
  - Decision: how so? or no auto-refresh?

- [x] **Administration screen and link of the report notification** — Outside V1, to be built later?
  - Context: in V1 the `report_created` notification had no link; ADR 0036 said an administration screen could later give it one.
  - Source: [ADR 0036](adr/0036-suspension-and-reports.md).
  - Decision: built in V2 ([ADR 0049](adr/0049-content-reports-and-moderation.md)): the notification opens the report in « Signalements » (first titled « Modération »).

- [x] **Updates without going through the stores (`expo-updates`)** — Add them later?
  - Context: not installed; the EAS channel is ready for later. The scope reminds that Expo makes it possible to fix application code without going back through store validation (deduced: to decide before publication).
  - Sources: [mobile README](../mobile/README.md), [scope](scope-v1.md).
  - Decision: how does it work? is it allowed by the stores?

---

## 🔧 5. Technical work remaining

Short: what remains after the V1 was developed and the review corrections. Some points contain a product decision.

### Walks tab (panel and list)

- [x] **Test of the two views with users, then final rule** — When to do the test, with whom, and keep a single view or both?
  - Context: task 9, "outside code", not done. Three instructions are written (find the nearest walk, show the walks of the week, open a walk and say how many dogs are registered), with people not at ease with a phone. The result is written in a new ADR (a single view, or both with their default view). The choice stays open until the test has taken place.
  - Sources: [Walks plan](plan-walks-panel.md), [ADR 0028](adr/0028-walks-map-and-sliding-panel.md).
  - Decision: we should ask for the choice at the first use of the app or at registration

- [ ] **Open questions of the Walks tab** — Which leads to keep?
  - Context: (1) panel position on opening with no nearby walk (lead: low); (2) way to refresh (lead: automatic on returning to the tab, plus a discreet button); (3) choosing the view from the tab itself (lead: later); (4) default view depending on the device (to decide after the test).
  - Source: [Walks plan](plan-walks-panel.md) (Open questions).
  - Decision:

- [ ] **Android, screen reader, small screen** — Plan these checks?
  - Context: task 7 (Android: emulator and real device, panel gestures, Google map) not done; task 8 (screen reader) partial, labels set but never listened to; task 6 (small screen, enlarged text) partial, an acceptance test found truncated texts at a very large font.
  - Sources: [Walks plan](plan-walks-panel.md), [ADR 0029](adr/0029-anchored-menus-and-native-finish.md).
  - Decision:

- [ ] **Cleanup of the Walks tab** — Tests, mobile README, deletion of the prototype branch, removal of the view not kept (task 10)?
  - Source: [Walks plan](plan-walks-panel.md).
  - Decision:

### Never tried, and known defects

- [ ] **Tests on a real device** — Who does them, with which accounts?
  - Context: never tried for lack of accounts or a device: Apple and Google login, receiving a notification, camera, the app on a physical device, automatic creation of the next walk of a series over time. Depends on the accounts of section 1.
  - Sources: [plan](plan.md), [review](review-v1.md), [deployment](deployment.md) (section 6).
  - Decision:

- [ ] **Block: the page shows the places taken** — Hide them or accept that the blocked person sees free places on a walk that answers "full"?
  - Context: known defect not fixed; the registration response is indistinguishable (ADR 0037) but the page is not.
  - Sources: [review](review-v1.md) (What remains open), [ADR 0037](adr/0037-frozen-organizations-indistinguishable-block.md).
  - Decision:

- [ ] **Known defects not fixed** — Fix them before the pilot or accept them?
  - Context: `HEAD /photos/…` answers 401 (REC-5, not handled); simultaneous account deletion and registration from the same account may answer 500 (very unlikely, no effect on data); Android at 200% font: "+" icons and map overflow; a second tap can act on the new screen (ADR 0040); ten empty anonymous Docker volumes to delete by hand.
  - Source: [review](review-v1.md) (What remains open after corrections).
  - Decision:

- [ ] **Minor findings of the review** — Which ones remain to be handled?
  - Context: the review lists about thirty (API and mobile) to fix "when passing by"; lots 2 to 3e fixed some of them (deduced: no line-by-line tracking exists in the documents).
  - Source: [review](review-v1.md) (Minor findings, Corrections).
  - Decision:

- [ ] **Checks never done** — Plan them?
  - Context: deep links on a development version (the `uzu://` scheme does not exist in Expo Go); Expo's behavior with a malformed device token in a batch; execution plans of geographic searches on a large volume.
  - Source: [review](review-v1.md) (What could not be verified).
  - Decision:

---

## 🏗️ 6. Infrastructure and going online: open choices

- [ ] **Production host** — Which host?
  - Context: not chosen. Constraints: small instance, PostgreSQL with PostGIS, persistent volume for photos, a single instance, data in the European Union. Guide recommendation: option A, Hetzner Cloud server with Docker Compose (about 12 to 15 € per month, system and backups the project owner's responsibility). Prices date from 18 and 19/11/2026 and must be reread when ordering; those of Render and Azure could not be read.
  - Options: A Hetzner (recommended); B Railway (nothing to administer, a single European region, Amsterdam); C Render (Frankfurt, prices not verified); D Fly.io (about $45 with a managed database); E Scaleway (if France is required); F Azure (the heaviest). Scalingo ruled out (temporary disk).
  - Sources: [deployment §7](deployment.md), [review](review-v1.md), [plan](plan.md).
  - Decision:

- [ ] **Public domain name of the API** — Which name? (deduced)
  - Context: the checklist requires `AllowedHosts` equal to the public name, valid TLS and the API address in the mobile app; no name is cited in the documents read. Since 23/12/2026 the API refuses to start in Production without `AllowedHosts`, so the name is needed before the first start.
  - Sources: [deployment](deployment.md) (section 6), [mobile README](../mobile/README.md).
  - Decision:

- [ ] **Backups and restoration** — Which storage outside the server for the daily copies of the database and photos?
  - Context: the checklist asks for backups copied outside the server and a **tried** restoration; the guide does not designate a storage.
  - Source: [deployment](deployment.md) (sections 4 and 6).
  - Decision:

- [ ] **Monitoring and recovery plan** — Which probe service (UptimeRobot, Better Stack, Healthchecks.io…) and which plan if the API goes down on a weekend evening?
  - Context: probe on `/api/v1/health` with an alert that gets through; written recovery plan, measured restoration time. The guide says to choose the service on their official sites.
  - Source: [deployment](deployment.md) (sections 5 and 6).
  - Decision:

- [ ] **Checklist before opening to testers (API side)** — Go through all of it before the first tester?
  - Context: 15 boxes including `Production` without test login, signing key specific to the deployment (copy in the password manager), `AllowedHosts`, TLS and HSTS, `Proxy__Enabled`, real notification received, real Apple and Google logins, `Admin__Emails`, photo that survives a restart, firewall. Since 23/12/2026 the API itself refuses to start in Production when `AllowedHosts` is missing or accepts any host, or when `Proxy__Enabled` is not set; that their values are right still has to be checked by hand.
  - Source: [deployment §6](deployment.md).
  - Decision:

- [ ] **Hosted demo: keep, close, or replace** — How long to keep it, and what to do about its limits?
  - Context: online since 22/11/2026 (Render, and Supabase, whose scheduled job keeps it awake), open to anyone who knows the address, fictional data only, `Admin:Emails` to keep empty; the iPhone build with a free Apple ID stops opening after 7 days (reinstall from the Mac). The guide explains how to stop everything.
  - Sources: [hosted demo](hosted-demo.md), [ADR 0043](adr/0043-hosted-demo.md), [mobile README](../mobile/README.md).
  - Decision:

- [ ] **Hosted demo: points left "unverified"** — Verify them online and fix the guide?
  - Context: whether the ping is enough to avoid pausing the Supabase database; network and `X-Forwarded-For` of Render's proxy (hence `Proxy__*` not set, shared rate limit); whether Render asks for a bank card; `Trust Server Certificate=true` and `geography` with PostGIS in the `extensions` schema; exact names of the buttons; Supabase Storage only tried through local MinIO.
  - Sources: [hosted demo §7](hosted-demo.md), [ADR 0043](adr/0043-hosted-demo.md).
  - Decision:

---

## 🧪 7. V2 implementation: points to validate

Behaviours and gaps found while building and reviewing V2, checked against the code on 2026-12-02. Each is a known limit or a choice made during implementation, not yet confirmed by the product.

- [ ] **Moderation reason not stored.** `POST /admin/reports/{id}/remove-content` (`AdminEndpoints.RemoveContent`) sends the reason to the author in the `content_removed` notification only; no column keeps it, so it cannot be shown again later. Store it?
  - Decision:
- [ ] **Cancelling an expired or completed care request answers 403.** `POST /care-requests/{id}/cancel` (`CareRequestEndpoints.CancelCareRequest`) returns 403 `care.forbidden` for an `Expired` or `Completed` request (an already `Cancelled` one answers 200). A 409 `care.not_open` might be more fitting.
  - Decision:
- [x] **Friend request to a member who blocked the sender.** `POST /friend-requests` creates the request already ignored: it counts in the sender's cap of 30 pending requests (`friend.pending_limit`) but `GET /friend-requests?direction=Sent` leaves it out (hidden person), so the sender cannot cancel it to free the slot.
  - Context: no longer true since 23/12/2026. The sent list keeps the requests to people who blocked the sender, who can cancel them; it still leaves out the people the sender blocked. Recorded in [ADR 0072](adr/0072-invitations-revoked-on-removal-and-block-report-exception.md).
  - Decision: settled (owner, 23/12/2026): ADR 0072 is accepted.
- [ ] **Approximate radius follows the grid setting.** `GET /places` recomputes `radiusMeters` from the current `HomeArea:CellSizeKm` (`PlaceQueries`, `grid.Snap(...).RadiusMeters`) while stored centers stay those of the old grid (ADR 0047): after a change of the setting, the radius no longer matches the cells already stored.
  - Decision:
- [ ] **A former creator keeps receiving the notifications of a care request.** `CareJob` (`care_starting`, `care_completed`) and the cancellation notifications address `CareRequest.CreatedById` even after the creator left the dog (spec §4.11, rule A) and lost the right to manage the request.
  - Decision:
- [ ] **`isParty` relies on the creator alone.** In the care request views (`CareRequestViews`, `reviewDeadline`) and for care reviews (`CareReviewEndpoints.Parties.IsParty`), a party is the creator or the carer; a co-owner of the dogs is not one and cannot write or see the review deadline. Intended?
  - Decision:
- [ ] **The kind of care is not shown on reviews.** `CareReviewResponse` (`GET /users/{id}/reviews`, the profile) has no `kind` field: a review of a walk and one of an overnight care look the same.
  - Decision:
- [ ] **Walk rows in the inbox lack the date and the participants.** `ConversationSummaryResponse` of a walk conversation carries the title and avatars only (`GET /conversations`): two walks with the same title cannot be told apart.
  - Decision:
- [x] **`GET /search` has no dedicated rate-limiting policy.** It is not in `RateLimiting.SensitiveEndpoints` and has no policy of its own (spec §4.17); the general limits covered writes only, so no limit applied to it.
  - Decision: settled (security review, 23/12/2026): search has its own limit, `RateLimiting:Search`, 180 requests per minute per user, on top of a new limit on all the reads of a signed-in user, `RateLimiting:Reads`, 600 per minute.
- [ ] **Suspended accounts on the public profile.** `GET /users/{id}` still answers for a suspended account (its `carerProfile` is null), while search, places and friend lists exclude suspended accounts.
  - Decision:
- [ ] **Never run or verified.** Android (builds, rendering, reverse geocoding); real push notifications (Expo, on a device); Apple and Google sign-in on a real device.
  - Decision:

---

## 🎨 8. UI charter: points to settle

Points the UI charter of 04/12/2026 leaves open ([charter](design/charter.md), [ADR 0066](adr/0066-ui-charter.md), [UI charter plan](plan-ui-charter.md)). Each blocks the matching step of the migration, not the rest.

- [x] **Removal of the profile cover photo** — The owner decided that the profile header has no cover photo any more. What happens to the cover photos already uploaded (erased, kept unused, erased after a delay), and do `PUT /me/cover`, `DELETE /me/cover` and `coverUrl` disappear from the API?
  - Context: the cover is a feature of the app today (`User.coverPhotoFileName`, `coverUrl` in `MeResponse` and `PublicUserResponse`, `ProfileHeader.tsx`). The charter draws the profile without it; the removal needs its line in the specification before any code.
  - Sources: [V2 specification](specification-v2.md) (data model and profile endpoints), [charter §6.4](design/charter.md), [UI charter plan](plan-ui-charter.md) (owner decisions).
  - Decision: settled (owner, 04/12/2026): the cover is removed from the API (fields, `PUT` and `DELETE /me/cover`, columns) and the files already uploaded are erased when the new version starts; specified in [V2 §4.1](specification-v2.md), lands with step D4.

- [x] **Display typeface, body text and mascot of the charter** — Which typeface, body text size and mascot rules does the charter use?
  - Context: the owner confirmed on 04/12/2026 Bricolage Grotesque shipped with the app (SIL Open Font License; a new dependency and a font loaded before the first screen), body text 16 / 22, and the mascot with five expressions that never scolds; the charter marks them « Decided ».
  - Sources: [charter §3.2 and §4.21](design/charter.md), [ADR 0066](adr/0066-ui-charter.md), [UI charter plan](plan-ui-charter.md) (phase 0, questions 2, 5 and 6).
  - Decision: settled (owner, 04/12/2026): Bricolage Grotesque, the mascot with five expressions and body text 16 / 22 are confirmed (ADR 0066).

- [ ] **Product ideas seen in the mock-ups** — Specify, or leave out: the « Ta prochaine balade » block at the top of the inbox; the feed greeting with a count (« Deux nouvelles à renifler aujourd'hui. »); the weekly walk rhythm; « one year ago » memories; a weekly recap card?
  - Context: drawn in the mock-ups of the review, absent from the specification; set aside by default, except the feed greeting, which the owner said he wants (04/12/2026) and which still has to be specified. Each needs a line in the specification before any code (data, rules, what the count counts).
  - Sources: [charter §6 and §13](design/charter.md), [UI charter plan](plan-ui-charter.md) (phase 0, question 4).
  - Decision: partly settled (owner, 04/12/2026): the feed greeting is specified (V2 §4.8): the last visit is kept on the account, the count covers the `Souvenir` and `NewWalk` cards new since then. Still open: the other four ideas.

- [x] **How to build the tab bar on iOS** — One app-drawn bar on both platforms (glass material on iOS, as `CentreTabBar` does today, without the system's minimise on scroll), or the native tabs on iOS and the app-drawn bar on Android (two implementations to keep in step)?
  - Context: the owner decided one shape on both platforms (capsule with four tabs, round « + » at its right); the native tabs on Android give the Material bar with no slot for a create button, so Android is app-drawn either way. To try in code in phase 6 and record in an ADR.
  - Sources: [UI charter plan](plan-ui-charter.md) (cross-platform principle, phase 6), [ADR 0058](adr/0058-tab-bar-with-central-create-button.md), [ADR 0066](adr/0066-ui-charter.md).
  - Decision: settled (owner, 04/12/2026): one bar drawn by the app on both platforms, no native tabs ([ADR 0068](adr/0068-one-app-drawn-tab-bar.md)).

---

## 💡 9. Ideas noted for later

Notes of the project owner. The [V2 scope](scope-v2.md) ("Out of V2") postpones the first three to after V2.

- [ ] **View for foldable phones** — Plan a view for the iPhone Duo and the Samsung Fold?
  - Decision:

- [ ] **PC view** — Plan one? Useful for the administration and for the management of organizations.
  - Decision:

- [ ] **Tablet view** — Plan one if it takes little effort, otherwise rely on the PC web version?
  - Decision:

- [ ] **Keeping people in the app** — How to keep people once they are used to walking together, when nothing prevents them from moving to WhatsApp once they know each other?
  - Context: to brainstorm. Idea noted: a section that gathers all the discussions and looks like a chat app, so that Uzu becomes a discussion channel. The Discussions inbox of V2 goes in that direction ([V2 scope](scope-v2.md), "Bootstrapping", point 5).
  - Decision:

---

## Outside this document

- The detail of code, tests and commits: see [`plan.md`](plan.md) and [`review-v1.md`](review-v1.md).
- ADRs already "Accepted" without a delegation note: no action expected.
- Decisions already taken by the project owner and applied (the name Uzu, pilot area, Apple or Google login only, payment outside the app in V1, organizations approved by hand, suspension "freeze, cancel, let go", indistinguishable block, organization frozen without cancellation): see [`scope-v1.md`](scope-v1.md) and the review.
- The step-by-step procedure for accounts and builds: [mobile README](../mobile/README.md), [deployment](deployment.md), [hosted demo](hosted-demo.md).
- The `DogoMeet` repository: kept as is, separate.
- The working copies of `.claude/worktrees/`: ignored.
