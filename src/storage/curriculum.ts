import type { CurriculumGroup } from '../domain/curriculum';
import type { CefrLevel } from '../domain/preferences';
import { getDatabase } from './database';
import type { DatabaseClient } from './types';

type CurriculumRow = {
  group_id: string;
  group_title: string;
  skill_id: string;
  skill_title: string;
  objective: string;
};

const SELECT_CURRICULUM = `
  SELECT
    g.id AS group_id,
    gi.title AS group_title,
    s.id AS skill_id,
    si.title AS skill_title,
    s.objective AS objective
  FROM grammar_skills s
  JOIN content_items si ON si.id = s.id
  JOIN grammar_groups g ON g.id = s.group_id
  JOIN content_items gi ON gi.id = g.id
  WHERE s.cefr_level = ? AND si.status = 'active' AND gi.status = 'active'
  ORDER BY g.position, s.position
`;

export async function readCurriculum(
  database: DatabaseClient,
  level: CefrLevel,
): Promise<CurriculumGroup[]> {
  const rows = await database.getAllAsync<CurriculumRow>(SELECT_CURRICULUM, [level]);
  const groups: CurriculumGroup[] = [];

  for (const row of rows) {
    let group = groups[groups.length - 1];
    if (group?.id !== row.group_id) {
      group = { id: row.group_id, title: row.group_title, skills: [] };
      groups.push(group);
    }
    group.skills.push({ id: row.skill_id, title: row.skill_title, objective: row.objective });
  }

  return groups;
}

export async function loadCurriculum(level: CefrLevel): Promise<CurriculumGroup[]> {
  return readCurriculum(getDatabase(), level);
}
