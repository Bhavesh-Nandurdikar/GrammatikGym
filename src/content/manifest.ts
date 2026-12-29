export const CONTENT_VERSION = 1;
// Minimum schema required by the current bundled content release.
export const MIN_SCHEMA_VERSION = 4;

export const CONTENT_AREAS = ['vocabulary', 'grammar', 'sentence_building'] as const;
export type ContentArea = (typeof CONTENT_AREAS)[number];

export const CONTENT_STATUSES = ['active', 'retired'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const CONTENT_ID_PATTERN = /^[a-z][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)+$/;

export type ContentItem = {
  id: string;
  area: ContentArea;
  title: string;
  status: ContentStatus;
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
