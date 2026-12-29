import { loadBundledCatalog } from '../../src/content/load';
import {
  CONTENT_ID_PATTERN,
  CONTENT_VERSION,
  MIN_SCHEMA_VERSION,
  type ContentItem,
} from '../../src/content/manifest';
import { ContentValidationError, validateCatalog } from '../../src/content/validate';
import {
  CONTENT_VERSION_THREE_CORRECTIONS,
  CURRICULUM_ITEMS,
  VERSION_ONE_ITEMS,
  changeItem,
  changeSkill,
  contentVersionTwoCatalog,
  createCatalog,
} from '../helpers/contentCatalogs';

describe('content catalogue validation', () => {
  it('accepts the bundled production catalogue', () => {
    const catalog = loadBundledCatalog(5);
    expect(catalog.contentVersion).toBe(CONTENT_VERSION);
    expect(catalog.minSchemaVersion).toBe(MIN_SCHEMA_VERSION);
    expect(catalog.items.every((item) => CONTENT_ID_PATTERN.test(item.id))).toBe(true);
  });

  it('accepts stable identifiers that contain hyphens', () => {
    expect(CONTENT_ID_PATTERN.test('vocab.der-tisch')).toBe(true);
    expect(CONTENT_ID_PATTERN.test('grammar.definite-articles')).toBe(true);
  });

  it('rejects duplicate identifiers', () => {
    expect(() =>
      validateCatalog(
        createCatalog(1, [VERSION_ONE_ITEMS[0]!, { ...VERSION_ONE_ITEMS[0]!, title: 'duplicate' }]),
        { contentVersion: 1, maxSchemaVersion: 4 },
      ),
    ).toThrow(ContentValidationError);
  });

  it('rejects invalid identifiers', () => {
    expect(() =>
      validateCatalog(createCatalog(1, [{ ...VERSION_ONE_ITEMS[0]!, id: 'Vocab Tisch' }]), {
        contentVersion: 1,
        maxSchemaVersion: 4,
      }),
    ).toThrow(ContentValidationError);
  });

  it('rejects a mismatched content version', () => {
    expect(() =>
      validateCatalog(createCatalog(2, VERSION_ONE_ITEMS), {
        contentVersion: 1,
        maxSchemaVersion: 4,
      }),
    ).toThrow(ContentValidationError);
  });

  it('rejects content that requires a newer schema', () => {
    expect(() =>
      validateCatalog(createCatalog(1, VERSION_ONE_ITEMS, 5), {
        contentVersion: 1,
        maxSchemaVersion: 4,
      }),
    ).toThrow(ContentValidationError);
  });

  it('rejects unknown manifest fields', () => {
    expect(() =>
      validateCatalog(
        { ...createCatalog(1, VERSION_ONE_ITEMS), extra: true },
        { contentVersion: 1, maxSchemaVersion: 4 },
      ),
    ).toThrow(ContentValidationError);
  });
});

function validateCurriculum(items: ContentItem[]) {
  return validateCatalog(createCatalog(2, items, 5), { contentVersion: 2, maxSchemaVersion: 5 });
}

function retire(items: ContentItem[], id: string): ContentItem[] {
  return changeItem(items, id, (item) => ({ ...item, status: 'retired' }));
}

