# Privacy

GrammatikGym is an offline-first learning app. User learning data stays on the device. This document
records the privacy architecture and the compliance work that remains before release. Local storage
alone is not a claim of complete legal compliance.

## Permanent principles

- No user accounts or unnecessary personal identifiers.
- No analytics, telemetry, tracking or advertising SDKs.
- No external database, backend or cloud synchronisation.
- No logging of user learning data.
- No unnecessary device permissions.
- Request permissions and legal consent only when a specific feature requires them.
- Store only data required by approved functionality.
- Keep production learning operations independent of network access.
- Review third-party dependencies for network, identity or telemetry behaviour.

These principles are also recorded in [AGENTS.md](../AGENTS.md).

## Current data storage

F004 stores only local database infrastructure:

- Database file: `grammatikgym.db` in the private application sandbox.
- Contents: the `schema_migrations` history table. No grammar, vocabulary, progress or preference
  records exist yet.

The database is opened with `expo-sqlite`. That library does not send database contents to a server.
The app requests no storage permission for this sandbox file.

Development builds may log the current schema version and the `applied_at` timestamp of the latest
migration. Those values are infrastructure metadata, not learning records. Production builds do not
emit that log.

## Operating-system backup

The operating system, not GrammatikGym, decides whether sandbox files are included in a device
backup.

- On iOS, `expo-sqlite` stores the database under the app Documents/`SQLite` directory. iCloud Backup
  and computer backups may include that directory.
- On Android, `expo-sqlite` stores the database under the app `files/SQLite` directory. Auto Backup or
  an OEM backup service may include app files unless later backup rules exclude them.
- WAL mode also creates `-wal` and `-shm` sidecar files in the same directory. Those files are part of
  the local database footprint and follow the same backup behaviour as the main file.
- Uninstalling the app normally removes sandbox data. Restoring a device backup can bring the
  database back.

F004 does not exclude the database from operating-system backup. Native backup configuration remains
an outstanding pre-release task. Changing backup behaviour later must not silently delete useful
learning data.

## Third-party review

| Dependency          | Privacy note                                                              |
| ------------------- | ------------------------------------------------------------------------- |
| `expo-sqlite`       | Local SQLite access. FTS, SQLCipher and change listeners are not enabled. |
| Expo / React Native | Existing runtime. No analytics SDK was added.                             |
| Ionicons            | Bundled locally. Icon rendering does not fetch fonts from the network.    |

No ORM, backend client, crash reporter or advertising SDK was added.

## Outstanding pre-release tasks

These items are not completed by F004:

- GDPR privacy notice, lawful basis and data-subject rights.
- German privacy legislation review, including any applicable BDSG or TDDDG duties.
- Apple App Store privacy labels.
- Google Play Data safety form.
- Native backup and restore behaviour, including whether the database should be excluded.
- User-facing data export and deletion, once learning data exists.
- Assessment of whether later learning records are personal data.
- Final legal compliance certification.

Do not treat local-only storage as proof that those tasks are complete.
