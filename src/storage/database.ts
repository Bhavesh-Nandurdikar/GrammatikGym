import { DatabaseInitializationError } from './errors';
import { assertMigrationRegistry, inspectDatabaseCompatibility } from './inspect';
import { productionMigrations } from './migrations';
import type { DatabaseClient, Migration, OpenDatabase } from './types';

export const DATABASE_NAME = 'grammatikgym.db';

export type DatabaseSession = {
  initialize: () => Promise<void>;
  getDatabase: () => DatabaseClient;
  close: () => Promise<void>;
};

type SessionOptions = {
  open: OpenDatabase;
  migrations?: readonly Migration[];
  databaseName?: string;
};

async function applyMigration(database: DatabaseClient, migration: Migration): Promise<void> {
  await database.withTransactionAsync(async () => {
    await migration.up(database);
    await database.runAsync(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      [migration.version, migration.name, new Date().toISOString()],
    );
  });
}

async function configureSupportedConnection(database: DatabaseClient): Promise<void> {
  await database.execAsync('PRAGMA journal_mode = WAL');
  await database.execAsync('PRAGMA foreign_keys = ON');
}

function logDevelopmentMigrationState(rows: { version: number; applied_at: string }[]): void {
  if (typeof __DEV__ === 'undefined' || !__DEV__ || rows.length === 0) {
    return;
  }

  const latest = rows[rows.length - 1];
  if (!latest) {
    return;
  }

  console.log(`[storage] schema version ${latest.version} applied_at ${latest.applied_at}`);
}

export function createDatabaseSession(options: SessionOptions): DatabaseSession {
  const migrations = options.migrations ?? productionMigrations;
  const databaseName = options.databaseName ?? DATABASE_NAME;

  let published: DatabaseClient | null = null;
  let initPromise: Promise<void> | null = null;

  async function closeQuietly(database: DatabaseClient | null): Promise<void> {
    if (!database) {
      return;
    }

    try {
      await database.closeAsync();
    } catch {
      // Closing is best-effort so Retry can start from a cleared state.
    }
  }

  async function runInitialization(): Promise<void> {
    assertMigrationRegistry(migrations);

    let opened: DatabaseClient | null = null;
    try {
      opened = await options.open(databaseName);
      const applied = await inspectDatabaseCompatibility(opened, migrations);
      await configureSupportedConnection(opened);

      const appliedVersions = new Set(applied.map((row) => row.version));
      for (const migration of migrations) {
        if (!appliedVersions.has(migration.version)) {
          await applyMigration(opened, migration);
        }
      }

      const history = await inspectDatabaseCompatibility(opened, migrations);
      logDevelopmentMigrationState(history);
      published = opened;
      opened = null;
    } catch (error) {
      published = null;
      await closeQuietly(opened);
      if (error instanceof DatabaseInitializationError) {
        throw error;
      }
      throw new DatabaseInitializationError('unavailable');
    }
  }

  return {
    initialize() {
      if (published) {
        return Promise.resolve();
      }
      if (initPromise) {
        return initPromise;
      }

      initPromise = runInitialization().catch((error: unknown) => {
        initPromise = null;
        published = null;
        throw error;
      });
      return initPromise;
    },
    getDatabase() {
      if (!published) {
        throw new DatabaseInitializationError('unavailable');
      }
      return published;
    },
    async close() {
      const current = published;
      published = null;
      initPromise = null;
      await closeQuietly(current);
    },
  };
}

let defaultSession: DatabaseSession | null = null;

async function openProductionDatabase(databaseName: string): Promise<DatabaseClient> {
  const { openExpoDatabase } = await import('./expoSqlite');
  return openExpoDatabase(databaseName);
}

function getDefaultSession(): DatabaseSession {
  defaultSession ??= createDatabaseSession({ open: openProductionDatabase });
  return defaultSession;
}

export function initializeDatabase(): Promise<void> {
  return getDefaultSession().initialize();
}

export function getDatabase(): DatabaseClient {
  return getDefaultSession().getDatabase();
}
