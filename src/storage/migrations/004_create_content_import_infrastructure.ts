import type { Migration } from '../types';

export const createContentImportInfrastructure: Migration = {
  version: 4,
  name: '004_create_content_import_infrastructure',
  async up(database) {
    await database.execAsync(`
      CREATE TABLE content_state (
        id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
        content_version INTEGER NOT NULL CHECK (
          typeof(content_version) = 'integer' AND content_version >= 1
        ),
        imported_at TEXT NOT NULL CHECK (length(imported_at) > 0)
      )
    `);
    await database.execAsync(`
      CREATE TABLE content_items (
        id TEXT PRIMARY KEY NOT NULL,
        area TEXT NOT NULL CHECK (area IN ('vocabulary', 'grammar', 'sentence_building')),
        title TEXT NOT NULL CHECK (length(title) > 0),
        status TEXT NOT NULL CHECK (status IN ('active', 'retired')),
        revised_in_content_version INTEGER NOT NULL CHECK (
          typeof(revised_in_content_version) = 'integer' AND revised_in_content_version >= 1
        )
      )
    `);
  },
};
