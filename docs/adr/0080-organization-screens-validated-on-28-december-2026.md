# ADR 0080 — Screens of the organizations validated on 28 December 2026, and what they change in the charter

- **Status:** Accepted
- **Date:** 28/12/2026
- **Note:** the project owner validated the mock-ups of the change requests and of the administration of organizations on 28/12/2026, without remark, after choosing between the options drawn. Tracked under DEV-226. Nothing is built by this decision.
- **Refines:** [ADR 0066](0066-ui-charter.md) (new rules for the banner, the fact grid, the list row, the action bar and the badges), [ADR 0049](0049-content-reports-and-moderation.md) (the list of reports is reached from a section « Administration » and titled « Signalements ») and [ADR 0078](0078-name-and-kind-of-an-approved-organization.md) (where the administration is reached, where the owner asks for a change, what the lists show).

## Context

ADR 0078 decided that the name and the kind of an approved organization change through an accepted request, and that organizations are administered in the app. It left the screens to mock-ups. Drawing them showed that the components of the charter do not cover everything: a page has to explain a refusal, its reason and what to do next in one place; an administrator has to compare two values; the button of today's banners nearly vanishes on a coloured background. The charter changes only through an ADR.

## Decision

**Choices between the options drawn**

1. **Entry of the administration:** a section « Administration » on the Profile tab, for administrators only, with two rows, « Signalements » and « Organisations », each with its count. The list of reports is titled « Signalements » instead of « Modération ».
2. **Where the owner asks for a change:** in « Modifier l'organisation », a button « Demander un changement » under the locked name and type. The request opens over the form. What was typed and not saved is still there on return, and « Enregistrer » still saves it.
3. **The notification of a refusal contains the reason**, for a change, for an organization and for a withdrawn approval. The reason also stays on the page.

**Rules of the charter**

4. **Button of a banner:** `surface` fill, `primary` label, 1.5 outline in the text colour of the banner. It applies to every banner of the app that has a button. The present `primarySoft` fill reaches 1.05:1 on `dangerSoft` in light and 1.01:1 in dark, and `surface` alone about 1.25:1; the outline reaches at least 5:1.
5. **Banner in several paragraphs**, 8 apart, under one title.
6. **Fact grid:** a cell can be highlighted in sand, for a requested value that waits for an answer.
7. **List row:** a title may take two lines, in the administrator's lists of organizations. A row of an earlier request (value, date, reason, badge) is not pressable.
8. **Action bar:** the main button can be soft red, for « Retirer la validation ».
9. **Badges:** « Validation retirée », « Changement demandé », « Renvoyée après un refus ».
10. **« Ce qui manque sur la page »:** on an organization to decide on, one line names what is absent.
11. **The situation of an organization is explained in one place**, the banner under its name, with what its owner can do about it.

**Behaviour**

12. **A refusal is sent from its own screen without a second confirmation.** Only the withdrawal of an approval asks again. « Valider » and « Accepter » act at once and answer with a toast.
13. **Lists of the administrator:** « À traiter » shows the oldest first; the other filters show the most recent first. « Refusées » also holds the organizations whose approval was withdrawn. « Toutes » is ordered by the last thing that happened to each organization, and each row shows that date. Whether the answer to a change request is such an event was not asked. Decided on 29/12/2026 by delegation: it is not (V2 §4.14, "Still to settle"), to confirm with the owner.
14. **« Valider » is an accepted label** for the button that validates an organization, although the charter gives the word as an example of a vague label: it names the act and the state that follows, « Validée ». This point is deduced from the validated drawings, which use the word; the owner was not asked about it separately.

## Consequences

- Sections 4.1, 4.5, 4.8, 4.15 to 4.17, 4.24 (new), 5.4, 6.4, 6.7 and 6.8 (new), 8, 12 and 13 of the [UI charter](../design/charter.md) carry the rules. The images are in `docs/design/mockups/` (`org-admin-*`, `org-owner-*`), their generators in `docs/design/mockups/src/organisation-changes/`.
- The [V2 specification](../specification-v2.md), §4.14 and §4.15, carries the behaviour, the French texts of the notifications and what the lists need from the API. The API planned by ADR 0078 did not provide the order of « Toutes », nor the dates it shows.
- **Point 4 changes screens that exist today:** every banner with a button (« Réessayer », « Ouvrir les réglages »…). They are to be looked at again when `Banner.tsx` changes, in light and dark, and the pairs get their test in `theme.test.ts`.
- The reason of a refusal can be read on a locked phone, by whoever holds it. The two screens of a refusal (A6) tell the administrator that the reason is sent in a notification. The screen of a withdrawal (A7) does not: it says that the owner receives the reason and is the only one to read it. It is recorded here as drawn.
- ADR 0078 stays « Proposed »: its data model and most of its defaults still wait for the owner. One default is now confirmed, since the validated notes say it: a refused change stays shown to the owner until they send another request, or for 30 days.
- Some texts and states were not drawn. They are listed in the specification, §4.14, "Still to settle", and are not to be invented when the screens are built.

## Rejected alternatives

- **A1-B: keep one row « Modération » in « Réglages »**, with both counts, opening a screen with a switch between reports and organizations. It mixes two counts in one line and puts two levels of filters on one screen; with the section, one touch leads to the right list.
- **O1-A: an entry « Changer le nom ou le type » in the « … » menu.** The owner looks for the name in the edit form, finds it locked there, and would be sent back to a menu. With the button in the form, the lock and the way around it are read together, and the menu stays short.
- **O4-B: a notification of refusal without the reason**, which only says to open the page. It protects the text on a locked phone, but it hides what the owner needs, and « Contenu retiré » already sends its reason.
- **Save the form before asking for a change.** It would force the owner to publish edits that are not finished, or to lose them.
- **A `surface` fill without an outline for the button of a banner.** About 1.25:1 against the banner: hardly better than today.
- **A second confirmation for every refusal.** The reason that has to be written already is one.
