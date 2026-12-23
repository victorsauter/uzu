# ADR 0063 — Query cache saved on the device

- **Status:** Accepted
- **Date:** 03/12/2026
- **Refines:** [ADR 0013](0013-api-client-and-data-cache.md) and [ADR 0014](0014-mobile-session.md).
- **Refined by:** [ADR 0076](0076-saved-cache-out-of-ios-backups.md) (the cache is kept out of the iOS device backups; on iOS it is no longer saved in Expo Go).
- **Refined by:** [ADR 0079](0079-error-of-a-read-over-cached-content.md) (when an error replaces cached content on forms and pages written on in place).

## Context

The data cache of the app (TanStack Query, ADR 0013) lives in memory only. Every launch starts with an empty cache: each screen shows a loading state until the API answers, and the API of the demo answers in 50 ms to more than one second depending on the route (`docs/plan-performance.md`, section 1). The owner wants content on screen at once at launch, with no visible wait.

The specifications say nothing about data kept on the device. ADR 0014 keeps the session in the keychain and empties the data cache at sign-out. ADR 0034 keeps a conversation thread as a cumulative cache in memory.

Constraints:

- The cache holds personal data: the profile, dogs, friends, conversations and messages, positions of walks.
- The quick visual check of the app runs in Expo Go (`docs/hosted-demo.md`), which rules out a storage library that needs its own native code.
- A cache written by one version of the app may not match the types of the next one.

## Decision

- **What.** The query cache is saved on the device and restored at launch, with `@tanstack/react-query-persist-client`. A restored query is shown at once and refreshed in the background by the usual rules (stale time, focus, reconnection).
- **Where.** In the key-value storage of `expo-sqlite` (`expo-sqlite/kv-store`): a SQLite file in the private folder of the app. It is part of the Expo SDK, works in Expo Go and has synchronous reads.
- **Not encrypted by the app.** The file is protected by the sandbox of the app and by the encryption of the device when it is locked, nothing more. The session tokens stay in the keychain (ADR 0014) and are never written to this cache.
- **What is saved.** Only queries that succeeded. Not saved: administration queries, search-as-you-type results, and any query marked `meta: { persist: false }`. Never saved either: mutations, even a paused one (a restored mutation has no function to run and blocks the later writes of its `scope`); writing offline stays impossible.
- **How much is saved.** A bounded subset of the memory cache, so the file does not grow with use. The constants are in one place (`src/api/persistence.ts`): the families whose key follows a continuous input (map searches keyed by rounded coordinates, search as you type, organisation search) keep only their latest entry; an infinite query (inbox, feed, comments, requests) keeps its **first page** only; a message thread (ADR 0034, oldest first) keeps its **latest 50 messages** with `hasMore` set, so older ones load on demand as before; and at most **150 queries** are saved, the most recently updated ones. Nothing of this trims the memory cache.
- **How long.** A saved cache older than **7 days** is discarded at launch. The memory lifetime of unused queries (`gcTime`) is raised to the same 7 days, as the library requires for what is saved, except for the families above (map searches, search as you type, organisation search), which keep the library default of **5 minutes**: every pan of the map would otherwise stay in memory for a week. A query restored from the device is built with the 7 days of the client, since its hook is not mounted yet, and keeps them (`gcTime` never decreases): the one restored map search is therefore still there when the map opens.
- **Erased** when the person signs out, when the session is closed by the API (expired or refused), when the account is deleted, and when another account signs in. The saved cache is tied to the user id: a cache that belongs to another id is discarded before anything is shown.
- **Discarded after an incompatible update.** The cache carries a version key made of the app version and a schema number raised by hand when a cached shape changes. A cache with another key is discarded.
- **Offline.** With no network, the last known content is shown instead of an error, with the existing signs that a refresh failed. Writing offline stays impossible: no queue of pending actions.

## Consequences

- At launch, screens already visited show their last content before any request ends; the first launch after install, after sign-in or after seven days without use still waits for the network.
- Content shown at launch can be out of date for the time of a refresh: a walk cancelled meanwhile, a message removed, a person who blocked the viewer stay visible until the refresh ends. Block and visibility rules stay enforced by the API; the cache only delays what the device shows.
- Personal data of the signed-in account stays on the device between two launches. Someone with the unlocked phone could already read it in the app; someone who extracts the app's files from an unlocked or unencrypted device could read it without the app.
- A person who uninstalls the app loses the cache with it. A device backup may include the file: to be checked and excluded from backups if the platform allows it.
- Sign-out and session end must clear the saved cache in the same step as the memory cache: a test covers each path.
- The whole cache is written as one value after each change, at most once per second. Its size is bounded by the limits of « How much is saved »; what is not saved (older pages of a list, older messages, earlier map searches) is read again when needed, and a restored list or thread refreshes one page at launch instead of all it held.
- An optimistic write (`writeOptimistically`, also used by the notification preferences) keeps its queries out of the saved cache until the server has answered, so an app killed meanwhile never restores an unconfirmed value.
- New dependencies: `expo-sqlite`, `@tanstack/react-query-persist-client` and its storage persister. A native rebuild of the demo app is needed.

## Rejected alternatives

- **Keep the cache in memory only, and only make the API faster.** The first screen would still wait for the network at every launch, and the free host adds delays that code cannot remove.
- **`react-native-mmkv`.** Faster, but needs its own native code: no Expo Go, which the quick check of the demo relies on.
- **`@react-native-async-storage/async-storage`.** Works, but has no synchronous read and is one more native dependency, while `expo-sqlite/kv-store` is a drop-in replacement shipped with the SDK.
- **Keychain (`expo-secure-store`) for the cache.** Made for small secrets, not for several hundred kilobytes rewritten often.
- **Encrypt the cache with a key kept in the keychain.** Protects against file extraction from an unlocked device, a case the app does not defend against elsewhere (photos already downloaded, notifications). Adds cost at each launch and each write. Can be added later without changing this decision.
- **Do not save conversations and messages.** They are the most sensitive entries, but the inbox is one of the first screens opened; leaving it empty at launch would keep the wait this decision removes. The owner can ask for it: one line in the exclusion list.
- **A local database as the source of truth, synchronised with the API.** A different architecture (conflicts, migrations on the device) for a need that a cache covers.
