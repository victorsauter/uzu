# Uzu documentation

Uzu is a mobile application for finding and organizing walks between dogs, knowing in advance which dogs will be there. The repository, the code and the namespaces are called Uzu (ADR 0045); a few infrastructure values keep `dogo` (database, Docker containers, configuration variables, tokens).

| Document | Contents |
| --- | --- |
| [V1 scope](scope-v1.md) | What V1 does, what is left out, the product decisions |
| [V1 technical specification](specification-v1.md) | Data model, business rules, API endpoints; version 0.3, up to date with the decisions of the review (ADRs 0031 to 0037) and with dogs linked to several humans (ADR 0042) |
| [V2 specification](specification-v2.md) | V2 data model, business rules and endpoints (profiles and friends, souvenirs and feed, care, discussions, unified map, moderation); version 0.1, complements the V1 specification |
| [V2 scope](scope-v2.md) | What V2 does, what is left out, the product decisions, the differences from V1; version 0.3, the first published version of the app |
| [V2 plan](plan-v2.md) | The 37 tasks of V2 (numbers 32 to 68), their difficulty and their split into waves, aligned with the V2 specification; version 0.3 |
| [Development plan](plan.md) | The 31 tasks, their difficulty and their split into waves; V1 is developed, what remains is listed at the end of the document |
| [Plan: Walks tab views](plan-walks-panel.md) | Two views to choose from, sliding panel by default and list; written before V2, which turned the tab into the map of everything (ADR 0054) |
| [Deployment guide](deployment.md) | Putting the API online: image, migrations, backups, hosts; the production host has not been chosen |
| [Hosted demo](hosted-demo.md) | Putting the demonstration API online for free (Render and Supabase, kept awake by a Supabase scheduled job) to show it from an iPhone with the Mac switched off; step-by-step guide |
| [Before production](before-production.md) | Everything that exists only for development or for the hosted demo and must be removed, disabled or reconsidered before publication |
| [V1 review](review-v1.md) | Findings of the general review of the code and the documentation, and the follow-up |
| [UI charter](design/charter.md) | The reference for every screen and component of the mobile app: foundations, components, screen templates, patterns, motion and haptics, voice, iOS and Android rules, mock-ups (ADR 0066); the app was moved to it on 4 and 5 December 2026, section 13 lists what is not done or not verified |
| [Plan: UI charter](plan-ui-charter.md) | The UI/UX review of 04/12/2026, the owner's decisions and the migration to the charter in phases (tokens, primitives, templates, screens, moments, navigation layer); done, except the boxes left unticked |
| [Plan: UI migration](plan-ui-migration.md) | The same migration split into pull requests, in order, with what each one changes and how it is checked; done |
| [UI migration report](design/ui-migration-report.md) | What was checked in each phase of the migration, what was not, the deviations from the charter and the known defects |
| [Performance plan](plan-performance.md) | Measurements of 03/12/2026 and the work to make the app feel immediate (cache on the device, photos, API); merged into `main`, the plan says what is left |
| [Open questions](open-questions.md) | Points still to settle, with their context and the sources to read |
| [Architecture decisions](adr/README.md) | One file per technical decision, with its context and its alternatives |

## Keeping the documentation up to date

- A product decision changes: update the scope, and the plan if a lot is affected.
- A technical decision is made or revised: add an ADR, without rewriting the old ones.
- A task is finished: update the Status section of the plan.
