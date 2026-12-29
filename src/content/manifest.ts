import type { CefrLevel } from '../domain/preferences';

export const CONTENT_VERSION = 3;
// Minimum schema required by the current bundled content release.
export const MIN_SCHEMA_VERSION = 5;

// Permanent history. These record when typed grammar data was introduced and never increase.
export const GRAMMAR_TABLES_SCHEMA_VERSION = 5;
export const GRAMMAR_DETAILS_CONTENT_VERSION = 2;

export const CONTENT_AREAS = ['vocabulary', 'grammar', 'sentence_building'] as const;
export type ContentArea = (typeof CONTENT_AREAS)[number];

export const CONTENT_STATUSES = ['active', 'retired'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const CONTENT_ID_PATTERN = /^[a-z][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)+$/;

export type GrammarGroupDetails = {
  position: number;
};

export type GrammarSkillDetails = {
  level: CefrLevel;
  group: string;
  position: number;
  objective: string;
  prerequisites: string[];
};

export type ContentItem = {
  id: string;
  area: ContentArea;
  title: string;
  status: ContentStatus;
  grammarGroup?: GrammarGroupDetails;
  grammarSkill?: GrammarSkillDetails;
};

export type ContentCatalog = {
  contentVersion: number;
  minSchemaVersion: number;
  items: ContentItem[];
};

export type ContentItemRow = {
  id: string;
  area: string;
  title: string;
  status: string;
  revised_in_content_version: number;
};

export type ContentStateRow = {
  id: number;
  content_version: number;
  imported_at: string;
};
