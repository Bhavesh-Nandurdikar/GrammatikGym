import { DatabaseInitializationError } from './errors';
import type { DatabaseClient, Migration } from './types';

type MasterObject = {
  name: string;
  type: string;
};

type TableColumn = {
  name: string;
  type: string;
  notnull: number;
  pk: number;
};

type MigrationRow = {
  version: number;
  name: string;
  applied_at: string;
};

const EXPECTED_COLUMNS = [
  { name: 'version', type: 'INTEGER', notnull: 1, pk: 1 },
  { name: 'name', type: 'TEXT', notnull: 1, pk: 0 },
  { name: 'applied_at', type: 'TEXT', notnull: 1, pk: 0 },
] as const;

function unsupported(): never {
  throw new DatabaseInitializationError('unsupported');
}

function isRecognisedHistoryTable(columns: TableColumn[]): boolean {
  if (columns.length !== EXPECTED_COLUMNS.length) {
    return false;
  }

  return EXPECTED_COLUMNS.every((expected, index) => {
    const column = columns[index];
    return (
      column !== undefined &&
      column.name === expected.name &&
      column.type.toUpperCase() === expected.type &&
      column.notnull === expected.notnull &&
      column.pk === expected.pk
    );
  });
}

export function assertMigrationRegistry(migrations: readonly Migration[]): void {
  migrations.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new DatabaseInitializationError('unavailable');
    }
  });
}

export async function inspectDatabaseCompatibility(
  database: DatabaseClient,
  migrations: readonly Migration[],
): Promise<MigrationRow[]> {
  const objects = await database.getAllAsync<MasterObject>(
    "SELECT name, type FROM sqlite_master WHERE lower(substr(name, 1, 7)) <> 'sqlite_' ORDER BY name",
  );

  if (objects.length === 0) {
    return [];
  }

  const historyTable = objects.find(
    (object) => object.name === 'schema_migrations' && object.type === 'table',
  );
  if (!historyTable) {
    unsupported();
  }

  const columns = await database.getAllAsync<TableColumn>('PRAGMA table_info(schema_migrations)');
  if (!isRecognisedHistoryTable(columns)) {
    unsupported();
  }

  const rows = await database.getAllAsync<MigrationRow>(
    'SELECT version, name, applied_at FROM schema_migrations ORDER BY version ASC',
  );
  if (rows.length === 0) {
    unsupported();
  }

  const latestSupportedVersion = migrations[migrations.length - 1]?.version ?? 0;

  rows.forEach((row, index) => {
    const expectedVersion = index + 1;
    if (row.version !== expectedVersion) {
      unsupported();
    }
    if (typeof row.applied_at !== 'string' || row.applied_at.length === 0) {
      unsupported();
    }

    const registered = migrations.find((migration) => migration.version === row.version);
    if (!registered || registered.name !== row.name) {
      unsupported();
    }
  });

  const highestApplied = rows[rows.length - 1]?.version ?? 0;
  if (highestApplied > latestSupportedVersion) {
    unsupported();
  }

  return rows;
}
