import type { ContentCatalog, ContentItem, GrammarSkillDetails } from '../../src/content/manifest';

export const VERSION_ONE_ITEMS: ContentItem[] = [
  {
    id: 'vocab.der-tisch',
    area: 'vocabulary',
    title: 'der Tisch',
    status: 'active',
  },
  {
    id: 'vocab.die-lampe',
    area: 'vocabulary',
    title: 'die Lampe',
    status: 'active',
  },
  {
    id: 'grammar.definite-articles',
    area: 'grammar',
    title: 'Definite articles',
    status: 'active',
  },
  {
    id: 'grammar.verb-second',
    area: 'grammar',
    title: 'Verb-second word order',
    status: 'active',
  },
  {
    id: 'sentence.simple-statement',
    area: 'sentence_building',
    title: 'Simple statement',
    status: 'active',
  },
  {
    id: 'sentence.yes-no-question',
    area: 'sentence_building',
    title: 'Yes/no question',
    status: 'active',
  },
];

// A small valid curriculum in the content version 2 structure.
export const CURRICULUM_ITEMS: ContentItem[] = [
  ...VERSION_ONE_ITEMS.map((item): ContentItem => {
    if (item.id === 'grammar.definite-articles') {
      return {
        ...item,
        grammarSkill: {
          level: 'A1',
          group: 'grammar-group.articles',
          position: 20,
          objective: 'Use der, die and das.',
          prerequisites: ['grammar.noun-gender'],
        },
      };
    }
    if (item.id === 'grammar.verb-second') {
      return {
        ...item,
        grammarSkill: {
          level: 'A1',
          group: 'grammar-group.sentences',
          position: 30,
          objective: 'Keep the verb second.',
          prerequisites: [],
        },
      };
    }
    return item;
  }),
  {
    id: 'grammar-group.articles',
    area: 'grammar',
    title: 'Articles',
    status: 'active',
    grammarGroup: { position: 10 },
  },
  {
    id: 'grammar-group.sentences',
    area: 'grammar',
    title: 'Sentences',
    status: 'active',
    grammarGroup: { position: 20 },
  },
  {
    id: 'grammar.noun-gender',
    area: 'grammar',
    title: 'Noun gender',
    status: 'active',
    grammarSkill: {
      level: 'A1',
      group: 'grammar-group.articles',
      position: 10,
      objective: 'Recognise noun gender.',
      prerequisites: [],
    },
  },
  {
    id: 'grammar.sentence-bracket',
    area: 'grammar',
    title: 'Sentence bracket',
    status: 'active',
    grammarSkill: {
      level: 'A1',
      group: 'grammar-group.sentences',
      position: 40,
      objective: 'Close the sentence with the second verb part.',
      prerequisites: ['grammar.verb-second', 'grammar.definite-articles'],
    },
  },
];

export function changeItem(
  items: ContentItem[],
  id: string,
  change: (item: ContentItem) => ContentItem,
): ContentItem[] {
  if (!items.some((item) => item.id === id)) {
    throw new Error(`Unknown fixture item: ${id}`);
  }
  return items.map((item) => (item.id === id ? change(item) : item));
}

export function changeSkill(
  items: ContentItem[],
  id: string,
  change: Partial<GrammarSkillDetails>,
): ContentItem[] {
  return changeItem(items, id, (item) => {
    if (!item.grammarSkill) {
      throw new Error(`Fixture item is not a skill: ${id}`);
    }
    return { ...item, grammarSkill: { ...item.grammarSkill, ...change } };
  });
}

export function createCatalog(
  contentVersion: number,
  items: ContentItem[],
  minSchemaVersion = 4,
): ContentCatalog {
  return { contentVersion, minSchemaVersion, items };
}

export const VERSION_TWO_ITEMS: ContentItem[] = [
  {
    id: 'vocab.der-tisch',
    area: 'vocabulary',
    title: 'der Tisch',
    status: 'active',
  },
  {
    id: 'vocab.die-lampe',
    area: 'vocabulary',
    title: 'die Lampe (corrected)',
    status: 'active',
  },
  {
    id: 'grammar.definite-articles',
    area: 'grammar',
    title: 'Definite articles',
    status: 'active',
  },
  {
    id: 'grammar.verb-second',
    area: 'grammar',
    title: 'Verb-second word order',
    status: 'retired',
  },
  {
    id: 'sentence.simple-statement',
    area: 'sentence_building',
    title: 'Simple statement',
    status: 'active',
  },
  {
    id: 'sentence.yes-no-question',
    area: 'sentence_building',
    title: 'Yes/no question',
    status: 'active',
  },
  {
    id: 'vocab.das-buch',
    area: 'vocabulary',
    title: 'das Buch',
    status: 'active',
  },
];

export const VERSION_THREE_ITEMS: ContentItem[] = [
  ...VERSION_TWO_ITEMS.map((item) =>
    item.id === 'grammar.verb-second' ? { ...item, status: 'active' as const } : item,
  ),
  {
    id: 'grammar.accusative-case',
    area: 'grammar',
    title: 'Accusative case',
    status: 'active',
  },
];
