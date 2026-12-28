import {
  DEFAULT_FOCUS_WEIGHTS,
  DEFAULT_PREFERENCES,
  allocateByWeights,
  applyFocusWeightChange,
  areValidFocusWeights,
  areValidPreferences,
  parsePreferenceRow,
  toFocusPercentages,
  toMinuteAllocation,
} from '../../src/domain/preferences';

describe('preference validation', () => {
  it('accepts the default preferences', () => {
    expect(areValidPreferences(DEFAULT_PREFERENCES)).toBe(true);
  });

  it('allows a single zero weight and rejects an all-zero configuration', () => {
    expect(areValidFocusWeights({ vocabulary: 0, grammar: 40, sentenceBuilding: 20 })).toBe(true);
    expect(areValidFocusWeights({ vocabulary: 0, grammar: 0, sentenceBuilding: 0 })).toBe(false);
  });

  it('rejects invalid duration, level and weight values', () => {
    expect(
      areValidPreferences({
        ...DEFAULT_PREFERENCES,
        dailyTrainingMinutes: 15 as never,
      }),
    ).toBe(false);
    expect(
      areValidPreferences({
        ...DEFAULT_PREFERENCES,
        cefrLevel: 'C1' as never,
      }),
    ).toBe(false);
    expect(areValidFocusWeights({ vocabulary: 40.5, grammar: 40, sentenceBuilding: 20 })).toBe(
      false,
    );
    expect(areValidFocusWeights({ vocabulary: 101, grammar: 40, sentenceBuilding: 20 })).toBe(
      false,
    );
  });

  it('does not apply a weight change that would make every weight zero', () => {
    const current = { vocabulary: 10, grammar: 0, sentenceBuilding: 0 };
    expect(applyFocusWeightChange(current, 'vocabulary', 0)).toEqual(current);
  });

  it('parses a valid stored row and rejects an invalid stored row', () => {
    expect(
      parsePreferenceRow({
        cefr_level: 'A1',
        daily_training_minutes: null,
        vocabulary_weight: 0,
        grammar_weight: 70,
        sentence_building_weight: 30,
      }),
    ).toEqual({
      cefrLevel: 'A1',
      dailyTrainingMinutes: null,
      focusWeights: { vocabulary: 0, grammar: 70, sentenceBuilding: 30 },
    });

    expect(() =>
      parsePreferenceRow({
        cefr_level: 'A1',
        daily_training_minutes: 10,
        vocabulary_weight: 0,
        grammar_weight: 0,
        sentence_building_weight: 0,
      }),
    ).toThrow();
  });
});

describe('preference allocation', () => {
  it('normalises balanced weights to percentages totalling 100', () => {
    expect(toFocusPercentages(DEFAULT_FOCUS_WEIGHTS)).toEqual({
      vocabulary: 40,
      grammar: 40,
      sentenceBuilding: 20,
    });
  });

  it('allocates the 20-minute balanced example exactly', () => {
    expect(toMinuteAllocation(20, DEFAULT_FOCUS_WEIGHTS)).toEqual({
      vocabulary: 8,
      grammar: 8,
      sentenceBuilding: 4,
    });
  });

  it('uses deterministic largest-remainder rounding so totals stay exact', () => {
    expect(toFocusPercentages({ vocabulary: 1, grammar: 1, sentenceBuilding: 1 })).toEqual({
      vocabulary: 34,
      grammar: 33,
      sentenceBuilding: 33,
    });
    expect(allocateByWeights(10, { vocabulary: 1, grammar: 1, sentenceBuilding: 1 })).toEqual({
      vocabulary: 4,
      grammar: 3,
      sentenceBuilding: 3,
    });
  });

  it('returns no minute allocation when there is no target', () => {
    expect(toMinuteAllocation(null, DEFAULT_FOCUS_WEIGHTS)).toBeNull();
    expect(toFocusPercentages(DEFAULT_FOCUS_WEIGHTS)).toEqual({
      vocabulary: 40,
      grammar: 40,
      sentenceBuilding: 20,
    });
  });
});
