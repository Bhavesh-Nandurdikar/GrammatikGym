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
  let active: DatabaseClient | null = null;
  let initPromise: Promise<void> | null = null;
  let closePromise: Promise<void> | null = null;
  let generation = 0;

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

  async function runInitialization(token: number): Promise<void> {
    assertMigrationRegistry(migrations);

    let opened: DatabaseClient | null = null;
    try {
      opened = await options.open(databaseName);
      active = opened;
      if (token !== generation) {
        throw new DatabaseInitializationError('unavailable');
      }

      const applied = await inspectDatabaseCompatibility(opened, migrations);
      await configureSupportedConnection(opened);

      const appliedVersions = new Set(applied.map((row) => row.version));
      for (const migration of migrations) {
        if (!appliedVersions.has(migration.version)) {
          await applyMigration(opened, migration);
        }
      }

      const history = await inspectDatabaseCompatibility(opened, migrations);
      if (token !== generation) {
        throw new DatabaseInitializationError('unavailable');
      }

      logDevelopmentMigrationState(history);
      published = opened;
      opened = null;
      active = null;
    } catch (error) {
      if (published === opened) {
        published = null;
      }
      await closeQuietly(opened);
      if (active === opened) {
        active = null;
      }
      opened = null;
      if (error instanceof DatabaseInitializationError) {
        throw error;
      }
      throw new DatabaseInitializationError('unavailable');
    }
  }

  function initialize(): Promise<void> {
    if (closePromise) {
      return closePromise.then(() => initialize());
    }
    if (published) {
      return Promise.resolve();
    }
    if (initPromise) {
      return initPromise;
    }

    const token = generation;
    initPromise = runInitialization(token).catch((error: unknown) => {
      if (token === generation) {
        initPromise = null;
        published = null;
      }
      throw error;
    });
    return initPromise;
  }

  return {
    initialize,
    getDatabase() {
      if (!published) {
        throw new DatabaseInitializationError('unavailable');
      }
      return published;
    },
    async close() {
      if (closePromise) {
        return closePromise;
      }

      generation += 1;
      closePromise = (async () => {
        const pendingInit = initPromise;
        const current = published;
        published = null;

        if (pendingInit) {
          try {
            await pendingInit;
          } catch {
            // Initialization may fail or abort because this close invalidated it.
          }
        }

        const leftover = published ?? active;
        published = null;
        active = null;
        initPromise = null;
        await closeQuietly(current ?? leftover);
      })().finally(() => {
        closePromise = null;
      });

      return closePromise;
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
