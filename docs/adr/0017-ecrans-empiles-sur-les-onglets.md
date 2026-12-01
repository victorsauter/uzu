# ADR 0017 — Screens stacked above the tabs

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** decided by the mobile agent M2, by delegation; to be confirmed.
- **Refined by:** [ADR 0041](0041-nom-de-l-application-uzu.md): the link scheme is `uzu://`.

## Context

The profile, the dogs and the public profiles need screens that are not tabs: profile editing, a dog's page, the dog form, another member's profile. ADR 0012 provides only three tabs in `(app)`. With JavaScript tabs, any file added to `(app)` would become a tab, to be hidden one by one.

## Decision

`(app)` becomes a stack (`Stack`) that contains the `(tabs)` group (the three tabs, without header) and the screens pushed on top (`edit-profile`, `users/[id]`, `dogs/new`, `dogs/[id]`, `dogs/[id]/edit`). The addresses do not change: a group in parentheses does not appear in the URL (`/`, `/profile`, `dogs/{id}` for `dogo://dogs/{id}`). Profile editing opens as a modal. The automatic opening of this modal for a new member lives in the layout of `(app)`.

## Consequences

- A detail screen is created by adding a file under `(app)/`, never in `(tabs)/`.
- Pushed screens have the header and the back button of the stack; the tabs keep their bar.
- The deep links from notifications (batch 3) to a walk follow the same model.

## Rejected alternatives

- **Hide each detail screen in the tabs** (`href: null`): one line of configuration per screen, and the back button does not exist.
- **One `Stack` per tab**: closer to iOS, but multiplies the layouts for about ten screens.
