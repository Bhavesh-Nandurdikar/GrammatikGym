import { useNavigation } from '@react-navigation/native';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { typography } from '../theme/typography';
import { AppHeader } from './AppHeader';

type AppScreenProps = {
  title: string;
  testID: string;
  variant: 'tabs' | 'settings';
  children?: ReactNode;
};

export function AppScreen({ title, testID, variant, children }: AppScreenProps) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: variant === 'settings' ? insets.bottom : 0,
        },
      ]}
    >
      <AppHeader
        variant={variant}
        onSettingsPress={() => {
          navigation.navigate('Settings');
        }}
        onBackPress={() => {
          navigation.goBack();
        }}
      />
      {children ? (
        <ScrollView
          testID={testID}
          contentContainerStyle={styles.settingsContent}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.title}>{title}</Text>
          {children}
        </ScrollView>
      ) : (
        <View style={styles.body} testID={testID}>
          <Text style={styles.title}>{title}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  settingsContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  title: {
    color: colors.text,
    fontSize: typography.heading.fontSize,
    fontWeight: typography.heading.fontWeight,
    lineHeight: typography.heading.lineHeight,
  },
});
