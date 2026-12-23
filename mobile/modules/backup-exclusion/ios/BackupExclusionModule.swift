import ExpoModulesCore

public class BackupExclusionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackupExclusion")

    // Creates `Library/Application Support/<bundle identifier>/<name>` when it is missing, marks it as
    // excluded from the device backups with everything it contains, and returns its path. Rejects when
    // the mark cannot be read back, so that the caller never writes to a directory that is backed up.
    // Under the bundle identifier, as Apple advises: the system may create directories there too.
    AsyncFunction("prepareDirectoryAsync") { (name: String) throws -> String in
      let support = try FileManager.default.url(
        for: .applicationSupportDirectory,
        in: .userDomainMask,
        appropriateFor: nil,
        create: true
      )
      var directory = support
        .appendingPathComponent(Bundle.main.bundleIdentifier ?? "app", isDirectory: true)
        .appendingPathComponent(name, isDirectory: true)
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)

      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try directory.setResourceValues(values)

      // Read back through a new URL: a URL keeps the values that were set on it.
      let written = try URL(fileURLWithPath: directory.path, isDirectory: true)
        .resourceValues(forKeys: [.isExcludedFromBackupKey])
      guard written.isExcludedFromBackup == true else {
        throw DirectoryNotExcludedException(name)
      }
      return directory.path
    }
  }
}

internal final class DirectoryNotExcludedException: GenericException<String>, @unchecked Sendable {
  override var reason: String {
    "The directory '\(param)' could not be excluded from the device backups"
  }
}
