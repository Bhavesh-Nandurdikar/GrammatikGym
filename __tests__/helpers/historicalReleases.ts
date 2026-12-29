import type { ContentCatalog } from '../../src/content/manifest';
import { createSchemaMigrations } from '../../src/storage/migrations/001_create_schema_migrations';
import { createUserPreferences } from '../../src/storage/migrations/002_create_user_preferences';
import { enforceIntegerPreferenceWeights } from '../../src/storage/migrations/003_enforce_integer_preference_weights';
import { createContentImportInfrastructure } from '../../src/storage/migrations/004_create_content_import_infrastructure';
import type { Migration } from '../../src/storage/types';
import { VERSION_ONE_ITEMS, createCatalog } from './contentCatalogs';

// The exact migrations of earlier releases. Do not extend these lists with later migrations.
export const f005Migrations: readonly Migration[] = [
  createSchemaMigrations,
  createUserPreferences,
  enforceIntegerPreferenceWeights,
];

export const f006Migrations: readonly Migration[] = [
  ...f005Migrations,
  createContentImportInfrastructure,
];

// Session options that reproduce the F006 release: schema 4 with content version 1.
export const f006Release = {
  migrations: f006Migrations,
  bundledContentVersion: 1,
  loadCatalog: (): ContentCatalog => createCatalog(1, VERSION_ONE_ITEMS),
};
