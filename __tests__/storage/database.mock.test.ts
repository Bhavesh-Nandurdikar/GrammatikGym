import { createDatabaseSession } from '../../src/storage/database';
import { DatabaseInitializationError } from '../../src/storage/errors';
import { productionMigrations } from '../../src/storage/migrations';
import type { DatabaseClient, SqlValue } from '../../src/storage/types';

type FakeDatabase = DatabaseClient & {
  statements: string[];
  closed: boolean;
  contentStateReadStarted: Promise<void>;
};

type FakeItem = {
  id: string;
  area: string;
  title: string;
  status: string;
  revised_in_content_version: number;
};

function createFakeDatabase(options?: {
  objects?: { name: string; type: string }[];
  history?: { version: number; name: string; applied_at: string }[];
  failOnWal?: boolean;
  delayContentStateRead?: Promise<void>;
}): FakeDatabase {
  const statements: string[] = [];
  const objects = options?.objects ?? [];
  const history = options?.history ?? [];
  const items = new Map<string, FakeItem>();
  let contentState: { id: number; content_version: number; imported_at: string } | null = null;
  let closed = false;
  let markContentStateReadStarted: (() => void) | undefined;
  const contentStateReadStarted = new Promise<void>((resolve) => {
    markContentStateReadStarted = resolve;
  });

  function rememberTable(source: string): void {
    const match = source.match(/CREATE TABLE\s+(\w+)/i);
    const name = match?.[1];
    if (!name || objects.some((object) => object.name === name)) {
      return;
    }
    objects.push({ name, type: 'table' });
  }

  const database: FakeDatabase = {
    statements,
    contentStateReadStarted,
    get closed() {
      return closed;
    },
    async execAsync(source) {
      statements.push(source);
      if (options?.failOnWal && source.includes('journal_mode')) {
        throw new Error('wal failed');
      }
      rememberTable(source);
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
      if (source.includes('INSERT INTO content_items')) {
        items.set(String(params[0]), {
          id: String(params[0]),
          area: String(params[1]),
          title: String(params[2]),
          status: String(params[3]),
          revised_in_content_version: Number(params[4]),
        });
      }
      if (source.includes('UPDATE content_items') && source.includes('SET title')) {
        const current = items.get(String(params[3]));
        if (current) {
          current.title = String(params[0]);
          current.status = String(params[1]);
          current.revised_in_content_version = Number(params[2]);
        }
      }
      if (source.includes('UPDATE content_items') && source.includes('SET status')) {
        const current = items.get(String(params[2]));
        if (current) {
          current.status = String(params[0]);
          current.revised_in_content_version = Number(params[1]);
        }
      }
      if (source.includes('INSERT INTO content_state')) {
        contentState = {
          id: Number(params[0]),
          content_version: Number(params[1]),
          imported_at: String(params[2]),
        };
      }
      if (source.includes('UPDATE content_state')) {
        contentState = {
          id: 1,
          content_version: Number(params[0]),
          imported_at: String(params[1]),
        };
      }
    },
    async getFirstAsync<T>(source: string, params: readonly SqlValue[] = []) {
      statements.push(source);
      if (source.includes('sqlite_master') && source.includes('name = ?')) {
        const found = objects.find(
          (object) => object.name === params[0] && object.type === 'table',
        );
        return (found ? { name: found.name } : null) as T | null;
      }
      if (source.includes('COUNT(*)') && source.includes('content_items')) {
        return { count: items.size } as T;
      }
      if (source.includes('FROM content_state')) {
        if (options?.delayContentStateRead && contentState) {
          markContentStateReadStarted?.();
          await options.delayContentStateRead;
        }
        return contentState as T | null;
      }
      return null as T | null;
    },
    async getAllAsync<T>(source: string) {
      statements.push(source);
      if (source.includes('sqlite_master')) {
        return objects as T[];
      }
      if (source.includes('table_info(content_state)')) {
        return [
          { name: 'id', type: 'INTEGER', notnull: 1, pk: 1 },
          { name: 'content_version', type: 'INTEGER', notnull: 1, pk: 0 },
          { name: 'imported_at', type: 'TEXT', notnull: 1, pk: 0 },
        ] as T[];
      }
      if (source.includes('table_info(content_items)')) {
        return [
          { name: 'id', type: 'TEXT', notnull: 1, pk: 1 },
          { name: 'area', type: 'TEXT', notnull: 1, pk: 0 },
          { name: 'title', type: 'TEXT', notnull: 1, pk: 0 },
          { name: 'status', type: 'TEXT', notnull: 1, pk: 0 },
          { name: 'revised_in_content_version', type: 'INTEGER', notnull: 1, pk: 0 },
        ] as T[];
      }
      if (source.includes('table_info(grammar_groups)')) {
        return [
          { name: 'id', type: 'TEXT', notnull: 1, pk: 1 },
          { name: 'position', type: 'INTEGER', notnull: 1, pk: 0 },
        ] as T[];
      }
      if (source.includes('table_info(grammar_skills)')) {
        return [
          { name: 'id', type: 'TEXT', notnull: 1, pk: 1 },
          { name: 'group_id', type: 'TEXT', notnull: 1, pk: 0 },
          { name: 'cefr_level', type: 'TEXT', notnull: 1, pk: 0 },
          { name: 'position', type: 'INTEGER', notnull: 1, pk: 0 },
          { name: 'objective', type: 'TEXT', notnull: 1, pk: 0 },
        ] as T[];
      }
      if (source.includes('table_info(grammar_skill_prerequisites)')) {
        return [
          { name: 'skill_id', type: 'TEXT', notnull: 1, pk: 1 },
          { name: 'prerequisite_id', type: 'TEXT', notnull: 1, pk: 2 },
        ] as T[];
      }
      if (source.includes('table_info')) {
        return [
          { name: 'version', type: 'INTEGER', notnull: 1, pk: 1 },
          { name: 'name', type: 'TEXT', notnull: 1, pk: 0 },
          { name: 'applied_at', type: 'TEXT', notnull: 1, pk: 0 },
        ] as T[];
      }
      if (source.includes('FROM content_state')) {
        return (contentState ? [contentState] : []) as T[];
      }
      if (source.includes('FROM content_items')) {
        return [...items.values()] as T[];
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

  it('rechecks initialization generation after the final content-state read', async () => {
    let releaseRead: (() => void) | undefined;
    const delayedRead = new Promise<void>((resolve) => {
      releaseRead = resolve;
    });
    const fake = createFakeDatabase({ delayContentStateRead: delayedRead });
    const session = createDatabaseSession({
      open: async () => fake,
    });

    const pendingInit = session.initialize();
    await fake.contentStateReadStarted;
    const closing = session.close();
    expect(() => session.getDatabase()).toThrow(DatabaseInitializationError);

    releaseRead?.();
    await closing;
    await expect(pendingInit).rejects.toBeInstanceOf(DatabaseInitializationError);
    expect(fake.closed).toBe(true);
    expect(() => session.getDatabase()).toThrow(DatabaseInitializationError);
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
