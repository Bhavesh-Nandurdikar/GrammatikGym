import { CEFR_LEVELS, isCefrLevel } from '../domain/preferences';
import {
  CONTENT_AREAS,
  CONTENT_ID_PATTERN,
  CONTENT_STATUSES,
  GRAMMAR_TABLES_SCHEMA_VERSION,
  type ContentArea,
  type ContentCatalog,
  type ContentItem,
  type ContentStatus,
  type GrammarGroupDetails,
  type GrammarSkillDetails,
} from './manifest';

export class ContentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContentValidationError';
  }
}

const CATALOG_KEYS = ['contentVersion', 'minSchemaVersion', 'items'] as const;
const ITEM_KEYS = ['id', 'area', 'title', 'status'] as const;
// Recognised grammar record types. A later grammar type adds its key here with its own table.
const GRAMMAR_DETAIL_KEYS = ['grammarGroup', 'grammarSkill'] as const;
const GROUP_KEYS = ['position'] as const;
const SKILL_KEYS = ['level', 'group', 'position', 'objective', 'prerequisites'] as const;

type SkillItem = ContentItem & { grammarSkill: GrammarSkillDetails };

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

function isTrimmedText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}

function isContentArea(value: unknown): value is ContentArea {
  return typeof value === 'string' && (CONTENT_AREAS as readonly string[]).includes(value);
}

function isContentStatus(value: unknown): value is ContentStatus {
  return typeof value === 'string' && (CONTENT_STATUSES as readonly string[]).includes(value);
}

function validateGroupDetails(value: unknown, id: string): GrammarGroupDetails {
  if (!isRecord(value) || !hasExactKeys(value, GROUP_KEYS)) {
    throw new ContentValidationError(`Group ${id} has malformed details.`);
  }
  if (!isPositiveInteger(value.position)) {
    throw new ContentValidationError(`Group ${id} has an invalid position.`);
  }
  return { position: value.position };
}

function validateSkillDetails(value: unknown, id: string): GrammarSkillDetails {
  if (!isRecord(value) || !hasExactKeys(value, SKILL_KEYS)) {
    throw new ContentValidationError(`Skill ${id} has malformed details.`);
  }

  const { level, group, position, objective, prerequisites } = value;
  if (!isCefrLevel(level)) {
    throw new ContentValidationError(`Skill ${id} has an invalid level.`);
  }
  if (typeof group !== 'string') {
    throw new ContentValidationError(`Skill ${id} has an invalid group.`);
  }
  if (!isPositiveInteger(position)) {
    throw new ContentValidationError(`Skill ${id} has an invalid position.`);
  }
  if (!isTrimmedText(objective)) {
    throw new ContentValidationError(`Skill ${id} has an invalid objective.`);
  }
  if (
    !Array.isArray(prerequisites) ||
    !prerequisites.every((entry): entry is string => typeof entry === 'string')
  ) {
    throw new ContentValidationError(`Skill ${id} has invalid prerequisites.`);
  }
  if (new Set(prerequisites).size !== prerequisites.length) {
    throw new ContentValidationError(`Skill ${id} repeats a prerequisite.`);
  }
  if (prerequisites.includes(id)) {
    throw new ContentValidationError(`Skill ${id} lists itself as a prerequisite.`);
  }

  return { level, group, position, objective, prerequisites: [...prerequisites] };
}

