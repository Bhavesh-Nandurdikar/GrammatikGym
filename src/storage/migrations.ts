import { createSchemaMigrations } from './migrations/001_create_schema_migrations';
import type { Migration } from './types';

export const DATABASE_VERSION = 1;

export const productionMigrations: readonly Migration[] = [createSchemaMigrations];
