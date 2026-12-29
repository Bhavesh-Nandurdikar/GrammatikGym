import { createSchemaMigrations } from './migrations/001_create_schema_migrations';
import { createUserPreferences } from './migrations/002_create_user_preferences';
import { enforceIntegerPreferenceWeights } from './migrations/003_enforce_integer_preference_weights';
import type { Migration } from './types';

export const DATABASE_VERSION = 3;

export const productionMigrations: readonly Migration[] = [
  createSchemaMigrations,
  createUserPreferences,
  enforceIntegerPreferenceWeights,
];
