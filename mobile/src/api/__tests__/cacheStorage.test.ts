import { waitFor } from '@testing-library/react-native';
import { openDatabaseAsync } from 'expo-sqlite';
import KeyValueStore from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

import { BackupExclusion } from '../../../modules/backup-exclusion';
import { CACHE_DATABASE, CACHE_DIRECTORY, createCacheStorage } from '../cacheStorage';
import { CACHE_STORAGE_KEY, queryCachePersistence } from '../persistence';

const exclude = jest.mocked(BackupExclusion!.prepareDirectoryAsync);
const openDatabase = jest.mocked(openDatabaseAsync);
const files = jest.requireMock<{ __files: Set<string> }>('expo-file-system').__files;

const LEGACY_DATABASE = 'file:///documents/SQLite/ExpoSQLiteStorage';
const LEGACY_FILES = ['', '-journal', '-wal', '-shm'].map((suffix) => LEGACY_DATABASE + suffix);

const on = (os: 'ios' | 'android') => jest.replaceProperty(Platform, 'OS', os);

beforeEach(() => files.clear());
afterEach(() => jest.restoreAllMocks());

describe('storage of the saved cache on iOS', () => {
  beforeEach(() => void on('ios'));

  it('opens its database in the excluded directory, once the exclusion is confirmed', async () => {
    let confirm!: (path: string) => void;
    exclude.mockReturnValueOnce(new Promise((resolve) => (confirm = resolve)));
    const { storage } = createCacheStorage();

    const write = storage.setItemAsync('key', 'value');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(exclude).toHaveBeenCalledWith(CACHE_DIRECTORY);
    expect(openDatabase).not.toHaveBeenCalled();

    confirm('/excluded');
    await write;
    expect(openDatabase).toHaveBeenCalledTimes(1);
    expect(openDatabase).toHaveBeenCalledWith(CACHE_DATABASE, undefined, '/excluded');
  });

  it('reads back, replaces and removes a value, with one exclusion and one database per launch', async () => {
    const { storage, prepare } = createCacheStorage();
    await prepare();

    expect(await storage.getItemAsync('key')).toBeNull();
    await storage.setItemAsync('key', 'first');
    await storage.setItemAsync('key', 'second');
    expect(await storage.getItemAsync('key')).toBe('second');
    await storage.removeItemAsync('key');
    expect(await storage.getItemAsync('key')).toBeNull();

    expect(exclude).toHaveBeenCalledTimes(1);
    expect(openDatabase).toHaveBeenCalledTimes(1);
  });

  it('removes the database an earlier version left in the backed-up location, and only it', async () => {
    const other = 'file:///documents/SQLite/other.db';
    [...LEGACY_FILES, other].forEach((file) => files.add(file));

    await createCacheStorage().prepare();

    expect([...files]).toEqual([other]);
  });

  it('removes side files left without their database', async () => {
    files.add(`${LEGACY_DATABASE}-wal`);
    await createCacheStorage().prepare();
    expect(files.size).toBe(0);
  });

  it('goes on when an old file cannot be removed, and tries again at the next launch', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    LEGACY_FILES.forEach((file) => files.add(file));
    jest.spyOn(files, 'delete').mockImplementationOnce(() => {
      throw new Error('busy');
    });

    const { storage, prepare } = createCacheStorage();
    await prepare();
    expect([...files]).toEqual([LEGACY_DATABASE]);
    await storage.setItemAsync('key', 'value');
    expect(await storage.getItemAsync('key')).toBe('value');

    await createCacheStorage().prepare();
    expect(files.size).toBe(0);
  });

  it('saves nothing when the directory cannot be excluded', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    exclude.mockRejectedValueOnce(new Error('refused'));
    files.add(LEGACY_DATABASE);
    const { storage, prepare } = createCacheStorage();

    await expect(prepare()).resolves.toBeUndefined();
    await storage.setItemAsync('key', 'value');
    await storage.removeItemAsync('other');

    expect(await storage.getItemAsync('key')).toBeNull();
    expect(openDatabase).not.toHaveBeenCalled();
    expect(KeyValueStore.setItemAsync).not.toHaveBeenCalled();
    // The old copy goes all the same.
    expect(files.size).toBe(0);
  });

  it('saves nothing without the native code (Expo Go)', async () => {
    const native = jest.requireMock<{ BackupExclusion: unknown }>(
      '../../../modules/backup-exclusion',
    );
    jest.replaceProperty(native, 'BackupExclusion', null);
    const { storage } = createCacheStorage();

    await storage.setItemAsync('key', 'value');

    expect(await storage.getItemAsync('key')).toBeNull();
    expect(openDatabase).not.toHaveBeenCalled();
    expect(KeyValueStore.setItemAsync).not.toHaveBeenCalled();
  });

  it('tries again to open the database after a failure', async () => {
    openDatabase.mockRejectedValueOnce(new Error('locked'));
    const { storage } = createCacheStorage();

    await expect(storage.setItemAsync('key', 'value')).rejects.toThrow('locked');
    await storage.setItemAsync('key', 'value');
    expect(await storage.getItemAsync('key')).toBe('value');
  });
});

// The one the app uses, not a storage made for the test: it is created when the module loads, on iOS here.
describe('saved cache of the app on iOS', () => {
  it('is written to the excluded directory, never to the backed-up default storage', async () => {
    const { __store: saved } = jest.requireMock<{ __store: Map<string, string> }>('expo-sqlite');

    await queryCachePersistence.persister.persistClient({
      timestamp: Date.now(),
      buster: 'buster',
      clientState: { mutations: [], queries: [] },
    });

    await waitFor(() => expect(saved.get(CACHE_STORAGE_KEY)).toContain('buster'));
    expect(openDatabase).toHaveBeenCalledWith(
      CACHE_DATABASE,
      undefined,
      `/library/${CACHE_DIRECTORY}`,
    );
    expect(KeyValueStore.setItemAsync).not.toHaveBeenCalled();
  });
});

describe('storage of the saved cache on Android', () => {
  beforeEach(() => void on('android'));

  it('keeps the default storage and never calls the native module', async () => {
    files.add(LEGACY_DATABASE);
    const { storage, prepare } = createCacheStorage();
    await prepare();
    await storage.setItemAsync('key', 'value');

    expect(storage).toBe(KeyValueStore);
    expect(await storage.getItemAsync('key')).toBe('value');
    expect(exclude).not.toHaveBeenCalled();
    expect(openDatabase).not.toHaveBeenCalled();
    // Its database is the current one there, not an old copy.
    expect(files.size).toBe(1);
  });
});
