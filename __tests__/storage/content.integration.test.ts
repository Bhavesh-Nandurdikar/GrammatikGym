import { DEFAULT_PREFERENCES, type UserPreferences } from '../../src/domain/preferences';
import { createDatabaseSession } from '../../src/storage/database';
import { productionMigrations } from '../../src/storage/migrations';
import { createSchemaMigrations } from '../../src/storage/migrations/001_create_schema_migrations';
import { createUserPreferences } from '../../src/storage/migrations/002_create_user_preferences';
import { enforceIntegerPreferenceWeights } from '../../src/storage/migrations/003_enforce_integer_preference_weights';
import { importContentCatalog } from '../../src/storage/contentImport';
import { readPreferences, writePreferences } from '../../src/storage/preferences';
import type { ContentCatalog } from '../../src/content/manifest';
import type { DatabaseClient, Migration } from '../../src/storage/types';
import {
  VERSION_ONE_ITEMS,
  VERSION_THREE_ITEMS,
  VERSION_TWO_ITEMS,
  createCatalog,
} from '../helpers/contentCatalogs';
import { snapshotDatabase } from '../helpers/databaseSnapshot';
import {
  createTempDatabasePath,
  openNodeDatabase,
  removeTempDirectory,
  withRawDatabase,
} from '../helpers/nodeSqliteAdapter';

const f005Migrations: readonly Migration[] = [
  createSchemaMigrations,
  createUserPreferences,
  enforceIntegerPreferenceWeights,
];

type ContentRow = {
  id: string;
  area: string;
  title: string;
  status: string;
  revised_in_content_version: number;
};

function createSession(
  filePath: string,
  options?: {
    migrations?: readonly Migration[];
    catalog?: ContentCatalog;
    bundledContentVersion?: number;
    open?: (filePath: string) => DatabaseClient;
    loadCatalog?: () => ContentCatalog | Promise<ContentCatalog>;
  },
) {
  let loadCount = 0;
  const catalog = options?.catalog ?? createCatalog(1, VERSION_ONE_ITEMS);
  const session = createDatabaseSession({
    migrations: options?.migrations,
    bundledContentVersion: options?.bundledContentVersion ?? catalog.contentVersion,
    loadCatalog:
      options?.loadCatalog ??
      (() => {
        loadCount += 1;
        return catalog;
      }),
    open: async () => (options?.open ? options.open(filePath) : openNodeDatabase(filePath)),
  });

  return {
    session,
    getLoadCount: () => loadCount,
  };
}

async function readContentState(filePath: string) {
  return withRawDatabase(filePath, (database) =>
    database.getFirstAsync<{ content_version: number; imported_at: string }>(
      'SELECT content_version, imported_at FROM content_state WHERE id = ?',
      [1],
    ),
  );
}

async function readContentItems(filePath: string) {
  return withRawDatabase(filePath, (database) =>
    database.getAllAsync<ContentRow>(
      `SELECT id, area, title, status, revised_in_content_version
       FROM content_items
       ORDER BY id`,
    ),
  );
}

