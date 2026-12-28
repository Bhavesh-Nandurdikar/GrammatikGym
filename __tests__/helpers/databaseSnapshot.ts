import { statSync } from 'node:fs';

import type { DatabaseClient } from '../../src/storage/types';

export type DatabaseSnapshot = {
  journalMode: string;
  objects: { name: string; type: string; sql: string | null }[];
  tables: Record<string, unknown[]>;
};

export async function snapshotDatabase(database: DatabaseClient): Promise<DatabaseSnapshot> {
  const journal = await database.getFirstAsync<{ journal_mode: string }>('PRAGMA journal_mode');
  const objects = await database.getAllAsync<{ name: string; type: string; sql: string | null }>(
    "SELECT name, type, sql FROM sqlite_master WHERE lower(substr(name, 1, 7)) <> 'sqlite_' ORDER BY name, type",
  );

  const tables: Record<string, unknown[]> = {};
  for (const object of objects) {
    if (object.type === 'table') {
      tables[object.name] = await database.getAllAsync(`SELECT * FROM ${object.name}`);
    }
  }

  return {
    journalMode: journal?.journal_mode ?? '',
    objects,
    tables,
  };
}

export function fileSize(path: string): number {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
}

export function measureDatabaseFiles(filePath: string): {
  database: number;
  wal: number;
  shm: number;
  total: number;
} {
  const database = fileSize(filePath);
  const wal = fileSize(`${filePath}-wal`);
  const shm = fileSize(`${filePath}-shm`);
  return {
    database,
    wal,
    shm,
    total: database + wal + shm,
  };
}
