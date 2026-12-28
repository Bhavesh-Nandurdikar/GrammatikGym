import { USER_PREFERENCES_TABLE_SQL } from '../preferencesSchema';
import type { Migration } from '../types';

export const enforceIntegerPreferenceWeights: Migration = {
  version: 3,
  name: '003_enforce_integer_preference_weights',
  async up(database) {
    await database.execAsync(
      USER_PREFERENCES_TABLE_SQL.replace(
        'CREATE TABLE user_preferences',
        'CREATE TABLE user_preferences_v3',
      ),
    );
    await database.execAsync(`
      INSERT INTO user_preferences_v3 (
        id,
        cefr_level,
        daily_training_minutes,
        vocabulary_weight,
        grammar_weight,
        sentence_building_weight
      )
      SELECT
        id,
        cefr_level,
        CASE
          WHEN daily_training_minutes IS NULL THEN NULL
          ELSE CAST(daily_training_minutes AS INTEGER)
        END,
        CAST(vocabulary_weight AS INTEGER),
        CAST(grammar_weight AS INTEGER),
        CAST(sentence_building_weight AS INTEGER)
      FROM user_preferences
    `);
    await database.execAsync('DROP TABLE user_preferences');
    await database.execAsync('ALTER TABLE user_preferences_v3 RENAME TO user_preferences');
  },
};
