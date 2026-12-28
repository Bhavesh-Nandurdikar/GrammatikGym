import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import type { DatabaseClient, SqlValue } from '../../src/storage/types';

export type NodeSqliteHandle = {
  client: DatabaseClient;
  filePath: string;
};

function toParams(params: readonly SqlValue[] = []): SqlValue[] {
  return [...params];
}

export function createTempDatabasePath(): { directory: string; filePath: string } {
  const directory = mkdtempSync(join(tmpdir(), 'grammatikgym-sqlite-'));
  return {
    directory,
    filePath: join(directory, 'grammatikgym.db'),
  };
}

export function removeTempDirectory(directory: string): void {
  rmSync(directory, { recursive: true, force: true });
}

export function openNodeDatabase(filePath: string): DatabaseClient {
  const database = new DatabaseSync(filePath, {
    enableForeignKeyConstraints: false,
  });

  return {
    async execAsync(source) {
      database.exec(source);
    },
    async runAsync(source, params = []) {
      database.prepare(source).run(...toParams(params));
    },
    async getFirstAsync<T>(source: string, params: readonly SqlValue[] = []) {
      const row = database.prepare(source).get(...toParams(params));
      return (row as T | undefined) ?? null;
    },
    async getAllAsync<T>(source: string, params: readonly SqlValue[] = []) {
      return database.prepare(source).all(...toParams(params)) as T[];
    },
    async withTransactionAsync(task) {
      database.exec('BEGIN');
      try {
        await task();
        database.exec('COMMIT');
      } catch (error) {
        try {
          database.exec('ROLLBACK');
        } catch {
          // Preserve the original failure if rollback also fails.
        }
        throw error;
      }
    },
    async closeAsync() {
      database.close();
    },
  };
}

export async function withRawDatabase<T>(
  filePath: string,
  task: (database: DatabaseClient) => Promise<T>,
): Promise<T> {
  const database = openNodeDatabase(filePath);
  try {
    return await task(database);
  } finally {
    await database.closeAsync();
  }
}