describe('bundled A1 curriculum', () => {
  const { items } = loadBundledCatalog(5);
  const skills = items.filter((item) => item.grammarSkill);

  it('contains 12 groups and 75 A1 skills among 91 records', () => {
    expect(items).toHaveLength(91);
    expect(items.filter((item) => item.grammarGroup)).toHaveLength(12);
    expect(skills).toHaveLength(75);
    expect(skills.every((item) => item.grammarSkill?.level === 'A1')).toBe(true);
    expect(items.every((item) => item.status === 'active')).toBe(true);
  });

  it('keeps the six content version 1 records unchanged in the registry fields', () => {
    for (const original of VERSION_ONE_ITEMS) {
      expect(items.find((item) => item.id === original.id)).toMatchObject(original);
    }
  });

  it('reuses the existing grammar identifiers as skills', () => {
    const ids = skills.map((item) => item.id);
    expect(ids).toEqual(
      expect.arrayContaining(['grammar.definite-articles', 'grammar.verb-second']),
    );
  });

  it('keeps identifiers, groups and prerequisites while correcting seven objectives', () => {
    const versionTwo = contentVersionTwoCatalog();
    expect(CONTENT_VERSION).toBe(3);
    expect(items.map((item) => item.id)).toEqual(versionTwo.items.map((item) => item.id));
    for (const item of items) {
      const previous = versionTwo.items.find((entry) => entry.id === item.id);
      expect(item.title).toBe(previous?.title);
      expect(item.area).toBe(previous?.area);
      expect(item.status).toBe(previous?.status);
      expect(item.grammarGroup).toEqual(previous?.grammarGroup);
      expect(item.grammarSkill?.group).toBe(previous?.grammarSkill?.group);
      expect(item.grammarSkill?.level).toBe(previous?.grammarSkill?.level);
      expect(item.grammarSkill?.position).toBe(previous?.grammarSkill?.position);
      expect(item.grammarSkill?.prerequisites).toEqual(previous?.grammarSkill?.prerequisites);
    }
    expect(
      items
        .filter((item) => CONTENT_VERSION_THREE_CORRECTIONS.includes(item.id))
        .map((item) => item.grammarSkill?.objective),
    ).toEqual([
      'Use the nominative forms der, die and das with singular nouns.',
      'Keep the conjugated verb in second position in main-clause statements, even when a time or place comes first.',
      'Choose singular informal du, plural informal ihr or formal Sie for the people you are speaking to.',
      'Use the nominative forms ein and eine to introduce a person or thing.',
      'Leave out the article in specific contexts, such as professions, nationalities, materials and indefinite plurals.',
      'In main-clause statements, place the conjugated verb second and the other verb part at the end.',
      'In main-clause statements, conjugate separable verbs and move the prefix to the end.',
    ]);
  });
});

