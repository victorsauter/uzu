import { requireOptionalNativeModule } from 'expo';

interface BackupExclusionModule {
  /**
   * Creates `Library/Application Support/<bundle identifier>/<name>` when it is missing, marks it as
   * excluded from the iOS device backups with everything it contains, and returns its path (not a
   * `file://` address). Rejects when the mark cannot be read back.
   */
  prepareDirectoryAsync(name: string): Promise<string>;
}

/** iOS only. `null` where the native code is absent: Expo Go, and an app built before this module was added. */
export const BackupExclusion =
  requireOptionalNativeModule<BackupExclusionModule>('BackupExclusion');
