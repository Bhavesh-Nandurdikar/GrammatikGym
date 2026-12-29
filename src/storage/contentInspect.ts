import {
  GRAMMAR_DETAILS_CONTENT_VERSION,
  GRAMMAR_TABLES_SCHEMA_VERSION,
} from '../content/manifest';
import { DatabaseInitializationError } from './errors';
import { isGrammarDataConsistent } from './grammarConsistency';
import { CONTENT_TABLES_SCHEMA_VERSION } from './migrations';
import type { DatabaseClient } from './types';

export type InstalledContentStatus = 'absent' | 'uninitialized' | 'ready';

type TableColumn = {
  name: string;
  type: string;
  notnull: number;
  pk: number;
};

type ContentStateRecord = {
  id: unknown;
  content_version: unknown;
  imported_at: unknown;
};

const CONTENT_STATE_COLUMNS = [
  { name: 'id', type: 'INTEGER', notnull: 1, pk: 1 },
  { name: 'content_version', type: 'INTEGER', notnull: 1, pk: 0 },
  { name: 'imported_at', type: 'TEXT', notnull: 1, pk: 0 },
] as const;

const CONTENT_ITEM_COLUMNS = [
  { name: 'id', type: 'TEXT', notnull: 1, pk: 1 },
  { name: 'area', type: 'TEXT', notnull: 1, pk: 0 },
  { name: 'title', type: 'TEXT', notnull: 1, pk: 0 },
  { name: 'status', type: 'TEXT', notnull: 1, pk: 0 },
  { name: 'revised_in_content_version', type: 'INTEGER', notnull: 1, pk: 0 },
] as const;

const GRAMMAR_TABLE_COLUMNS = {
  grammar_groups: [
    { name: 'id', type: 'TEXT', notnull: 1, pk: 1 },
    { name: 'position', type: 'INTEGER', notnull: 1, pk: 0 },
  ],
  grammar_skills: [
    { name: 'id', type: 'TEXT', notnull: 1, pk: 1 },
    { name: 'group_id', type: 'TEXT', notnull: 1, pk: 0 },
    { name: 'cefr_level', type: 'TEXT', notnull: 1, pk: 0 },
    { name: 'position', type: 'INTEGER', notnull: 1, pk: 0 },
    { name: 'objective', type: 'TEXT', notnull: 1, pk: 0 },
  ],
  grammar_skill_prerequisites: [
    { name: 'skill_id', type: 'TEXT', notnull: 1, pk: 1 },
    { name: 'prerequisite_id', type: 'TEXT', notnull: 1, pk: 2 },
  ],
} as const;

function unsupported(): never {
  throw new DatabaseInitializationError('unsupported');
}

function columnsMatch(
  columns: TableColumn[],
  expected: readonly { name: string; type: string; notnull: number; pk: number }[],
): boolean {
  if (columns.length !== expected.length) {
    return false;
  }

  return expected.every((column, index) => {
    const actual = columns[index];
    return (
      actual !== undefined &&
      actual.name === column.name &&
      actual.type.toUpperCase() === column.type &&
      actual.notnull === column.notnull &&
      actual.pk === column.pk
    );
  });
}

async function tableExists(database: DatabaseClient, name: string): Promise<boolean> {
  const row = await database.getFirstAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    [name],
  );
  return row?.name === name;
}

async function assertGrammarTables(database: DatabaseClient, expected: boolean): Promise<void> {
  for (const [name, columns] of Object.entries(GRAMMAR_TABLE_COLUMNS)) {
    if ((await tableExists(database, name)) !== expected) {
      unsupported();
    }
    if (
      expected &&
      !columnsMatch(await database.getAllAsync<TableColumn>(`PRAGMA table_info(${name})`), columns)
    ) {
      unsupported();
    }
  }
}

export async function inspectInstalledContent(
  database: DatabaseClient,
  bundledContentVersion: number,
  appliedSchemaVersion: number,
  supportedSchemaVersion: number,
): Promise<{ status: InstalledContentStatus; contentVersion: number | null }> {
  const hasGrammarTables = appliedSchemaVersion >= GRAMMAR_TABLES_SCHEMA_VERSION;
  await assertGrammarTables(database, hasGrammarTables);

  const hasState = await tableExists(database, 'content_state');
  const hasItems = await tableExists(database, 'content_items');
  const schemaRequiresContentTables = appliedSchemaVersion >= CONTENT_TABLES_SCHEMA_VERSION;

  if (!schemaRequiresContentTables) {
    if (hasState || hasItems) {
      unsupported();
    }
    return { status: 'absent', contentVersion: null };
  }

  if (!hasState || !hasItems) {
    unsupported();
  }

  const stateColumns = await database.getAllAsync<TableColumn>('PRAGMA table_info(content_state)');
  const itemColumns = await database.getAllAsync<TableColumn>('PRAGMA table_info(content_items)');
  if (
    !columnsMatch(stateColumns, CONTENT_STATE_COLUMNS) ||
    !columnsMatch(itemColumns, CONTENT_ITEM_COLUMNS)
  ) {
    unsupported();
  }

  const stateRows = await database.getAllAsync<ContentStateRecord>(
    'SELECT id, content_version, imported_at FROM content_state',
  );
  const itemCountRow = await database.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM content_items',
  );
  const itemCount = Number(itemCountRow?.count ?? 0);

  if (stateRows.length === 0) {
    if (itemCount > 0) {
      unsupported();
    }
    if (hasGrammarTables && !(await isGrammarDataConsistent(database, null))) {
      unsupported();
    }
    return { status: 'uninitialized', contentVersion: null };
  }

  if (stateRows.length !== 1) {
    unsupported();
  }

  const state = stateRows[0];
  if (
    !state ||
    state.id !== 1 ||
    typeof state.content_version !== 'number' ||
    !Number.isInteger(state.content_version) ||
    state.content_version < 1 ||
    typeof state.imported_at !== 'string' ||
    state.imported_at.length === 0
  ) {
    unsupported();
  }

  if (itemCount === 0) {
    unsupported();
  }

  if (state.content_version > bundledContentVersion) {
    unsupported();
  }

  if (hasGrammarTables) {
    if (!(await isGrammarDataConsistent(database, state.content_version))) {
      unsupported();
    }
  } else if (
    supportedSchemaVersion >= GRAMMAR_TABLES_SCHEMA_VERSION &&
    state.content_version >= GRAMMAR_DETAILS_CONTENT_VERSION
  ) {
    // Content that needs typed grammar details cannot have been imported without their tables.
    unsupported();
  }

  return { status: 'ready', contentVersion: state.content_version };
}
