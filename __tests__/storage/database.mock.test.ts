import { createDatabaseSession } from '../../src/storage/database';
import { DatabaseInitializationError } from '../../src/storage/errors';
import { productionMigrations } from '../../src/storage/migrations';
import type { DatabaseClient } from '../../src/storage/types';

type FakeDatabase = DatabaseClient & {
  statements: string[];
  closed: boolean;
};

function createFakeDatabase(options?: {
  objects?: { name: string; type: string }[];
  history?: { version: number; name: string; applied_at: string }[];
  failOnWal?: boolean;
}): FakeDatabase {
  const statements: string[] = [];
  const objects = options?.objects ?? [];
  const history = options?.history ?? [];
  let closed = false;

  const database: FakeDatabase = {
    statements,
    get closed() {
      return closed;
    },
    async execAsync(source) {
      statements.push(source);
      if (options?.failOnWal && source.includes('journal_mode')) {
        throw new Error('wal failed');
      }
      if (source.includes('CREATE TABLE schema_migrations')) {
        objects.splice(0, objects.length, { name: 'schema_migrations', type: 'table' });
      }
    },
    async runAsync(source, params = []) {
      statements.push(source);
      if (source.includes('INSERT INTO schema_migrations')) {
        history.push({
          version: Number(params[0]),
          name: String(params[1]),
          applied_at: String(params[2]),
        });
      }
    },
    async getFirstAsync<T>() {
      return null as T | null;
    },
    async getAllAsync<T>(source: string) {
      statements.push(source);
      if (source.includes('sqlite_master')) {
        return objects as T[];
      }
      if (source.includes('table_info')) {
        return [
          { name: 'version', type: 'INTEGER', notnull: 1, pk: 1 },
          { name: 'name', type: 'TEXT', notnull: 1, pk: 0 },
          { name: 'applied_at', type: 'TEXT', notnull: 1, pk: 0 },
        ] as T[];
      }
      if (source.includes('schema_migrations')) {
        return history as T[];
      }
      return [] as T[];
    },
    async withTransactionAsync(task) {
      statements.push('BEGIN');
      await task();
      statements.push('COMMIT');
    },
    async closeAsync() {
      closed = true;
    },
  };

  return database;
}

describe('mocked database initialization', () => {
  it('validates compatibility before changing journal mode or schema', async () => {
    const fake = createFakeDatabase({
      objects: [{ name: 'leftover', type: 'table' }],
    });
    const session = createDatabaseSession({
      open: async () => fake,
    });

    await expect(session.initialize()).rejects.toBeInstanceOf(DatabaseInitializationError);

    expect(fake.statements.some((statement) => statement.includes('journal_mode'))).toBe(false);
    expect(fake.statements.some((statement) => statement.includes('CREATE TABLE'))).toBe(false);
    expect(fake.closed).toBe(true);
  });

  it('does not publish a connection before initialization succeeds', async () => {
    let releaseOpen: (() => void) | undefined;
    const opened = new Promise<void>((resolve) => {
      releaseOpen = resolve;
    });
    const fake = createFakeDatabase();
    const session = createDatabaseSession({
      open: async () => {
        await opened;
        return fake;
      },
    });

    const pending = session.initialize();
    expect(() => session.getDatabase()).toThrow(DatabaseInitializationError);
    releaseOpen?.();
    await pending;
    expect(session.getDatabase()).toBe(fake);
  });

  it('shares one in-flight initialization promise', async () => {
    let openCount = 0;
    const fake = createFakeDatabase();
    const session = createDatabaseSession({
      open: async () => {
        openCount += 1;
        return fake;
      },
    });

    const first = session.initialize();
    const second = session.initialize();
    expect(first).toBe(second);
    await Promise.all([first, second]);
    expect(openCount).toBe(1);
  });

  it('clears failed state so Retry can open a new connection', async () => {
    const first = createFakeDatabase({ failOnWal: true });
    const second = createFakeDatabase();
    const opened: FakeDatabase[] = [];
    const session = createDatabaseSession({
      open: async () => {
        const next = opened.length === 0 ? first : second;
        opened.push(next);
        return next;
      },
    });

    await expect(session.initialize()).rejects.toBeInstanceOf(DatabaseInitializationError);
    expect(first.closed).toBe(true);
    expect(() => session.getDatabase()).toThrow(DatabaseInitializationError);

    await session.initialize();
    expect(opened).toHaveLength(2);
    expect(session.getDatabase()).toBe(second);
  });

  it('does not publish a stale connection if close runs during initialization', async () => {
    let releaseOpen: (() => void) | undefined;
    const opened = new Promise<void>((resolve) => {
      releaseOpen = resolve;
    });
    const fake = createFakeDatabase();
    let openCount = 0;
    const session = createDatabaseSession({
      open: async () => {
        openCount += 1;
        await opened;
        return fake;
      },
    });

    const pendingInit = session.initialize();
    const closing = session.close();
    expect(openCount).toBe(1);

    releaseOpen?.();
    await closing;
    await expect(pendingInit).rejects.toBeInstanceOf(DatabaseInitializationError);
    expect(fake.closed).toBe(true);
    expect(() => session.getDatabase()).toThrow(DatabaseInitializationError);
    expect(openCount).toBe(1);
  });

  it('does not open a duplicate connection if initialize is called while close is in progress', async () => {
    let releaseOpen: (() => void) | undefined;
    const firstOpen = new Promise<void>((resolve) => {
      releaseOpen = resolve;
    });
    const first = createFakeDatabase();
    const second = createFakeDatabase();
    let openCount = 0;
    const session = createDatabaseSession({
      open: async () => {
        openCount += 1;
        if (openCount === 1) {
          await firstOpen;
          return first;
        }
        return second;
      },
    });

    const pendingInit = session.initialize();
    const closing = session.close();
    const overlappingInit = session.initialize();
    expect(openCount).toBe(1);

    releaseOpen?.();
    await closing;
    await expect(pendingInit).rejects.toBeInstanceOf(DatabaseInitializationError);
    await overlappingInit;

    expect(openCount).toBe(2);
    expect(first.closed).toBe(true);
    expect(session.getDatabase()).toBe(second);
  });

  it('never deletes or resets the database during initialization failure', async () => {
    const fake = createFakeDatabase({
      objects: [{ name: 'leftover', type: 'table' }],
    });
    const session = createDatabaseSession({
      migrations: productionMigrations,
      open: async () => fake,
    });

    await expect(session.initialize()).rejects.toMatchObject({ kind: 'unsupported' });
    expect(fake.statements.join('\n')).not.toMatch(/DROP TABLE|DELETE FROM|deleteDatabase/i);
  });
});
