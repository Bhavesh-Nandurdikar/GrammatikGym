export const USER_PREFERENCES_TABLE_SQL = `
  CREATE TABLE user_preferences (
    id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
    cefr_level TEXT NOT NULL CHECK (cefr_level IN ('A1', 'A2', 'B1', 'B2')),
    daily_training_minutes INTEGER CHECK (
      daily_training_minutes IS NULL
      OR (
        typeof(daily_training_minutes) = 'integer'
        AND daily_training_minutes IN (10, 20, 30, 60)
      )
    ),
    vocabulary_weight INTEGER NOT NULL CHECK (
      typeof(vocabulary_weight) = 'integer'
      AND vocabulary_weight >= 0
      AND vocabulary_weight <= 100
    ),
    grammar_weight INTEGER NOT NULL CHECK (
      typeof(grammar_weight) = 'integer'
      AND grammar_weight >= 0
      AND grammar_weight <= 100
    ),
    sentence_building_weight INTEGER NOT NULL CHECK (
      typeof(sentence_building_weight) = 'integer'
      AND sentence_building_weight >= 0
      AND sentence_building_weight <= 100
    ),
    CHECK (vocabulary_weight + grammar_weight + sentence_building_weight > 0)
  )
`;
