export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2'] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export const DAILY_TRAINING_MINUTES = [10, 20, 30, 60] as const;
export type DailyTrainingMinutes = (typeof DAILY_TRAINING_MINUTES)[number];
export type DailyTrainingDuration = DailyTrainingMinutes | null;

export const FOCUS_KEYS = ['vocabulary', 'grammar', 'sentenceBuilding'] as const;
export type FocusKey = (typeof FOCUS_KEYS)[number];

export type LearningFocusWeights = {
  vocabulary: number;
  grammar: number;
  sentenceBuilding: number;
};

export type UserPreferences = {
  cefrLevel: CefrLevel;
  dailyTrainingMinutes: DailyTrainingDuration;
  focusWeights: LearningFocusWeights;
};

export type PreferenceRow = {
  cefr_level: unknown;
  daily_training_minutes: unknown;
  vocabulary_weight: unknown;
  grammar_weight: unknown;
  sentence_building_weight: unknown;
};

export const MIN_FOCUS_WEIGHT = 0;
export const MAX_FOCUS_WEIGHT = 100;

export const DEFAULT_FOCUS_WEIGHTS: LearningFocusWeights = {
  vocabulary: 40,
  grammar: 40,
  sentenceBuilding: 20,
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  cefrLevel: 'A1',
  dailyTrainingMinutes: 10,
  focusWeights: DEFAULT_FOCUS_WEIGHTS,
};

export class PreferencesValidationError extends Error {
  constructor(message = 'Preferences are invalid.') {
    super(message);
    this.name = 'PreferencesValidationError';
  }
}

export function isCefrLevel(value: unknown): value is CefrLevel {
  return typeof value === 'string' && (CEFR_LEVELS as readonly string[]).includes(value);
}

export function isDailyTrainingDuration(value: unknown): value is DailyTrainingDuration {
  return (
    value === null ||
    (typeof value === 'number' && (DAILY_TRAINING_MINUTES as readonly number[]).includes(value))
  );
}

export function isFocusWeight(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_FOCUS_WEIGHT &&
    value <= MAX_FOCUS_WEIGHT
  );
}

export function focusWeightTotal(weights: LearningFocusWeights): number {
  return weights.vocabulary + weights.grammar + weights.sentenceBuilding;
}

export function areValidFocusWeights(weights: LearningFocusWeights): boolean {
  return (
    isFocusWeight(weights.vocabulary) &&
    isFocusWeight(weights.grammar) &&
    isFocusWeight(weights.sentenceBuilding) &&
    focusWeightTotal(weights) > 0
  );
}

export function areValidPreferences(preferences: UserPreferences): boolean {
  return (
    isCefrLevel(preferences.cefrLevel) &&
    isDailyTrainingDuration(preferences.dailyTrainingMinutes) &&
    areValidFocusWeights(preferences.focusWeights)
  );
}

export function assertValidPreferences(preferences: UserPreferences): UserPreferences {
  if (!areValidPreferences(preferences)) {
    throw new PreferencesValidationError();
  }

  return preferences;
}

export function parsePreferenceRow(row: PreferenceRow): UserPreferences {
  const preferences: UserPreferences = {
    cefrLevel: row.cefr_level as CefrLevel,
    dailyTrainingMinutes: row.daily_training_minutes as DailyTrainingDuration,
    focusWeights: {
      vocabulary: row.vocabulary_weight as number,
      grammar: row.grammar_weight as number,
      sentenceBuilding: row.sentence_building_weight as number,
    },
  };

  return normalizeUserPreferences(assertValidPreferences(preferences));
}

export function preferencesEqual(left: UserPreferences, right: UserPreferences): boolean {
  return (
    left.cefrLevel === right.cefrLevel &&
    left.dailyTrainingMinutes === right.dailyTrainingMinutes &&
    left.focusWeights.vocabulary === right.focusWeights.vocabulary &&
    left.focusWeights.grammar === right.focusWeights.grammar &&
    left.focusWeights.sentenceBuilding === right.focusWeights.sentenceBuilding
  );
}

