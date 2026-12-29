import {
  createTempDatabasePath,
  openNodeDatabase,
  removeTempDirectory,
  withRawDatabase,
} from '../helpers/nodeSqliteAdapter';
import { measureDatabaseFiles, snapshotDatabase } from '../helpers/databaseSnapshot';
import { createDatabaseSession } from '../../src/storage/database';
import { DatabaseInitializationError } from '../../src/storage/errors';
import { productionMigrations } from '../../src/storage/migrations';
import type { Migration } from '../../src/storage/types';
import { f006Release } from '../helpers/historicalReleases';

const ONE_MEGABYTE = 1024 * 1024;

// The schema-4 tests run against the exact F006 release. Current-release tests pass no overrides.
function createSession(
  filePath: string,
  migrations: readonly Migration[] = f006Release.migrations,
) {
  let openCount = 0;
  const session = createDatabaseSession({
    ...f006Release,
    migrations,
    open: async () => {
      openCount += 1;
      return openNodeDatabase(filePath);
    },
  });

  return {
    session,
    getOpenCount: () => openCount,
  };
}

function createCurrentSession(
  filePath: string,
  migrations: readonly Migration[] = productionMigrations,
) {
  return createDatabaseSession({ migrations, open: async () => openNodeDatabase(filePath) });
}

async function readHistory(filePath: string) {
  return withRawDatabase(filePath, (database) =>
    database.getAllAsync<{ version: number; name: string; applied_at: string }>(
      'SELECT version, name, applied_at FROM schema_migrations ORDER BY version',
    ),
  );
}

