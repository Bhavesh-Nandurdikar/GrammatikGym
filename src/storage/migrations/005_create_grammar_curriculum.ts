import type { Migration } from '../types';

export const createGrammarCurriculum: Migration = {
  version: 5,
  name: '005_create_grammar_curriculum',
  async up(database) {
    await database.execAsync(`
      CREATE TABLE grammar_groups (
        id TEXT PRIMARY KEY NOT NULL REFERENCES content_items(id),
        position INTEGER NOT NULL CHECK (typeof(position) = 'integer' AND position >= 1)
      )
    `);
    await database.execAsync(`
      CREATE TABLE grammar_skills (
        id TEXT PRIMARY KEY NOT NULL REFERENCES content_items(id),
        group_id TEXT NOT NULL REFERENCES grammar_groups(id),
        cefr_level TEXT NOT NULL CHECK (cefr_level IN ('A1', 'A2', 'B1', 'B2')),
        position INTEGER NOT NULL CHECK (typeof(position) = 'integer' AND position >= 1),
        objective TEXT NOT NULL CHECK (length(objective) > 0)
      )
    `);
    await database.execAsync(`
      CREATE TABLE grammar_skill_prerequisites (
        skill_id TEXT NOT NULL REFERENCES grammar_skills(id),
        prerequisite_id TEXT NOT NULL REFERENCES grammar_skills(id),
        PRIMARY KEY (skill_id, prerequisite_id),
        CHECK (skill_id <> prerequisite_id)
      ) WITHOUT ROWID
    `);
  },
};
