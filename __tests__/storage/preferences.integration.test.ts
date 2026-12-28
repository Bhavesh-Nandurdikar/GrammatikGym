import { DEFAULT_PREFERENCES, type UserPreferences } from '../../src/domain/preferences';
import { createDatabaseSession } from '../../src/storage/database';
import { createSchemaMigrations } from '../../src/storage/migrations/001_create_schema_migrations';
import {
  PreferencesError,
  createPreferenceStore,
  readPreferences,
  writePreferences,
} from '../../src/storage/preferences';
import type { Migration } from '../../src/storage/types';
import {
  createTempDatabasePath,
  openNodeDatabase,
  removeTempDirectory,
  withRawDatabase,
} from '../helpers/nodeSqliteAdapter';

function createSession(filePath: string, migrations?: readonly Migration[]) {
  return createDatabaseSession({
    migrations,
    open: async () => openNodeDatabase(filePath),
  });
}

async function readHistory(filePath: string) {
  return withRawDatabase(filePath, (database) =>
    database.getAllAsync<{ version: number; name: string; applied_at: string }>(
      'SELECT version, name, applied_at FROM schema_migrations ORDER BY version',
    ),
  );
}

async function readPreferenceRows(filePath: string) {
  return withRawDatabase(filePath, (database) =>
    database.getAllAsync<{
      id: number;
      cefr_level: string;
      daily_training_minutes: number | null;
      vocabulary_weight: number;
      grammar_weight: number;
      sentence_building_weight: number;
    }>('SELECT * FROM user_preferences ORDER BY id'),
  );
}

describe('SQLite integration: preferences', () => {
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

  it('seeds default preferences once on a fresh installation', async () => {
    const session = createSession(filePath);
    await session.initialize();
    const preferences = await readPreferences(session.getDatabase());
    const rows = await readPreferenceRows(filePath);
    await session.close();

    expect(preferences).toEqual(DEFAULT_PREFERENCES);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(1);
  });

  it('migrates a version 1 database to version 2 without changing the original history', async () => {
    const first = createSession(filePath, [createSchemaMigrations]);
    await first.initialize();
    const originalHistory = await readHistory(filePath);
    await first.close();

    expect(originalHistory).toHaveLength(1);
    expect(originalHistory[0]?.version).toBe(1);

    const second = createSession(filePath);
    await second.initialize();
    const history = await readHistory(filePath);
    const preferences = await readPreferences(second.getDatabase());
    await second.close();

    expect(history).toHaveLength(2);
    expect(history[0]).toEqual(originalHistory[0]);
    expect(history[1]?.name).toBe('002_create_user_preferences');
    expect(preferences).toEqual(DEFAULT_PREFERENCES);
  });

  it('preserves saved preferences across reopen and does not reseed defaults', async () => {
    const first = createSession(filePath);
    await first.initialize();
    const updated: UserPreferences = {
      cefrLevel: 'A1',
      dailyTrainingMinutes: null,
      focusWeights: { vocabulary: 0, grammar: 70, sentenceBuilding: 30 },
    };
    await writePreferences(first.getDatabase(), updated);
    await first.close();

    const second = createSession(filePath);
    await second.initialize();
    const restored = await readPreferences(second.getDatabase());
    const history = await readHistory(filePath);
    await second.close();

    expect(restored).toEqual(updated);
    expect(history.map((row) => row.version)).toEqual([1, 2]);
  });

  it('rejects invalid writes and leaves the stored row unchanged', async () => {
    const session = createSession(filePath);
    await session.initialize();
    const database = session.getDatabase();

    await expect(
      writePreferences(database, {
        ...DEFAULT_PREFERENCES,
        focusWeights: { vocabulary: 0, grammar: 0, sentenceBuilding: 0 },
      }),
    ).rejects.toBeInstanceOf(PreferencesError);

    await expect(
      writePreferences(database, {
        ...DEFAULT_PREFERENCES,
        dailyTrainingMinutes: 15 as never,
      }),
    ).rejects.toBeInstanceOf(PreferencesError);

    expect(await readPreferences(database)).toEqual(DEFAULT_PREFERENCES);
    await session.close();
  });

  it('does not overwrite existing preferences with defaults when the stored row is invalid', async () => {
    const session = createSession(filePath);
    await session.initialize();
    await session.close();

    await withRawDatabase(filePath, async (database) => {
      await database.execAsync('PRAGMA ignore_check_constraints = ON');
      await database.runAsync(
        `UPDATE user_preferences
         SET vocabulary_weight = ?, grammar_weight = ?, sentence_building_weight = ?
         WHERE id = ?`,
        [0, 0, 0, 1],
      );
    });

    const before = await readPreferenceRows(filePath);
    const reopened = createSession(filePath);
    await reopened.initialize();
    await expect(readPreferences(reopened.getDatabase())).rejects.toMatchObject({
      kind: 'invalid',
    });
    await reopened.close();

    expect(await readPreferenceRows(filePath)).toEqual(before);
  });

  it('does not recreate a missing preference row with defaults', async () => {
    const session = createSession(filePath);
    await session.initialize();
    await session.close();

    await withRawDatabase(filePath, async (database) => {
      await database.runAsync('DELETE FROM user_preferences WHERE id = ?', [1]);
    });

    const reopened = createSession(filePath);
    await reopened.initialize();
    await expect(readPreferences(reopened.getDatabase())).rejects.toBeInstanceOf(PreferencesError);
    await reopened.close();

    expect(await readPreferenceRows(filePath)).toEqual([]);
  });

  it('saves rapid successive changes in order', async () => {
    const session = createSession(filePath);
    await session.initialize();
    const store = createPreferenceStore(() => session.getDatabase());

    const first: UserPreferences = {
      ...DEFAULT_PREFERENCES,
      dailyTrainingMinutes: 20,
    };
    const second: UserPreferences = {
      ...DEFAULT_PREFERENCES,
      dailyTrainingMinutes: 30,
      focusWeights: { vocabulary: 50, grammar: 30, sentenceBuilding: 20 },
    };
    const third: UserPreferences = {
      ...DEFAULT_PREFERENCES,
      dailyTrainingMinutes: null,
      focusWeights: { vocabulary: 10, grammar: 10, sentenceBuilding: 80 },
    };

    const writes = [store.save(first), store.save(second), store.save(third)];
    await Promise.all(writes);
    await store.flush();

    expect(await store.load()).toEqual(third);
    await session.close();
  });

  it('resets stored weights to the balanced defaults', async () => {
    const session = createSession(filePath);
    await session.initialize();
    await writePreferences(session.getDatabase(), {
      ...DEFAULT_PREFERENCES,
      focusWeights: { vocabulary: 80, grammar: 10, sentenceBuilding: 10 },
    });
    await writePreferences(session.getDatabase(), DEFAULT_PREFERENCES);

    expect(await readPreferences(session.getDatabase())).toEqual(DEFAULT_PREFERENCES);
    await session.close();
  });
});