function validateItem(
  value: unknown,
  index: number,
  seenIds: Set<string>,
  minSchemaVersion: number,
): ContentItem {
  if (!isRecord(value)) {
    throw new ContentValidationError(`Item ${index} is malformed.`);
  }
  const detailKeys = GRAMMAR_DETAIL_KEYS.filter((key) => Object.hasOwn(value, key));
  if (!hasExactKeys(value, [...ITEM_KEYS, ...detailKeys])) {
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
  if (!isTrimmedText(title)) {
    throw new ContentValidationError(`Item ${id} has an invalid title.`);
  }
  if (!isContentStatus(status)) {
    throw new ContentValidationError(`Item ${id} has an invalid status.`);
  }

  const needsDetails = area === 'grammar' && minSchemaVersion >= GRAMMAR_TABLES_SCHEMA_VERSION;
  if (detailKeys.length !== (needsDetails ? 1 : 0)) {
    throw new ContentValidationError(`Item ${id} has missing or unexpected grammar details.`);
  }

  seenIds.add(id);
  const item: ContentItem = { id, area, title, status };
  if (detailKeys[0] === 'grammarGroup') {
    item.grammarGroup = validateGroupDetails(value.grammarGroup, id);
  } else if (detailKeys[0] === 'grammarSkill') {
    item.grammarSkill = validateSkillDetails(value.grammarSkill, id);
  }
  return item;
}

function isSkillItem(item: ContentItem): item is SkillItem {
  return item.grammarSkill !== undefined;
}

function assertUniquePositions(entries: { id: string; key: string }[]): void {
  const seen = new Set<string>();
  for (const { id, key } of entries) {
    if (seen.has(key)) {
      throw new ContentValidationError(`Item ${id} repeats a curriculum position.`);
    }
    seen.add(key);
  }
}

function assertNoPrerequisiteCycles(skills: Map<string, SkillItem>): void {
  const finished = new Set<string>();
  const open = new Set<string>();

  function visit(id: string): void {
    if (finished.has(id)) {
      return;
    }
    if (open.has(id)) {
      throw new ContentValidationError(`Prerequisite cycle includes ${id}.`);
    }
    open.add(id);
    skills.get(id)?.grammarSkill.prerequisites.forEach(visit);
    open.delete(id);
    finished.add(id);
  }

  for (const id of skills.keys()) {
    visit(id);
  }
}

function comesBefore(left: GrammarSkillDetails, right: GrammarSkillDetails): boolean {
  const levelDifference = CEFR_LEVELS.indexOf(left.level) - CEFR_LEVELS.indexOf(right.level);
  return levelDifference < 0 || (levelDifference === 0 && left.position < right.position);
}

function validateGrammarRelationships(items: ContentItem[]): void {
  const groups = new Map(items.filter((item) => item.grammarGroup).map((item) => [item.id, item]));
  const skills = new Map(items.filter(isSkillItem).map((item) => [item.id, item]));
  const activeGroups = [...groups.values()].filter((item) => item.status === 'active');
  const activeSkills = [...skills.values()].filter((item) => item.status === 'active');

  for (const { id, grammarSkill } of skills.values()) {
    if (!groups.has(grammarSkill.group)) {
      throw new ContentValidationError(`Skill ${id} references a missing group.`);
    }
    if (!grammarSkill.prerequisites.every((prerequisite) => skills.has(prerequisite))) {
      throw new ContentValidationError(`Skill ${id} references a missing prerequisite.`);
    }
  }

  assertNoPrerequisiteCycles(skills);
  assertUniquePositions(
    activeGroups.map((item) => ({ id: item.id, key: String(item.grammarGroup?.position) })),
  );
  assertUniquePositions(
    activeSkills.map(({ id, grammarSkill }) => ({
      id,
      key: `${grammarSkill.level}:${grammarSkill.position}`,
    })),
  );

  const usedGroups = new Set<string>();
  for (const { id, grammarSkill } of activeSkills) {
    if (groups.get(grammarSkill.group)?.status !== 'active') {
      throw new ContentValidationError(`Active skill ${id} belongs to a retired group.`);
    }
    usedGroups.add(grammarSkill.group);

    for (const prerequisiteId of grammarSkill.prerequisites) {
      const prerequisite = skills.get(prerequisiteId);
      if (prerequisite?.status !== 'active') {
        throw new ContentValidationError(`Active skill ${id} has a retired prerequisite.`);
      }
      if (!comesBefore(prerequisite.grammarSkill, grammarSkill)) {
        throw new ContentValidationError(`Skill ${id} comes before its prerequisite.`);
      }
    }
  }

  for (const { id } of activeGroups) {
    if (!usedGroups.has(id)) {
      throw new ContentValidationError(`Active group ${id} has no active skills.`);
    }
  }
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
  const validatedItems = items.map((item, index) =>
    validateItem(item, index, seenIds, minSchemaVersion),
  );
  if (!validatedItems.some((item) => item.status === 'active')) {
    throw new ContentValidationError('Content catalogue has no active items.');
  }
  validateGrammarRelationships(validatedItems);

  return {
    contentVersion,
    minSchemaVersion,
    items: validatedItems,
  };
}