describe('SQLite integration: learning-content import', () => {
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

  it('imports content version 1 on a fresh installation', async () => {
    const { session } = createSession(filePath);
    await session.initialize();
    const state = await readContentState(filePath);
    const items = await readContentItems(filePath);
    await session.close();

    expect(state?.content_version).toBe(1);
    expect(state?.imported_at).toEqual(expect.any(String));
    expect(items).toHaveLength(6);
    expect(items.every((item) => item.revised_in_content_version === 1)).toBe(true);
    expect(items.map((item) => item.id)).toEqual(
      [...VERSION_ONE_ITEMS.map((item) => item.id)].sort(),
    );
  });

  it('upgrades an F005 database and preserves saved preferences', async () => {
    const first = createSession(filePath, { migrations: f005Migrations });
    await first.session.initialize();
    const saved: UserPreferences = {
      cefrLevel: 'A1',
      dailyTrainingMinutes: 30,
      focusWeights: { vocabulary: 25, grammar: 25, sentenceBuilding: 50 },
    };
    await writePreferences(first.session.getDatabase(), saved);
    await first.session.close();

    const upgraded = createSession(filePath);
    await upgraded.session.initialize();
    const restored = await readPreferences(upgraded.session.getDatabase());
    const history = await withRawDatabase(filePath, (database) =>
      database.getAllAsync<{ version: number }>(
        'SELECT version FROM schema_migrations ORDER BY version',
      ),
    );
    const items = await readContentItems(filePath);
    await upgraded.session.close();

    expect(history.map((row) => row.version)).toEqual([1, 2, 3, 4]);
    expect(restored).toEqual(saved);
    expect(items).toHaveLength(6);
  });

  it('upgrades a schema-4 database to schema 5 when incoming content requires schema 5', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    const saved: UserPreferences = {
      ...DEFAULT_PREFERENCES,
      dailyTrainingMinutes: 20,
      focusWeights: { vocabulary: 50, grammar: 30, sentenceBuilding: 20 },
    };
    await writePreferences(first.session.getDatabase(), saved);
    const originalItems = await readContentItems(filePath);
    await first.session.close();

    const versionFive: Migration = {
      version: 5,
      name: '005_test_content_schema_requirement',
      async up(database) {
        await database.execAsync(
          'CREATE TABLE schema_five_marker (id INTEGER PRIMARY KEY NOT NULL, label TEXT NOT NULL)',
        );
        await database.runAsync('INSERT INTO schema_five_marker (id, label) VALUES (?, ?)', [
          1,
          'schema-5',
        ]);
      },
    };

    const upgraded = createSession(filePath, {
      migrations: [...productionMigrations, versionFive],
      catalog: createCatalog(2, VERSION_TWO_ITEMS, 5),
    });
    await upgraded.session.initialize();
    const history = await withRawDatabase(filePath, (database) =>
      database.getAllAsync<{ version: number; name: string }>(
        'SELECT version, name FROM schema_migrations ORDER BY version',
      ),
    );
    const marker = await withRawDatabase(filePath, (database) =>
      database.getAllAsync<{ id: number; label: string }>(
        'SELECT id, label FROM schema_five_marker',
      ),
    );
    const restored = await readPreferences(upgraded.session.getDatabase());
    const items = await readContentItems(filePath);
    const state = await readContentState(filePath);
    await upgraded.session.close();

    expect(history.map((row) => row.version)).toEqual([1, 2, 3, 4, 5]);
    expect(history[4]?.name).toBe('005_test_content_schema_requirement');
    expect(marker).toEqual([{ id: 1, label: 'schema-5' }]);
    expect(restored).toEqual(saved);
    expect(state?.content_version).toBe(2);
    expect(items.find((item) => item.id === 'vocab.das-buch')).toMatchObject({
      title: 'das Buch',
    });
    expect(originalItems).toHaveLength(6);
  });

  it('reopens without reloading or rewriting unchanged content', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    const originalState = await readContentState(filePath);
    const originalItems = await readContentItems(filePath);
    await first.session.close();

    const second = createSession(filePath, {
      loadCatalog: () => {
        throw new Error('catalogue should not load on unchanged startup');
      },
    });
    await second.session.initialize();
    await second.session.close();

    expect(await readContentState(filePath)).toEqual(originalState);
    expect(await readContentItems(filePath)).toEqual(originalItems);
  });

  it('does not reload the catalogue when initialization is repeated on the same session', async () => {
    const tracking = createSession(filePath);
    await tracking.session.initialize();
    expect(tracking.getLoadCount()).toBe(1);
    await tracking.session.initialize();
    expect(tracking.getLoadCount()).toBe(1);
    await tracking.session.close();
  });

  it('imports a content update and keeps unchanged revision numbers', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    await first.session.close();

    const updated = createSession(filePath, {
      catalog: createCatalog(2, VERSION_TWO_ITEMS),
    });
    await updated.session.initialize();
    const items = await readContentItems(filePath);
    const state = await readContentState(filePath);
    await updated.session.close();

    expect(state?.content_version).toBe(2);
    expect(items.find((item) => item.id === 'vocab.der-tisch')).toEqual({
      id: 'vocab.der-tisch',
      area: 'vocabulary',
      title: 'der Tisch',
      status: 'active',
      revised_in_content_version: 1,
    });
    expect(items.find((item) => item.id === 'vocab.die-lampe')).toMatchObject({
      title: 'die Lampe (corrected)',
      revised_in_content_version: 2,
    });
    expect(items.find((item) => item.id === 'grammar.verb-second')).toMatchObject({
      status: 'retired',
      revised_in_content_version: 2,
    });
    expect(items.find((item) => item.id === 'vocab.das-buch')).toMatchObject({
      title: 'das Buch',
      revised_in_content_version: 2,
    });
  });

  it('imports a skipped content version from 1 to 3 without rewriting unchanged records', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    await first.session.close();

    const skipped = createSession(filePath, {
      catalog: createCatalog(3, VERSION_THREE_ITEMS),
    });
    await skipped.session.initialize();
    const items = await readContentItems(filePath);
    const state = await readContentState(filePath);
    await skipped.session.close();

    expect(state?.content_version).toBe(3);
    expect(items.find((item) => item.id === 'grammar.verb-second')).toMatchObject({
      status: 'active',
      revised_in_content_version: 1,
    });
    expect(items.find((item) => item.id === 'grammar.accusative-case')).toMatchObject({
      revised_in_content_version: 3,
    });
    expect(items.find((item) => item.id === 'vocab.die-lampe')).toMatchObject({
      title: 'die Lampe (corrected)',
      revised_in_content_version: 3,
    });
    expect(items.find((item) => item.id === 'vocab.der-tisch')?.revised_in_content_version).toBe(1);
  });

  it('reactivates a retired identifier without changing its stable id', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    await first.session.close();

    const retired = createSession(filePath, {
      catalog: createCatalog(2, VERSION_TWO_ITEMS),
    });
    await retired.session.initialize();
    await retired.session.close();

    const reactivated = createSession(filePath, {
      catalog: createCatalog(3, VERSION_THREE_ITEMS),
    });
    await reactivated.session.initialize();
    const item = (await readContentItems(filePath)).find((row) => row.id === 'grammar.verb-second');
    await reactivated.session.close();

    expect(item).toMatchObject({
      id: 'grammar.verb-second',
      status: 'active',
      revised_in_content_version: 3,
    });
  });

  it('keeps retired content identifiers so later progress rows survive', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    await first.session.close();

    await withRawDatabase(filePath, async (database) => {
      await database.execAsync('PRAGMA foreign_keys = ON');
      await database.execAsync(`
        CREATE TABLE test_progress (
          content_id TEXT PRIMARY KEY NOT NULL REFERENCES content_items(id),
          seen_count INTEGER NOT NULL
        )
      `);
      await database.runAsync('INSERT INTO test_progress (content_id, seen_count) VALUES (?, ?)', [
        'grammar.verb-second',
        4,
      ]);
    });

    const retired = createSession(filePath, {
      catalog: createCatalog(2, VERSION_TWO_ITEMS),
    });
    await retired.session.initialize();
    await retired.session.close();

    const progress = await withRawDatabase(filePath, (database) =>
      database.getAllAsync<{ content_id: string; seen_count: number }>(
        'SELECT content_id, seen_count FROM test_progress',
      ),
    );
    const item = (await readContentItems(filePath)).find((row) => row.id === 'grammar.verb-second');

    expect(item?.status).toBe('retired');
    expect(progress).toEqual([{ content_id: 'grammar.verb-second', seen_count: 4 }]);
  });

  it('rejects duplicate bundled identifiers and leaves a fresh database without content rows', async () => {
    const duplicate = createCatalog(1, [
      VERSION_ONE_ITEMS[0]!,
      { ...VERSION_ONE_ITEMS[0]!, title: 'duplicate' },
    ]);
    const { session } = createSession(filePath, { catalog: duplicate });

    await expect(session.initialize()).rejects.toMatchObject({ kind: 'unavailable' });

    const items = await withRawDatabase(filePath, async (database) => {
      const table = await database.getFirstAsync<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
        ['content_items'],
      );
      if (!table) {
        return [];
      }
      return database.getAllAsync('SELECT id FROM content_items');
    });
    expect(items).toEqual([]);
  });

  it('rejects an invalid content identifier without importing', async () => {
    const invalid = createCatalog(1, [{ ...VERSION_ONE_ITEMS[0]!, id: 'not a valid id' }]);
    const { session } = createSession(filePath, { catalog: invalid });
    await expect(session.initialize()).rejects.toMatchObject({ kind: 'unavailable' });
    expect(await readContentState(filePath)).toBeNull();
  });

  it('rejects unsupported newer installed content before changing the database', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    await first.session.close();

    await withRawDatabase(filePath, async (database) => {
      await database.runAsync('UPDATE content_state SET content_version = ? WHERE id = ?', [9, 1]);
    });
    const before = await withRawDatabase(filePath, (database) => snapshotDatabase(database));

    const current = createSession(filePath);
    await expect(current.session.initialize()).rejects.toMatchObject({ kind: 'unsupported' });

    const after = await withRawDatabase(filePath, (database) => snapshotDatabase(database));
    expect(after).toEqual(before);
  });

  it('does not enable WAL when newer installed content is rejected', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    await first.session.close();

    await withRawDatabase(filePath, async (database) => {
      await database.execAsync('PRAGMA journal_mode = DELETE');
      await database.runAsync('UPDATE content_state SET content_version = ? WHERE id = ?', [9, 1]);
    });

    const statements: string[] = [];
    const current = createSession(filePath, {
      open: (path) => {
        const client = openNodeDatabase(path);
        return {
          ...client,
          async execAsync(source) {
            statements.push(source);
            return client.execAsync(source);
          },
        };
      },
    });

    await expect(current.session.initialize()).rejects.toMatchObject({ kind: 'unsupported' });
    expect(statements.some((statement) => statement.includes('journal_mode'))).toBe(false);
  });

  it('rejects an incompatible manifest that requires a newer schema', async () => {
    const { session } = createSession(filePath, {
      catalog: createCatalog(1, VERSION_ONE_ITEMS, 5),
    });
    await expect(session.initialize()).rejects.toMatchObject({ kind: 'unavailable' });
    expect(await readContentState(filePath)).toBeNull();
  });

  it('rejects schema 4 databases whose content tables are missing before changing the database', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    await first.session.close();

    await withRawDatabase(filePath, async (database) => {
      await database.execAsync('PRAGMA journal_mode = DELETE');
      await database.execAsync('DROP TABLE content_items');
      await database.execAsync('DROP TABLE content_state');
    });
    const before = await withRawDatabase(filePath, (database) => snapshotDatabase(database));

    const statements: string[] = [];
    const reopened = createSession(filePath, {
      open: (path) => {
        const client = openNodeDatabase(path);
        return {
          ...client,
          async execAsync(source) {
            statements.push(source);
            return client.execAsync(source);
          },
        };
      },
    });
    await expect(reopened.session.initialize()).rejects.toMatchObject({ kind: 'unsupported' });
    expect(statements.some((statement) => statement.includes('journal_mode'))).toBe(false);

    const after = await withRawDatabase(filePath, (database) => snapshotDatabase(database));
    expect(after).toEqual(before);
  });

  it('rejects schema 3 databases that already contain content tables before enabling WAL', async () => {
    const first = createSession(filePath, { migrations: f005Migrations });
    await first.session.initialize();
    await first.session.close();

    await withRawDatabase(filePath, async (database) => {
      await database.execAsync('PRAGMA journal_mode = DELETE');
      await database.execAsync(`
        CREATE TABLE content_state (
          id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
          content_version INTEGER NOT NULL,
          imported_at TEXT NOT NULL
        )
      `);
      await database.execAsync(`
        CREATE TABLE content_items (
          id TEXT PRIMARY KEY NOT NULL,
          area TEXT NOT NULL,
          title TEXT NOT NULL,
          status TEXT NOT NULL,
          revised_in_content_version INTEGER NOT NULL
        )
      `);
    });
    const before = await withRawDatabase(filePath, (database) => snapshotDatabase(database));

    const statements: string[] = [];
    const upgraded = createSession(filePath, {
      open: (path) => {
        const client = openNodeDatabase(path);
        return {
          ...client,
          async execAsync(source) {
            statements.push(source);
            return client.execAsync(source);
          },
        };
      },
    });
    await expect(upgraded.session.initialize()).rejects.toMatchObject({ kind: 'unsupported' });
    expect(statements.some((statement) => statement.includes('journal_mode'))).toBe(false);

    const after = await withRawDatabase(filePath, (database) => snapshotDatabase(database));
    expect(after).toEqual(before);
  });

  it('skips a same-version import inside the transaction without changing timestamps', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    const originalState = await readContentState(filePath);
    const originalItems = await readContentItems(filePath);
    await importContentCatalog(first.session.getDatabase(), createCatalog(1, VERSION_ONE_ITEMS));
    await first.session.close();

    expect(await readContentState(filePath)).toEqual(originalState);
    expect(await readContentItems(filePath)).toEqual(originalItems);
  });

  it('rejects a content downgrade inside the import transaction', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    await first.session.close();

    const upgraded = createSession(filePath, {
      catalog: createCatalog(2, VERSION_TWO_ITEMS),
    });
    await upgraded.session.initialize();
    const upgradedState = await readContentState(filePath);
    const upgradedItems = await readContentItems(filePath);

    await expect(
      importContentCatalog(upgraded.session.getDatabase(), createCatalog(1, VERSION_ONE_ITEMS)),
    ).rejects.toMatchObject({ kind: 'unsupported' });
    await upgraded.session.close();

    expect(await readContentState(filePath)).toEqual(upgradedState);
    expect(await readContentItems(filePath)).toEqual(upgradedItems);
  });

  it('fails safely when curriculum rows exist without content state', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    await first.session.close();

    await withRawDatabase(filePath, async (database) => {
      await database.runAsync('DELETE FROM content_state WHERE id = ?', [1]);
    });
    const before = await withRawDatabase(filePath, (database) => snapshotDatabase(database));

    const reopened = createSession(filePath);
    await expect(reopened.session.initialize()).rejects.toMatchObject({ kind: 'unsupported' });

    const after = await withRawDatabase(filePath, (database) => snapshotDatabase(database));
    expect(after).toEqual(before);
  });

  it('rolls back a partial import and preserves preferences on Retry', async () => {
    const first = createSession(filePath, { migrations: f005Migrations });
    await first.session.initialize();
    const saved: UserPreferences = {
      ...DEFAULT_PREFERENCES,
      dailyTrainingMinutes: 20,
      focusWeights: { vocabulary: 10, grammar: 70, sentenceBuilding: 20 },
    };
    await writePreferences(first.session.getDatabase(), saved);
    await first.session.close();

    let writes = 0;
    const failing = createSession(filePath, {
      open: (path) => {
        const client = openNodeDatabase(path);
        return {
          ...client,
          async runAsync(source, params) {
            if (source.includes('content_items') || source.includes('content_state')) {
              writes += 1;
              if (writes === 3) {
                throw new Error('partial import write failed');
              }
            }
            return client.runAsync(source, params);
          },
        };
      },
    });

    await expect(failing.session.initialize()).rejects.toMatchObject({ kind: 'unavailable' });
    expect(await readContentState(filePath)).toBeNull();
    expect(await readContentItems(filePath)).toEqual([]);

    const retry = createSession(filePath);
    await retry.session.initialize();
    expect(await readPreferences(retry.session.getDatabase())).toEqual(saved);
    expect((await readContentItems(filePath)).length).toBe(6);
    await retry.session.close();
  });

  it('preserves previously imported content when a later import fails', async () => {
    const first = createSession(filePath);
    await first.session.initialize();
    const originalItems = await readContentItems(filePath);
    const originalState = await readContentState(filePath);
    await first.session.close();

    let writes = 0;
    const failing = createSession(filePath, {
      catalog: createCatalog(2, VERSION_TWO_ITEMS),
      open: (path) => {
        const client = openNodeDatabase(path);
        return {
          ...client,
          async runAsync(source, params) {
            if (source.includes('content_items') || source.includes('content_state')) {
              writes += 1;
              if (writes === 2) {
                throw new Error('later import write failed');
              }
            }
            return client.runAsync(source, params);
          },
        };
      },
    });

    await expect(failing.session.initialize()).rejects.toMatchObject({ kind: 'unavailable' });
    expect(await readContentItems(filePath)).toEqual(originalItems);
    expect(await readContentState(filePath)).toEqual(originalState);

    const retry = createSession(filePath, {
      catalog: createCatalog(2, VERSION_TWO_ITEMS),
    });
    await retry.session.initialize();
    expect((await readContentState(filePath))?.content_version).toBe(2);
    await retry.session.close();
  });

  it('shares one content import across concurrent initialization callers', async () => {
    let openCount = 0;
    const session = createDatabaseSession({
      open: async () => {
        openCount += 1;
        return openNodeDatabase(filePath);
      },
    });

    await Promise.all([session.initialize(), session.initialize(), session.initialize()]);
    expect(openCount).toBe(1);
    expect((await readContentItems(filePath)).length).toBe(6);
    await session.close();
  });
});
