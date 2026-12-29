import {
  GRAMMAR_TABLES_SCHEMA_VERSION,
  type ContentCatalog,
  type ContentItem,
  type ContentItemRow,
} from '../content/manifest';
import { DatabaseInitializationError } from './errors';
import { isGrammarDataConsistent } from './grammarConsistency';
import type { DatabaseClient } from './types';

type GrammarSkillRow = {
  id: string;
  group_id: string;
  cefr_level: string;
  position: number;
  objective: string;
};

type InstalledGrammar = {
  groupPositions: Map<string, number>;
  skills: Map<string, GrammarSkillRow>;
  prerequisites: Map<string, Set<string>>;
};

function unavailable(): never {
  throw new DatabaseInitializationError('unavailable');
}

async function readItems(database: DatabaseClient): Promise<Map<string, ContentItemRow>> {
  const rows = await database.getAllAsync<ContentItemRow>(
    `SELECT id, area, title, status, revised_in_content_version
     FROM content_items`,
  );
  return new Map(rows.map((row) => [row.id, row]));
}

async function readInstalledGrammar(database: DatabaseClient): Promise<InstalledGrammar> {
  const groups = await database.getAllAsync<{ id: string; position: number }>(
    'SELECT id, position FROM grammar_groups',
  );
  const skills = await database.getAllAsync<GrammarSkillRow>(
    'SELECT id, group_id, cefr_level, position, objective FROM grammar_skills',
  );
  const links = await database.getAllAsync<{ skill_id: string; prerequisite_id: string }>(
    'SELECT skill_id, prerequisite_id FROM grammar_skill_prerequisites',
  );

  const prerequisites = new Map<string, Set<string>>();
  for (const link of links) {
    const known = prerequisites.get(link.skill_id) ?? new Set<string>();
    known.add(link.prerequisite_id);
    prerequisites.set(link.skill_id, known);
  }

  return {
    groupPositions: new Map(groups.map((row) => [row.id, row.position])),
    skills: new Map(skills.map((row) => [row.id, row])),
    prerequisites,
  };
}

// Installed details must not be dropped, left stale or turned into another type.
function assertDetailsKeepTheirType(item: ContentItem, installed: InstalledGrammar): void {
  if (
    (installed.groupPositions.has(item.id) && !item.grammarGroup) ||
    (installed.skills.has(item.id) && !item.grammarSkill)
  ) {
    unavailable();
  }
}

function prerequisitesChanged(item: ContentItem, installed: InstalledGrammar): boolean {
  const incoming = item.grammarSkill?.prerequisites ?? [];
  const current = installed.prerequisites.get(item.id) ?? new Set<string>();
  return incoming.length !== current.size || incoming.some((id) => !current.has(id));
}

function skillFieldsChanged(item: ContentItem, installed: InstalledGrammar): boolean {
  const { grammarSkill } = item;
  if (!grammarSkill) {
    return false;
  }
  const current = installed.skills.get(item.id);
  return (
    current?.group_id !== grammarSkill.group ||
    current.cefr_level !== grammarSkill.level ||
    current.position !== grammarSkill.position ||
    current.objective !== grammarSkill.objective
  );
}

function groupFieldsChanged(item: ContentItem, installed: InstalledGrammar): boolean {
  return (
    item.grammarGroup !== undefined &&
    installed.groupPositions.get(item.id) !== item.grammarGroup.position
  );
}

function grammarDetailsChanged(item: ContentItem, installed: InstalledGrammar): boolean {
  return (
    groupFieldsChanged(item, installed) ||
    skillFieldsChanged(item, installed) ||
    prerequisitesChanged(item, installed)
  );
}