describe('SQLite integration: migrations', () => {
  let directory: string;
  let filePath: string;

  beforeEach(() => {
    const temp = createTempDatabasePath();
    directory = temp.directory;
    filePath = temp.filePath;
  });

  afterEach(() => {
    removeTempDirectory(directory);
  });

  it('creates schema_migrations and records versions 1 to 4 on first initialization', async () => {
    const { session } = createSession(filePath);

    await session.initialize();
    const history = await readHistory(filePath);

    expect(history).toHaveLength(4);
    expect(history[0]?.version).toBe(1);
    expect(history[0]?.name).toBe('001_create_schema_migrations');
    expect(history[0]?.applied_at).toEqual(expect.any(String));
    expect(history[1]?.version).toBe(2);
    expect(history[1]?.name).toBe('002_create_user_preferences');
    expect(history[1]?.applied_at).toEqual(expect.any(String));
    expect(history[2]?.version).toBe(3);
    expect(history[2]?.name).toBe('003_enforce_integer_preference_weights');
    expect(history[2]?.applied_at).toEqual(expect.any(String));
    expect(history[3]?.version).toBe(4);
    expect(history[3]?.name).toBe('004_create_content_import_infrastructure');
    expect(history[3]?.applied_at).toEqual(expect.any(String));

    await session.close();
  });

  it('reopens an existing database without changing the original migration timestamp', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    const original = await readHistory(filePath);
    await first.session.close();

    const second = createSession(filePath);
    await second.session.initialize();
    const reopened = await readHistory(filePath);
    await second.session.close();

    expect(reopened).toEqual(original);
  });

  it('does not insert duplicate history rows when initialization is repeated', async () => {
    const { session } = createSession(filePath);
    await session.initialize();
    await session.initialize();
    await session.close();

    const history = await readHistory(filePath);
    expect(history).toHaveLength(4);
  });

  it('applies later migrations in order and preserves existing rows', async () => {
    const versionSix: Migration = {
      version: 6,
      name: '006_test_preserved_items',
      async up(database) {
        await database.execAsync(
          'CREATE TABLE preserved_items (id INTEGER PRIMARY KEY NOT NULL, label TEXT NOT NULL)',
        );
        await database.runAsync('INSERT INTO preserved_items (id, label) VALUES (?, ?)', [
          1,
          'keep-me',
        ]);
      },
    };
    const versionSeven: Migration = {
      version: 7,
      name: '007_test_add_note',
      async up(database) {
        await database.execAsync('ALTER TABLE preserved_items ADD COLUMN note TEXT');
      },
    };

    const first = createCurrentSession(filePath, [...productionMigrations, versionSix]);
    await first.initialize();
    await first.close();

    const second = createCurrentSession(filePath, [
      ...productionMigrations,
      versionSix,
      versionSeven,
    ]);
    await second.initialize();
    const rows = await withRawDatabase(filePath, (database) =>
      database.getAllAsync<{ id: number; label: string; note: string | null }>(
        'SELECT id, label, note FROM preserved_items',
      ),
    );
    const history = await readHistory(filePath);
    await second.close();

    expect(history.map((row) => row.version)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(rows).toEqual([{ id: 1, label: 'keep-me', note: null }]);
  });

  it('rolls back a failed initial migration and allows Retry', async () => {
    const failing: Migration = {
      version: 1,
      name: '001_create_schema_migrations',
      async up(database) {
        await database.execAsync(
          'CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY NOT NULL, name TEXT NOT NULL, applied_at TEXT NOT NULL)',
        );
        throw new Error('initial migration failed');
      },
    };

    const failed = createSession(filePath, [failing]);
    await expect(failed.session.initialize()).rejects.toBeInstanceOf(DatabaseInitializationError);
    expect(() => failed.session.getDatabase()).toThrow(DatabaseInitializationError);

    const afterFailure = await withRawDatabase(filePath, (database) => snapshotDatabase(database));
    expect(afterFailure.objects).toEqual([]);

    const retry = createSession(filePath);
    await retry.session.initialize();
    const history = await readHistory(filePath);
    await retry.session.close();

    expect(history).toHaveLength(4);
    expect(history[0]?.version).toBe(1);
    expect(history[1]?.version).toBe(2);
    expect(history[2]?.version).toBe(3);
    expect(history[3]?.version).toBe(4);
  });

  it('rolls back a later failing migration without recording it', async () => {
    const failingLater: Migration = {
      version: 5,
      name: '005_test_fail',
      async up(database) {
        await database.execAsync(
          'CREATE TABLE later_items (id INTEGER PRIMARY KEY NOT NULL, label TEXT NOT NULL)',
        );
        throw new Error('later migration failed');
      },
    };

    const first = createSession(filePath);
    await first.session.initialize();
    await first.session.close();

    const failed = createSession(filePath, [...f006Release.migrations, failingLater]);
    await expect(failed.session.initialize()).rejects.toBeInstanceOf(DatabaseInitializationError);

    const snapshot = await withRawDatabase(filePath, (database) => snapshotDatabase(database));
    const history = await readHistory(filePath);

    expect(history.map((row) => row.version)).toEqual([1, 2, 3, 4]);
    expect(snapshot.tables.later_items).toBeUndefined();
  });

  it.each([
    {
      name: 'non-empty database without migration history',
      async prepare(database: ReturnType<typeof openNodeDatabase>) {
        await database.execAsync(
          'CREATE TABLE leftover (id INTEGER PRIMARY KEY NOT NULL, value TEXT NOT NULL)',
        );
        await database.runAsync('INSERT INTO leftover (id, value) VALUES (?, ?)', [1, 'keep']);
      },
    },
    {
      name: 'empty migration history',
      async prepare(database: ReturnType<typeof openNodeDatabase>) {
        await database.execAsync(
          'CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY NOT NULL, name TEXT NOT NULL, applied_at TEXT NOT NULL)',
        );
      },
    },
    {
      name: 'missing migration versions',
      async prepare(database: ReturnType<typeof openNodeDatabase>) {
        await database.execAsync(
          'CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY NOT NULL, name TEXT NOT NULL, applied_at TEXT NOT NULL)',
        );
        await database.runAsync(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [2, '002_missing_first', '2026-01-01T00:00:00.000Z'],
        );
      },
    },
    {
      name: 'unrecognised migration name',
      async prepare(database: ReturnType<typeof openNodeDatabase>) {
        await database.execAsync(
          'CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY NOT NULL, name TEXT NOT NULL, applied_at TEXT NOT NULL)',
        );
        await database.runAsync(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [1, '001_unknown', '2026-01-01T00:00:00.000Z'],
        );
      },
    },
    {
      name: 'unsupported newer schema version',
      async prepare(database: ReturnType<typeof openNodeDatabase>) {
        await database.execAsync(
          'CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY NOT NULL, name TEXT NOT NULL, applied_at TEXT NOT NULL)',
        );
        await database.runAsync(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [1, '001_create_schema_migrations', '2026-01-01T00:00:00.000Z'],
        );
        await database.runAsync(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [2, '002_create_user_preferences', '2026-01-02T00:00:00.000Z'],
        );
        await database.runAsync(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [3, '003_enforce_integer_preference_weights', '2026-01-03T00:00:00.000Z'],
        );
        await database.runAsync(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [4, '004_create_content_import_infrastructure', '2026-01-04T00:00:00.000Z'],
        );
        await database.runAsync(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [5, '005_future', '2026-01-05T00:00:00.000Z'],
        );
      },
    },
  ])('leaves an unsupported $name logically unchanged', async ({ prepare }) => {
    await withRawDatabase(filePath, prepare);
    const before = await withRawDatabase(filePath, (database) => snapshotDatabase(database));

    const { session } = createSession(filePath);
    await expect(session.initialize()).rejects.toMatchObject({ kind: 'unsupported' });

    const after = await withRawDatabase(filePath, (database) => snapshotDatabase(database));
    expect(after).toEqual(before);
  });

  it('treats a user table named sqliteNotes as application data, not an internal SQLite object', async () => {
    await withRawDatabase(filePath, async (database) => {
      await database.execAsync(
        'CREATE TABLE sqliteNotes (id INTEGER PRIMARY KEY NOT NULL, value TEXT NOT NULL)',
      );
      await database.runAsync('INSERT INTO sqliteNotes (id, value) VALUES (?, ?)', [1, 'keep']);
    });
    const before = await withRawDatabase(filePath, (database) => snapshotDatabase(database));

    const { session } = createSession(filePath);
    await expect(session.initialize()).rejects.toMatchObject({ kind: 'unsupported' });

    const after = await withRawDatabase(filePath, (database) => snapshotDatabase(database));
    expect(before.tables.sqliteNotes).toEqual([{ id: 1, value: 'keep' }]);
    expect(after).toEqual(before);
  });

  it('shares one initialization across concurrent callers', async () => {
    const { session, getOpenCount } = createSession(filePath);

    await Promise.all([session.initialize(), session.initialize(), session.initialize()]);

    expect(getOpenCount()).toBe(1);
    expect(session.getDatabase()).toBeDefined();

    const history = await readHistory(filePath);
    expect(history).toHaveLength(4);
    await session.close();
  });

  it('enforces foreign keys after successful initialization', async () => {
    const { session } = createSession(filePath);
    await session.initialize();
    const database = session.getDatabase();

    await database.execAsync(
      'CREATE TABLE parents (id INTEGER PRIMARY KEY NOT NULL); CREATE TABLE children (id INTEGER PRIMARY KEY NOT NULL, parent_id INTEGER NOT NULL REFERENCES parents(id));',
    );

    await expect(
      database.runAsync('INSERT INTO children (id, parent_id) VALUES (?, ?)', [1, 99]),
    ).rejects.toThrow();

    const foreignKeys = await database.getFirstAsync<{ foreign_keys: number }>(
      'PRAGMA foreign_keys',
    );
    expect(foreignKeys?.foreign_keys).toBe(1);

    await session.close();
  });

  it('retries on the same session after a failed open without deleting the database file', async () => {
    let attempts = 0;
    const session = createDatabaseSession({
      ...f006Release,
      open: async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('temporary open failure');
        }
        return openNodeDatabase(filePath);
      },
    });

    await expect(session.initialize()).rejects.toMatchObject({ kind: 'unavailable' });
    expect(() => session.getDatabase()).toThrow(DatabaseInitializationError);

    await session.initialize();
    const history = await readHistory(filePath);
    expect(history).toHaveLength(4);
    expect(attempts).toBe(2);
    await session.close();
  });

  it('clears failed connection state so Retry can succeed without deleting data', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    const original = await readHistory(filePath);
    await first.session.close();

    const unsupported = createSession(filePath);
    await withRawDatabase(filePath, async (database) => {
      await database.execAsync('DROP TABLE schema_migrations');
      await database.execAsync(
        'CREATE TABLE leftover (id INTEGER PRIMARY KEY NOT NULL, value TEXT NOT NULL)',
      );
      await database.runAsync('INSERT INTO leftover (id, value) VALUES (?, ?)', [1, 'keep']);
    });

    await expect(unsupported.session.initialize()).rejects.toMatchObject({ kind: 'unsupported' });
    expect(() => unsupported.session.getDatabase()).toThrow(DatabaseInitializationError);

    const leftover = await withRawDatabase(filePath, (database) =>
      database.getAllAsync<{ id: number; value: string }>('SELECT id, value FROM leftover'),
    );
    expect(leftover).toEqual([{ id: 1, value: 'keep' }]);
    expect(original).toHaveLength(4);
  });

  it('keeps the initial desktop SQLite footprint under 1 MB while open and after close', async () => {
    const session = createCurrentSession(filePath);
    const started = Date.now();
    await session.initialize();
    const firstInitMs = Date.now() - started;
    const openSizes = measureDatabaseFiles(filePath);
    await session.close();
    const closedSizes = measureDatabaseFiles(filePath);

    const reopen = createCurrentSession(filePath);
    const reopenStarted = Date.now();
    await reopen.initialize();
    const reopenMs = Date.now() - reopenStarted;
    await reopen.close();

    console.log(
      JSON.stringify({
        source: 'desktop-node-sqlite',
        firstInitMs,
        reopenMs,
        openSizes,
        closedSizes,
      }),
    );

    expect(openSizes.total).toBeLessThan(ONE_MEGABYTE);
    expect(closedSizes.total).toBeLessThan(ONE_MEGABYTE);
  });
});

