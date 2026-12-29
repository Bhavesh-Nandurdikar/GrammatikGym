import { createSchemaMigrations } from './migrations/001_create_schema_migrations';
import { createUserPreferences } from './migrations/002_create_user_preferences';
import { enforceIntegerPreferenceWeights } from './migrations/003_enforce_integer_preference_weights';
import { createContentImportInfrastructure } from './migrations/004_create_content_import_infrastructure';
import { createGrammarCurriculum } from './migrations/005_create_grammar_curriculum';
import type { Migration } from './types';

export const DATABASE_VERSION = 5;
export const CONTENT_TABLES_SCHEMA_VERSION = 4;

export const productionMigrations: readonly Migration[] = [
  createSchemaMigrations,
  createUserPreferences,
  enforceIntegerPreferenceWeights,
  createContentImportInfrastructure,
  createGrammarCurriculum,
];
