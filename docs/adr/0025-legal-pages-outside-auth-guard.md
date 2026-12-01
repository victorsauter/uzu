# ADR 0025 — Legal pages outside the authentication guard

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** decided by the mobile agent M5, by delegation; to be confirmed.

## Context

The terms of use and the privacy policy must open from the sign-in screen ("En continuant, tu acceptes…", "By continuing, you accept…", person not signed in) and from the profile settings (person signed in). ADR 0012 splits the app into two groups protected by `Stack.Protected`: `(auth)` for signed-out people, `(app)` for signed-in people. A screen placed in one is not reachable from the other.

## Decision

The two texts live in a third group `(legal)` at the root, declared in the root layout **without a guard**, with its own stack and header (`/terms`, `/privacy`). Each screen only displays text from the text module (`strings/legal.ts`); the banner "Version provisoire — à faire valider avant la publication" ("Provisional version — to be validated before publication") is in the `LegalDocument` component, so it cannot be forgotten on either of the two.

## Consequences

- The back button returns to the screen the person came from (sign-in or profile): the root stack pushes `(legal)` above `(app)` or `(auth)`.
- The texts are versioned in the code; their legal validation is still to be done before publication, and the `[…]` passages (publisher, address, contact) are deliberately left blank.
- A new public text (legal notice, for example) is added to this group.

## Rejected alternatives

- **Two copies of the screens, one in `(auth)` and one in `(app)`.** Duplicates routes and deep links for the same content.
- **Open an external web page.** Requires a website before publication and takes the person out of the app; the texts are still provisional.
