import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme/colors';
import { spacing, touchTarget } from '../theme/spacing';
import { typography } from '../theme/typography';

type AppHeaderProps = {
  variant: 'tabs' | 'settings';
  onSettingsPress?: () => void;
  onBackPress?: () => void;
};

export function AppHeader({ variant, onSettingsPress, onBackPress }: AppHeaderProps) {
  return (
    <View style={styles.header}>
      {variant === 'settings' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onBackPress}
          style={styles.iconButton}
        >
          <Ionicons name="chevron-back" size={24} color={colors.walnut} />
        </Pressable>
      ) : (
        <View style={styles.iconButton} />
      )}
      <Text accessibilityRole="header" style={styles.title}>
        GrammatikGym
      </Text>
      {variant === 'tabs' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Settings"
          onPress={onSettingsPress}
          style={styles.iconButton}
        >
          <Ionicons name="settings-outline" size={24} color={colors.walnut} />
        </Pressable>
      ) : (
        <View style={styles.iconButton} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: touchTarget.minSize,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.canvas,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: typography.appTitle.fontSize,
    fontWeight: typography.appTitle.fontWeight,
    lineHeight: typography.appTitle.lineHeight,
    textAlign: 'center',
  },
  iconButton: {
    minWidth: touchTarget.minSize,
    minHeight: touchTarget.minSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
