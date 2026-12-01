# ADR 0018 — Apple and Google sign-in: native modules loaded on demand

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** decided by the mobile agent M2, by delegation; to be confirmed.

## Context

No Apple Developer account or Google Cloud project exists yet, and the application must stay usable in Expo Go and the iOS simulator with the test sign-in. Google sign-in needs native code that is absent from Expo Go. The Expo documentation offers two libraries: `react-native-nitro-google-signin` and `@react-native-google-signin/google-signin`.

## Decision

- Google uses `@react-native-google-signin/google-signin` (free version: classic Google screen, identity token sent to `POST /auth/google`). Apple uses `expo-apple-authentication`, which works in Expo Go on iOS.
- Both modules are loaded by `require` in a `try/catch` at the time of use (`src/auth/providers/`), never at import: a missing module gives a hidden button, not a crash.
- The Google button appears only if `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is defined (and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` on iOS) and the module is present. The Apple button appears only on iOS when `isAvailableAsync()` answers true.
- The Google configuration plugin is added to `app.config.ts` only if the iOS identifier is defined, so as not to break Expo Go or `expo export`.

## Consequences

- Google sign-in can only be tested in a development build (`expo prebuild` / EAS), which is not done here.
- The API must accept the web client identifier (the identity token has this audience) in `Auth:Google:Audiences`.
- Moving to `react-native-nitro-google-signin` later (Android Credential Manager) only touches `providers/google.ts`.

## Rejected alternatives

- **`expo-auth-session`**: works in Expo Go, but is no longer the path that the Expo documentation promotes for Google.
- **Static import of the native modules**: crashes at launch in Expo Go.
