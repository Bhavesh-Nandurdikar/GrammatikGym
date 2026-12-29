import { loadBundledCatalog } from '../../src/content/load';
import type { ContentCatalog, ContentItem } from '../../src/content/manifest';
import type { UserPreferences } from '../../src/domain/preferences';
import { importContentCatalog } from '../../src/storage/contentImport';
import { readCurriculum } from '../../src/storage/curriculum';
import { createDatabaseSession } from '../../src/storage/database';
import { productionMigrations } from '../../src/storage/migrations';
import { readPreferences, writePreferences } from '../../src/storage/preferences';
import type { DatabaseClient } from '../../src/storage/types';
import {
  CONTENT_VERSION_THREE_CORRECTIONS,
  CURRICULUM_ITEMS,
  VERSION_ONE_ITEMS,
  changeItem,
  changeSkill,
  contentVersionTwoCatalog,
  createCatalog,
} from '../helpers/contentCatalogs';
import { measureDatabaseFiles, snapshotDatabase } from '../helpers/databaseSnapshot';
import { f006Release } from '../helpers/historicalReleases';
import {
  createTempDatabasePath,
  openNodeDatabase,
  removeTempDirectory,
  withRawDatabase,
} from '../helpers/nodeSqliteAdapter';

const SAVED_PREFERENCES: UserPreferences = {
  cefrLevel: 'A1',
  dailyTrainingMinutes: 30,
  focusWeights: { vocabulary: 25, grammar: 60, sentenceBuilding: 15 },
};

const GRAMMAR_TABLES = ['grammar_groups', 'grammar_skills', 'grammar_skill_prerequisites'];

function curriculumCatalog(contentVersion: number, items: ContentItem[]): ContentCatalog {
  return createCatalog(contentVersion, items, 5);
}

function createSession(
  filePath: string,
  catalog?: ContentCatalog,
  open: (path: string) => DatabaseClient = openNodeDatabase,
) {
  return createDatabaseSession({
    ...(catalog
      ? { bundledContentVersion: catalog.contentVersion, loadCatalog: () => catalog }
      : {}),
    open: async () => open(filePath),
  });
}

async function install(filePath: string, catalog?: ContentCatalog): Promise<void> {
  const session = createSession(filePath, catalog);
  await session.initialize();
  await session.close();
}

async function installF006(filePath: string): Promise<void> {
  const session = createDatabaseSession({
    ...f006Release,
    open: async () => openNodeDatabase(filePath),
  });
  await session.initialize();
  await writePreferences(session.getDatabase(), SAVED_PREFERENCES);
  await session.close();
}

function snapshot(filePath: string) {
  return withRawDatabase(filePath, (database) => snapshotDatabase(database));
}

async function readRevisions(filePath: string): Promise<Record<string, number>> {
  const rows = await withRawDatabase(filePath, (database) =>
    database.getAllAsync<{ id: string; revision: number }>(
      'SELECT id, revised_in_content_version AS revision FROM content_items',
    ),
  );
  return Object.fromEntries(rows.map((row) => [row.id, row.revision]));
}

async function readStatus(filePath: string, id: string): Promise<string | undefined> {
  const row = await withRawDatabase(filePath, (database) =>
    database.getFirstAsync<{ status: string }>('SELECT status FROM content_items WHERE id = ?', [
      id,
    ]),
  );
  return row?.status;
}

function failingDatabase(statement: string, failAt: number) {
  let matches = 0;
  return (path: string): DatabaseClient => {
    const client = openNodeDatabase(path);
    return {
      ...client,
      async runAsync(source, params) {
        if (source.includes(statement)) {
          matches += 1;
          if (matches === failAt) {
            throw new Error('forced write failure');
          }
        }
        return client.runAsync(source, params);
      },
    };
  };
}

