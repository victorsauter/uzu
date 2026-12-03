# ADR 0022 — Mobile push notifications: module loaded only with an EAS project, silent unavailability

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** decided by the mobile agent M4, by delegation; to be confirmed.
- **Refined by:** [ADR 0041](0041-app-name-uzu.md): the link scheme is `uzu://`; [ADR 0062](0062-warning-before-a-free-signing-build-expires.md): the module is also loaded for one local notification.

## Context

Push notifications go through `expo-notifications` and the Expo service (ADR 0008, 0019). The application currently runs in Expo Go and the iOS simulator, without an EAS project: no token can be obtained there, and since SDK 53 remote push notifications no longer exist in Expo Go on Android. Nothing must crash, block or show an error in these conditions (see also ADR 0018 for native modules).

## Decision

- The EAS project identifier comes from `EXPO_PUBLIC_EAS_PROJECT_ID`, copied by `app.config.ts` into `extra.eas.projectId` and read by `config.easProjectId`. It is absent by default.
- `expo-notifications` is loaded by `require` in a `try/catch` (`src/notifications/native.ts`), and only if this identifier exists. Without an identifier, or if the module does not load, notifications are "unavailable": no listening, no call, no message; only a development log says so.
- Authorization is never requested at launch: an explanation in the application (`t.permissions.notifications`) comes before the system request, after a registration to a walk or a walk creation, only once (remembered in `expo-secure-store`).
- The device is registered (`PUT /me/devices`) at each signed-in startup when authorization is granted and a token exists. At sign-out, `SessionProvider` waits (3 s at most, failure ignored) for `onBeforeSignOut`, which deletes the device, **before** clearing the session: the call still needs the access token. This refines ADR 0014, which cleared the session first.
- Tapping a notification only opens `dogo://walks/<id>` (the thread for `message_posted`, the walk page otherwise); any other link is ignored. A tap received before sign-in waits until it is ready.

## Consequences

- Expo Go and the simulator work as before; notifications are tested on a device with a development build and an EAS project (`EXPO_PUBLIC_EAS_PROJECT_ID`).
- The tests mock `expo-notifications` (`jest.setup.ts`) and enable the identifier by changing `config.easProjectId`.
- A session that ends without a voluntary sign-out (renewal refused) does not remove the device: the API removes it when Expo declares it invalid, or when another account registers it.

## Rejected alternatives

- **Import `expo-notifications` at the top of the file.** Logs an error at launch in Expo Go on Android.
- **Ask for authorization at launch.** High refusal rate and contrary to the guidance of Expo and the platforms.
- **Remove the device after clearing the session.** The call would be refused (401): the token would stay associated with the account.
