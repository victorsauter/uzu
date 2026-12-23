import { File, Paths } from 'expo-file-system';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import KeyValueStore from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

import { BackupExclusion } from '../../modules/backup-exclusion';

/**
 * Where the saved query cache is written (ADR 0063), kept out of the device backups (ADR 0076).
 *
 * - **iOS**: a database of its own, in a directory that is excluded from backups before the database
 *   is opened. The directory carries the exclusion, not the files: SQLite creates and deletes files
 *   next to the database, and a file loses the exclusion when it is created again.
 * - **Android**: the default key-value storage of `expo-sqlite`. The backup rules of the app
 *   (`expo-secure-store`) only include the shared preferences, so its file is not backed up.
 */

/** What the persistence needs from a key-value storage; `expo-sqlite/kv-store` fits. */
export interface KeyValueStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<unknown>;
  removeItemAsync(key: string): Promise<unknown>;
}

export interface CacheStorage {
  storage: KeyValueStorage;
  /**
   * To call at every start of the app, signed in or not: removes what an earlier version left in the
   * backed-up location, and gets the excluded directory ready. Never rejects.
   */
  prepare(): Promise<void>;
}

/** iOS: directory of the cache, inside `Library/Application Support`, which the system does not purge. */
export const CACHE_DIRECTORY = 'QueryCache';
export const CACHE_DATABASE = 'queryCache.db';

/** iOS: where the cache was before ADR 0076 (the default database of `expo-sqlite/kv-store`), in the backed-up `Documents`. */
const LEGACY_DIRECTORY = 'SQLite';
const LEGACY_DATABASE = 'ExpoSQLiteStorage';
/** The database, and the files SQLite may leave next to it: they hold the same data. */
const DATABASE_FILE_SUFFIXES = ['', '-journal', '-wal', '-shm'];

const CREATE_TABLE =
  'CREATE TABLE IF NOT EXISTS storage (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)';
const SELECT_VALUE = 'SELECT value FROM storage WHERE key = ?';
const UPSERT_VALUE =
  'INSERT INTO storage (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value';
const DELETE_VALUE = 'DELETE FROM storage WHERE key = ?';

export function createCacheStorage(): CacheStorage {
  if (Platform.OS === 'ios') return createStorageOutOfBackups();
  return { storage: KeyValueStore, prepare: async () => {} };
}

function createStorageOutOfBackups(): CacheStorage {
  let directory: Promise<string | null> | undefined;
  let database: Promise<SQLiteDatabase> | undefined;

  /** Once per launch, before the first read or write. */
  function prepareDirectory(): Promise<string | null> {
    directory ??= (async () => {
      removeLegacyFiles();
      return excludedDirectory();
    })();
    return directory;
  }

  /** `null` without an excluded directory: nothing is saved rather than saved in a backup. */
  async function open(): Promise<SQLiteDatabase | null> {
    const path = await prepareDirectory();
    if (path === null) return null;
    database ??= openDatabase(path).catch((error: unknown) => {
      // The next read or write tries again.
      database = undefined;
      throw error;
    });
    return database;
  }

  return {
    storage: {
      async getItemAsync(key) {
        const row = await (await open())?.getFirstAsync<{ value: string }>(SELECT_VALUE, key);
        return row?.value ?? null;
      },
      async setItemAsync(key, value) {
        await (await open())?.runAsync(UPSERT_VALUE, key, value);
      },
      async removeItemAsync(key) {
        await (await open())?.runAsync(DELETE_VALUE, key);
      },
    },
    async prepare() {
      await prepareDirectory();
    },
  };
}

async function openDatabase(directory: string): Promise<SQLiteDatabase> {
  const database = await openDatabaseAsync(CACHE_DATABASE, undefined, directory);
  await database.execAsync(CREATE_TABLE);
  return database;
}

/** Path of the directory, or `null` when it cannot be excluded: refused by the system, or no native code (Expo Go). */
async function excludedDirectory(): Promise<string | null> {
  try {
    return (await BackupExclusion?.prepareDirectoryAsync(CACHE_DIRECTORY)) ?? null;
  } catch (error) {
    if (__DEV__) console.warn('Saved cache: off, its directory cannot leave the backups', error);
    return null;
  }
}

/** It is only a cache: nothing is moved, the next answers of the API fill the new one. */
function removeLegacyFiles() {
  for (const suffix of DATABASE_FILE_SUFFIXES) {
    try {
      const file = new File(Paths.document, LEGACY_DIRECTORY, `${LEGACY_DATABASE}${suffix}`);
      if (file.exists) file.delete();
    } catch (error) {
      // Tried again at the next launch.
      if (__DEV__) console.warn('Saved cache: an old file could not be removed', error);
    }
  }
}

/** The storage of the saved cache of the app. */
export const cacheStorage = createCacheStorage();