describe('SQLite integration: current schema version 5', () => {
  let directory: string;
  let filePath: string;

  beforeEach(() => {
    const temp = createTempDatabasePath();
    directory = temp.directory;
    filePath = temp.filePath;
  });

  afterEach(() => {
    removeTempDirectory(directory);
  });

  it('records versions 1 to 5 on first initialization and keeps them on reopen', async () => {
    const first = createCurrentSession(filePath);
    await first.initialize();
    await first.initialize();
    await first.close();
    const original = await readHistory(filePath);

    expect(original.map((row) => row.version)).toEqual([1, 2, 3, 4, 5]);
    expect(original[4]?.name).toBe('005_create_grammar_curriculum');

    const second = createCurrentSession(filePath);
    await second.initialize();
    await second.close();
    expect(await readHistory(filePath)).toEqual(original);
  });

  it('shares one initialization across concurrent callers', async () => {
    const session = createCurrentSession(filePath);
    await Promise.all([session.initialize(), session.initialize(), session.initialize()]);
    await session.close();
    expect(await readHistory(filePath)).toHaveLength(5);
  });

  it('rolls back a later failing migration and keeps schema 5 usable', async () => {
    const first = createCurrentSession(filePath);
    await first.initialize();
    await first.close();
    const before = await withRawDatabase(filePath, (database) => snapshotDatabase(database));

    const failed = createCurrentSession(filePath, [
      ...productionMigrations,
      {
        version: 6,
        name: '006_test_fail',
        async up(database) {
          await database.execAsync('CREATE TABLE later_items (id INTEGER PRIMARY KEY NOT NULL)');
          throw new Error('later migration failed');
        },
      },
    ]);
    await expect(failed.initialize()).rejects.toMatchObject({ kind: 'unavailable' });
    expect(await withRawDatabase(filePath, (database) => snapshotDatabase(database))).toEqual(
      before,
    );

    const retry = createCurrentSession(filePath);
    await retry.initialize();
    await retry.close();
  });

  it('leaves a newer schema version 6 logically unchanged', async () => {
    const first = createCurrentSession(filePath);
    await first.initialize();
    await first.close();
    await withRawDatabase(filePath, (database) =>
      database.runAsync(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        [6, '006_future', '2027-01-01T00:00:00.000Z'],
      ),
    );
    const before = await withRawDatabase(filePath, (database) => snapshotDatabase(database));

    await expect(createCurrentSession(filePath).initialize()).rejects.toMatchObject({
      kind: 'unsupported',
    });
    expect(await withRawDatabase(filePath, (database) => snapshotDatabase(database))).toEqual(
      before,
    );
  });
});
