import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppScreen } from '../components/AppScreen';
import { GrammarGroupSection } from '../components/GrammarGroupSection';
import type { CurriculumGroup } from '../domain/curriculum';
import type { CefrLevel } from '../domain/preferences';
import { loadCurriculum } from '../storage/curriculum';
import { loadUserPreferences } from '../storage/preferences';
import { colors } from '../theme/colors';
import { spacing, touchTarget } from '../theme/spacing';
import { typography } from '../theme/typography';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; level: CefrLevel; groups: CurriculumGroup[] }
  | { status: 'failed' };

export function LearnScreen() {
  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading' });
  const [retryCount, setRetryCount] = useState(0);
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let cancelled = false;

    loadUserPreferences()
      .then(async ({ cefrLevel }) => {
        const groups = await loadCurriculum(cefrLevel);
        if (!cancelled) {
          setLoadState({ status: 'ready', level: cefrLevel, groups });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadState({ status: 'failed' });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [retryCount]);

  function toggleGroup(id: string): void {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  }

  return (
    <AppScreen title="Learn" testID="learn-screen" variant="tabs">
      {/* Always rendered, so the heading keeps its position while the curriculum loads. */}
      <View style={styles.content}>
        {loadState.status === 'ready' ? (
          <>
            <Text style={styles.body}>{`Level ${loadState.level}`}</Text>
            {loadState.groups.length === 0 ? (
              <Text style={styles.body}>No grammar skills are available for this level.</Text>
            ) : (
              <View>
                {loadState.groups.map((group) => (
                  <GrammarGroupSection
                    key={group.id}
                    group={group}
                    expanded={expandedIds.has(group.id)}
                    onToggle={() => {
                      toggleGroup(group.id);
                    }}
                  />
                ))}
              </View>
            )}
          </>
        ) : null}
        {loadState.status === 'failed' ? (
          <>
            <Text style={styles.body}>The curriculum could not be loaded.</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retry"
              onPress={() => {
                setLoadState({ status: 'loading' });
                setRetryCount((count) => count + 1);
              }}
              style={styles.retryButton}
            >
              <Text style={styles.retryLabel}>Retry</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.md,
  },
  body: {
    color: colors.text,
    fontSize: typography.body.fontSize,
    fontWeight: typography.body.fontWeight,
    lineHeight: typography.body.lineHeight,
  },
  retryButton: {
    minHeight: touchTarget.minSize,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.walnut,
    paddingHorizontal: spacing.md,
  },
  retryLabel: {
    color: colors.canvas,
    fontSize: typography.label.fontSize,
    fontWeight: typography.label.fontWeight,
    lineHeight: typography.label.lineHeight,
  },
});
