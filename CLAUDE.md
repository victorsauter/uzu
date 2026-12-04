# Uzu — Instructions for agents

Uzu is a mobile app for finding and organising walks between dogs. The repository, the code and the namespaces are called `Uzu` (ADR 0045); only a few infrastructure values that are already deployed keep `dogo` (database, Docker containers, configuration variables, tokens: see ADR 0045). App identifiers: `com.victorsauter.uzu`, link scheme `uzu://`. This repository contains the API (`api/`), the mobile app (`mobile/`) and the documentation (`docs/`).

## Read before coding

1. `docs/specification-v1.md` and `docs/specification-v2.md`: data model, rules, endpoints. V2 complements V1. They are the contract; do not depart from them without flagging it.
2. `docs/plan.md` (V1, done) and `docs/plan-v2.md`: the task you are doing and where it fits.
3. `docs/adr/`: the technical decisions already made.
4. The `README.md` of the folder you work in (`api/` or `mobile/`), if there is one: local commands and conventions.
5. For any work on the mobile UI: `docs/design/charter.md`, and follow the `uzu-ui` skill (`.claude/skills/uzu-ui/SKILL.md`).

## Rules

- **Language.** Everything that is committed is in English: code, identifiers, file names, comments, log messages, documentation, commit messages, pull request titles and descriptions. Only text shown to app users is in French.
- **Scope.** Do only the tasks you were asked to do. What is not in the specification is not coded; note it in your report.
- **Folders.** An API agent does not modify `mobile/`, and the reverse. Do not modify `docs/scope-v1.md`, `docs/plan.md`, `docs/scope-v2.md` or `docs/plan-v2.md`.
- **Secrets.** No secret, key or token in the repository. Sensitive configuration values go through environment variables, with an example file.
- **Dependencies.** Stable, recent versions. Check the official documentation instead of relying on memory, especially for Expo and .NET 10.
- **Tests.** Every business rule of the specification has at least one test. A change without a test for what it adds is not finished.
- **Decisions.** A structural technical decision is written in a new ADR (`docs/adr/`, template `0000-template.md`), with the matching line in the index.
- **UI.** Screens and components follow the UI charter (`docs/design/charter.md`). A deviation is flagged in the report; a change of rule needs an ADR.
- **Commits.** Messages in English, in the Conventional Commits format `type: summary` (`feat`, `fix`, `docs`, `test`, `chore`). Do not push and do not open a pull request: the orchestrator does it.

## Done means

- `api/`: `dotnet build` with no new warning, `dotnet test` green, `api/openapi.json` regenerated and committed.
- `mobile/`: type check, lint and tests green; the API client regenerated if `api/openapi.json` changed.
- The folder's `README.md` describes how to run and test what you added.
- Your report lists what is done, what is not, what you could not verify, and every difference from the specification.

## Do not

- Touch the `DogoMeet` repository, or use it as a model for the code structure.
- Create accounts, deploy, run paid builds or send real notifications.
- Stop or modify Docker containers that do not carry the project name `dogo`.
