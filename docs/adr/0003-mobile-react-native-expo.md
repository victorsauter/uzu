# ADR 0003 — Native mobile application with React Native and Expo

- **Status:** Accepted
- **Date:** 18/11/2026
- **Refined by:** [ADR 0018](0018-connexion-native-chargee-a-la-demande.md): native Google sign-in is settled.

## Context

The application must be installable by all members of a walking group, so on iPhone and on Android. It relies on a map, notifications and Apple or Google sign-in. It is developed by a single person.

## Decision

The application is native, on iOS and Android, written once in TypeScript with React Native and Expo.

## Consequences

- One codebase for both platforms.
- Application code can be fixed without going through store validation again.
- The mobile app is in TypeScript and the API in C#: the models are not shared, hence ADR 0007.
- Some native modules, such as Google sign-in, may require a dedicated development build rather than the Expo Go app; to be confirmed in batch 1.
- Expo and React Native version upgrades must be planned regularly.

## Rejected alternatives

- **Installable mobile website.** Faster to deliver, but notifications on iPhone require adding the site to the home screen.
- **.NET MAUI.** One language from the server to the phone, but fewer ready-made components for the map and notifications.
- **Flutter.** Solid, but one more language (Dart) with no other use in the project.
- **Swift and Kotlin.** The best integration with each platform, at the cost of two applications to write and maintain.
