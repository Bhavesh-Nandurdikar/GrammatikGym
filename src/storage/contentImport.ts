import type { ContentCatalog, ContentItemRow } from '../content/manifest';
import { DatabaseInitializationError } from './errors';
import type { DatabaseClient } from './types';

function unavailable(): never {
  throw new DatabaseInitializationError('unavailable');
}

async function readItems(database: DatabaseClient): Promise<Map<string, ContentItemRow>> {
  const rows = await database.getAllAsync<ContentItemRow>(
    `SELECT id, area, title, status, revised_in_content_version
     FROM content_items`,
  );
  return new Map(rows.map((row) => [row.id, row]));
}

export async function importContentCatalog(
  database: DatabaseClient,
  catalog: ContentCatalog,
): Promise<void> {
  await database.withTransactionAsync(async () => {
    const installed = await database.getFirstAsync<{ content_version: number }>(
      'SELECT content_version FROM content_state WHERE id = ?',
      [1],
    );
    if (installed) {
      if (installed.content_version > catalog.contentVersion) {
        throw new DatabaseInitializationError('unsupported');
      }
      if (installed.content_version === catalog.contentVersion) {
        return;
      }
    }

    const existing = await readItems(database);
    const incomingIds = new Set(catalog.items.map((item) => item.id));

    for (const item of catalog.items) {
      const current = existing.get(item.id);
      if (!current) {
        await database.runAsync(
          `INSERT INTO content_items (
             id, area, title, status, revised_in_content_version
           ) VALUES (?, ?, ?, ?, ?)`,
          [item.id, item.area, item.title, item.status, catalog.contentVersion],
        );
        continue;
      }

      if (current.area !== item.area) {
        unavailable();
      }

      const changed = current.title !== item.title || current.status !== item.status;
      if (!changed) {
        continue;
      }

      await database.runAsync(
        `UPDATE content_items
         SET title = ?, status = ?, revised_in_content_version = ?
         WHERE id = ?`,
        [item.title, item.status, catalog.contentVersion, item.id],
      );
    }

    for (const current of existing.values()) {
      if (incomingIds.has(current.id) || current.status === 'retired') {
        continue;
      }

      await database.runAsync(
        `UPDATE content_items
         SET status = ?, revised_in_content_version = ?
         WHERE id = ?`,
        ['retired', catalog.contentVersion, current.id],
      );
    }

    const importedAt = new Date().toISOString();
    const state = await database.getFirstAsync<{ id: number }>(
      'SELECT id FROM content_state WHERE id = ?',
      [1],
    );
    if (state) {
      await database.runAsync(
        'UPDATE content_state SET content_version = ?, imported_at = ? WHERE id = ?',
        [catalog.contentVersion, importedAt, 1],
      );
    } else {
      await database.runAsync(
        'INSERT INTO content_state (id, content_version, imported_at) VALUES (?, ?, ?)',
        [1, catalog.contentVersion, importedAt],
      );
    }
  });
}

export async function readInstalledContentVersion(
  database: DatabaseClient,
): Promise<{ contentVersion: number; importedAt: string } | null> {
  const row = await database.getFirstAsync<{ content_version: number; imported_at: string }>(
    'SELECT content_version, imported_at FROM content_state WHERE id = ?',
    [1],
  );
  if (!row) {
    return null;
  }
  return { contentVersion: row.content_version, importedAt: row.imported_at };
}
