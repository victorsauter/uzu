# ADR 0077 — Screen rules decided on 23 December 2026

- **Status:** Accepted
- **Date:** 23/12/2026
- **Note:** decided by the project owner in chat on 23/12/2026, recorded on Linear DEV-185; applied under DEV-226.

## Context

The consistency review of December 2026 found the same thing done in two ways on different screens. Accepting a friend request opened the conversation from the Discussions tab, but only showed a toast in « Mes amis » and on a profile. « Modifier » was a docked button on the page of a dog and a menu entry on a walk, an organisation and a souvenir. A duration was a list in the walk form and a stepper in the care request form. A refused action was a banner at the top of most pages and a red line in the content on others, among them the friend button of a profile and the actions of a moderation report, the two places put to the owner. My own public profile spoke about me by my name. Each point needed one answer from the owner.

## Decision

1. **A refused action outside a form is a banner at the top of the page**, and the page scrolls back to it. This includes an action started from a button placed in the page (the friend button of a profile, the actions of a moderation report), not only from a menu, a row or an alert. A form keeps its own rule (ADR 0073).
2. **Editing lives in the « … » menu of a detail page**, first in the menu and named after its object (« Modifier le chien », « Modifier la balade »). It is not a docked button.
3. **There is one control for a duration**: a field that opens a list of the possible values (`DurationField`). No stepper for a duration.
4. **My own profile speaks in the first person**: « Mes chiens », « Mes amis », also when I look at it as the others see it.
5. **Accepting a friend request never moves the person.** Every screen that offers it shows the toast « Demande d'ami acceptée » with the action « Écrire », which opens the conversation. A request shows the name, the message and the buttons, without a caption.

## Consequences

- Sections 4.10, 4.15, 4.16, 5.1, 6.4, 6.5 and 7 of the UI charter carry the rules.
- `mobile/src/lib/useAcceptFriend.ts` is the one way to accept a friend request. The answer of the API does not give the conversation, so it is looked for when « Écrire » is pressed; if it is not found, the profile opens.
- The toast can hold « Écrire » as well as « Annuler »; it stays 7 seconds with either.
- The page of a dog has no docked bar any more. Who may edit does not change (ADR 0050).
- The stepper stays for a count (the number of dogs of a walk).
- **Known gaps with rule 1.** The question put to the owner named two places, and only those two were changed. These still show a refusal elsewhere than in the banner at the top. None of them is an accepted exception: each one is to be moved to the banner, or named as an exception by the owner.
  - A red line in the content of a page: a notification setting that cannot be saved (`notifications.tsx`); turning on, sharing, resetting or stopping the calendar feed (`calendar-sync.tsx`, where the banner for an address that cannot be opened is under the list too); « Supprimer ma zone » (`home-area.tsx`); accepting an invitation to a dog (`invitation/[token].tsx`); sharing an invitation (`dogs/[id]/invite.tsx`); the account deletion, above its button (`delete-account.tsx`).
  - A banner under the buttons: a refused sign-in (`sign-in.tsx`).
  - In a component used by several pages: the paw of a souvenir, under its button (`SouvenirCard.tsx`), and « Supprimer le souvenir » from the menu of a card, in an alert (`SouvenirCard.tsx`).
  - Next to a composer or a docked bar, or over a photo: a first message, in its composer on a profile (`users/[id].tsx`); registering for a walk or cancelling a registration, in the docked bar, or in the content without the bar (`WalkRegistrationPanel.tsx`); a photo that cannot be deleted, in the full-screen viewer (`PhotoViewer.tsx`).

## Rejected alternatives

- **Open the conversation after every acceptance.** It takes the person away from the other requests they were answering.
- **A toast alone.** The conversation that has just opened would have to be looked for.
- **A docked « Modifier » on every detail page.** It takes the place of the main action of the page, which is not editing.
- **A stepper for every duration.** Up to 32 values are too many presses.
- **The refusal next to the button.** It can be out of sight, and it made two places for the same kind of message.
