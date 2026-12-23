# ADR 0073 — One rule for a refused form submit

- **Status:** Proposed
- **Date:** 23/12/2026
- **Note:** follows findings UI-01 and CQ-07 of the December 2026 audit (DEV-165). The rule was chosen and applied during an unattended audit, without the project owner: it waits for their acceptance.

## Context

The UI review found nine forms that each handled a refused save with their own code and explained it in different places. The message was often at the end of the scroll, while the button that was pressed is docked at the bottom of the screen: the person pressed, and saw nothing. Some refusals were also said twice, on the field and again for the form.

## Decision

A refused submit is explained once:

1. **On its field**, when the form draws that field at that moment: the form scrolls to it, and no message is shown for the form.
2. **In the docked `ActionBar`, just above the button**, in every other case (no connection, a limit reached, a field the form does not draw): in `danger`, announced politely, before the reason of a disabled button and the summary.
3. **One error haptic** in both cases.

The rule lives in `mobile/src/lib/useFormSubmit.ts` (which of the two places, and the haptic) and in the `error` line of `ActionBar` (the display).

## Consequences

- Sections 4.17, 5.2 and 7 of the UI charter carry the rule.
- The nine forms and « Modifier mon profil » use `useFormSubmit`; a new form does too, instead of its own error handling.
- A form that does not use `FormScreen` must still follow the rule.
- Left open: a failed share in `dogs/[id]/invite` and a failed deletion of the saved « Ma zone » still show their message in the content.
- If the owner refuses the rule, the place of the message changes in the hook and in `ActionBar`, not in each form.

## Rejected alternatives

- **A banner at the top of the form.** Out of sight when the person presses the button at the bottom of a long form.
- **A toast.** It disappears by itself, before a long refusal is read or acted on.
- **Keep the handling of each form.** This is what let the forms drift apart, and every new form would choose again.
