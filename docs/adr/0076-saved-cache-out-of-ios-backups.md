# ADR 0076 — The saved query cache stays out of the iOS backups

- **Status:** Proposed
- **Date:** 23/12/2026
- **Note:** the owner chose the outcome on 23/12/2026 (exclude the whole saved cache from the iOS backups, a new native build is accepted); the technique below is a proposal. Follows finding SEC-10 of the December 2026 security review (DEV-226).
- **Refines:** [ADR 0063](0063-persisted-query-cache-on-the-device.md) (« Where », and the point left "to be checked" about backups).

## Context

ADR 0063 saves the query cache on the device for 7 days at most: conversations, profiles, care data, no session token. On iOS, `expo-sqlite` keeps its files in `Documents/SQLite`, which is part of the iCloud and computer backups. Private messages of other people could therefore leave the phone in a backup.

Facts checked on 23/12/2026, for Expo SDK 58:

- iOS excludes `tmp` and `Library/Caches` from backups, and may empty them at any time. Everything else is backed up unless a file or a directory carries the resource value `isExcludedFromBackup`. Apple advises marking a directory to exclude a group of files, because some file operations reset the value of a file.
- `expo-sqlite` 58 has no option for this, and neither has `expo-file-system` 58. `openDatabaseAsync` accepts a directory; the key-value store (`expo-sqlite/kv-store`) does not.
- SQLite creates and deletes files next to the database (`-journal`, `-wal`, `-shm`), which hold the same data.

## Decision

1. **A directory of its own.** On iOS the cache is a database in `Library/Application Support/<bundle identifier>/QueryCache`. The directory carries the exclusion, so it covers the database and every file SQLite creates next to it. The system does not purge this place: offline reading stays as reliable as before.
2. **A small local Expo module** (`mobile/modules/backup-exclusion`, Swift, iOS only) with one function: create the directory, set the value, read it back, return the path. It uses the module definition of the Expo Modules API: version 2.0 of that API needs SDK 59.
3. **Before anything is written.** The directory is prepared at every start of the app, and the database is only opened once the module has answered.
4. **No exclusion, no saved cache.** When the value cannot be set, or the native code is absent (Expo Go, a development client built earlier), nothing is saved on iOS. The app then works as it did before ADR 0063.
5. **The old file is deleted at start-up**, signed in or not, with its side files. Nothing is moved: it is only a cache. Signing out did not delete that file, it only emptied the table.
6. **Android is unchanged.** The file is in `files/SQLite`. The rules that `expo-secure-store` adds to the manifest (`fullBackupContent` and `dataExtractionRules`) contain an `include` for the shared preferences only, for the cloud backup and for the device transfer. With an `include`, Android backs up only what is listed. The configuration produced by `npx expo config --type introspect` holds both attributes, and a test reads the rules of the installed version.

The rules of ADR 0063 (what is saved, how long, for whom, when it is erased) do not change.

## Consequences

- **Installed iOS builds must be rebuilt.** An installed app keeps its cache in the backed-up location until the new build is installed and opened once. That first launch starts with an empty cache.
- Backups made before the update still hold the old file, until newer backups replace them. The app cannot change that.
- A phone restored from a backup starts with an empty cache and waits for the network once.
- In Expo Go on iOS, screens are empty at launch and there is nothing to read offline after a restart. The rest of the quick check works.
- Apple describes the value as guidance to the system, not as a guarantee that the item never appears in a backup. There is no stronger mechanism for a file the system must not purge.
- The project has its first native code of its own: about 40 lines of Swift, to check at each SDK upgrade. On iOS the three SQL statements of the key-value storage are ours (`mobile/src/api/cacheStorage.ts`).
- Android 16 QPR2 adds transfers to an iPhone with their own section in the rules (`cross-platform-transfer`), which the rules of `expo-secure-store` do not have. Android asks for the identifiers of the iOS app in that section; what happens without it was not tested.

## Rejected alternatives

- **Mark the files.** The value is lost when a file is created again, and side files appear while the app runs: a backup made at that moment would contain them.
- **`Library/Caches`.** Never backed up and no native code, but the system empties it when space is short, exactly the phone where offline content disappears without warning.
- **A config plugin.** It changes the project at build time; the value belongs to a directory that exists only on the phone.
- **A library** (`@dr.pogodin/react-native-fs`, maintained, can create an excluded directory). A whole file system library, next to `expo-file-system`, for one attribute.
- **Patch `expo-sqlite`.** To redo at every update, and it would mark every database of the app.
- **Fall back to the old location when the module is absent.** The cache would silently return to the backups in the very case nobody looks at.
- **Encrypt the cache with a key that stays on the phone** (`..._THIS_DEVICE_ONLY` in the keychain). A backup would hold unreadable data, but at the cost of encryption at each launch and write, already rejected in ADR 0063.
- **Do not save conversations.** The owner wants them readable offline.
