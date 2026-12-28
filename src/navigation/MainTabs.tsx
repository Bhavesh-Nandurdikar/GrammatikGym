import { Ionicons } from '@react-native-vector-icons/ionicons';
import {
  createBottomTabNavigator,
  type BottomTabBarButtonProps,
} from '@react-navigation/bottom-tabs';
import { Pressable, StyleSheet } from 'react-native';

import { HomeScreen } from '../screens/HomeScreen';
import { LearnScreen } from '../screens/LearnScreen';
import { PracticeScreen } from '../screens/PracticeScreen';
import { ProgressScreen } from '../screens/ProgressScreen';
import { colors } from '../theme/colors';
import { touchTarget } from '../theme/spacing';
import { typography } from '../theme/typography';

function TabBarButton({ children, style, ...props }: BottomTabBarButtonProps) {
  return (
    <Pressable {...props} style={[style, styles.tabBarButton]}>
      {children}
    </Pressable>
  );
}

export const MainTabs = createBottomTabNavigator({
  id: 'MainTabs',
  initialRouteName: 'Home',
  // Android system back on a non-Home tab returns to Home instead of leaving the app.
  backBehavior: 'firstRoute',
  screenOptions: {
    headerShown: false,
    animation: 'none',
    tabBarActiveTintColor: colors.walnut,
    tabBarInactiveTintColor: colors.textSecondary,
    tabBarLabelStyle: {
      fontSize: typography.tabLabel.fontSize,
      fontWeight: typography.tabLabel.fontWeight,
      lineHeight: typography.tabLabel.lineHeight,
    },
    tabBarStyle: {
      backgroundColor: colors.canvas,
      borderTopColor: colors.border,
    },
    tabBarItemStyle: {
      minHeight: touchTarget.minSize,
    },
    tabBarButton: (props) => <TabBarButton {...props} />,
  },
  screens: {
    Home: {
      screen: HomeScreen,
      options: {
        tabBarLabel: 'Home',
        tabBarAccessibilityLabel: 'Home',
        tabBarIcon: ({ color, focused, size }) => (
          <Ionicons name={focused ? 'home' : 'home-outline'} color={color} size={size} />
        ),
      },
    },
    Learn: {
      screen: LearnScreen,
      options: {
        tabBarLabel: 'Learn',
        tabBarAccessibilityLabel: 'Learn',
        tabBarIcon: ({ color, focused, size }) => (
          <Ionicons name={focused ? 'book' : 'book-outline'} color={color} size={size} />
        ),
      },
    },
    Practice: {
      screen: PracticeScreen,
      options: {
        tabBarLabel: 'Practice',
        tabBarAccessibilityLabel: 'Practice',
        tabBarIcon: ({ color, focused, size }) => (
          <Ionicons name={focused ? 'barbell' : 'barbell-outline'} color={color} size={size} />
        ),
      },
    },
    Progress: {
      screen: ProgressScreen,
      options: {
        tabBarLabel: 'Progress',
        tabBarAccessibilityLabel: 'Progress',
        tabBarIcon: ({ color, focused, size }) => (
          <Ionicons
            name={focused ? 'stats-chart' : 'stats-chart-outline'}
            color={color}
            size={size}
          />
        ),
      },
    },
  },
});

const styles = StyleSheet.create({
  tabBarButton: {
    minWidth: touchTarget.minSize,
    minHeight: touchTarget.minSize,
  },
});
