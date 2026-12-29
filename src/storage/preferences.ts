import {
  assertValidPreferences,
  normalizeUserPreferences,
  parsePreferenceRow,
  preferencesEqual,
  type PreferenceRow,
  type UserPreferences,
} from '../domain/preferences';
import { getDatabase } from './database';
import type { DatabaseClient } from './types';

export type PreferencesFailureKind = 'unavailable' | 'invalid';

export class PreferencesError extends Error {
  readonly kind: PreferencesFailureKind;

  constructor(kind: PreferencesFailureKind) {
    super(
      kind === 'invalid'
        ? 'Saved preferences could not be read.'
        : 'Preferences could not be saved.',
    );
    this.name = 'PreferencesError';
    this.kind = kind;
  }
}

export type PreferenceStore = {
  load: () => Promise<UserPreferences>;
  save: (preferences: UserPreferences) => Promise<void>;
  flush: () => Promise<void>;
  wait: () => Promise<void>;
};

const SELECT_PREFERENCES = `
  SELECT
    cefr_level,
    daily_training_minutes,
    vocabulary_weight,
    grammar_weight,
    sentence_building_weight
  FROM user_preferences
  WHERE id = ?
`;

const UPDATE_PREFERENCES = `
  UPDATE user_preferences
  SET
    cefr_level = ?,
    daily_training_minutes = ?,
    vocabulary_weight = ?,
    grammar_weight = ?,
    sentence_building_weight = ?
  WHERE id = ?
`;

function loadFailure(kind: PreferencesFailureKind): PreferencesError {
  const error = new PreferencesError(kind);
  if (kind === 'unavailable') {
    error.message = 'Preferences could not be loaded.';
  }
  return error;
}

export async function readPreferences(database: DatabaseClient): Promise<UserPreferences> {
  let row: PreferenceRow | null;
  try {
    row = await database.getFirstAsync<PreferenceRow>(SELECT_PREFERENCES, [1]);
  } catch {
    throw loadFailure('unavailable');
  }

  if (!row) {
    throw loadFailure('unavailable');
  }

  try {
    return parsePreferenceRow(row);
  } catch {
    throw loadFailure('invalid');
  }
}

export async function writePreferences(
  database: DatabaseClient,
  preferences: UserPreferences,
): Promise<void> {
  let valid: UserPreferences;
  try {
    valid = normalizeUserPreferences(assertValidPreferences(preferences));
  } catch {
    throw new PreferencesError('invalid');
  }

  try {
    await database.runAsync(UPDATE_PREFERENCES, [
      valid.cefrLevel,
      valid.dailyTrainingMinutes,
      valid.focusWeights.vocabulary,
      valid.focusWeights.grammar,
      valid.focusWeights.sentenceBuilding,
      1,
    ]);
  } catch {
    throw new PreferencesError('unavailable');
  }

  let stored: UserPreferences;
  try {
    stored = await readPreferences(database);
  } catch {
    throw new PreferencesError('unavailable');
  }

  if (!preferencesEqual(stored, valid)) {
    throw new PreferencesError('unavailable');
  }
}

export function createPreferenceStore(getClient: () => DatabaseClient): PreferenceStore {
  let queue: Promise<void> = Promise.resolve();
  let lastSave: Promise<void> = Promise.resolve();

  return {
    load() {
      return readPreferences(getClient());
    },
    save(preferences) {
      let snapshot: UserPreferences;
      try {
        snapshot = assertValidPreferences(preferences);
      } catch {
        return Promise.reject(new PreferencesError('invalid'));
      }

      const run = queue.then(() => writePreferences(getClient(), snapshot));
      lastSave = run;
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    flush() {
      return queue.then(() => lastSave);
    },
    wait() {
      return queue;
    },
  };
}

let defaultStore: PreferenceStore | null = null;

function getDefaultStore(): PreferenceStore {
  defaultStore ??= createPreferenceStore(() => getDatabase());
  return defaultStore;
}

export function loadUserPreferences(): Promise<UserPreferences> {
  return getDefaultStore().load();
}

export function enqueuePreferenceSave(preferences: UserPreferences): Promise<void> {
  return getDefaultStore().save(preferences);
}

export function flushPreferenceWrites(): Promise<void> {
  return getDefaultStore().flush();
}

export function waitForPreferenceWrites(): Promise<void> {
  return getDefaultStore().wait();
}

export function getUserSafePreferencesErrorMessage(error: unknown): string {
  if (error instanceof PreferencesError) {
    return error.message;
  }

  return 'Preferences could not be loaded.';
}
