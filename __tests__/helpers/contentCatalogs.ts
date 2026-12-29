import type { ContentCatalog, ContentItem } from '../../src/content/manifest';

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