describe('SQLite integration: grammar curriculum', () => {
  let directory: string;
  let filePath: string;

  beforeEach(() => {
    const temp = createTempDatabasePath();
    directory = temp.directory;
    filePath = temp.filePath;
  });

  afterEach(() => {
    removeTempDirectory(directory);
  });

  describe('bundled curriculum', () => {
    it('installs content version 3 on a fresh database with valid references', async () => {
      const session = createSession(filePath);
      await session.initialize();
      const groups = await readCurriculum(session.getDatabase(), 'A1');
      const empty = await readCurriculum(session.getDatabase(), 'A2');
      const violations = await session.getDatabase().getAllAsync('PRAGMA foreign_key_check');
      await session.close();
      const { tables } = await snapshot(filePath);

      expect(tables.content_state).toMatchObject([{ content_version: 3 }]);
      expect(tables.content_items).toHaveLength(91);
      expect(tables.grammar_groups).toHaveLength(12);
      expect(tables.grammar_skills).toHaveLength(75);
      expect(tables.grammar_skill_prerequisites).toHaveLength(106);
      expect(violations).toEqual([]);
      expect(empty).toEqual([]);
      expect(groups.map((group) => group.title)).toEqual([
        'Pronouns and subjects',
        'Present tense',
        'Nouns and articles',
        'Sentence structure',
        'Questions',
        'German cases',
        'Negation',
        'Pronouns and possession',
        'Special verbs',
        'Prepositions',
        'Adjectives and connections',
        'Past tense',
      ]);
      expect(groups[3]?.skills.map((skill) => skill.id)).toEqual([
        'grammar.verb-second',
        'grammar.time-before-place',
        'grammar.sentence-bracket',
      ]);
    });

    it('upgrades an F006 database and preserves preferences, history and existing records', async () => {
      await installF006(filePath);
      const before = await snapshot(filePath);
      const started = Date.now();
      await install(filePath);
      const upgradeMs = Date.now() - started;
      const after = await snapshot(filePath);
      const revisions = await readRevisions(filePath);
      console.log(
        JSON.stringify({
          source: 'desktop-node-sqlite-f006-upgrade',
          upgradeMs,
          closedSizes: measureDatabaseFiles(filePath),
        }),
      );

      expect(before.tables.grammar_skills).toBeUndefined();
      expect(before.tables.schema_migrations).toHaveLength(4);
      expect(after.tables.user_preferences).toEqual(before.tables.user_preferences);
      expect(after.tables.schema_migrations?.slice(0, 4)).toEqual(before.tables.schema_migrations);
      expect(after.tables.schema_migrations?.[4]).toMatchObject({
        version: 5,
        name: '005_create_grammar_curriculum',
      });
      expect(after.tables.content_state).toMatchObject([{ content_version: 3 }]);
      expect(after.tables.content_items).toHaveLength(91);
      for (const item of VERSION_ONE_ITEMS) {
        expect(after.tables.content_items).toContainEqual({
          ...item,
          revised_in_content_version: item.area === 'grammar' ? 3 : 1,
        });
      }
      expect(revisions['grammar.noun-gender']).toBe(3);
    });

    it('upgrades content version 2 to 3 and revises only the corrected skills', async () => {
      await install(filePath, contentVersionTwoCatalog());
      const before = await snapshot(filePath);
      const originalRevisions = await readRevisions(filePath);

      await install(filePath);
      const after = await snapshot(filePath);
      const revisions = await readRevisions(filePath);
      const bundled = loadBundledCatalog(productionMigrations.length);

      expect(before.tables.content_state).toMatchObject([{ content_version: 2 }]);
      expect(after.tables.content_state).toMatchObject([{ content_version: 3 }]);
      expect(after.tables.user_preferences).toEqual(before.tables.user_preferences);
      expect(after.tables.schema_migrations).toEqual(before.tables.schema_migrations);
      expect(after.tables.content_items).toHaveLength(91);
      expect(
        (
          after.tables.content_items as {
            id: string;
            area: string;
            title: string;
            status: string;
          }[]
        ).map(({ id, area, title, status }) => ({ id, area, title, status })),
      ).toEqual(
        (
          before.tables.content_items as {
            id: string;
            area: string;
            title: string;
            status: string;
          }[]
        ).map(({ id, area, title, status }) => ({ id, area, title, status })),
      );
      expect(after.tables.grammar_groups).toEqual(before.tables.grammar_groups);
      expect(after.tables.grammar_skill_prerequisites).toEqual(
        before.tables.grammar_skill_prerequisites,
      );

      const revised = Object.keys(revisions).filter(
        (id) => revisions[id] !== originalRevisions[id],
      );
      expect(revised.sort()).toEqual([...CONTENT_VERSION_THREE_CORRECTIONS].sort());
      expect(revised.every((id) => revisions[id] === 3)).toBe(true);

      const beforeSkills = before.tables.grammar_skills as {
        id: string;
        group_id: string;
        cefr_level: string;
        position: number;
        objective: string;
      }[];
      const afterSkills = after.tables.grammar_skills as typeof beforeSkills;
      expect(afterSkills).toHaveLength(beforeSkills.length);
      for (const skill of afterSkills) {
        const previous = beforeSkills.find((row) => row.id === skill.id);
        const incoming = bundled.items.find((item) => item.id === skill.id)?.grammarSkill;
        expect(previous).toMatchObject({
          group_id: skill.group_id,
          cefr_level: skill.cefr_level,
          position: skill.position,
        });
        expect(skill.objective).toBe(incoming?.objective);
        if (CONTENT_VERSION_THREE_CORRECTIONS.includes(skill.id)) {
          expect(skill.objective).not.toBe(previous?.objective);
        } else {
          expect(skill.objective).toBe(previous?.objective);
        }
      }
    });

    it('starts unchanged content without loading the catalogue or changing the database', async () => {
      await install(filePath);
      const before = await snapshot(filePath);

      const reopened = createDatabaseSession({
        loadCatalog: () => {
          throw new Error('catalogue should not load on unchanged startup');
        },
        open: async () => openNodeDatabase(filePath),
      });
      await reopened.initialize();
      await reopened.close();

      expect(await snapshot(filePath)).toEqual(before);
    });
  });

  describe('failed import after the schema migration', () => {
    it.each([
      ['registry', 'INSERT INTO content_items', 3],
      ['group', 'INSERT INTO grammar_groups', 3],
      ['skill', 'INSERT INTO grammar_skills', 3],
      ['prerequisite', 'INSERT INTO grammar_skill_prerequisites', 3],
      ['state', 'UPDATE content_state', 1],
    ])(
      'rolls back a failed %s write, keeps schema 5 with content 1 and allows Retry',
      async (_name, statement, failAt) => {
        await installF006(filePath);
        const before = await snapshot(filePath);

        const session = createSession(filePath, undefined, failingDatabase(statement, failAt));
        await expect(session.initialize()).rejects.toMatchObject({ kind: 'unavailable' });

        const failed = await snapshot(filePath);
        expect(failed.tables.schema_migrations).toHaveLength(5);
        expect(failed.tables.content_items).toEqual(before.tables.content_items);
        expect(failed.tables.content_state).toEqual(before.tables.content_state);
        for (const table of GRAMMAR_TABLES) {
          expect(failed.tables[table]).toEqual([]);
        }

        await session.initialize();
        expect(await readPreferences(session.getDatabase())).toEqual(SAVED_PREFERENCES);
        await session.close();

        const retried = await snapshot(filePath);
        expect(retried.tables.schema_migrations).toEqual(failed.tables.schema_migrations);
        expect(retried.tables.grammar_skills).toHaveLength(75);
      },
    );

    it('keeps the completed migration when the catalogue is invalid and imports after reopening', async () => {
      await installF006(filePath);
      const cyclic = changeSkill(CURRICULUM_ITEMS, 'grammar.noun-gender', {
        prerequisites: ['grammar.definite-articles'],
      });
      const invalid = createSession(filePath, curriculumCatalog(2, cyclic));
      await expect(invalid.initialize()).rejects.toMatchObject({ kind: 'unavailable' });

      const failed = await snapshot(filePath);
      expect(failed.tables.schema_migrations).toHaveLength(5);
      expect(failed.tables.content_state).toMatchObject([{ content_version: 1 }]);
      expect(failed.tables.grammar_skills).toEqual([]);

      await install(filePath);
      expect((await snapshot(filePath)).tables.grammar_skills).toHaveLength(75);
    });

    it('accepts a fresh schema-5 database whose first import has not finished', async () => {
      const failing = createSession(
        filePath,
        undefined,
        failingDatabase('INSERT INTO grammar_skills', 1),
      );
      await expect(failing.initialize()).rejects.toMatchObject({ kind: 'unavailable' });
      const failed = await snapshot(filePath);
      expect(failed.tables.content_state).toEqual([]);
      expect(failed.tables.content_items).toEqual([]);

      await install(filePath);
      expect((await snapshot(filePath)).tables.content_items).toHaveLength(91);
    });
  });

  describe('installed consistency', () => {
    async function expectRejectedUnchanged(): Promise<void> {
      await withRawDatabase(filePath, (database) =>
        database.execAsync('PRAGMA journal_mode = DELETE'),
      );
      const before = await snapshot(filePath);
      const statements: string[] = [];
      const session = createSession(filePath, undefined, (path) => {
        const client = openNodeDatabase(path);
        return {
          ...client,
          async execAsync(source) {
            statements.push(source);
            return client.execAsync(source);
          },
        };
      });

      await expect(session.initialize()).rejects.toMatchObject({ kind: 'unsupported' });
      expect(statements).toEqual([]);
      expect(await snapshot(filePath)).toEqual(before);
    }

    // Raw connections leave foreign keys off, so these statements can create damaged states.
    it.each([
      [
        'all typed rows are missing',
        `DELETE FROM grammar_skill_prerequisites;
         DELETE FROM grammar_skills;
         DELETE FROM grammar_groups;`,
      ],
      [
        'one skill has no typed row',
        "DELETE FROM grammar_skills WHERE id = 'grammar.comparative-forms'",
      ],
      [
        'one group has no typed row',
        "DELETE FROM grammar_groups WHERE id = 'grammar-group.past-tense'",
      ],
      [
        'a typed skill has no registry record',
        "DELETE FROM content_items WHERE id = 'grammar.comparative-forms'",
      ],
      [
        'typed details belong to another area',
        `INSERT INTO grammar_skills (id, group_id, cefr_level, position, objective)
         VALUES ('vocab.der-tisch', 'grammar-group.past-tense', 'A1', 9999, 'Unexpected')`,
      ],
      [
        'one identifier is both a group and a skill',
        "INSERT INTO grammar_groups (id, position) VALUES ('grammar.verb-second', 999)",
      ],
      [
        'an active skill belongs to a retired group',
        "UPDATE content_items SET status = 'retired' WHERE id = 'grammar-group.past-tense'",
      ],
      [
        'an active group has no active skills',
        `UPDATE content_items SET status = 'retired' WHERE id IN (
           SELECT id FROM grammar_skills WHERE group_id = 'grammar-group.past-tense'
         )`,
      ],
      [
        'an active skill has a retired prerequisite',
        "UPDATE content_items SET status = 'retired' WHERE id = 'grammar.dative-case'",
      ],
      [
        'a prerequisite link names a missing skill',
        `INSERT INTO grammar_skill_prerequisites (skill_id, prerequisite_id)
         VALUES ('grammar.es-gibt', 'grammar.unknown')`,
      ],
      ['a grammar table is missing', 'DROP TABLE grammar_skill_prerequisites'],
      ['a grammar table is malformed', 'ALTER TABLE grammar_groups ADD COLUMN note TEXT'],
    ])('rejects the installed curriculum when %s', async (_name, statement) => {
      await install(filePath);
      await withRawDatabase(filePath, (database) => database.execAsync(statement));
      await expectRejectedUnchanged();
    });

    it('rejects content version 1 with unexpected typed rows', async () => {
      await install(filePath, createCatalog(1, VERSION_ONE_ITEMS));
      await withRawDatabase(filePath, (database) =>
        database.runAsync('INSERT INTO grammar_groups (id, position) VALUES (?, ?)', [
          'grammar.verb-second',
          10,
        ]),
      );
      await expectRejectedUnchanged();
    });

    it('rejects typed rows in a database without content', async () => {
      const failing = createSession(
        filePath,
        undefined,
        failingDatabase('INSERT INTO content_items', 1),
      );
      await expect(failing.initialize()).rejects.toMatchObject({ kind: 'unavailable' });
      await withRawDatabase(filePath, (database) =>
        database.execAsync("INSERT INTO grammar_groups (id, position) VALUES ('grammar.a', 10)"),
      );
      await expectRejectedUnchanged();
    });

    it('rejects grammar tables below schema 5', async () => {
      await installF006(filePath);
      await withRawDatabase(filePath, (database) =>
        database.execAsync('CREATE TABLE grammar_groups (id TEXT PRIMARY KEY NOT NULL)'),
      );
      await expectRejectedUnchanged();
    });

    it('rejects content version 2 on schema 4 before migrating', async () => {
      await installF006(filePath);
      await withRawDatabase(filePath, (database) =>
        database.execAsync('UPDATE content_state SET content_version = 2'),
      );
      await expectRejectedUnchanged();
    });

    it('rejects newer installed content without changing it', async () => {
      await install(filePath);
      await withRawDatabase(filePath, (database) =>
        database.execAsync('UPDATE content_state SET content_version = 9'),
      );
      await expectRejectedUnchanged();
    });

    it('accepts a retired grammar record that never received typed details', async () => {
      const withoutVerbSecond = changeSkill(
        CURRICULUM_ITEMS.filter((item) => item.id !== 'grammar.verb-second'),
        'grammar.sentence-bracket',
        { prerequisites: [] },
      );
      await installF006(filePath);
      await install(filePath, curriculumCatalog(2, withoutVerbSecond));
      await install(filePath, curriculumCatalog(2, withoutVerbSecond));

      expect(await readStatus(filePath, 'grammar.verb-second')).toBe('retired');
    });
  });

  describe('incompatible incoming catalogues', () => {
    it.each<[string, ContentCatalog]>([
      ['drops details by declaring schema 4', createCatalog(3, VERSION_ONE_ITEMS, 4)],
      [
        'turns a skill into a group',
        curriculumCatalog(
          3,
          changeItem(
            changeSkill(CURRICULUM_ITEMS, 'grammar.noun-gender', {
              group: 'grammar.sentence-bracket',
            }),
            'grammar.sentence-bracket',
            ({ grammarSkill, ...item }) => ({ ...item, grammarGroup: { position: 90 } }),
          ),
        ),
      ],
      [
        'changes the area of an identifier',
        curriculumCatalog(
          3,
          changeItem(CURRICULUM_ITEMS, 'grammar.sentence-bracket', ({ grammarSkill, ...item }) => ({
            ...item,
            area: 'vocabulary',
          })),
        ),
      ],
    ])('rejects a catalogue that %s and keeps installed content', async (_name, catalog) => {
      await install(filePath, curriculumCatalog(2, CURRICULUM_ITEMS));
      const before = await snapshot(filePath);

      await expect(createSession(filePath, catalog).initialize()).rejects.toMatchObject({
        kind: 'unavailable',
      });
      expect(await snapshot(filePath)).toEqual(before);
    });

    it('rolls back an import that would leave inconsistent grammar data', async () => {
      await install(filePath, createCatalog(1, VERSION_ONE_ITEMS));
      const before = await snapshot(filePath);

      // Content version 2 without details is structurally valid for schema 4 but incomplete here.
      const incomplete = createSession(filePath, createCatalog(2, VERSION_ONE_ITEMS, 4));
      await expect(incomplete.initialize()).rejects.toMatchObject({ kind: 'unavailable' });
      expect(await snapshot(filePath)).toEqual(before);
    });

    it('rejects a direct import that needs a newer schema than the database has', async () => {
      await installF006(filePath);
      await withRawDatabase(filePath, async (database) => {
        await expect(
          importContentCatalog(database, curriculumCatalog(2, CURRICULUM_ITEMS), 4),
        ).rejects.toMatchObject({ kind: 'unavailable' });
      });
    });
  });

  describe('content lifecycle', () => {
    it.each<[string, string, (items: ContentItem[]) => ContentItem[]]>([
      [
        'title',
        'grammar.noun-gender',
        (items) =>
          changeItem(items, 'grammar.noun-gender', (item) => ({ ...item, title: 'Gender' })),
      ],
      [
        'objective',
        'grammar.noun-gender',
        (items) => changeSkill(items, 'grammar.noun-gender', { objective: 'Corrected.' }),
      ],
      [
        'position',
        'grammar.verb-second',
        (items) => changeSkill(items, 'grammar.verb-second', { position: 35 }),
      ],
      [
        'level',
        'grammar.sentence-bracket',
        (items) => changeSkill(items, 'grammar.sentence-bracket', { level: 'A2' }),
      ],
      [
        'group',
        'grammar.sentence-bracket',
        (items) =>
          changeSkill(items, 'grammar.sentence-bracket', { group: 'grammar-group.articles' }),
      ],
      [
        'prerequisites',
        'grammar.sentence-bracket',
        (items) =>
          changeSkill(items, 'grammar.sentence-bracket', {
            prerequisites: ['grammar.verb-second', 'grammar.noun-gender'],
          }),
      ],
      [
        'group position',
        'grammar-group.articles',
        (items) =>
          changeItem(items, 'grammar-group.articles', (item) => ({
            ...item,
            grammarGroup: { position: 15 },
          })),
      ],
    ])('revises only the affected record when its %s changes', async (_field, id, change) => {
      await install(filePath, curriculumCatalog(2, CURRICULUM_ITEMS));
      await install(filePath, curriculumCatalog(3, change(CURRICULUM_ITEMS)));
      const upgraded = await snapshot(filePath);

      const revised = Object.entries(await readRevisions(filePath))
        .filter(([, revision]) => revision === 3)
        .map(([itemId]) => itemId);
      expect(revised).toEqual([id]);

      // The corrected database holds the same typed rows as a fresh installation.
      const fresh = createTempDatabasePath();
      try {
        await install(fresh.filePath, curriculumCatalog(3, change(CURRICULUM_ITEMS)));
        const expected = await snapshot(fresh.filePath);
        for (const table of GRAMMAR_TABLES) {
          expect(upgraded.tables[table]).toEqual(
            expect.arrayContaining(expected.tables[table] ?? []),
          );
          expect(upgraded.tables[table]).toHaveLength(expected.tables[table]?.length ?? 0);
        }
      } finally {
        removeTempDirectory(fresh.directory);
      }
    });

    it('ignores the order of prerequisites and supports swapped positions', async () => {
      await install(filePath, curriculumCatalog(2, CURRICULUM_ITEMS));
      const reordered = changeSkill(CURRICULUM_ITEMS, 'grammar.sentence-bracket', {
        prerequisites: ['grammar.definite-articles', 'grammar.verb-second'],
      });
      const swapped = changeSkill(
        changeSkill(reordered, 'grammar.definite-articles', { position: 30 }),
        'grammar.verb-second',
        { position: 20 },
      );
      await install(filePath, curriculumCatalog(3, swapped));
      const revisions = await readRevisions(filePath);

      expect(revisions['grammar.sentence-bracket']).toBe(2);
      expect(revisions['grammar.definite-articles']).toBe(3);
      expect(revisions['grammar.verb-second']).toBe(3);
    });

    it('adds a skill without revising existing records', async () => {
      await install(filePath, curriculumCatalog(2, CURRICULUM_ITEMS));
      const added: ContentItem = {
        id: 'grammar.noun-plurals',
        area: 'grammar',
        title: 'Noun plurals',
        status: 'active',
        grammarSkill: {
          level: 'A1',
          group: 'grammar-group.articles',
          position: 25,
          objective: 'Use common plurals.',
          prerequisites: ['grammar.definite-articles'],
        },
      };
      await install(filePath, curriculumCatalog(3, [...CURRICULUM_ITEMS, added]));
      const revisions = await readRevisions(filePath);

      expect(Object.values(revisions).filter((revision) => revision === 3)).toHaveLength(1);
      expect(revisions['grammar.noun-plurals']).toBe(3);
    });

    it.each<[string, (items: ContentItem[]) => ContentItem[]]>([
      [
        'status',
        (items) =>
          changeItem(items, 'grammar.sentence-bracket', (item) => ({ ...item, status: 'retired' })),
      ],
      ['omission', (items) => items.filter((item) => item.id !== 'grammar.sentence-bracket')],
    ])('retires a skill by %s, keeps its details and reactivates it', async (_name, retire) => {
      await install(filePath, curriculumCatalog(2, CURRICULUM_ITEMS));
      const original = await snapshot(filePath);

      const retired = createSession(filePath, curriculumCatalog(3, retire(CURRICULUM_ITEMS)));
      await retired.initialize();
      const visible = await readCurriculum(retired.getDatabase(), 'A1');
      await retired.close();
      const afterRetirement = await snapshot(filePath);

      expect(await readStatus(filePath, 'grammar.sentence-bracket')).toBe('retired');
      expect(visible.flatMap((group) => group.skills.map((skill) => skill.id))).toEqual([
        'grammar.noun-gender',
        'grammar.definite-articles',
        'grammar.verb-second',
      ]);
      for (const table of GRAMMAR_TABLES) {
        expect(afterRetirement.tables[table]).toEqual(original.tables[table]);
      }

      await install(filePath, curriculumCatalog(4, CURRICULUM_ITEMS));
      const revisions = await readRevisions(filePath);
      expect(await readStatus(filePath, 'grammar.sentence-bracket')).toBe('active');
      expect(revisions['grammar.sentence-bracket']).toBe(4);
      expect(revisions['grammar.verb-second']).toBe(2);
    });

    it('imports the newest curriculum directly when content version 2 is skipped', async () => {
      await installF006(filePath);
      await install(filePath, curriculumCatalog(3, CURRICULUM_ITEMS));
      const revisions = await readRevisions(filePath);

      expect(revisions['grammar.verb-second']).toBe(3);
      expect(revisions['grammar.noun-gender']).toBe(3);
      expect(revisions['vocab.der-tisch']).toBe(1);
      expect((await snapshot(filePath)).tables.content_state).toMatchObject([
        { content_version: 3 },
      ]);
    });

    it('skips same-version imports and rejects downgrades', async () => {
      const session = createSession(filePath);
      await session.initialize();
      const before = await snapshot(filePath);
      const database = session.getDatabase();

      await importContentCatalog(
        database,
        loadBundledCatalog(productionMigrations.length),
        productionMigrations.length,
      );
      await expect(
        importContentCatalog(database, createCatalog(1, VERSION_ONE_ITEMS), 5),
      ).rejects.toMatchObject({ kind: 'unsupported' });
      await session.close();

      const after = await snapshot(filePath);
      expect(after.tables).toEqual(before.tables);
    });
  });
});
