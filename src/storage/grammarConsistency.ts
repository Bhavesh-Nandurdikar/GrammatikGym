import { GRAMMAR_DETAILS_CONTENT_VERSION } from '../content/manifest';
import type { DatabaseClient } from './types';

// Both queries return a row only when the installed grammar data is inconsistent.
const UNEXPECTED_GRAMMAR_ROWS = `
  SELECT 1 AS problem
  WHERE EXISTS (SELECT 1 FROM grammar_groups)
    OR EXISTS (SELECT 1 FROM grammar_skills)
    OR EXISTS (SELECT 1 FROM grammar_skill_prerequisites)
`;

const INCONSISTENT_GRAMMAR_ROWS = `
  SELECT 1 AS problem
  WHERE NOT EXISTS (
      SELECT 1 FROM grammar_groups g
      JOIN content_items i ON i.id = g.id
      WHERE i.status = 'active'
    )
    OR NOT EXISTS (
      SELECT 1 FROM grammar_skills s
      JOIN content_items i ON i.id = s.id
      WHERE i.status = 'active'
    )
    -- An active grammar record without typed details.
    OR EXISTS (
      SELECT 1 FROM content_items i
      WHERE i.area = 'grammar' AND i.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM grammar_groups g WHERE g.id = i.id)
        AND NOT EXISTS (SELECT 1 FROM grammar_skills s WHERE s.id = i.id)
    )
    -- Typed details without a grammar registry record.
    OR EXISTS (
      SELECT 1 FROM (SELECT id FROM grammar_groups UNION ALL SELECT id FROM grammar_skills) t
      LEFT JOIN content_items i ON i.id = t.id
      WHERE i.id IS NULL OR i.area <> 'grammar'
    )
    OR EXISTS (SELECT 1 FROM grammar_groups g JOIN grammar_skills s ON s.id = g.id)
    -- A skill without its group, or an active skill in a retired group.
    OR EXISTS (
      SELECT 1 FROM grammar_skills s
      LEFT JOIN grammar_groups g ON g.id = s.group_id
      WHERE g.id IS NULL
    )
    OR EXISTS (
      SELECT 1 FROM grammar_skills s
      JOIN content_items i ON i.id = s.id
      JOIN content_items gi ON gi.id = s.group_id
      WHERE i.status = 'active' AND gi.status <> 'active'
    )
    -- An active group without active skills.
    OR EXISTS (
      SELECT 1 FROM grammar_groups g
      JOIN content_items gi ON gi.id = g.id
      WHERE gi.status = 'active'
        AND NOT EXISTS (
          SELECT 1 FROM grammar_skills s
          JOIN content_items i ON i.id = s.id
          WHERE s.group_id = g.id AND i.status = 'active'
        )
    )
    -- A link to a missing skill, or from an active skill to a retired one.
    OR EXISTS (
      SELECT 1 FROM grammar_skill_prerequisites p
      LEFT JOIN grammar_skills s ON s.id = p.skill_id
      LEFT JOIN grammar_skills r ON r.id = p.prerequisite_id
      WHERE s.id IS NULL OR r.id IS NULL
    )
    OR EXISTS (
      SELECT 1 FROM grammar_skill_prerequisites p
      JOIN content_items i ON i.id = p.skill_id
      JOIN content_items r ON r.id = p.prerequisite_id
      WHERE i.status = 'active' AND r.status <> 'active'
    )
`;

/**
 * Checks installed grammar rows without loading the bundled catalogue. Grammar tables must be empty
 * until the first content release that fills them. The caller confirms that the tables exist.
 */
export async function isGrammarDataConsistent(
  database: DatabaseClient,
  contentVersion: number | null,
): Promise<boolean> {
  const detailsExpected =
    contentVersion !== null && contentVersion >= GRAMMAR_DETAILS_CONTENT_VERSION;
  const problem = await database.getFirstAsync<{ problem: number }>(
    detailsExpected ? INCONSISTENT_GRAMMAR_ROWS : UNEXPECTED_GRAMMAR_ROWS,
  );
  return problem === null;
}
