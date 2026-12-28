import type { Migration } from '../types';

export const createSchemaMigrations: Migration = {
  version: 1,
  name: '001_create_schema_migrations',
  async up(database) {
    await database.execAsync(`
      CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      )
    `);
  },
};