export function normalizeFocusWeights(weights: LearningFocusWeights): LearningFocusWeights {
  return toFocusPercentages(weights);
}

export function normalizeUserPreferences(preferences: UserPreferences): UserPreferences {
  return {
    ...preferences,
    focusWeights: normalizeFocusWeights(preferences.focusWeights),
  };
}

export function applyFocusWeightChange(
  current: LearningFocusWeights,
  key: FocusKey,
  nextValue: number,
): LearningFocusWeights {
  const rounded = Math.round(nextValue);
  if (!isFocusWeight(rounded)) {
    return normalizeFocusWeights(current);
  }

  const percentages = normalizeFocusWeights(current);
  if (percentages[key] === rounded) {
    return percentages;
  }

  const remaining = 100 - rounded;
  const otherWeights: LearningFocusWeights = {
    vocabulary: key === 'vocabulary' ? 0 : percentages.vocabulary,
    grammar: key === 'grammar' ? 0 : percentages.grammar,
    sentenceBuilding: key === 'sentenceBuilding' ? 0 : percentages.sentenceBuilding,
  };
  const otherTotal = focusWeightTotal(otherWeights);
  const allocationWeights =
    otherTotal > 0
      ? otherWeights
      : {
          vocabulary: key === 'vocabulary' ? 0 : 1,
          grammar: key === 'grammar' ? 0 : 1,
          sentenceBuilding: key === 'sentenceBuilding' ? 0 : 1,
        };
  const allocated = allocateByWeights(remaining, allocationWeights);

  return {
    vocabulary: key === 'vocabulary' ? rounded : allocated.vocabulary,
    grammar: key === 'grammar' ? rounded : allocated.grammar,
    sentenceBuilding: key === 'sentenceBuilding' ? rounded : allocated.sentenceBuilding,
  };
}

export function allocateByWeights(
  total: number,
  weights: LearningFocusWeights,
): LearningFocusWeights {
  if (!Number.isInteger(total) || total < 0 || !areValidFocusWeights(weights)) {
    throw new PreferencesValidationError();
  }

  const values = [weights.vocabulary, weights.grammar, weights.sentenceBuilding];
  const weightTotal = focusWeightTotal(weights);
  const exact = values.map((value) => (total * value) / weightTotal);
  const allocated = exact.map((value) => Math.floor(value));
  let remainder = total - allocated.reduce((sum, value) => sum + value, 0);

  const ranked = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((left, right) => right.fraction - left.fraction || left.index - right.index);

  for (const entry of ranked) {
    if (remainder <= 0) {
      break;
    }
    allocated[entry.index] = (allocated[entry.index] ?? 0) + 1;
    remainder -= 1;
  }

  return {
    vocabulary: allocated[0] ?? 0,
    grammar: allocated[1] ?? 0,
    sentenceBuilding: allocated[2] ?? 0,
  };
}

export function toFocusPercentages(weights: LearningFocusWeights): LearningFocusWeights {
  return allocateByWeights(100, weights);
}

export function toMinuteAllocation(
  duration: DailyTrainingDuration,
  weights: LearningFocusWeights,
): LearningFocusWeights | null {
  if (duration === null) {
    return null;
  }

  return allocateByWeights(duration, weights);
}

export function formatFocusLabel(key: FocusKey): string {
  if (key === 'vocabulary') {
    return 'Vocabulary';
  }
  if (key === 'grammar') {
    return 'Grammar';
  }
  return 'Sentence building';
}

export function formatDurationLabel(duration: DailyTrainingDuration): string {
  return duration === null ? 'No target' : `${duration} minutes`;
}

export function formatFocusSummary(percent: number, minutes: number | null): string {
  return minutes === null ? `${percent}%` : `${percent}% · ~${minutes} min`;
}
