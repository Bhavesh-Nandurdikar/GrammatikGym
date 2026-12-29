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
import { f006Release } from '../helpers/historicalReleases';
import {
  createTempDatabasePath,
  openNodeDatabase,
  removeTempDirectory,
  withRawDatabase,
} from '../helpers/nodeSqliteAdapter';

function createSession(
  filePath: string,
  migrations: readonly Migration[] = f006Release.migrations,
) {
  return createDatabaseSession({
    ...f006Release,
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

  it('migrates a version 1 database to version 4 without changing the original history', async () => {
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

    expect(history).toHaveLength(4);
    expect(history[0]).toEqual(originalHistory[0]);
    expect(history[1]?.name).toBe('002_create_user_preferences');
    expect(history[2]?.name).toBe('003_enforce_integer_preference_weights');
    expect(history[3]?.name).toBe('004_create_content_import_infrastructure');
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
    expect(history.map((row) => row.version)).toEqual([1, 2, 3, 4]);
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

  it('normalises stored relative weights on read without resetting the saved row', async () => {
    const session = createSession(filePath);
    await session.initialize();
    await session.close();

    await withRawDatabase(filePath, async (database) => {
      await database.runAsync(
        `UPDATE user_preferences
         SET vocabulary_weight = ?, grammar_weight = ?, sentence_building_weight = ?
         WHERE id = ?`,
        [60, 40, 20, 1],
      );
    });

    const before = await readPreferenceRows(filePath);
    const reopened = createSession(filePath);
    await reopened.initialize();
    expect(await readPreferences(reopened.getDatabase())).toEqual({
      ...DEFAULT_PREFERENCES,
      focusWeights: { vocabulary: 50, grammar: 33, sentenceBuilding: 17 },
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

  it('rejects non-integer preference weights at the SQLite boundary', async () => {
    const session = createSession(filePath);
    await session.initialize();
    await session.close();

    await expect(
      withRawDatabase(filePath, async (database) => {
        await database.runAsync(
          `UPDATE user_preferences
           SET vocabulary_weight = ?
           WHERE id = ?`,
          [40.5, 1],
        );
      }),
    ).rejects.toThrow();

    const storedTypes = await withRawDatabase(filePath, (database) =>
      database.getFirstAsync<{
        vocabulary_weight: number;
        vocabulary_type: string;
      }>(
        `SELECT vocabulary_weight, typeof(vocabulary_weight) AS vocabulary_type
         FROM user_preferences WHERE id = ?`,
        [1],
      ),
    );
    expect(storedTypes).toEqual({ vocabulary_weight: 40, vocabulary_type: 'integer' });

    const reopened = createSession(filePath);
    await reopened.initialize();
    expect(await readPreferences(reopened.getDatabase())).toEqual(DEFAULT_PREFERENCES);
    await reopened.close();
  });

  it('upgrades a version 2 database to integer constraints without changing saved preferences', async () => {
    const first = createSession(filePath, [createSchemaMigrations]);
    await first.initialize();
    await first.close();

    await withRawDatabase(filePath, async (database) => {
      await database.execAsync(`
        CREATE TABLE user_preferences (
          id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
          cefr_level TEXT NOT NULL CHECK (cefr_level IN ('A1', 'A2', 'B1', 'B2')),
          daily_training_minutes INTEGER CHECK (
            daily_training_minutes IS NULL
            OR daily_training_minutes IN (10, 20, 30, 60)
          ),
          vocabulary_weight INTEGER NOT NULL CHECK (
            vocabulary_weight >= 0 AND vocabulary_weight <= 100
          ),
          grammar_weight INTEGER NOT NULL CHECK (
            grammar_weight >= 0 AND grammar_weight <= 100
          ),
          sentence_building_weight INTEGER NOT NULL CHECK (
            sentence_building_weight >= 0 AND sentence_building_weight <= 100
          ),
          CHECK (vocabulary_weight + grammar_weight + sentence_building_weight > 0)
        )
      `);
      await database.runAsync(
        `INSERT INTO user_preferences (
          id, cefr_level, daily_training_minutes, vocabulary_weight, grammar_weight, sentence_building_weight
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        [1, 'A1', 30, 25, 25, 50],
      );
      await database.runAsync(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        [2, '002_create_user_preferences', '2026-01-02T00:00:00.000Z'],
      );
    });

    const historyBefore = await readHistory(filePath);
    const upgraded = createSession(filePath);
    await upgraded.initialize();
    const restored = await readPreferences(upgraded.getDatabase());
    const historyAfter = await readHistory(filePath);
    await upgraded.close();

    expect(historyAfter[0]).toEqual(historyBefore[0]);
    expect(historyAfter[1]).toEqual(historyBefore[1]);
    expect(historyAfter[2]?.name).toBe('003_enforce_integer_preference_weights');
    expect(restored).toEqual({
      cefrLevel: 'A1',
      dailyTrainingMinutes: 30,
      focusWeights: { vocabulary: 25, grammar: 25, sentenceBuilding: 50 },
    });

    const storedTypes = await withRawDatabase(filePath, (database) =>
      database.getFirstAsync<{
        vocabulary_type: string;
        grammar_type: string;
        sentence_type: string;
        duration_type: string;
      }>(
        `SELECT
           typeof(vocabulary_weight) AS vocabulary_type,
           typeof(grammar_weight) AS grammar_type,
           typeof(sentence_building_weight) AS sentence_type,
           typeof(daily_training_minutes) AS duration_type
         FROM user_preferences WHERE id = ?`,
        [1],
      ),
    );
    expect(storedTypes).toEqual({
      vocabulary_type: 'integer',
      grammar_type: 'integer',
      sentence_type: 'integer',
      duration_type: 'integer',
    });

    await expect(
      withRawDatabase(filePath, async (database) => {
        await database.runAsync(
          `UPDATE user_preferences
           SET grammar_weight = ?
           WHERE id = ?`,
          [25.5, 1],
        );
      }),
    ).rejects.toThrow();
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
