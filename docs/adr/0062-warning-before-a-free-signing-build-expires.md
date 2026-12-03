# ADR 0062 — Warning before a free-signing build expires: date read from the provisioning profile, local notification and banner

- **Status:** Proposed
- **Date:** 03/12/2026
- **Refines:** [ADR 0022](0022-mobile-push-notifications.md) (`expo-notifications` is also loaded for one local notification) and [ADR 0043](0043-hosted-demo.md) (the demo build warns before it expires).

## Context

The demo build signed with a free Apple ID (ADR 0043) stops opening when its provisioning profile expires, at most 7 days after the profile was created, and only a reinstall from the Mac helps. The owner forgets. The profile may be older than the installation (Xcode reuses a cached one), so the date cannot be derived from the build.

## Decision

In an iOS build with `extra.freeSigning` only, the app reads `ExpirationDate` at start from the `embedded.mobileprovision` file of its own bundle (`expo-file-system`), a signed binary container holding a property list in clear text; only that date is extracted. It then plans one local notification (fixed identifier) for the day before at 18:00, and shows a banner under the navigator during the last 48 hours. A development build can pretend a date with `EXPO_PUBLIC_SIGNING_EXPIRES_AT`.

## Consequences

- No new native module: `expo-file-system` and `expo-notifications` are already linked. A local notification needs neither the push entitlement nor the config plugin, which stay out of free-signing builds.
- The profile format is Apple's: if the date can no longer be found, the app says nothing. The sign-in screen shows the date read, so this can be checked.
- The banner takes its own space at the bottom and holds the bottom safe area; each screen presented as a modal sheet must be wrapped in `SigningExpiryFrame` to show it, and what covers the window (a `Modal`) reads `useWindowInsets()`.
- The permission prompt for notifications can appear at start in this build.

## Rejected alternatives

- **Date computed at build time** (build date + 7 days): wrong as soon as Xcode reuses a cached profile.
- **Push notification from the API**: needs the push entitlement, which a free Apple ID cannot sign.
- **A native module reading the profile**: more native code for a text search in one file.
- **Banner over the content or at the top**: it would hide something, or move the native headers.