describe('curriculum validation', () => {
  it('accepts a valid curriculum', () => {
    expect(validateCurriculum(CURRICULUM_ITEMS).items).toEqual(CURRICULUM_ITEMS);
  });

  it('accepts prerequisites from an earlier level regardless of position', () => {
    const items = changeSkill(CURRICULUM_ITEMS, 'grammar.sentence-bracket', {
      level: 'A2',
      position: 10,
    });
    expect(() => validateCurriculum(items)).not.toThrow();
  });

  it('accepts a retired skill that no active skill depends on', () => {
    expect(() =>
      validateCurriculum(retire(CURRICULUM_ITEMS, 'grammar.sentence-bracket')),
    ).not.toThrow();
  });

  it.each<[string, () => ContentItem[], RegExp]>([
    [
      'a grammar record without details',
      () =>
        changeItem(CURRICULUM_ITEMS, 'grammar.noun-gender', ({ grammarSkill, ...item }) => item),
      /missing or unexpected grammar details/,
    ],
    [
      'a record with two detail types',
      () =>
        changeItem(CURRICULUM_ITEMS, 'grammar.noun-gender', (item) => ({
          ...item,
          grammarGroup: { position: 90 },
        })),
      /missing or unexpected grammar details/,
    ],
    [
      'grammar details on another area',
      () =>
        changeItem(CURRICULUM_ITEMS, 'vocab.der-tisch', (item) => ({
          ...item,
          grammarGroup: { position: 90 },
        })),
      /missing or unexpected grammar details/,
    ],
    [
      'a missing group',
      () => changeSkill(CURRICULUM_ITEMS, 'grammar.noun-gender', { group: 'grammar-group.none' }),
      /missing group/,
    ],
    [
      'a group reference that names a skill',
      () => changeSkill(CURRICULUM_ITEMS, 'grammar.noun-gender', { group: 'grammar.verb-second' }),
      /missing group/,
    ],
    [
      'a missing prerequisite',
      () => changeSkill(CURRICULUM_ITEMS, 'grammar.verb-second', { prerequisites: ['grammar.no'] }),
      /missing prerequisite/,
    ],
    [
      'a prerequisite that names a group',
      () =>
        changeSkill(CURRICULUM_ITEMS, 'grammar.verb-second', {
          prerequisites: ['grammar-group.articles'],
        }),
      /missing prerequisite/,
    ],
    [
      'a repeated prerequisite',
      () =>
        changeSkill(CURRICULUM_ITEMS, 'grammar.verb-second', {
          prerequisites: ['grammar.noun-gender', 'grammar.noun-gender'],
        }),
      /repeats a prerequisite/,
    ],
    [
      'a self-reference',
      () =>
        changeSkill(CURRICULUM_ITEMS, 'grammar.verb-second', {
          prerequisites: ['grammar.verb-second'],
        }),
      /lists itself/,
    ],
    [
      'a two-skill cycle',
      () =>
        changeSkill(CURRICULUM_ITEMS, 'grammar.noun-gender', {
          prerequisites: ['grammar.definite-articles'],
        }),
      /cycle/,
    ],
    [
      'a longer cycle',
      () =>
        changeSkill(CURRICULUM_ITEMS, 'grammar.noun-gender', {
          prerequisites: ['grammar.sentence-bracket'],
        }),
      /cycle/,
    ],
    [
      'a prerequisite that comes later',
      () => changeSkill(CURRICULUM_ITEMS, 'grammar.noun-gender', { position: 25 }),
      /comes before its prerequisite/,
    ],
    [
      'a duplicate skill position',
      () => changeSkill(CURRICULUM_ITEMS, 'grammar.verb-second', { position: 20 }),
      /repeats a curriculum position/,
    ],
    [
      'a duplicate group position',
      () =>
        changeItem(CURRICULUM_ITEMS, 'grammar-group.sentences', (item) => ({
          ...item,
          grammarGroup: { position: 10 },
        })),
      /repeats a curriculum position/,
    ],
    [
      'a zero position',
      () => changeSkill(CURRICULUM_ITEMS, 'grammar.noun-gender', { position: 0 }),
      /invalid position/,
    ],
    [
      'a fractional group position',
      () =>
        changeItem(CURRICULUM_ITEMS, 'grammar-group.sentences', (item) => ({
          ...item,
          grammarGroup: { position: 1.5 },
        })),
      /invalid position/,
    ],
    [
      'an empty objective',
      () => changeSkill(CURRICULUM_ITEMS, 'grammar.noun-gender', { objective: '' }),
      /invalid objective/,
    ],
    [
      'an unknown level',
      () => changeSkill(CURRICULUM_ITEMS, 'grammar.noun-gender', { level: 'C1' as 'A1' }),
      /invalid level/,
    ],
    [
      'an unknown skill field',
      () =>
        changeSkill(CURRICULUM_ITEMS, 'grammar.noun-gender', { extra: true } as Partial<
          NonNullable<ContentItem['grammarSkill']>
        >),
      /malformed details/,
    ],
    [
      'an active skill in a retired group',
      () => retire(CURRICULUM_ITEMS, 'grammar-group.articles'),
      /retired group/,
    ],
    [
      'an active skill with a retired prerequisite',
      () => retire(CURRICULUM_ITEMS, 'grammar.noun-gender'),
      /retired prerequisite/,
    ],
    [
      'an active group without active skills',
      () => [
        ...CURRICULUM_ITEMS,
        {
          id: 'grammar-group.empty',
          area: 'grammar',
          title: 'Empty',
          status: 'active',
          grammarGroup: { position: 30 },
        },
      ],
      /no active skills/,
    ],
  ])('rejects %s', (_name, createItems, message) => {
    expect(() => validateCurriculum(createItems())).toThrow(ContentValidationError);
    expect(() => validateCurriculum(createItems())).toThrow(message);
  });

  it('rejects grammar details in a catalogue that supports schema 4', () => {
    expect(() =>
      validateCatalog(createCatalog(2, CURRICULUM_ITEMS, 4), {
        contentVersion: 2,
        maxSchemaVersion: 5,
      }),
    ).toThrow(/missing or unexpected grammar details/);
  });
});
