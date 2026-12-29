import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { CurriculumGroup } from '../domain/curriculum';
import { colors } from '../theme/colors';
import { spacing, touchTarget } from '../theme/spacing';
import { typography } from '../theme/typography';

type GrammarGroupSectionProps = {
  group: CurriculumGroup;
  expanded: boolean;
  onToggle: () => void;
};

export function GrammarGroupSection({ group, expanded, onToggle }: GrammarGroupSectionProps) {
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={group.title}
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={styles.header}
      >
        <Text style={styles.groupTitle}>{group.title}</Text>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={20}
          color={colors.walnut}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      </Pressable>
      {expanded ? (
        <View style={styles.skills}>
          {group.skills.map((skill) => (
            <View key={skill.id} accessible>
              <Text style={styles.skillTitle}>{skill.title}</Text>
              <Text style={styles.objective}>{skill.objective}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: touchTarget.minSize,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  groupTitle: {
    flex: 1,
    color: colors.text,
    fontSize: typography.body.fontSize,
    fontWeight: typography.label.fontWeight,
    lineHeight: typography.body.lineHeight,
  },
  skills: {
    gap: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  skillTitle: {
    color: colors.text,
    fontSize: typography.body.fontSize,
    fontWeight: typography.body.fontWeight,
    lineHeight: typography.body.lineHeight,
  },
  objective: {
    color: colors.textSecondary,
    fontSize: typography.label.fontSize,
    fontWeight: typography.body.fontWeight,
    lineHeight: typography.label.lineHeight,
  },
});
