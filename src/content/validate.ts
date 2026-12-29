import {
  CONTENT_AREAS,
  CONTENT_ID_PATTERN,
  CONTENT_STATUSES,
  type ContentArea,
  type ContentCatalog,
  type ContentItem,
  type ContentStatus,
} from './manifest';

export class ContentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContentValidationError';
  }
}

const CATALOG_KEYS = ['contentVersion', 'minSchemaVersion', 'items'] as const;
const ITEM_KEYS = ['id', 'area', 'title', 'status'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

function isContentArea(value: unknown): value is ContentArea {
  return typeof value === 'string' && (CONTENT_AREAS as readonly string[]).includes(value);
}

function isContentStatus(value: unknown): value is ContentStatus {
  return typeof value === 'string' && (CONTENT_STATUSES as readonly string[]).includes(value);
}

function validateItem(value: unknown, index: number, seenIds: Set<string>): ContentItem {
  if (!isRecord(value) || !hasExactKeys(value, ITEM_KEYS)) {
    throw new ContentValidationError(`Item ${index} is malformed.`);
  }

  const { id, area, title, status } = value;
  if (typeof id !== 'string' || !CONTENT_ID_PATTERN.test(id)) {
    throw new ContentValidationError(`Item ${index} has an invalid identifier.`);
  }
  if (seenIds.has(id)) {
    throw new ContentValidationError(`Duplicate content identifier: ${id}.`);
  }
  if (!isContentArea(area)) {
    throw new ContentValidationError(`Item ${id} has an invalid area.`);
  }
  if (typeof title !== 'string' || title.trim() !== title || title.length === 0) {
    throw new ContentValidationError(`Item ${id} has an invalid title.`);
  }
  if (!isContentStatus(status)) {
    throw new ContentValidationError(`Item ${id} has an invalid status.`);
  }

  seenIds.add(id);
  return { id, area, title, status };
}

export function validateCatalog(
  value: unknown,
  expected: { contentVersion: number; maxSchemaVersion: number },
): ContentCatalog {
  if (!isRecord(value) || !hasExactKeys(value, CATALOG_KEYS)) {
    throw new ContentValidationError('Content manifest is malformed.');
  }

  const { contentVersion, minSchemaVersion, items } = value;
  if (!isPositiveInteger(contentVersion) || contentVersion !== expected.contentVersion) {
    throw new ContentValidationError('Content version is incompatible.');
  }
  if (!isPositiveInteger(minSchemaVersion) || minSchemaVersion > expected.maxSchemaVersion) {
    throw new ContentValidationError('Content requires an unsupported schema version.');
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new ContentValidationError('Content catalogue is empty.');
  }

  const seenIds = new Set<string>();
  const validatedItems = items.map((item, index) => validateItem(item, index, seenIds));
  if (!validatedItems.some((item) => item.status === 'active')) {
    throw new ContentValidationError('Content catalogue has no active items.');
  }

  return {
    contentVersion,
    minSchemaVersion,
    items: validatedItems,
  };
}