async function writeGrammarDetails(
  database: DatabaseClient,
  items: ContentItem[],
  installed: InstalledGrammar,
): Promise<void> {
  // Groups precede skills, and skills precede links, so every reference already exists.
  for (const item of items) {
    if (item.grammarGroup && groupFieldsChanged(item, installed)) {
      await database.runAsync(
        `INSERT INTO grammar_groups (id, position) VALUES (?, ?)
         ON CONFLICT (id) DO UPDATE SET position = excluded.position`,
        [item.id, item.grammarGroup.position],
      );
    }
  }

  for (const item of items) {
    if (item.grammarSkill && skillFieldsChanged(item, installed)) {
      const { group, level, position, objective } = item.grammarSkill;
      await database.runAsync(
        `INSERT INTO grammar_skills (id, group_id, cefr_level, position, objective)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           group_id = excluded.group_id,
           cefr_level = excluded.cefr_level,
           position = excluded.position,
           objective = excluded.objective`,
        [item.id, group, level, position, objective],
      );
    }
  }

  for (const item of items) {
    if (!item.grammarSkill || !prerequisitesChanged(item, installed)) {
      continue;
    }
    if (installed.prerequisites.has(item.id)) {
      await database.runAsync('DELETE FROM grammar_skill_prerequisites WHERE skill_id = ?', [
        item.id,
      ]);
    }
    for (const prerequisiteId of item.grammarSkill.prerequisites) {
      await database.runAsync(
        'INSERT INTO grammar_skill_prerequisites (skill_id, prerequisite_id) VALUES (?, ?)',
        [item.id, prerequisiteId],
      );
    }
  }
}

export async function importContentCatalog(
  database: DatabaseClient,
  catalog: ContentCatalog,
  appliedSchemaVersion: number,
): Promise<void> {
  if (catalog.minSchemaVersion > appliedSchemaVersion) {
    unavailable();
  }

  await database.withTransactionAsync(async () => {
    const installed = await database.getFirstAsync<{ content_version: number }>(
      'SELECT content_version FROM content_state WHERE id = ?',
      [1],
    );
    if (installed) {
      if (installed.content_version > catalog.contentVersion) {
        throw new DatabaseInitializationError('unsupported');
      }
      if (installed.content_version === catalog.contentVersion) {
        return;
      }
    }

    // The applied schema decides this, not the schema that the incoming catalogue asks for.
    const hasGrammarTables = appliedSchemaVersion >= GRAMMAR_TABLES_SCHEMA_VERSION;
    const existing = await readItems(database);
    const installedGrammar = hasGrammarTables ? await readInstalledGrammar(database) : null;
    const incomingIds = new Set(catalog.items.map((item) => item.id));

    for (const item of catalog.items) {
      if (installedGrammar) {
        assertDetailsKeepTheirType(item, installedGrammar);
      }

      const current = existing.get(item.id);
      if (!current) {
        await database.runAsync(
          `INSERT INTO content_items (
             id, area, title, status, revised_in_content_version
           ) VALUES (?, ?, ?, ?, ?)`,
          [item.id, item.area, item.title, item.status, catalog.contentVersion],
        );
        continue;
      }

      if (current.area !== item.area) {
        unavailable();
      }

      const changed =
        current.title !== item.title ||
        current.status !== item.status ||
        (installedGrammar !== null && grammarDetailsChanged(item, installedGrammar));
      if (!changed) {
        continue;
      }

      await database.runAsync(
        `UPDATE content_items
         SET title = ?, status = ?, revised_in_content_version = ?
         WHERE id = ?`,
        [item.title, item.status, catalog.contentVersion, item.id],
      );
    }

    if (installedGrammar) {
      await writeGrammarDetails(database, catalog.items, installedGrammar);
    }

    for (const current of existing.values()) {
      if (incomingIds.has(current.id) || current.status === 'retired') {
        continue;
      }

      await database.runAsync(
        `UPDATE content_items
         SET status = ?, revised_in_content_version = ?
         WHERE id = ?`,
        ['retired', catalog.contentVersion, current.id],
      );
    }

    const importedAt = new Date().toISOString();
    const state = await database.getFirstAsync<{ id: number }>(
      'SELECT id FROM content_state WHERE id = ?',
      [1],
    );
    if (state) {
      await database.runAsync(
        'UPDATE content_state SET content_version = ?, imported_at = ? WHERE id = ?',
        [catalog.contentVersion, importedAt, 1],
      );
    } else {
      await database.runAsync(
        'INSERT INTO content_state (id, content_version, imported_at) VALUES (?, ?, ?)',
        [1, catalog.contentVersion, importedAt],
      );
    }

    if (hasGrammarTables && !(await isGrammarDataConsistent(database, catalog.contentVersion))) {
      unavailable();
    }
  });
}

export async function readInstalledContentVersion(
  database: DatabaseClient,
): Promise<{ contentVersion: number; importedAt: string } | null> {
  const row = await database.getFirstAsync<{ content_version: number; imported_at: string }>(
    'SELECT content_version, imported_at FROM content_state WHERE id = ?',
    [1],
  );
  if (!row) {
    return null;
  }
  return { contentVersion: row.content_version, importedAt: row.imported_at };
}
