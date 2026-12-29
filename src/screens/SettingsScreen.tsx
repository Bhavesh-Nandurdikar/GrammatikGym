import { useNavigation, usePreventRemove } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppScreen } from '../components/AppScreen';
import { FocusSlider } from '../components/FocusSlider';
import {
  DAILY_TRAINING_MINUTES,
  DEFAULT_FOCUS_WEIGHTS,
  FOCUS_KEYS,
  applyFocusWeightChange,
  formatDurationLabel,
  formatFocusLabel,
  preferencesEqual,
  toFocusPercentages,
  toMinuteAllocation,
  type DailyTrainingDuration,
  type FocusKey,
  type UserPreferences,
} from '../domain/preferences';
import {
  enqueuePreferenceSave,
  flushPreferenceWrites,
  getUserSafePreferencesErrorMessage,
  loadUserPreferences,
  waitForPreferenceWrites,
} from '../storage/preferences';
import { colors } from '../theme/colors';
import { spacing, touchTarget } from '../theme/spacing';
import { typography } from '../theme/typography';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; preferences: UserPreferences }
  | { status: 'failed'; message: string };

const DURATION_OPTIONS: DailyTrainingDuration[] = [...DAILY_TRAINING_MINUTES, null];

export function SettingsScreen() {
  const navigation = useNavigation();
  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading' });
  const [saveError, setSaveError] = useState<string | null>(null);
  const [restoreKey, setRestoreKey] = useState(0);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [pendingSaves, setPendingSaves] = useState(0);
  const [allowLeave, setAllowLeave] = useState(false);
  const preferencesRef = useRef<UserPreferences | null>(null);
  const savedRef = useRef<UserPreferences | null>(null);
  const pendingSavesRef = useRef(0);
  const saveGenerationRef = useRef(0);
  const pendingActionRef = useRef<Parameters<typeof navigation.dispatch>[0] | null>(null);
  const leaveRequestedRef = useRef(false);
  const handlingLeaveRef = useRef(false);

  const markUnsaved = useCallback((next: UserPreferences) => {
    const saved = savedRef.current;
    setHasUnsavedChanges(!saved || !preferencesEqual(saved, next));
  }, []);

  const applyLoadedPreferences = useCallback((preferences: UserPreferences) => {
    preferencesRef.current = preferences;
    savedRef.current = preferences;
    setRestoreKey((key) => key + 1);
    setSaveError(null);
    setHasUnsavedChanges(false);
    setLoadState({ status: 'ready', preferences });
  }, []);

  const applyLoadFailure = useCallback((error: unknown) => {
    preferencesRef.current = null;
    savedRef.current = null;
    setHasUnsavedChanges(false);
    setLoadState({
      status: 'failed',
      message: getUserSafePreferencesErrorMessage(error),
    });
  }, []);

  const load = useCallback(async () => {
    setLoadState({ status: 'loading' });
    setSaveError(null);
    try {
      await waitForPreferenceWrites();
      applyLoadedPreferences(await loadUserPreferences());
    } catch (error) {
      applyLoadFailure(error);
    }
  }, [applyLoadFailure, applyLoadedPreferences]);

  useEffect(() => {
    let cancelled = false;

    waitForPreferenceWrites()
      .catch(() => undefined)
      .then(() => loadUserPreferences())
      .then((preferences) => {
        if (!cancelled) {
          applyLoadedPreferences(preferences);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          applyLoadFailure(error);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [applyLoadFailure, applyLoadedPreferences]);

  const persist = useCallback(
    async (preferences: UserPreferences) => {
      const generation = ++saveGenerationRef.current;
      preferencesRef.current = preferences;
      markUnsaved(preferences);
      pendingSavesRef.current += 1;
      setPendingSaves(pendingSavesRef.current);

      try {
        await enqueuePreferenceSave(preferences);
        savedRef.current = preferences;
        if (generation !== saveGenerationRef.current) {
          return;
        }
        const latest = preferencesRef.current;
        setHasUnsavedChanges(!latest || !preferencesEqual(latest, preferences));
        setSaveError(null);
      } catch (error) {
        if (generation === saveGenerationRef.current) {
          setSaveError(getUserSafePreferencesErrorMessage(error));
          setHasUnsavedChanges(true);
        }
        throw error;
      } finally {
        pendingSavesRef.current -= 1;
        setPendingSaves(pendingSavesRef.current);
      }
    },
    [markUnsaved],
  );

  const persistCurrent = useCallback(async () => {
    for (;;) {
      const current = preferencesRef.current;
      if (!current) {
        await flushPreferenceWrites();
        return;
      }

      await persist(current);
      await flushPreferenceWrites();

      const latest = preferencesRef.current;
      if (!latest || preferencesEqual(latest, current)) {
        return;
      }
    }
  }, [persist]);

  const updatePreferences = useCallback(
    (updater: (current: UserPreferences) => UserPreferences, persistNow: boolean) => {
      const current = preferencesRef.current;
      if (!current) {
        return;
      }

      const next = updater(current);
      preferencesRef.current = next;
      setLoadState({ status: 'ready', preferences: next });
      markUnsaved(next);
      if (persistNow) {
        void persist(next).catch(() => undefined);
      }
    },
    [markUnsaved, persist],
  );

  const discardUnsavedChanges = useCallback(() => {
    const saved = savedRef.current;
    if (!saved) {
      return;
    }

    preferencesRef.current = saved;
    setLoadState({ status: 'ready', preferences: saved });
    setRestoreKey((key) => key + 1);
    setSaveError(null);
    setHasUnsavedChanges(false);
  }, []);

  const preventRemove =
    !allowLeave &&
    loadState.status === 'ready' &&
    (hasUnsavedChanges || pendingSaves > 0 || saveError !== null);

  usePreventRemove(preventRemove, ({ data }) => {
    if (handlingLeaveRef.current) {
      return;
    }

    pendingActionRef.current = data.action;
    leaveRequestedRef.current = true;
    handlingLeaveRef.current = true;

    void persistCurrent()
      .then(() => {
        setAllowLeave(true);
      })
      .catch(() => undefined)
      .finally(() => {
        handlingLeaveRef.current = false;
      });
  });

  useEffect(() => {
    if (!allowLeave || !pendingActionRef.current) {
      return;
    }

    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    navigation.dispatch(action);
  }, [allowLeave, navigation]);

  if (loadState.status !== 'ready') {
    return (
      <AppScreen title="Settings" testID="settings-screen" variant="settings">
        {loadState.status === 'failed' ? (
          <View style={styles.section}>
            <Text style={styles.body}>{loadState.message}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retry"
              onPress={() => {
                void load();
              }}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonLabel}>Retry</Text>
            </Pressable>
          </View>
        ) : null}
      </AppScreen>
    );
  }

  const preferences = loadState.preferences;
  const percentages = toFocusPercentages(preferences.focusWeights);
  const minutes = toMinuteAllocation(preferences.dailyTrainingMinutes, preferences.focusWeights);

  return (
    <AppScreen title="Settings" testID="settings-screen" variant="settings">
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Learning level</Text>
        <Text style={styles.body}>{preferences.cefrLevel}</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Daily training duration</Text>
        <View style={styles.durationList}>
          {DURATION_OPTIONS.map((duration) => {
            const selected = preferences.dailyTrainingMinutes === duration;
            const label = formatDurationLabel(duration);
            return (
              <Pressable
                key={label}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ selected }}
                onPress={() => {
                  updatePreferences(
                    (current) => ({ ...current, dailyTrainingMinutes: duration }),
                    true,
                  );
                }}
                style={[styles.durationOption, selected ? styles.durationOptionSelected : null]}
              >
                <Text
                  style={[styles.durationLabel, selected ? styles.durationLabelSelected : null]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Learning focus</Text>
        <Text style={styles.body}>Relative emphasis. Percentages rebalance automatically.</Text>
        {FOCUS_KEYS.map((key) => (
          <FocusSlider
            key={key}
            label={formatFocusLabel(key)}
            percent={percentages[key]}
            value={preferences.focusWeights[key]}
            restoreKey={restoreKey}
            onValueChange={(value) => {
              updatePreferences((current) => {
                const nextWeights = applyFocusWeightChange(current.focusWeights, key, value);
                if (nextWeights === current.focusWeights) {
                  setRestoreKey((restore) => restore + 1);
                  return current;
                }
                return { ...current, focusWeights: nextWeights };
              }, false);
            }}
            onSlidingComplete={(value) => {
              const current = preferencesRef.current;
              if (!current) {
                return;
              }
              const nextWeights = applyFocusWeightChange(current.focusWeights, key, value);
              const next = { ...current, focusWeights: nextWeights };
              preferencesRef.current = next;
              setLoadState({ status: 'ready', preferences: next });
              markUnsaved(next);
              if (nextWeights === current.focusWeights) {
                setRestoreKey((restore) => restore + 1);
                return;
              }
              void persist(next).catch(() => undefined);
            }}
          />
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Reset to balanced"
          onPress={() => {
            updatePreferences(
              (current) => ({ ...current, focusWeights: { ...DEFAULT_FOCUS_WEIGHTS } }),
              true,
            );
            setRestoreKey((restore) => restore + 1);
          }}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonLabel}>Reset to balanced</Text>
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Training plan preview</Text>
        {FOCUS_KEYS.map((key: FocusKey) => (
          <Text key={key} style={styles.body}>
            {formatFocusLabel(key)}: {percentages[key]}%
            {minutes ? ` · approximately ${minutes[key]} minutes` : ''}
          </Text>
        ))}
      </View>

      {saveError ? (
        <View style={styles.section}>
          <Text style={styles.body}>{saveError}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry"
            onPress={() => {
              void persistCurrent()
                .then(() => {
                  if (leaveRequestedRef.current) {
                    setAllowLeave(true);
                  }
                })
                .catch(() => undefined);
            }}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonLabel}>Retry</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Discard unsaved changes"
            onPress={() => {
              discardUnsavedChanges();
              if (leaveRequestedRef.current) {
                setAllowLeave(true);
              }
            }}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonLabel}>Discard unsaved changes</Text>
          </Pressable>
        </View>
      ) : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: typography.label.fontSize,
    fontWeight: typography.label.fontWeight,
    lineHeight: typography.label.lineHeight,
  },
  body: {
    color: colors.text,
    fontSize: typography.body.fontSize,
    fontWeight: typography.body.fontWeight,
    lineHeight: typography.body.lineHeight,
  },
  durationList: {
    gap: spacing.sm,
  },
  durationOption: {
    minHeight: touchTarget.minSize,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.canvas,
  },
  durationOptionSelected: {
    backgroundColor: colors.walnut,
    borderColor: colors.walnut,
  },
  durationLabel: {
    color: colors.text,
    fontSize: typography.body.fontSize,
    fontWeight: typography.body.fontWeight,
    lineHeight: typography.body.lineHeight,
  },
  durationLabelSelected: {
    color: colors.canvas,
  },
  primaryButton: {
    minHeight: touchTarget.minSize,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.walnut,
    paddingHorizontal: spacing.md,
  },
  primaryButtonLabel: {
    color: colors.canvas,
    fontSize: typography.label.fontSize,
    fontWeight: typography.label.fontWeight,
    lineHeight: typography.label.lineHeight,
  },
  secondaryButton: {
    minHeight: touchTarget.minSize,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.walnut,
    paddingHorizontal: spacing.md,
  },
  secondaryButtonLabel: {
    color: colors.walnut,
    fontSize: typography.label.fontSize,
    fontWeight: typography.label.fontWeight,
    lineHeight: typography.label.lineHeight,
  },
});
