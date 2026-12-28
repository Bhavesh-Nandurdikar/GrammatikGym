import type { Migration } from '../types';

export const createUserPreferences: Migration = {
  version: 2,
  name: '002_create_user_preferences',
  async up(database) {
    await database.execAsync(`
      CREATE TABLE user_preferences (
        id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
        cefr_level TEXT NOT NULL CHECK (cefr_level IN ('A1', 'A2', 'B1', 'B2')),
        daily_training_minutes INTEGER CHECK (
          daily_training_minutes IS NULL
          OR daily_training_minutes IN (10, 20, 30, 60)
        ),
        vocabulary_weight INTEGER NOT NULL CHECK (
          vocabulary_weight >= 0 AND vocabulary_weight <= 100
        ),
        grammar_weight INTEGER NOT NULL CHECK (
          grammar_weight >= 0 AND grammar_weight <= 100
        ),
        sentence_building_weight INTEGER NOT NULL CHECK (
          sentence_building_weight >= 0 AND sentence_building_weight <= 100
        ),
        CHECK (vocabulary_weight + grammar_weight + sentence_building_weight > 0)
      )
    `);
    await database.runAsync(
      `INSERT INTO user_preferences (
        id,
        cefr_level,
        daily_training_minutes,
        vocabulary_weight,
        grammar_weight,
        sentence_building_weight
      )
      SELECT ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM user_preferences WHERE id = ?)`,
      [1, 'A1', 10, 40, 40, 20, 1],
    );
  },
};
